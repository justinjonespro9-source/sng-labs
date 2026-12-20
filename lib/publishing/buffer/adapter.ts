import { BufferApiError, BufferClient, type BufferRateLimit, type BufferUploadedAsset } from "./client";

export type BufferService = "twitter" | "instagram" | "tiktok" | "facebook" | "linkedin" | "threads" | "youtube" | "pinterest" | "bluesky" | "mastodon" | "googlebusiness" | "substack" | "startPage" | "whatsapp";
export type BufferPostStatus = "draft" | "needs_approval" | "scheduled" | "sending" | "sent" | "error";
export type BufferSchedulingType = "automatic" | "notification";
export type BufferShareMode = "addToQueue" | "customScheduled" | "shareNext" | "shareNow";

export type BufferOrganization = { id: string; name: string; channelCount: number; limits: { scheduledPosts: number } };

export type BufferChannel = {
  id: string;
  organizationId: string;
  name: string;
  displayName: string | null;
  service: BufferService;
  type: string;
  descriptor: string;
  externalLink: string | null;
  timezone: string;
  isDisconnected: boolean;
  isLocked: boolean;
  isQueuePaused: boolean;
  hasActiveMemberDevice: boolean;
  metadata: { defaultToReminders?: boolean } | null;
};

export type BufferPostMetric = { type: string; name: string; value: number; unit: "count" | "percentage" };

export type BufferPost = {
  id: string;
  channelId: string;
  channelService: BufferService;
  text: string;
  status: BufferPostStatus;
  dueAt: string | null;
  sentAt: string | null;
  externalLink: string | null;
  schedulingType: BufferSchedulingType | null;
  shareMode: BufferShareMode;
  notificationStatus: "notified" | "markedAsPublished" | null;
  error: { message: string; supportUrl: string | null } | null;
  createdAt: string;
  updatedAt: string;
  assets?: Array<{ id: string | null; mimeType: string | null }>;
  metrics?: BufferPostMetric[] | null;
  metricsUpdatedAt?: string | null;
};

const CHANNEL_FIELDS = `
  id organizationId name displayName service type descriptor externalLink timezone
  isDisconnected isLocked isQueuePaused hasActiveMemberDevice
  metadata { ... on InstagramMetadata { defaultToReminders } ... on TiktokMetadata { defaultToReminders } ... on YoutubeMetadata { defaultToReminders } }`;

const POST_FIELDS = `
  id channelId channelService text status dueAt sentAt externalLink schedulingType shareMode notificationStatus
  createdAt updatedAt error { message supportUrl } assets { id mimeType }`;

const POST_ACTION_RESULT = `
  __typename
  ... on PostActionSuccess { post { ${POST_FIELDS} } }
  ... on MutationError { message }`;

export type BufferAssetInput =
  | { image: { id: string; metadata?: { altText: string } } }
  | { video: { id: string; metadata?: { thumbnailOffset?: number; title?: string } } };

export type CreateBufferPostInput = {
  channelId: string;
  text: string;
  schedulingType: BufferSchedulingType;
  mode: BufferShareMode;
  dueAt?: string;
  saveToDraft?: boolean;
  assets?: BufferAssetInput[];
  metadata?: Record<string, unknown>;
  aiAssisted?: boolean;
};

type MutationPayload = { __typename: string; post?: BufferPost; message?: string };

function unwrapPostAction(payload: MutationPayload | undefined, operation: string): BufferPost {
  if (!payload) throw new BufferApiError(`Buffer returned no ${operation} result`, "UNEXPECTED");
  if (payload.__typename === "PostActionSuccess" && payload.post) return payload.post;
  const code = payload.__typename === "InvalidInputError" ? "INVALID_INPUT" : payload.__typename === "LimitReachedError" ? "LIMIT_REACHED" : payload.__typename === "NotFoundError" ? "NOT_FOUND" : payload.__typename === "UnauthorizedError" ? "UNAUTHORIZED" : "MUTATION_ERROR";
  throw new BufferApiError(payload.message || `Buffer ${operation} failed`, code, { typename: payload.__typename });
}

export class BufferAdapter {
  constructor(readonly client: BufferClient = new BufferClient()) {}

  get rateLimit(): BufferRateLimit {
    return this.client.lastRateLimit;
  }

  async getOrganizations(): Promise<{ accountId: string; organizations: BufferOrganization[] }> {
    const { data } = await this.client.graphql<{ account: { id: string; organizations: BufferOrganization[] } }>(
      `query SngOrganizations { account { id organizations { id name channelCount limits { scheduledPosts } } } }`,
    );
    return { accountId: data.account.id, organizations: data.account.organizations };
  }

  async listChannels(organizationId: string): Promise<BufferChannel[]> {
    const { data } = await this.client.graphql<{ channels: BufferChannel[] }>(
      `query SngChannels($organizationId: OrganizationId!) { channels(input: { organizationId: $organizationId }) { ${CHANNEL_FIELDS} } }`,
      { organizationId },
    );
    return data.channels;
  }

  async getChannel(channelId: string): Promise<BufferChannel> {
    const { data } = await this.client.graphql<{ channel: BufferChannel }>(
      `query SngChannel($id: ChannelId!) { channel(input: { id: $id }) { ${CHANNEL_FIELDS} } }`,
      { id: channelId },
    );
    return data.channel;
  }

  async listPosts(input: { organizationId: string; channelIds: string[]; statuses?: BufferPostStatus[]; first?: number; after?: string; withMetrics?: boolean }) {
    const { data } = await this.client.graphql<{ posts: { edges: Array<{ node: BufferPost }>; pageInfo: { hasNextPage: boolean; endCursor: string | null } } }>(
      `query SngPosts($organizationId: OrganizationId!, $channelIds: [ChannelId!], $status: [PostStatus!], $first: Int, $after: String) {
        posts(first: $first, after: $after, input: { organizationId: $organizationId, filter: { channelIds: $channelIds, status: $status } }) {
          edges { node { ${POST_FIELDS} ${input.withMetrics ? "metrics { type name value unit } metricsUpdatedAt" : ""} } }
          pageInfo { hasNextPage endCursor }
        }
      }`,
      { organizationId: input.organizationId, channelIds: input.channelIds, status: input.statuses ?? null, first: input.first ?? 20, after: input.after ?? null },
    );
    return { posts: data.posts.edges.map((edge) => edge.node), pageInfo: data.posts.pageInfo };
  }

  async getPost(postId: string, withMetrics = false): Promise<BufferPost> {
    const { data } = await this.client.graphql<{ post: BufferPost }>(
      `query SngPost($id: PostId!) { post(input: { id: $id }) { ${POST_FIELDS} ${withMetrics ? "metrics { type name value unit } metricsUpdatedAt" : ""} } }`,
      { id: postId },
    );
    return data.post;
  }

  async dailyPostingLimits(channelIds: string[], date?: string) {
    const { data } = await this.client.graphql<{ dailyPostingLimits: Array<{ channelId: string; isAtLimit: boolean; limit: number | null; scheduled: number; sent: number }> }>(
      `query SngDailyLimits($channelIds: [ChannelId!]!, $date: DateTime) { dailyPostingLimits(input: { channelIds: $channelIds, date: $date }) { channelId isAtLimit limit scheduled sent } }`,
      { channelIds, date: date ?? null },
    );
    return data.dailyPostingLimits;
  }

  async createPost(input: CreateBufferPostInput): Promise<BufferPost> {
    const { data } = await this.client.graphql<{ createPost: MutationPayload }>(
      `mutation SngCreatePost($input: CreatePostInput!) { createPost(input: $input) { ${POST_ACTION_RESULT} } }`,
      { input: { assets: [], ...input } },
    );
    return unwrapPostAction(data.createPost, "createPost");
  }

  async editPost(input: { id: string } & Partial<Omit<CreateBufferPostInput, "channelId">>): Promise<BufferPost> {
    const { data } = await this.client.graphql<{ editPost: MutationPayload }>(
      `mutation SngEditPost($input: EditPostInput!) { editPost(input: $input) { ${POST_ACTION_RESULT} } }`,
      { input },
    );
    return unwrapPostAction(data.editPost, "editPost");
  }

  async deletePost(id: string): Promise<void> {
    const { data } = await this.client.graphql<{ deletePost: { __typename: string; message?: string } }>(
      `mutation SngDeletePost($id: PostId!) { deletePost(input: { id: $id }) { __typename ... on MutationError { message } } }`,
      { id },
    );
    if (data.deletePost.message) throw new BufferApiError(data.deletePost.message, "MUTATION_ERROR", { typename: data.deletePost.__typename });
  }

  async uploadFromUrl(input: { url: string; fileName: string; organizationId: string }): Promise<BufferUploadedAsset> {
    return this.client.uploadFromUrl(input);
  }

  async getAssets(organizationId: string, ids: string[]) {
    const { data } = await this.client.graphql<{ assets: { edges: Array<{ node: { id: string; status: "ready" | "processing" | "failed"; type: string } }> } }>(
      `query SngAssets($organizationId: OrganizationId!, $ids: [AssetId!]!) { assets(input: { organizationId: $organizationId, ids: $ids }) { edges { node { id status type } } } }`,
      { organizationId, ids },
    );
    return data.assets.edges.map((edge) => edge.node);
  }
}

/** Notification-only channels (Instagram personal profiles, Facebook groups) cannot be published automatically. */
export function supportedSchedulingTypes(channel: Pick<BufferChannel, "service" | "type">): BufferSchedulingType[] {
  if (channel.service === "instagram" && channel.type === "profile") return ["notification"];
  if (channel.service === "facebook" && channel.type === "group") return ["notification"];
  if (channel.service === "instagram" || channel.service === "tiktok" || channel.service === "youtube") return ["automatic", "notification"];
  return ["automatic"];
}

export function channelPostingBlockers(channel: Pick<BufferChannel, "isDisconnected" | "isLocked" | "isQueuePaused">) {
  const blockers: string[] = [];
  if (channel.isDisconnected) blockers.push("Channel is disconnected in Buffer");
  if (channel.isLocked) blockers.push("Channel is locked in Buffer");
  if (channel.isQueuePaused) blockers.push("Channel queue is paused in Buffer");
  return blockers;
}

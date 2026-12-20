import { Prisma, type PrismaClient, type ProviderPostState } from "@prisma/client";
import { withSerializableRetry } from "../../growth/tx";
import { validatePublishedUrl, type SocialPlatform } from "../../growth/manual-publication";
import { buildProductRealitySnapshot, verifiedDestinationUrls } from "../../product-reality/snapshot";
import { composePostText, computeContentHash, draftHashInput } from "../content-hash";
import { isPublishPlatform, validateMediaForPlatform, validateMediaSet, type MediaFacts, type PublishPlatform } from "../platform-rules";
import { evaluateSafeguards } from "../safeguards";
import { channelPostingBlockers, supportedSchedulingTypes, type BufferAdapter, type BufferAssetInput, type BufferChannel, type BufferPost, type BufferSchedulingType, type BufferShareMode } from "./adapter";
import { BufferApiError } from "./client";
import { getBufferAvailability, type BufferAvailability } from "./config";
import { channelMappingErrors, channelSnapshot, pilotForSlot } from "./pilot";
import { searchUnknownBufferPost } from "./reconcile-search";
import { fingerprintMediaUrl, type ProbedMedia } from "../media-probe";

/** Provider states during which the Buffer post may exist and local content must not change. */
export const ACTIVE_PROVIDER_STATES: ProviderPostState[] = ["SUBMITTING", "SUBMISSION_UNKNOWN", "DRAFT", "SCHEDULED", "SENDING", "SENT"];

export function isProviderLocked(publication: { providerState: ProviderPostState | null } | null | undefined) {
  return Boolean(publication?.providerState && ACTIVE_PROVIDER_STATES.includes(publication.providerState));
}

export function assertNotProviderLocked(publication: { providerState: ProviderPostState | null } | null | undefined) {
  if (isProviderLocked(publication)) throw new Error(`This content is with Buffer (${publication?.providerState}). Cancel the Buffer post before changing it.`);
}

const draftInclude = {
  brandAngle: { include: { brand: true } },
  socialAccount: { include: { brand: { select: { key: true } } } },
  approvals: { orderBy: { createdAt: "desc" as const }, take: 1 },
  publication: true,
  media: { include: { mediaAsset: true }, orderBy: { position: "asc" as const } },
  generationRun: { select: { id: true } },
} satisfies Prisma.ContentDraftInclude;

type DraftForPublishing = Prisma.ContentDraftGetPayload<{ include: typeof draftInclude }>;

export function currentContentHash(draft: Pick<DraftForPublishing, "body" | "socialAccountId" | "media">) {
  return computeContentHash(draftHashInput(draft));
}

export function mediaFactsOf(asset: DraftForPublishing["media"][number]["mediaAsset"]): MediaFacts {
  return { kind: asset.kind, mimeType: asset.mimeType, byteSize: asset.byteSize, width: asset.width, height: asset.height, durationMs: asset.durationMs, altText: asset.altText };
}

// ---------------------------------------------------------------------------
// Channel mapping
// ---------------------------------------------------------------------------

export async function mapPilotChannel(db: PrismaClient, adapter: BufferAdapter, input: { socialAccountId: string; bufferChannelId: string; actorId: string }) {
  const channel = await adapter.getChannel(input.bufferChannelId);
  return withSerializableRetry(db, async (tx) => {
    const account = await tx.socialAccount.findUnique({ where: { id: input.socialAccountId }, include: { brand: { select: { key: true } } } });
    if (!account) throw new Error("Registry account not found");
    const errors = channelMappingErrors(account, channel);
    if (errors.length) throw new Error(errors.join("; "));
    const conflict = await tx.socialAccount.findFirst({ where: { publisherProvider: "BUFFER", publisherExternalId: channel.id, NOT: { id: account.id } }, select: { inventorySlotKey: true } });
    if (conflict) throw new Error(`Buffer channel is already mapped to ${conflict.inventorySlotKey ?? "another account"}`);
    const updated = await tx.socialAccount.update({
      where: { id: account.id },
      data: {
        publisherProvider: "BUFFER",
        publisherExternalId: channel.id,
        publisherOrganizationId: channel.organizationId,
        publisherVerifiedAt: new Date(),
        publisherMetadata: channelSnapshot(channel) as Prisma.InputJsonValue,
        connectionStatus: "CONNECTED",
        externalAccountId: account.externalAccountId ?? null,
      },
    });
    await tx.auditEvent.create({ data: { actorId: input.actorId, action: "buffer.channel.map", entityType: "SocialAccount", entityId: account.id, metadata: { slot: account.inventorySlotKey, bufferChannelId: channel.id, service: channel.service, channelName: channel.name } } });
    return updated;
  });
}

export async function unmapPilotChannel(db: PrismaClient, input: { socialAccountId: string; actorId: string }) {
  return withSerializableRetry(db, async (tx) => {
    const active = await tx.publication.count({ where: { socialAccountId: input.socialAccountId, provider: "BUFFER", providerState: { in: ACTIVE_PROVIDER_STATES } } });
    if (active) throw new Error("This account has Buffer posts in progress. Cancel or reconcile them first.");
    const account = await tx.socialAccount.update({ where: { id: input.socialAccountId }, data: { publisherExternalId: null, publisherOrganizationId: null, publisherVerifiedAt: null, publishingEnabled: false, connectionStatus: "NOT_CONNECTED" } });
    await tx.auditEvent.create({ data: { actorId: input.actorId, action: "buffer.channel.unmap", entityType: "SocialAccount", entityId: account.id, metadata: { slot: account.inventorySlotKey } } });
    return account;
  });
}

/** Per-account pilot switch. Requires a verified Buffer mapping on a pilot slot. */
export async function setPilotPublishingEnabled(db: PrismaClient, input: { socialAccountId: string; enabled: boolean; actorId: string }) {
  return withSerializableRetry(db, async (tx) => {
    const account = await tx.socialAccount.findUnique({ where: { id: input.socialAccountId } });
    if (!account) throw new Error("Registry account not found");
    if (input.enabled) {
      if (!pilotForSlot(account.inventorySlotKey)) throw new Error("Only the three pilot channels can be enabled");
      if (account.publisherProvider !== "BUFFER" || !account.publisherExternalId || !account.publisherVerifiedAt) throw new Error("Map and verify the Buffer channel first");
    }
    const updated = await tx.socialAccount.update({ where: { id: account.id }, data: { publishingEnabled: input.enabled } });
    await tx.auditEvent.create({ data: { actorId: input.actorId, action: input.enabled ? "buffer.channel.enable" : "buffer.channel.disable", entityType: "SocialAccount", entityId: account.id, metadata: { slot: account.inventorySlotKey } } });
    return updated;
  });
}

// ---------------------------------------------------------------------------
// Readiness (shared by the desk UI and the authorization gate)
// ---------------------------------------------------------------------------

export type ScheduleChoice = { mode: "queue" } | { mode: "now" } | { mode: "schedule"; dueAt: Date };

export type PublishReadiness = {
  platform: PublishPlatform | null;
  text: string;
  contentHash: string;
  approvalCurrent: boolean;
  blocks: string[];
  warnings: string[];
};

export async function loadDraftForPublishing(db: PrismaClient | Prisma.TransactionClient, draftId: string) {
  return db.contentDraft.findUnique({ where: { id: draftId }, include: draftInclude });
}

export async function evaluatePublishReadiness(db: PrismaClient | Prisma.TransactionClient, draft: DraftForPublishing, availability: BufferAvailability = getBufferAvailability()): Promise<PublishReadiness> {
  const blocks: string[] = [];
  const text = composePostText(draft);
  const contentHash = currentContentHash(draft);
  const latest = draft.approvals[0] ?? null;
  const approvalCurrent = latest?.decision === "APPROVED" && latest.contentHash === contentHash && ["APPROVED", "READY"].includes(draft.status);

  if (!availability.canPublish) blocks.push(availability.publishingDisabledReason ?? "Buffer publishing is disabled");
  if (!approvalCurrent) blocks.push(latest?.decision === "APPROVED" ? "Content changed after approval; it must be re-approved" : "Content needs a current approval");

  const account = draft.socialAccount;
  const brand = draft.brandAngle.brand;
  let platform: PublishPlatform | null = null;
  if (!account) blocks.push("Select a destination account");
  else {
    if (account.brandId !== brand.id) blocks.push("Destination belongs to another brand");
    if (!pilotForSlot(account.inventorySlotKey)) blocks.push("Destination is not a Buffer pilot channel");
    if (account.publisherProvider !== "BUFFER" || !account.publisherExternalId || !account.publisherVerifiedAt) blocks.push("Destination is not mapped and verified in Buffer");
    if (!account.publishingEnabled) blocks.push("Pilot publishing is not enabled for this account");
    if (isPublishPlatform(account.platform)) platform = account.platform;
    else blocks.push(`${account.platform} is not supported for Buffer publishing in this phase`);
  }

  const warnings: string[] = [];
  if (platform) {
    blocks.push(...validateMediaSet(platform, draft.media.map((item) => mediaFactsOf(item.mediaAsset))));
    if (draft.media.some((item) => item.mediaAsset.status !== "READY")) blocks.push("An attached media asset is not READY");
    if (draft.media.some((item) => !item.mediaAsset.rightsConfirmedAt)) blocks.push("Confirm publishing rights for every attached media asset");
    if (draft.media.some((item) => !item.mediaAsset.sha256)) blocks.push("An attached media asset is missing its approved fingerprint");
    const reality = await db.brandProductReality.findFirst({ where: { brandId: brand.id, status: "CURRENT" }, orderBy: { revision: "desc" } });
    const snapshot = buildProductRealitySnapshot(reality);
    const safeguards = evaluateSafeguards({
      brandKey: brand.key,
      platform,
      text,
      productReality: snapshot.verified ? { status: "CURRENT", readiness: snapshot.readiness, publicParticipationAvailable: snapshot.publicParticipationAvailable, verifiedDestinationUrls: verifiedDestinationUrls(snapshot) } : null,
    });
    blocks.push(...safeguards.blocks);
    warnings.push(...safeguards.warnings);
  }
  if (draft.publication?.status === "PUBLISHED") blocks.push("Already published");
  if (isProviderLocked(draft.publication)) blocks.push(`Already submitted to Buffer (${draft.publication?.providerState})`);
  return { platform, text, contentHash, approvalCurrent, blocks: [...new Set(blocks)], warnings };
}

// ---------------------------------------------------------------------------
// Authorize + submit
// ---------------------------------------------------------------------------

export type SubmitResult =
  | { outcome: "SUBMITTED"; publicationId: string; providerPostId: string; providerState: ProviderPostState }
  | { outcome: "FAILED"; publicationId: string; error: string; retryable: boolean }
  | { outcome: "UNKNOWN"; publicationId: string; error: string };

const MIN_SCHEDULE_LEAD_MS = 5 * 60_000;

function shareModeFor(choice: ScheduleChoice): { mode: BufferShareMode; dueAt?: string } {
  if (choice.mode === "now") return { mode: "shareNow" };
  if (choice.mode === "schedule") return { mode: "customScheduled", dueAt: choice.dueAt.toISOString() };
  return { mode: "addToQueue" };
}

export function providerStateFor(post: Pick<BufferPost, "status">): ProviderPostState {
  switch (post.status) {
    case "draft":
    case "needs_approval":
      return "DRAFT";
    case "scheduled":
      return "SCHEDULED";
    case "sending":
      return "SENDING";
    case "sent":
      return "SENT";
    default:
      return "ERROR";
  }
}

/**
 * Owner authorization for one approved post. Phase 1 claims the publication in a Serializable
 * transaction (duplicate guard); phase 2 calls Buffer; phase 3 records the outcome. A timeout or
 * network failure becomes SUBMISSION_UNKNOWN and blocks retry until reconciliation proves the
 * post does not exist in Buffer.
 */
export async function authorizeAndSubmit(db: PrismaClient, adapter: BufferAdapter, input: { draftId: string; actorId: string; schedule: ScheduleChoice; availability?: BufferAvailability; now?: Date; sleep?: (ms: number) => Promise<void>; probe?: (url: string) => Promise<ProbedMedia> }): Promise<SubmitResult> {
  const now = input.now ?? new Date();
  if (input.schedule.mode === "schedule" && input.schedule.dueAt.getTime() < now.getTime() + MIN_SCHEDULE_LEAD_MS) throw new Error("Scheduled time must be at least 5 minutes in the future");

  const claim = await withSerializableRetry(db, async (tx) => {
    await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "ContentDraft" WHERE "id" = ${input.draftId} FOR UPDATE`);
    await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "Publication" WHERE "draftId" = ${input.draftId} FOR UPDATE`);
    const draft = await loadDraftForPublishing(tx, input.draftId);
    if (!draft) throw new Error("Content not found");
    const readiness = await evaluatePublishReadiness(tx, draft, input.availability);
    if (readiness.blocks.length) throw new Error(readiness.blocks.join("; "));
    const account = draft.socialAccount!;
    const submissionKey = `${draft.id}:${readiness.contentHash}`;
    const duplicate = await tx.publication.findFirst({ where: { submissionKey, NOT: { draftId: draft.id } }, select: { id: true } });
    if (duplicate) throw new Error("This exact content is already submitted");
    const approval = draft.approvals[0]!;
    const data = {
      socialAccountId: account.id,
      status: "READY" as const,
      method: "API" as const,
      provider: "BUFFER" as const,
      providerChannelId: account.publisherExternalId,
      providerState: "SUBMITTING" as const,
      providerPostId: null,
      providerStatusRaw: null,
      submissionKey,
      contentHash: readiness.contentHash,
      authorizedById: input.actorId,
      authorizedAt: now,
      authorizedApprovalId: approval.id,
      submittedAt: now,
      scheduledFor: input.schedule.mode === "schedule" ? input.schedule.dueAt : null,
      failureReason: null,
      lastProviderError: null,
    };
    const publication = draft.publication
      ? await tx.publication.update({ where: { id: draft.publication.id }, data: { ...data, attemptCount: { increment: 1 } } })
      : await tx.publication.create({ data: { ...data, draftId: draft.id, attemptCount: 1 } });
    if (draft.status === "APPROVED") await tx.contentDraft.update({ where: { id: draft.id }, data: { status: "READY" } });
    await tx.auditEvent.create({ data: { actorId: input.actorId, action: "buffer.publication.authorize", entityType: "Publication", entityId: publication.id, metadata: { draftId: draft.id, approvalId: approval.id, contentHash: readiness.contentHash, slot: account.inventorySlotKey, schedule: input.schedule.mode, dueAt: input.schedule.mode === "schedule" ? input.schedule.dueAt.toISOString() : null, attempt: publication.attemptCount } } });
    return { publication, draft, platform: readiness.platform!, text: readiness.text, channelId: account.publisherExternalId!, organizationId: account.publisherOrganizationId! };
  });

  let createAttempted = false;
  try {
    const channel = await adapter.getChannel(claim.channelId);
    const channelBlockers = channelPostingBlockers(channel);
    if (channelBlockers.length) throw new BufferApiError(channelBlockers.join("; "), "INVALID_INPUT");
    const assets = await uploadDraftMedia(db, adapter, { media: claim.draft.media, organizationId: claim.organizationId, platform: claim.platform, sleep: input.sleep, probe: input.probe ?? fingerprintMediaUrl });
    const schedulingType = pickSchedulingType(channel);
    createAttempted = true;
    const post = await adapter.createPost({
      channelId: claim.channelId,
      text: claim.text,
      schedulingType,
      ...shareModeFor(input.schedule),
      assets,
      metadata: serviceMetadata(claim.platform, claim.draft),
      aiAssisted: Boolean(claim.draft.generationRun),
    });
    const providerState = providerStateFor(post);
    await db.$transaction([
      db.publication.update({ where: { id: claim.publication.id }, data: { providerPostId: post.id, providerState, providerStatusRaw: post.status, providerSchedulingType: post.schedulingType ?? schedulingType, scheduledFor: post.dueAt ? new Date(post.dueAt) : claim.publication.scheduledFor, status: "PLANNED", lastSyncedAt: new Date() } }),
      db.auditEvent.create({ data: { actorId: input.actorId, action: "buffer.publication.submitted", entityType: "Publication", entityId: claim.publication.id, metadata: { providerPostId: post.id, status: post.status, schedulingType: post.schedulingType ?? schedulingType } } }),
    ]);
    return { outcome: "SUBMITTED", publicationId: claim.publication.id, providerPostId: post.id, providerState };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Buffer submission failed";
    // Before createPost, a failure cannot have published. After createPost starts, only a typed Buffer rejection is safe to retry.
    const unknown = createAttempted && (error instanceof BufferApiError ? error.outcomeUnknown : true);
    await db.$transaction([
      db.publication.update({
        where: { id: claim.publication.id },
        data: unknown
          ? { providerState: "SUBMISSION_UNKNOWN", lastProviderError: message }
          : { providerState: "ERROR", status: "FAILED", failureReason: message, lastProviderError: message, submissionKey: null },
      }),
      db.auditEvent.create({ data: { actorId: input.actorId, action: unknown ? "buffer.publication.unknown" : "buffer.publication.failed", entityType: "Publication", entityId: claim.publication.id, metadata: { error: message, code: error instanceof BufferApiError ? error.code : "UNKNOWN" } } }),
    ]);
    return unknown ? { outcome: "UNKNOWN", publicationId: claim.publication.id, error: message } : { outcome: "FAILED", publicationId: claim.publication.id, error: message, retryable: true };
  }
}

function pickSchedulingType(channel: BufferChannel): BufferSchedulingType {
  const supported = supportedSchedulingTypes(channel);
  if (channel.metadata?.defaultToReminders && supported.includes("notification")) return "notification";
  return supported.includes("automatic") ? "automatic" : "notification";
}

function serviceMetadata(platform: PublishPlatform, draft: DraftForPublishing): Record<string, unknown> | undefined {
  const ai = Boolean(draft.generationRun);
  const hasVideo = draft.media.some((item) => item.mediaAsset.kind === "VIDEO");
  if (platform === "INSTAGRAM") return { instagram: { type: hasVideo ? "reel" : "post", shouldShareToFeed: true } };
  if (platform === "TIKTOK") return { tiktok: { isAiGenerated: ai } };
  if (platform === "X") return ai ? { twitter: { isAiGenerated: true } } : undefined;
  return undefined;
}

const ASSET_REUSE_MS = 6 * 24 * 60 * 60_000;

async function assertApprovedMediaFingerprint(asset: DraftForPublishing["media"][number]["mediaAsset"], probe: (url: string) => Promise<ProbedMedia>) {
  if (!asset.sha256) throw new BufferApiError(`${asset.fileName} is missing its approved fingerprint`, "MEDIA_REJECTED");
  let current: ProbedMedia;
  try {
    current = await probe(asset.sourceUrl);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Media URL could not be re-checked";
    throw new BufferApiError(`${asset.fileName}: ${message}`, "MEDIA_REJECTED");
  }
  if (current.sha256 !== asset.sha256) throw new BufferApiError(`${asset.fileName} no longer matches the approved file fingerprint`, "MEDIA_REJECTED");
  if (current.mimeType !== asset.mimeType) throw new BufferApiError(`${asset.fileName} media type changed since approval`, "MEDIA_REJECTED");
  if (asset.byteSize != null && current.byteSize != null && current.byteSize !== asset.byteSize) throw new BufferApiError(`${asset.fileName} size changed since approval`, "MEDIA_REJECTED");
  if (asset.width != null && current.width != null && current.width !== asset.width) throw new BufferApiError(`${asset.fileName} dimensions changed since approval`, "MEDIA_REJECTED");
  if (asset.height != null && current.height != null && current.height !== asset.height) throw new BufferApiError(`${asset.fileName} dimensions changed since approval`, "MEDIA_REJECTED");
}

async function assertBufferCopyMatches(asset: DraftForPublishing["media"][number]["mediaAsset"], uploaded: { mimeType?: string; size?: number; source?: string; image?: { width: number; height: number }; video?: { width: number; height: number; durationMs: number } }, probe: (url: string) => Promise<ProbedMedia>) {
  if (uploaded.size == null) throw new BufferApiError(`Buffer did not report a size for ${asset.fileName}`, "MEDIA_REJECTED");
  if (asset.byteSize != null && uploaded.size !== asset.byteSize) throw new BufferApiError(`Buffer stored a different size for ${asset.fileName}`, "MEDIA_REJECTED");
  if (uploaded.mimeType && uploaded.mimeType !== asset.mimeType) throw new BufferApiError(`Buffer stored a different media type for ${asset.fileName}`, "MEDIA_REJECTED");
  const width = uploaded.video?.width ?? uploaded.image?.width;
  const height = uploaded.video?.height ?? uploaded.image?.height;
  if (asset.width != null && width != null && width !== asset.width) throw new BufferApiError(`Buffer stored different dimensions for ${asset.fileName}`, "MEDIA_REJECTED");
  if (asset.height != null && height != null && height !== asset.height) throw new BufferApiError(`Buffer stored different dimensions for ${asset.fileName}`, "MEDIA_REJECTED");
  // Buffer fetches the URL itself. Re-check the source after upload, and fingerprint Buffer's stored copy when it returns one.
  await assertApprovedMediaFingerprint(asset, probe);
  if (uploaded.source) {
    let stored: ProbedMedia;
    try {
      stored = await probe(uploaded.source);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Buffer copy could not be fingerprinted";
      throw new BufferApiError(`${asset.fileName}: ${message}`, "MEDIA_REJECTED");
    }
    if (stored.sha256 !== asset.sha256) throw new BufferApiError(`Buffer stored a different file than the approved ${asset.fileName}`, "MEDIA_REJECTED");
  }
}

async function uploadDraftMedia(db: PrismaClient, adapter: BufferAdapter, input: { media: DraftForPublishing["media"]; organizationId: string; platform: PublishPlatform; sleep?: (ms: number) => Promise<void>; probe: (url: string) => Promise<ProbedMedia> }): Promise<BufferAssetInput[]> {
  const sleep = input.sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
  const result: BufferAssetInput[] = [];
  for (const { mediaAsset: asset } of input.media) {
    await assertApprovedMediaFingerprint(asset, input.probe);
    let bufferId = asset.bufferAssetId && asset.bufferOrganizationId === input.organizationId && asset.bufferUploadedAt && Date.now() - asset.bufferUploadedAt.getTime() < ASSET_REUSE_MS ? asset.bufferAssetId : null;
    if (!bufferId) {
      // Re-check immediately before Buffer fetches the URL, then fingerprint the copy Buffer stored.
      await assertApprovedMediaFingerprint(asset, input.probe);
      const uploaded = await adapter.uploadFromUrl({ url: asset.sourceUrl, fileName: asset.fileName, organizationId: input.organizationId });
      if (uploaded.status === "failed") throw new BufferApiError(`Buffer could not process ${asset.fileName}`, "MEDIA_REJECTED");
      const reported: MediaFacts = {
        kind: asset.kind,
        mimeType: uploaded.mimeType ?? asset.mimeType,
        byteSize: uploaded.size ?? asset.byteSize,
        width: uploaded.video?.width ?? uploaded.image?.width ?? asset.width,
        height: uploaded.video?.height ?? uploaded.image?.height ?? asset.height,
        durationMs: uploaded.video?.durationMs ?? asset.durationMs,
        altText: asset.altText,
      };
      const errors = validateMediaForPlatform(input.platform, reported);
      if (errors.length) throw new BufferApiError(`${asset.fileName}: ${errors.join("; ")}`, "MEDIA_REJECTED");
      if (uploaded.status === "processing") await waitForAsset(adapter, input.organizationId, uploaded.id, sleep);
      await assertBufferCopyMatches(asset, uploaded, input.probe);
      bufferId = uploaded.id;
      await db.mediaAsset.update({ where: { id: asset.id }, data: { bufferAssetId: uploaded.id, bufferOrganizationId: input.organizationId, bufferUploadedAt: new Date() } });
    }
    result.push(asset.kind === "VIDEO" ? { video: { id: bufferId, metadata: asset.title ? { title: asset.title } : undefined } } : { image: { id: bufferId, metadata: { altText: asset.altText?.trim() || asset.fileName } } });
  }
  return result;
}

async function waitForAsset(adapter: BufferAdapter, organizationId: string, assetId: string, sleep: (ms: number) => Promise<void>) {
  let delay = 5_000;
  let waited = 0;
  while (waited < 60_000) {
    await sleep(delay);
    waited += delay;
    const [asset] = await adapter.getAssets(organizationId, [assetId]);
    if (asset?.status === "ready") return;
    if (asset?.status === "failed") throw new BufferApiError("Buffer failed to process an uploaded asset", "MEDIA_REJECTED");
    delay = Math.min(delay * 2, 20_000);
  }
  throw new BufferApiError("Buffer is still processing the media; retry submission in a few minutes", "ASSET_NOT_READY");
}

// ---------------------------------------------------------------------------
// Reconciliation, metrics, cancel
// ---------------------------------------------------------------------------

export type ReconcileOutcome = "PUBLISHED" | "SCHEDULED" | "UPDATED" | "FAILED" | "DELETED" | "ADOPTED" | "STILL_UNKNOWN" | "RELEASED" | "NOOP";

const UNKNOWN_RELEASE_AFTER_MS = 15 * 60_000;

export async function reconcilePublication(db: PrismaClient, adapter: BufferAdapter, input: { publicationId: string; actorId: string | null; now?: Date }): Promise<ReconcileOutcome> {
  const now = input.now ?? new Date();
  const publication = await db.publication.findUnique({ where: { id: input.publicationId }, include: { socialAccount: true, draft: { select: { id: true, body: true } } } });
  if (!publication || publication.provider !== "BUFFER") throw new Error("Buffer publication not found");
  if (publication.status === "PUBLISHED" && publication.providerState === "SENT") return "NOOP";

  let providerPostId = publication.providerPostId;
  let adopted = false;
  if (!providerPostId) {
    if (publication.providerState !== "SUBMISSION_UNKNOWN" && publication.providerState !== "SUBMITTING") return "NOOP";
    const organizationId = publication.socialAccount.publisherOrganizationId;
    if (!organizationId || !publication.providerChannelId) throw new Error("Publication is missing its Buffer channel");
    const since = (publication.submittedAt ?? publication.updatedAt).getTime() - 5 * 60_000;
    const expected = composePostText(publication.draft);
    const search = await searchUnknownBufferPost(
      ({ first, after }) => adapter.listPosts({ organizationId, channelIds: [publication.providerChannelId!], first, after }),
      { channelId: publication.providerChannelId, text: expected, sinceMs: since },
    );
    if (search.kind !== "match") {
      // Absence is safe to retry only after every page was read and the wait elapsed. Anything else stays blocked.
      const age = now.getTime() - (publication.submittedAt ?? publication.updatedAt).getTime();
      if (search.kind !== "absent" || age < UNKNOWN_RELEASE_AFTER_MS) {
        await db.publication.update({ where: { id: publication.id }, data: { lastSyncedAt: now, lastProviderError: search.kind === "absent" ? publication.lastProviderError : `Submission still unresolved (${search.kind})` } });
        return "STILL_UNKNOWN";
      }
      await db.$transaction([
        db.publication.update({ where: { id: publication.id }, data: { providerState: "ERROR", status: "FAILED", failureReason: "Buffer listing completed with no matching post after the submission timed out; safe to retry", submissionKey: null, lastSyncedAt: now } }),
        db.auditEvent.create({ data: { actorId: input.actorId, action: "buffer.publication.release_unknown", entityType: "Publication", entityId: publication.id, metadata: { checkedPosts: search.scanned, pages: search.pages } } }),
      ]);
      return "RELEASED";
    }
    providerPostId = search.post.id;
    adopted = true;
  }

  let post: BufferPost;
  try {
    post = await adapter.getPost(providerPostId);
  } catch (error) {
    if (error instanceof BufferApiError && error.code === "NOT_FOUND") {
      await db.$transaction([
        db.publication.update({ where: { id: publication.id }, data: { providerState: "DELETED", status: publication.status === "PUBLISHED" ? "PUBLISHED" : "CANCELLED", submissionKey: null, lastSyncedAt: now } }),
        db.auditEvent.create({ data: { actorId: input.actorId, action: "buffer.publication.missing", entityType: "Publication", entityId: publication.id, metadata: { providerPostId } } }),
      ]);
      return "DELETED";
    }
    throw error;
  }

  const providerState = providerStateFor(post);
  const notificationPending = post.schedulingType === "notification" && post.notificationStatus !== "markedAsPublished";
  const published = providerState === "SENT" && !notificationPending;
  const platform = publication.socialAccount.platform as SocialPlatform;
  let platformUrl: string | null = null;
  if (post.externalLink) {
    try {
      platformUrl = validatePublishedUrl(platform, post.externalLink);
    } catch {
      platformUrl = null;
    }
  }

  await withSerializableRetry(db, async (tx) => {
    await tx.publication.update({
      where: { id: publication.id },
      data: {
        providerPostId,
        providerState,
        providerStatusRaw: post.status + (post.notificationStatus ? `/${post.notificationStatus}` : ""),
        providerSchedulingType: post.schedulingType,
        lastSyncedAt: now,
        scheduledFor: post.dueAt ? new Date(post.dueAt) : publication.scheduledFor,
        ...(providerState === "ERROR" ? { status: "FAILED", failureReason: post.error?.message ?? "Buffer reported an error", lastProviderError: post.error?.message ?? null, submissionKey: null } : {}),
        ...(published ? { status: "PUBLISHED", publishedAt: post.sentAt ? new Date(post.sentAt) : now, platformUrl: platformUrl ?? publication.platformUrl, platformPostId: publication.platformPostId, method: "API" } : {}),
      },
    });
    if (published) await tx.contentDraft.update({ where: { id: publication.draftId }, data: { status: "PUBLISHED" } });
    await tx.auditEvent.create({ data: { actorId: input.actorId, action: "buffer.publication.reconcile", entityType: "Publication", entityId: publication.id, metadata: { providerPostId, status: post.status, notificationStatus: post.notificationStatus, adopted, published, platformUrl } } });
  });
  if (adopted) return "ADOPTED";
  if (published) return "PUBLISHED";
  if (providerState === "ERROR") return "FAILED";
  if (providerState === "SCHEDULED") return "SCHEDULED";
  return "UPDATED";
}

export async function syncPublicationMetrics(db: PrismaClient, adapter: BufferAdapter, input: { publicationId: string; actorId: string | null }) {
  const publication = await db.publication.findUnique({ where: { id: input.publicationId } });
  if (!publication?.providerPostId || publication.provider !== "BUFFER") throw new Error("Publication has no Buffer post");
  if (publication.status !== "PUBLISHED") throw new Error("Metrics are only available after publication");
  const post = await adapter.getPost(publication.providerPostId, true);
  const metrics = (post.metrics ?? []).map((metric) => ({ type: metric.type, name: metric.name, value: metric.value, unit: metric.unit }));
  await db.$transaction([
    db.publication.update({ where: { id: publication.id }, data: { metrics: metrics as Prisma.InputJsonValue, metricsUpdatedAt: post.metricsUpdatedAt ? new Date(post.metricsUpdatedAt) : new Date(), lastSyncedAt: new Date() } }),
    db.auditEvent.create({ data: { actorId: input.actorId, action: "buffer.publication.metrics", entityType: "Publication", entityId: publication.id, metadata: { count: metrics.length } } }),
  ]);
  return metrics;
}

/** Deletes a not-yet-sent Buffer post and returns the content to APPROVED so it can be edited or re-authorized. */
export async function cancelSubmission(db: PrismaClient, adapter: BufferAdapter, input: { publicationId: string; actorId: string }) {
  const publication = await db.publication.findUnique({ where: { id: input.publicationId } });
  if (!publication || publication.provider !== "BUFFER") throw new Error("Buffer publication not found");
  if (publication.providerState === "SENDING" || publication.providerState === "SENT" || publication.status === "PUBLISHED") throw new Error("Buffer is already sending or has sent this post; it cannot be cancelled here");
  if (publication.providerState === "SUBMITTING" || publication.providerState === "SUBMISSION_UNKNOWN") throw new Error("Reconcile the submission first so the Buffer post can be located");
  if (publication.providerPostId && publication.providerState !== "DELETED") {
    try {
      await adapter.deletePost(publication.providerPostId);
    } catch (error) {
      if (!(error instanceof BufferApiError && error.code === "NOT_FOUND")) throw error;
    }
  }
  await withSerializableRetry(db, async (tx) => {
    await tx.publication.update({ where: { id: publication.id }, data: { providerState: "DELETED", status: "CANCELLED", submissionKey: null, lastSyncedAt: new Date() } });
    const draft = await tx.contentDraft.findUnique({ where: { id: publication.draftId }, select: { status: true } });
    if (draft?.status === "READY") await tx.contentDraft.update({ where: { id: publication.draftId }, data: { status: "APPROVED" } });
    await tx.auditEvent.create({ data: { actorId: input.actorId, action: "buffer.publication.cancel", entityType: "Publication", entityId: publication.id, metadata: { providerPostId: publication.providerPostId } } });
  });
}

/**
 * Social Desk Buffer pilot validation on local / isolated rehearsal databases with a mocked Buffer API.
 * Refuses Production. Never calls Buffer or OpenAI. Creates "social-desk-validation" fixtures, snapshots
 * any pre-existing pilot registry row it touches, and restores/removes everything afterwards.
 *
 *   SOCIAL_DESK_ENV_FILE=.env.phase1a.local npx tsx scripts/validate-social-desk-buffer.ts
 */
import { resolve } from "node:path";
import { config as loadDotenv } from "dotenv";
import { PrismaClient, type SocialAccount } from "@prisma/client";
import { prepareManualHandoffTx } from "../lib/growth/publication-store";
import { BufferAdapter, type BufferChannel, type BufferPost } from "../lib/publishing/buffer/adapter";
import { BufferClient } from "../lib/publishing/buffer/client";
import { getBufferAvailability } from "../lib/publishing/buffer/config";
import { authorizeAndSubmit, cancelSubmission, currentContentHash, evaluatePublishReadiness, loadDraftForPublishing, mapPilotChannel, reconcilePublication, setPilotPublishingEnabled, syncPublicationMetrics, unmapPilotChannel } from "../lib/publishing/buffer/store";
import { attachMediaToDraft, detachMediaFromDraft, registerMediaFromUrl } from "../lib/publishing/media-store";
import { createHash } from "node:crypto";
import type { ProbedMedia } from "../lib/publishing/media-probe";

const PRODUCTION_HOST_FRAGMENT = "ep-snowy-star-awqzs6ol";
const PREFIX = "social-desk-validation";
const SLOT = "exactstat:X";

type CreateMode = "ok" | "invalid" | "timeout-after-create" | "timeout-before-create";

/** Minimal in-memory Buffer GraphQL + uploads server, routed by operation name. */
class FakeBuffer {
  channels = new Map<string, BufferChannel>();
  posts = new Map<string, BufferPost & { metrics?: Array<{ type: string; name: string; value: number; unit: string }> }>();
  nextCreate: CreateMode = "ok";
  listMode: "ok" | "truncated" | "fail" = "ok";
  calls: string[] = [];
  private seq = 0;

  constructor() {
    const base = { organizationId: "org_val", displayName: null, descriptor: "Profile", externalLink: null, timezone: "America/Chicago", isDisconnected: false, isLocked: false, isQueuePaused: false, hasActiveMemberDevice: false, metadata: null };
    this.channels.set("ch_x", { ...base, id: "ch_x", name: "exactstat", service: "twitter", type: "profile" });
    this.channels.set("ch_ig", { ...base, id: "ch_ig", name: "teamm8tes", service: "instagram", type: "business" });
  }

  fetch = async (url: string, init: RequestInit): Promise<Response> => {
    if (url.endsWith("/uploads/url")) {
      this.calls.push("upload");
      const body = JSON.parse(String(init.body)) as { url: string };
      return Response.json({ id: `asset_${++this.seq}`, status: "ready", mimeType: "image/png", size: 250_000, source: body.url, image: { width: 1200, height: 1200 } });
    }
    const { query, variables } = JSON.parse(String(init.body)) as { query: string; variables: Record<string, unknown> };
    const op = query.match(/(?:query|mutation)\s+(\w+)/)?.[1] ?? "unknown";
    this.calls.push(op);
    const data = (body: unknown) => Response.json({ data: body });
    switch (op) {
      case "SngChannel": {
        const channel = this.channels.get(String(variables.id));
        return channel ? data({ channel }) : Response.json({ data: null, errors: [{ message: "Channel not found", extensions: { code: "NOT_FOUND" } }] });
      }
      case "SngCreatePost": {
        const input = variables.input as { channelId: string; text: string; mode: string; dueAt?: string; schedulingType: string };
        if (this.nextCreate === "invalid") return data({ createPost: { __typename: "InvalidInputError", message: "Mocked invalid input" } });
        if (this.nextCreate === "timeout-before-create") throw Object.assign(new Error("timeout"), { name: "TimeoutError" });
        const now = new Date().toISOString();
        const post = { id: `post_${++this.seq}`, channelId: input.channelId, channelService: "twitter" as const, text: input.text, status: (input.mode === "shareNow" ? "sending" : "scheduled") as BufferPost["status"], dueAt: input.dueAt ?? now, sentAt: null, externalLink: null, schedulingType: input.schedulingType as "automatic", shareMode: input.mode as "customScheduled", notificationStatus: null, error: null, createdAt: now, updatedAt: now, assets: [] };
        this.posts.set(post.id, post);
        if (this.nextCreate === "timeout-after-create") throw Object.assign(new Error("timeout"), { name: "TimeoutError" });
        return data({ createPost: { __typename: "PostActionSuccess", post } });
      }
      case "SngPost": {
        const post = this.posts.get(String(variables.id));
        return post ? data({ post }) : Response.json({ data: null, errors: [{ message: "Post not found", extensions: { code: "NOT_FOUND" } }] });
      }
      case "SngPosts": {
        if (this.listMode === "fail") return Response.json({ errors: [{ message: "listing unavailable", extensions: { code: "UNEXPECTED" } }] });
        const ids = (variables.channelIds as string[]) ?? [];
        const all = [...this.posts.values()].filter((post) => ids.includes(post.channelId));
        const first = Number(variables.first ?? 25);
        const after = variables.after ? Number(variables.after) : 0;
        const slice = all.slice(after, after + first);
        const next = after + slice.length;
        const hasNextPage = this.listMode === "truncated" ? true : next < all.length;
        return data({ posts: { edges: slice.map((node) => ({ node })), pageInfo: { hasNextPage, endCursor: this.listMode === "truncated" ? null : hasNextPage ? String(next) : null } } });
      }
      case "SngDeletePost":
        this.posts.delete(String(variables.id));
        return data({ deletePost: { __typename: "DeletePostSuccess" } });
      case "SngAssets":
        return data({ assets: { edges: ((variables.ids as string[]) ?? []).map((id) => ({ node: { id, status: "ready", type: "image" } })) } });
      default:
        return Response.json({ errors: [{ message: `Unhandled ${op}`, extensions: { code: "UNEXPECTED" } }] });
    }
  };

  createCount() {
    return this.calls.filter((call) => call === "SngCreatePost").length;
  }
}

const enabled = getBufferAvailability({ BUFFER_API_KEY: "validation-key", BUFFER_INTEGRATION_ENABLED: "true", BUFFER_PUBLISHING_ENABLED: "true" });
const publishingOff = getBufferAvailability({ BUFFER_API_KEY: "validation-key", BUFFER_INTEGRATION_ENABLED: "true" });

function fingerprintFor(url: string) {
  return createHash("sha256").update(url).digest("hex");
}

function fakeProbe(overrides: Partial<ProbedMedia> = {}) {
  return async (url: string): Promise<ProbedMedia> => ({ url, fileName: "card.png", kind: "IMAGE", mimeType: "image/png", byteSize: 250_000, width: 1200, height: 1200, durationMs: null, sha256: fingerprintFor(url), ...overrides });
}

async function main() {
  loadDotenv({ path: resolve(process.cwd(), process.env.SOCIAL_DESK_ENV_FILE || ".env.phase1a.local"), override: true });
  const raw = process.env.DATABASE_URL;
  if (!raw) throw new Error("DATABASE_URL missing");
  const host = new URL(raw).hostname;
  if (host.includes(PRODUCTION_HOST_FRAGMENT)) throw new Error("REFUSE Production host");
  console.log(`Target: ${host.split(".")[0]}`);
  const prisma = new PrismaClient();
  const failures: string[] = [];
  const pass = (name: string, ok: boolean, detail?: string) => {
    if (ok) console.log(`PASS ${name}${detail ? ` — ${detail}` : ""}`);
    else { failures.push(name); console.error(`FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
  };
  const rejects = async (name: string, work: () => Promise<unknown>, pattern: RegExp) => {
    try {
      await work();
      pass(name, false, "did not throw");
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      pass(name, pattern.test(message), message.slice(0, 160));
    }
  };

  const fake = new FakeBuffer();
  const adapter = new BufferAdapter(new BufferClient({ apiKey: "validation-key", fetch: fake.fetch }));
  const created = { users: [] as string[], opportunities: [] as string[], media: [] as string[], accounts: [] as string[] };
  let snapshot: SocialAccount | null = null;
  const before = { generationRuns: await prisma.generationRun.count(), approvalsOutside: 0 };

  try {
    const brand = await prisma.brand.findUniqueOrThrow({ where: { key: "exactstat" } });
    const owner = await prisma.user.create({ data: { email: `${PREFIX}-owner@example.invalid`, name: "Social Desk Validation Owner", role: "OWNER" } });
    created.users.push(owner.id);
    let account = await prisma.socialAccount.findUnique({ where: { inventorySlotKey: SLOT } });
    if (account) snapshot = account;
    else {
      account = await prisma.socialAccount.create({ data: { brandId: brand.id, platform: "X", inventorySlotKey: SLOT, handle: "@exactstat", lifecycleStatus: "KNOWN" } });
      created.accounts.push(account.id);
    }
    if (snapshot?.handle && snapshot.handle.replace(/^@/, "").toLowerCase() !== "exactstat") fake.channels.get("ch_x")!.name = snapshot.handle.replace(/^@/, "");

    const opportunity = await prisma.opportunity.create({ data: { title: `${PREFIX} opportunity`, summary: "Validation fixture" } });
    created.opportunities.push(opportunity.id);
    const angle = await prisma.brandAngle.create({ data: { opportunityId: opportunity.id, brandId: brand.id, objective: "Validation", hook: "Validation", rationale: "Validation" } });
    const newDraft = (body: string) => prisma.contentDraft.create({ data: { brandAngleId: angle.id, socialAccountId: account!.id, objective: "Validation", hook: `${PREFIX}`, rationale: "Validation", body, status: "DRAFT" } });
    const approve = async (draftId: string) => {
      const draft = await loadDraftForPublishing(prisma, draftId);
      await prisma.$transaction([
        prisma.contentDraft.update({ where: { id: draftId }, data: { status: "APPROVED" } }),
        prisma.approval.create({ data: { draftId, reviewerId: owner.id, decision: "APPROVED", contentHash: currentContentHash(draft!) } }),
      ]);
    };
    const schedule = { mode: "schedule" as const, dueAt: new Date(Date.now() + 2 * 60 * 60_000) };
    const submit = (draftId: string, availability = enabled, probe = fakeProbe()) => authorizeAndSubmit(prisma, adapter, { draftId, actorId: owner.id, schedule, availability, sleep: async () => undefined, probe });

    // 1. Channel mapping
    await rejects("enable requires mapping", () => setPilotPublishingEnabled(prisma, { socialAccountId: account.id, enabled: true, actorId: owner.id }), /Map and verify/);
    await rejects("mapping rejects wrong service", () => mapPilotChannel(prisma, adapter, { socialAccountId: account.id, bufferChannelId: "ch_ig", actorId: owner.id }), /expected twitter/);
    await mapPilotChannel(prisma, adapter, { socialAccountId: account.id, bufferChannelId: "ch_x", actorId: owner.id });
    const mapped = await prisma.socialAccount.findUniqueOrThrow({ where: { id: account.id } });
    pass("pilot channel mapped and verified", mapped.publisherProvider === "BUFFER" && mapped.publisherExternalId === "ch_x" && Boolean(mapped.publisherVerifiedAt) && mapped.publisherOrganizationId === "org_val");
    pass("mapping does not enable publishing", mapped.publishingEnabled === false);
    const otherPilots = await prisma.socialAccount.count({ where: { publishingEnabled: true, NOT: { id: account.id } } });

    // 2. Disabled-state and approval enforcement
    const d1 = await newDraft("What's your exact number for tonight's total? Demo $ simulation.");
    let readiness = await evaluatePublishReadiness(prisma, (await loadDraftForPublishing(prisma, d1.id))!, enabled);
    pass("unapproved content is blocked", readiness.blocks.some((block) => /current approval/.test(block)));
    pass("publishing-disabled account is blocked", readiness.blocks.some((block) => /not enabled/.test(block)));
    await setPilotPublishingEnabled(prisma, { socialAccountId: account.id, enabled: true, actorId: owner.id });
    await approve(d1.id);
    readiness = await evaluatePublishReadiness(prisma, (await loadDraftForPublishing(prisma, d1.id))!, publishingOff);
    pass("BUFFER_PUBLISHING_ENABLED off blocks", readiness.blocks.some((block) => /BUFFER_PUBLISHING_ENABLED/.test(block)), readiness.blocks.join("; "));
    await rejects("authorize refused while publishing flag off", () => submit(d1.id, publishingOff), /BUFFER_PUBLISHING_ENABLED/);
    pass("no Buffer post call while disabled", fake.createCount() === 0);

    await prisma.contentDraft.update({ where: { id: d1.id }, data: { body: "Edited after approval. Demo $ simulation." } });
    readiness = await evaluatePublishReadiness(prisma, (await loadDraftForPublishing(prisma, d1.id))!, enabled);
    pass("edit after approval invalidates approval", readiness.blocks.some((block) => /changed after approval/.test(block)) && !readiness.approvalCurrent);
    await prisma.contentDraft.update({ where: { id: d1.id }, data: { body: "What's your exact number for tonight's total? Demo $ simulation." } });

    // 3. Media validation + invalidation
    const wide = await registerMediaFromUrl(prisma, { url: "https://cdn.example.com/wide.png", brandId: brand.id, altText: "Wide card", title: null, rightsConfirmed: true, actorId: owner.id }, fakeProbe({ width: 4000, height: 1000 }));
    const noAlt = await registerMediaFromUrl(prisma, { url: "https://cdn.example.com/noalt.png", brandId: brand.id, altText: null, title: null, rightsConfirmed: true, actorId: owner.id }, fakeProbe());
    const good = await registerMediaFromUrl(prisma, { url: "https://cdn.example.com/card.png", brandId: brand.id, altText: "ExactStat Demo $ market card", title: null, rightsConfirmed: true, actorId: owner.id }, fakeProbe());
    created.media.push(wide.id, noAlt.id, good.id);
    await rejects("media rights confirmation required", () => registerMediaFromUrl(prisma, { url: "https://cdn.example.com/x.png", brandId: brand.id, altText: "x", title: null, rightsConfirmed: false, actorId: owner.id }, fakeProbe()), /right to publish/);
    await rejects("media aspect ratio rejected for X", () => attachMediaToDraft(prisma, { draftId: d1.id, mediaAssetId: wide.id, actorId: owner.id }), /aspect ratio/);
    await rejects("media without alt text rejected for X", () => attachMediaToDraft(prisma, { draftId: d1.id, mediaAssetId: noAlt.id, actorId: owner.id }), /alt text/);
    await attachMediaToDraft(prisma, { draftId: d1.id, mediaAssetId: good.id, actorId: owner.id });
    const afterAttach = await prisma.contentDraft.findUniqueOrThrow({ where: { id: d1.id } });
    pass("attaching media to approved content returns it to review", afterAttach.status === "NEEDS_REVIEW");
    await approve(d1.id);

    // 4. Safeguards
    const unsafe = await newDraft("Deposit now and cash out real money on tonight's game!");
    await approve(unsafe.id);
    readiness = await evaluatePublishReadiness(prisma, (await loadDraftForPublishing(prisma, unsafe.id))!, enabled);
    pass("ExactStat real-money language hard-blocked", readiness.blocks.some((block) => /real-money/.test(block)));

    // 5. Successful submission
    const result = await submit(d1.id);
    const pub1 = await prisma.publication.findUniqueOrThrow({ where: { draftId: d1.id } });
    pass("authorized post submitted to Buffer", result.outcome === "SUBMITTED" && pub1.providerState === "SCHEDULED" && pub1.status === "PLANNED" && Boolean(pub1.providerPostId), `${result.outcome}/${pub1.providerState}`);
    pass("authorization recorded", pub1.authorizedById === owner.id && Boolean(pub1.authorizedApprovalId) && Boolean(pub1.contentHash) && pub1.attemptCount === 1);
    pass("media uploaded once and attached", fake.calls.filter((call) => call === "upload").length === 1 && Boolean((await prisma.mediaAsset.findUniqueOrThrow({ where: { id: good.id } })).bufferAssetId));
    const mutated = await newDraft("Fingerprint check. Demo $ simulation.");
    const fingerprinted = await registerMediaFromUrl(prisma, { url: "https://cdn.example.com/stable.png", brandId: brand.id, altText: "Stable card", title: null, rightsConfirmed: true, actorId: owner.id }, fakeProbe());
    created.media.push(fingerprinted.id);
    await attachMediaToDraft(prisma, { draftId: mutated.id, mediaAssetId: fingerprinted.id, actorId: owner.id });
    await approve(mutated.id);
    const uploadsBeforeMutation = fake.calls.filter((call) => call === "upload").length;
    const createsBeforeMutation = fake.createCount();
    const changed = await submit(mutated.id, enabled, fakeProbe({ sha256: "0".repeat(64) }));
    pass("changed media URL bytes are refused before Buffer upload", changed.outcome === "FAILED" && fake.calls.filter((call) => call === "upload").length === uploadsBeforeMutation && fake.createCount() === createsBeforeMutation, changed.outcome);

    // 6. Duplicate prevention + edit lock
    await rejects("second authorization of same content blocked", () => submit(d1.id), /Already submitted/);
    await rejects("media change blocked while Buffer holds the post", () => detachMediaFromDraft(prisma, { draftId: d1.id, mediaAssetId: good.id, actorId: owner.id }), /Cancel the Buffer post/);
    await rejects("manual handoff blocked while Buffer holds the post", () => prepareManualHandoffTx(prisma, { draftId: d1.id, socialAccountId: account.id, plannedFor: null, actorId: owner.id }), /Cancel the Buffer post/);
    const d2 = await newDraft("Concurrency check. What's your exact number? Demo $ simulation.");
    await approve(d2.id);
    const createsBefore = fake.createCount();
    const concurrent = await Promise.allSettled([submit(d2.id), submit(d2.id), submit(d2.id)]);
    const submitted = concurrent.filter((item) => item.status === "fulfilled" && item.value.outcome === "SUBMITTED").length;
    pass("concurrent authorizations create exactly one Buffer post", submitted === 1 && fake.createCount() - createsBefore === 1, `${submitted} submitted, ${fake.createCount() - createsBefore} creates`);

    // 7. Reconciliation: published + link + metrics
    const buffered = fake.posts.get(pub1.providerPostId!)!;
    Object.assign(buffered, { status: "sent", sentAt: new Date().toISOString(), externalLink: "https://x.com/exactstat/status/1234567890", metrics: [{ type: "impressions", name: "Impressions", value: 1200, unit: "count" }, { type: "engagementRate", name: "Engagement rate", value: 3.5, unit: "percentage" }] });
    const outcome = await reconcilePublication(prisma, adapter, { publicationId: pub1.id, actorId: owner.id });
    const published = await prisma.publication.findUniqueOrThrow({ where: { id: pub1.id }, include: { draft: true } });
    pass("reconcile marks published with direct link", outcome === "PUBLISHED" && published.status === "PUBLISHED" && published.draft.status === "PUBLISHED" && published.platformUrl === "https://x.com/exactstat/status/1234567890");
    await syncPublicationMetrics(prisma, adapter, { publicationId: pub1.id, actorId: owner.id });
    const withMetrics = await prisma.publication.findUniqueOrThrow({ where: { id: pub1.id } });
    pass("engagement metrics stored", Array.isArray(withMetrics.metrics) && (withMetrics.metrics as unknown[]).length === 2);
    pass("reconcile is idempotent", (await reconcilePublication(prisma, adapter, { publicationId: pub1.id, actorId: owner.id })) === "NOOP");

    // 8. Failed publication recovery
    const d3 = await newDraft("Recovery check. Demo $ simulation.");
    await approve(d3.id);
    fake.nextCreate = "invalid";
    const failed = await submit(d3.id);
    const pub3 = await prisma.publication.findUniqueOrThrow({ where: { draftId: d3.id } });
    pass("typed Buffer rejection recorded as FAILED and retryable", failed.outcome === "FAILED" && pub3.status === "FAILED" && pub3.providerState === "ERROR" && pub3.submissionKey === null && Boolean(pub3.lastProviderError));
    fake.nextCreate = "ok";
    const retried = await submit(d3.id);
    const pub3b = await prisma.publication.findUniqueOrThrow({ where: { draftId: d3.id } });
    pass("retry after failure succeeds", retried.outcome === "SUBMITTED" && pub3b.attemptCount === 2 && pub3b.providerState === "SCHEDULED");

    // 9. Unknown outcome: adopt, never duplicate
    const d4 = await newDraft("Timeout check. Demo $ simulation.");
    await approve(d4.id);
    fake.nextCreate = "timeout-after-create";
    const unknown = await submit(d4.id);
    fake.nextCreate = "ok";
    const pub4 = await prisma.publication.findUniqueOrThrow({ where: { draftId: d4.id } });
    pass("timeout recorded as SUBMISSION_UNKNOWN", unknown.outcome === "UNKNOWN" && pub4.providerState === "SUBMISSION_UNKNOWN");
    await rejects("resubmission blocked while outcome unknown", () => submit(d4.id), /Already submitted/);
    const postsBefore = fake.posts.size;
    const adopted = await reconcilePublication(prisma, adapter, { publicationId: pub4.id, actorId: owner.id });
    const pub4b = await prisma.publication.findUniqueOrThrow({ where: { id: pub4.id } });
    pass("reconcile adopts the timed-out Buffer post without duplicating", adopted === "ADOPTED" && Boolean(pub4b.providerPostId) && fake.posts.size === postsBefore && pub4b.providerState === "SCHEDULED");

    const d5 = await newDraft("Timeout before create. Demo $ simulation.");
    await approve(d5.id);
    fake.nextCreate = "timeout-before-create";
    await submit(d5.id);
    fake.nextCreate = "ok";
    const pub5 = await prisma.publication.findUniqueOrThrow({ where: { draftId: d5.id } });
    pass("recent unknown stays locked", (await reconcilePublication(prisma, adapter, { publicationId: pub5.id, actorId: owner.id })) === "STILL_UNKNOWN");
    fake.listMode = "truncated";
    pass("truncated Buffer listing does not release an unknown submission", (await reconcilePublication(prisma, adapter, { publicationId: pub5.id, actorId: owner.id, now: new Date(Date.now() + 20 * 60_000) })) === "STILL_UNKNOWN" && (await prisma.publication.findUniqueOrThrow({ where: { id: pub5.id } })).submissionKey !== null);
    fake.listMode = "fail";
    pass("failed Buffer listing does not release an unknown submission", (await reconcilePublication(prisma, adapter, { publicationId: pub5.id, actorId: owner.id, now: new Date(Date.now() + 20 * 60_000) })) === "STILL_UNKNOWN");
    fake.listMode = "ok";
    const released = await reconcilePublication(prisma, adapter, { publicationId: pub5.id, actorId: owner.id, now: new Date(Date.now() + 20 * 60_000) });
    pass("complete listing with no Buffer post is released for retry", released === "RELEASED" && (await prisma.publication.findUniqueOrThrow({ where: { id: pub5.id } })).submissionKey === null);

    const d6 = await newDraft("Paged timeout check. Demo $ simulation.");
    await approve(d6.id);
    for (let i = 0; i < 25; i += 1) {
      const id = `decoy_${i}`;
      fake.posts.set(id, { id, channelId: "ch_x", channelService: "twitter", text: `decoy ${i}`, status: "scheduled", dueAt: null, sentAt: null, externalLink: null, schedulingType: "automatic", shareMode: "customScheduled", notificationStatus: null, error: null, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
    }
    fake.nextCreate = "timeout-after-create";
    await submit(d6.id);
    fake.nextCreate = "ok";
    const pub6 = await prisma.publication.findUniqueOrThrow({ where: { draftId: d6.id } });
    const paged = await reconcilePublication(prisma, adapter, { publicationId: pub6.id, actorId: owner.id });
    pass("reconcile finds a timed-out post beyond the first page", paged === "ADOPTED" && Boolean((await prisma.publication.findUniqueOrThrow({ where: { id: pub6.id } })).providerPostId));

    // 10. Cancel
    const pub2 = await prisma.publication.findUniqueOrThrow({ where: { draftId: d2.id } });
    await cancelSubmission(prisma, adapter, { publicationId: pub2.id, actorId: owner.id });
    const cancelled = await prisma.publication.findUniqueOrThrow({ where: { id: pub2.id }, include: { draft: true } });
    pass("cancel deletes Buffer post and returns content to APPROVED", cancelled.status === "CANCELLED" && cancelled.providerState === "DELETED" && cancelled.draft.status === "APPROVED" && !fake.posts.has(pub2.providerPostId!));
    await rejects("published post cannot be cancelled", () => cancelSubmission(prisma, adapter, { publicationId: pub1.id, actorId: owner.id }), /already sending or has sent/);
    await rejects("unmap blocked while posts are in progress", () => unmapPilotChannel(prisma, { socialAccountId: account.id, actorId: owner.id }), /in progress/);

    pass("no other account had publishing enabled", otherPilots === (await prisma.socialAccount.count({ where: { publishingEnabled: true, NOT: { id: account.id } } })));
    pass("no generation runs created (no OpenAI calls)", (await prisma.generationRun.count()) === before.generationRuns);
    pass("audit trail written", (await prisma.auditEvent.count({ where: { actorId: owner.id, action: { startsWith: "buffer." } } })) >= 10);
  } finally {
    const drafts = await prisma.contentDraft.findMany({ where: { brandAngle: { opportunityId: { in: created.opportunities } } }, select: { id: true } });
    const draftIds = drafts.map((draft) => draft.id);
    const publicationIds = (await prisma.publication.findMany({ where: { draftId: { in: draftIds } }, select: { id: true } })).map((item) => item.id);
    await prisma.auditEvent.deleteMany({ where: { OR: [{ actorId: { in: created.users } }, { entityId: { in: [...draftIds, ...publicationIds, ...created.media] } }] } });
    await prisma.contentDraftMedia.deleteMany({ where: { draftId: { in: draftIds } } });
    await prisma.contentDraft.deleteMany({ where: { id: { in: draftIds } } });
    await prisma.brandAngle.deleteMany({ where: { opportunityId: { in: created.opportunities } } });
    await prisma.opportunity.deleteMany({ where: { id: { in: created.opportunities } } });
    await prisma.mediaAsset.deleteMany({ where: { id: { in: created.media } } });
    if (snapshot) {
      const { id } = snapshot;
      await prisma.socialAccount.update({ where: { id }, data: { publisherProvider: snapshot.publisherProvider, publisherExternalId: snapshot.publisherExternalId, publisherOrganizationId: snapshot.publisherOrganizationId, publisherVerifiedAt: snapshot.publisherVerifiedAt, connectionStatus: snapshot.connectionStatus, publishingEnabled: snapshot.publishingEnabled, externalAccountId: snapshot.externalAccountId } });
      if (snapshot.publisherMetadata === null) await prisma.$executeRaw`UPDATE "SocialAccount" SET "publisherMetadata" = NULL WHERE "id" = ${id}`;
      await prisma.auditEvent.deleteMany({ where: { entityId: id, action: { startsWith: "buffer." } } });
    }
    await prisma.socialAccount.deleteMany({ where: { id: { in: created.accounts } } });
    await prisma.approval.deleteMany({ where: { reviewerId: { in: created.users } } });
    await prisma.user.deleteMany({ where: { id: { in: created.users } } });
    const leftovers = await prisma.contentDraft.count({ where: { hook: PREFIX } }) + await prisma.user.count({ where: { email: { startsWith: PREFIX } } });
    pass("fixtures cleaned up", leftovers === 0);
    await prisma.$disconnect();
  }

  if (failures.length) {
    console.error(`\n${failures.length} FAILED: ${failures.join(", ")}`);
    process.exit(1);
  }
  console.log("\nALL PASS");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

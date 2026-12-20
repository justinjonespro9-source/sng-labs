import { Prisma, type PrismaClient } from "@prisma/client";
import { statusAfterContentEdit, type ContentStatus } from "../command-center/content-workflow";
import { withSerializableRetry } from "../growth/tx";
import { assertNotProviderLocked } from "./buffer/store";
import { probeMediaUrl, type ProbedMedia } from "./media-probe";
import { isPublishPlatform, validateMediaForPlatform } from "./platform-rules";

export type RegisterMediaInput = {
  url: string;
  brandId: string | null;
  altText: string | null;
  title: string | null;
  rightsConfirmed: boolean;
  actorId: string;
};

/** Probes a public https file and records it as a READY MediaAsset. Platform fit is checked when it is attached. */
export async function registerMediaFromUrl(db: PrismaClient, input: RegisterMediaInput, probe: (url: string) => Promise<ProbedMedia> = probeMediaUrl) {
  if (!input.rightsConfirmed) throw new Error("Confirm the brand has the right to publish this file");
  const probed = await probe(input.url);
  if (!probed.sha256) throw new Error("Media file could not be fingerprinted");
  const existing = await db.mediaAsset.findFirst({ where: { sha256: probed.sha256, brandId: input.brandId, status: "READY", altText: input.altText } });
  if (existing) return existing;
  return db.$transaction(async (tx) => {
    const asset = await tx.mediaAsset.create({
      data: {
        brandId: input.brandId,
        kind: probed.kind,
        source: "EXISTING_URL",
        storageProvider: "EXTERNAL_URL",
        sourceUrl: probed.url,
        fileName: probed.fileName,
        mimeType: probed.mimeType,
        byteSize: probed.byteSize,
        width: probed.width,
        height: probed.height,
        durationMs: probed.durationMs,
        sha256: probed.sha256,
        altText: input.altText,
        title: input.title,
        status: "READY",
        rightsConfirmedAt: new Date(),
        provenance: { registeredFrom: "url", submittedUrl: input.url, probedAt: new Date().toISOString() } as Prisma.InputJsonValue,
        createdById: input.actorId,
      },
    });
    await tx.auditEvent.create({ data: { actorId: input.actorId, action: "media.register", entityType: "MediaAsset", entityId: asset.id, metadata: { kind: asset.kind, mimeType: asset.mimeType, byteSize: asset.byteSize, width: asset.width, height: asset.height, durationMs: asset.durationMs, brandId: asset.brandId } } });
    return asset;
  });
}

async function invalidateForMediaChange(tx: Prisma.TransactionClient, draft: { id: string; status: string; publication: { id: string } | null }) {
  const nextStatus = statusAfterContentEdit(draft.status as ContentStatus, true);
  const invalidated = nextStatus === "NEEDS_REVIEW" && ["APPROVED", "READY"].includes(draft.status);
  if (nextStatus !== draft.status) await tx.contentDraft.update({ where: { id: draft.id }, data: { status: nextStatus, ...(invalidated ? { scheduledFor: null } : {}) } });
  if (invalidated && draft.publication) await tx.publication.update({ where: { id: draft.publication.id }, data: { status: "CANCELLED", scheduledFor: null } });
  return { previousStatus: draft.status, nextStatus, approvalInvalidated: invalidated };
}

export async function attachMediaToDraft(db: PrismaClient, input: { draftId: string; mediaAssetId: string; actorId: string }) {
  return withSerializableRetry(db, async (tx) => {
    await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "ContentDraft" WHERE "id" = ${input.draftId} FOR UPDATE`);
    const draft = await tx.contentDraft.findUnique({ where: { id: input.draftId }, include: { brandAngle: { select: { brandId: true } }, socialAccount: { select: { platform: true } }, publication: { select: { id: true, providerState: true, status: true } }, media: { select: { mediaAssetId: true, position: true } } } });
    if (!draft) throw new Error("Content not found");
    if (["PUBLISHED", "ARCHIVED"].includes(draft.status)) throw new Error(`Cannot change media on ${draft.status} content`);
    assertNotProviderLocked(draft.publication);
    const asset = await tx.mediaAsset.findUnique({ where: { id: input.mediaAssetId } });
    if (!asset || asset.status !== "READY") throw new Error("Media asset is not available");
    if (asset.brandId && asset.brandId !== draft.brandAngle.brandId) throw new Error("Media belongs to another brand");
    if (draft.media.some((item) => item.mediaAssetId === asset.id)) throw new Error("Media is already attached");
    if (draft.socialAccount && isPublishPlatform(draft.socialAccount.platform)) {
      const errors = validateMediaForPlatform(draft.socialAccount.platform, asset);
      if (errors.length) throw new Error(errors.join("; "));
    }
    const position = draft.media.reduce((max, item) => Math.max(max, item.position), -1) + 1;
    await tx.contentDraftMedia.create({ data: { draftId: draft.id, mediaAssetId: asset.id, position } });
    const change = await invalidateForMediaChange(tx, draft);
    await tx.auditEvent.create({ data: { actorId: input.actorId, action: "content.media.attach", entityType: "ContentDraft", entityId: draft.id, metadata: { mediaAssetId: asset.id, position, ...change } } });
  });
}

export async function detachMediaFromDraft(db: PrismaClient, input: { draftId: string; mediaAssetId: string; actorId: string }) {
  return withSerializableRetry(db, async (tx) => {
    await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "ContentDraft" WHERE "id" = ${input.draftId} FOR UPDATE`);
    const draft = await tx.contentDraft.findUnique({ where: { id: input.draftId }, include: { publication: { select: { id: true, providerState: true, status: true } } } });
    if (!draft) throw new Error("Content not found");
    if (["PUBLISHED", "ARCHIVED"].includes(draft.status)) throw new Error(`Cannot change media on ${draft.status} content`);
    assertNotProviderLocked(draft.publication);
    const removed = await tx.contentDraftMedia.deleteMany({ where: { draftId: draft.id, mediaAssetId: input.mediaAssetId } });
    if (!removed.count) throw new Error("Media is not attached");
    const change = await invalidateForMediaChange(tx, draft);
    await tx.auditEvent.create({ data: { actorId: input.actorId, action: "content.media.detach", entityType: "ContentDraft", entityId: draft.id, metadata: { mediaAssetId: input.mediaAssetId, ...change } } });
  });
}

import type { Prisma, PrismaClient } from "@prisma/client";
import { nextRevision } from "@/lib/growth/briefs";
import { withSerializableRetry } from "@/lib/growth/tx";
import type { ProductRealityContent } from "./types";

function realityData(content: ProductRealityContent) {
  return {
    readiness: content.readiness,
    verifiedCapabilities: content.verifiedCapabilities,
    knownLimitations: content.knownLimitations,
    proposedFutureCapabilities: content.proposedFutureCapabilities,
    unverifiedClaims: content.unverifiedClaims,
    publicParticipationAvailable: content.publicParticipationAvailable,
    publicParticipationNotes: content.publicParticipationNotes,
    verifiedDestinations: content.verifiedDestinations as unknown as Prisma.InputJsonValue,
    approvedCtas: content.approvedCtas,
    trustedDataSources: content.trustedDataSources,
    verifiedAt: content.verifiedAt,
    notes: content.notes,
    evidence: content.evidence === undefined ? undefined : (content.evidence as Prisma.InputJsonValue),
  };
}

export async function createProductRealityDraft(db: PrismaClient, input: { brandId: string; actorId: string | null; content: ProductRealityContent }) {
  return withSerializableRetry(db, async (tx) => {
    const existing = await tx.brandProductReality.findMany({ where: { brandId: input.brandId }, select: { revision: true } });
    const row = await tx.brandProductReality.create({
      data: {
        brandId: input.brandId,
        revision: nextRevision(existing.map((item) => item.revision)),
        status: "DRAFT",
        createdById: input.actorId,
        ...realityData(input.content),
      },
    });
    await tx.auditEvent.create({
      data: {
        actorId: input.actorId,
        action: "product_reality.create",
        entityType: "BrandProductReality",
        entityId: row.id,
        metadata: { brandId: input.brandId, revision: row.revision, readiness: row.readiness },
      },
    });
    return row;
  });
}

export async function updateProductRealityDraft(db: PrismaClient, input: { realityId: string; actorId: string | null; content: ProductRealityContent }) {
  return withSerializableRetry(db, async (tx) => {
    const current = await tx.brandProductReality.findUnique({ where: { id: input.realityId }, select: { status: true, brandId: true, revision: true } });
    if (!current) throw new Error("Product Reality record not found");
    if (current.status !== "DRAFT") throw new Error("Only DRAFT Product Reality records can be edited. Create a new revision to change CURRENT.");
    const row = await tx.brandProductReality.update({ where: { id: input.realityId }, data: realityData(input.content) });
    await tx.auditEvent.create({
      data: {
        actorId: input.actorId,
        action: "product_reality.edit",
        entityType: "BrandProductReality",
        entityId: row.id,
        metadata: { brandId: current.brandId, revision: current.revision },
      },
    });
    return row;
  });
}

/** Promotes DRAFT → CURRENT. Only CURRENT Product Reality is treated as verified fact in generation. */
export async function approveProductReality(db: PrismaClient, input: { realityId: string; actorId: string | null; now?: Date }) {
  const now = input.now ?? new Date();
  return withSerializableRetry(db, async (tx) => {
    const draft = await tx.brandProductReality.findUnique({ where: { id: input.realityId } });
    if (!draft) throw new Error("Product Reality record not found");
    if (draft.status !== "DRAFT") throw new Error(`Only DRAFT Product Reality can be approved (this revision is ${draft.status})`);
    if (!draft.verifiedAt) throw new Error("Set verification date before approving Product Reality as CURRENT");
    const previous = await tx.brandProductReality.findFirst({ where: { brandId: draft.brandId, status: "CURRENT" }, select: { id: true, revision: true } });
    if (previous) await tx.brandProductReality.update({ where: { id: previous.id }, data: { status: "SUPERSEDED" } });
    const approved = await tx.brandProductReality.update({
      where: { id: draft.id },
      data: { status: "CURRENT", approvedById: input.actorId, approvedAt: now, supersedesId: previous?.id ?? null },
    });
    await tx.auditEvent.create({
      data: {
        actorId: input.actorId,
        action: "product_reality.approve",
        entityType: "BrandProductReality",
        entityId: draft.id,
        metadata: { brandId: draft.brandId, revision: draft.revision, supersededId: previous?.id ?? null },
      },
    });
    return approved;
  });
}

export async function archiveProductRealityDraft(db: PrismaClient, input: { realityId: string; actorId: string | null }) {
  return withSerializableRetry(db, async (tx) => {
    const row = await tx.brandProductReality.findUnique({ where: { id: input.realityId }, select: { status: true, brandId: true, revision: true } });
    if (!row) throw new Error("Product Reality record not found");
    if (row.status !== "DRAFT") throw new Error("Only DRAFT Product Reality can be archived");
    await tx.brandProductReality.update({ where: { id: input.realityId }, data: { status: "ARCHIVED" } });
    await tx.auditEvent.create({
      data: {
        actorId: input.actorId,
        action: "product_reality.archive",
        entityType: "BrandProductReality",
        entityId: input.realityId,
        metadata: { brandId: row.brandId, revision: row.revision },
      },
    });
  });
}

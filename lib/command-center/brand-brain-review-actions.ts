"use server";

import type { BrandBrainReviewDecision } from "@prisma/client";
import { revalidatePath } from "next/cache";
import {
  applyApprovedBrandBrainReviews,
  baselineForBrandBrainProposal,
  buildBrandBrainApplyPreview,
} from "@/lib/command-center/brand-brain-apply";
import { brandBrainV2Proposals, isPriorityBrandKey } from "@/lib/command-center/brand-brain-v2-proposals";
import { requireCommandCenterUser } from "@/lib/auth/session";
import { runFormAction } from "@/lib/growth/form-action";
import { assertCanApplyBrandBrain, assertCanEditGrowth } from "@/lib/growth/permissions";
import { prisma } from "@/lib/prisma";

async function requireEditor() {
  const user = await requireCommandCenterUser();
  assertCanEditGrowth(user.role);
  return user;
}

async function requireApplier() {
  const user = await requireCommandCenterUser();
  assertCanApplyBrandBrain(user.role);
  return user;
}

/** Seeds review rows from Phase 1C/1D proposals without mutating Brand Brain values. */
export async function seedBrandBrainReviewAction(brandId: string) {
  const returnTo = `/command-center/brands/${brandId}/brain/review`;
  await runFormAction(returnTo, async () => {
    const user = await requireEditor();
    const brand = await prisma.brand.findUnique({ where: { id: brandId } });
    if (!brand) throw new Error("Brand not found");
    if (!isPriorityBrandKey(brand.key)) throw new Error("Brand Brain V2 review seeding is limited to priority brands");
    const proposals = brandBrainV2Proposals[brand.key];
    for (const field of proposals) {
      const existing = await prisma.brandBrainFieldReview.findUnique({
        where: { brandId_fieldKey: { brandId, fieldKey: field.fieldKey } },
        select: { decision: true, appliedAt: true },
      });
      // Never clobber an already-applied row or silently clear APPROVED_FOR_WRITE via refresh.
      if (existing?.decision === "APPLIED" || existing?.appliedAt) continue;
      if (existing?.decision === "APPROVED_FOR_WRITE") continue;
      // Canonical typed Brand baseline — never seed display summaries / empty sentinels as the review baseline.
      const existingValue = baselineForBrandBrainProposal(brand, field.fieldKey, field.existingValue);
      await prisma.brandBrainFieldReview.upsert({
        where: { brandId_fieldKey: { brandId, fieldKey: field.fieldKey } },
        create: {
          brandId,
          fieldKey: field.fieldKey,
          existingValue,
          proposedValue: field.proposedValue,
          reason: field.reason,
          verificationDependency: field.verificationDependency,
          decision: "PENDING",
          updatedById: user.id,
        },
        update: {
          existingValue,
          proposedValue: field.proposedValue,
          reason: field.reason,
          verificationDependency: field.verificationDependency,
          updatedById: user.id,
        },
      });
    }
    await prisma.auditEvent.create({
      data: {
        actorId: user.id,
        action: "brand_brain_review.seed",
        entityType: "Brand",
        entityId: brandId,
        metadata: {
          fieldCount: proposals.length,
          appliedToBrand: false,
          baselineSource: "canonical_brand_fields",
        },
      },
    });
    revalidatePath(returnTo);
    return { saved: "seeded" };
  });
}

export async function updateBrandBrainReviewDecisionAction(reviewId: string, formData: FormData) {
  const review = await prisma.brandBrainFieldReview.findUnique({ where: { id: reviewId }, select: { brandId: true, decision: true, appliedAt: true } });
  const returnTo = review ? `/command-center/brands/${review.brandId}/brain/review` : "/command-center/brands";
  await runFormAction(returnTo, async () => {
    const user = await requireEditor();
    if (!review) throw new Error("Review row not found");
    if (review.decision === "APPLIED" || review.appliedAt) throw new Error("Applied rows are immutable. Create a new proposal cycle to change Brand Brain again.");
    const decision = String(formData.get("decision") ?? "PENDING") as BrandBrainReviewDecision;
    const allowed: BrandBrainReviewDecision[] = ["PENDING", "KEEP", "UPDATE", "REMOVE", "UNKNOWN", "APPROVED_FOR_WRITE", "REJECTED"];
    if (!allowed.includes(decision)) throw new Error("Invalid decision");
    // APPROVED_FOR_WRITE records owner intent only — it does not mutate Brand Brain fields.
    await prisma.brandBrainFieldReview.update({
      where: { id: reviewId },
      data: { decision, updatedById: user.id },
    });
    await prisma.auditEvent.create({
      data: {
        actorId: user.id,
        action: "brand_brain_review.decision",
        entityType: "BrandBrainFieldReview",
        entityId: reviewId,
        metadata: { decision, appliedToBrand: false },
      },
    });
    revalidatePath(returnTo);
  });
}

/** Explicit owner/admin apply of APPROVED_FOR_WRITE rows. Never called implicitly by decision changes. */
export async function applyApprovedBrandBrainAction(brandId: string, formData: FormData) {
  const returnTo = `/command-center/brands/${brandId}/brain/review`;
  await runFormAction(returnTo, async () => {
    const user = await requireApplier();
    const confirm = String(formData.get("confirmApply") ?? "");
    if (confirm !== "APPLY") throw new Error("Type APPLY to confirm the explicit Brand Brain write");
    const selected = formData.getAll("reviewId").map(String).filter(Boolean);
    const result = await applyApprovedBrandBrainReviews(prisma, {
      brandId,
      actorId: user.id,
      reviewIds: selected.length ? selected : undefined,
    });
    revalidatePath(returnTo);
    revalidatePath(`/command-center/brands/${brandId}`);
    return { saved: `applied:${result.appliedCount}:v${result.nextVersion}` };
  });
}

export async function loadBrandBrainApplyPreview(brandId: string) {
  const brand = await prisma.brand.findUnique({ where: { id: brandId } });
  if (!brand) throw new Error("Brand not found");
  const reviews = await prisma.brandBrainFieldReview.findMany({
    where: { brandId, decision: { in: ["APPROVED_FOR_WRITE", "APPLIED"] } },
    orderBy: { fieldKey: "asc" },
  });
  return buildBrandBrainApplyPreview({ brand, reviews });
}

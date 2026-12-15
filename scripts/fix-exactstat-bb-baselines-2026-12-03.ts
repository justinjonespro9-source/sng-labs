/**
 * ExactStat Brand Brain V2 baseline repair.
 * Isolated local DB only. Does NOT apply Brand Brain, approve Product Reality, or mutate Growth Brief.
 *
 * Classification:
 * - formatting_only / empty_sentinel / incomplete_but_reconcilable → rewrite canonical baseline, keep APPROVED_FOR_WRITE
 * - uncertain_placeholder_baseline → rewrite canonical baseline, reset to PENDING for renewed owner review
 * - already_canonical → leave decision as-is
 */
import { PrismaClient, type BrandBrainReviewDecision } from "@prisma/client";
import {
  BRAND_BRAIN_APPLY_FIELDS,
  brandBrainFieldValuesEqual,
  buildBrandBrainApplyPreview,
  captureBrandBrainFieldBaseline,
  getBrandBrainApplyField,
  isEmptyBaselineSentinel,
} from "../lib/command-center/brand-brain-apply";

function assertIsolatedDatabase() {
  const raw = process.env.DATABASE_URL ?? "";
  const url = new URL(raw);
  if (!["localhost", "127.0.0.1"].includes(url.hostname)) throw new Error(`REFUSE non-local host: ${url.hostname}`);
  if (url.pathname.replace(/^\//, "") !== "sng_growth_os_dev") throw new Error(`REFUSE unexpected database: ${url.pathname}`);
}

type Classification =
  | "already_canonical"
  | "formatting_only"
  | "empty_sentinel"
  | "incomplete_but_reconcilable"
  | "uncertain_placeholder_baseline";

function classifyBaseline(input: {
  fieldKey: string;
  kind: string;
  previousBaseline: string;
  canonicalBaseline: string;
}): Classification {
  const { fieldKey, kind, previousBaseline, canonicalBaseline } = input;
  if (previousBaseline === canonicalBaseline) return "already_canonical";
  if (isEmptyBaselineSentinel(previousBaseline) && !canonicalBaseline) return "empty_sentinel";
  if (brandBrainFieldValuesEqual(kind as never, previousBaseline, canonicalBaseline)) return "formatting_only";

  // Meta-note placeholders that do not represent the stored Brand value.
  if (/^\(not emphasized/i.test(previousBaseline.trim()) || /^\(not a stored field/i.test(previousBaseline.trim())) {
    return "uncertain_placeholder_baseline";
  }

  // Abbreviated content-mode names vs structured Brand modes with matching names.
  if (kind === "contentModes" && !previousBaseline.includes("|") && canonicalBaseline.includes("|")) {
    return "incomplete_but_reconcilable";
  }

  // Summarized semicolon/prose baselines that paraphrase the same field (item count may align loosely).
  if (["stringArray", "jsonText"].includes(kind) && previousBaseline !== canonicalBaseline) {
    // jobsToBeDone used an explicit non-value placeholder — already handled above.
    if (fieldKey === "jobsToBeDone") return "uncertain_placeholder_baseline";
    return "incomplete_but_reconcilable";
  }

  return "uncertain_placeholder_baseline";
}

async function main() {
  assertIsolatedDatabase();
  const prisma = new PrismaClient();
  try {
    const brand = await prisma.brand.findUnique({ where: { key: "exactstat" } });
    if (!brand) throw new Error("ExactStat brand not found");
    const actor = await prisma.user.findFirst({ where: { email: "admin@snglabs.com" }, select: { id: true } });
    if (!actor) throw new Error("admin@snglabs.com not found");

    const reviewsBefore = await prisma.brandBrainFieldReview.findMany({
      where: { brandId: brand.id },
      orderBy: { fieldKey: "asc" },
    });
    const previewBefore = buildBrandBrainApplyPreview({ brand, reviews: reviewsBefore });
    const decisionsBefore = reviewsBefore.reduce<Record<string, number>>((acc, row) => {
      acc[row.decision] = (acc[row.decision] ?? 0) + 1;
      return acc;
    }, {});

    const changes: {
      fieldKey: string;
      classification: Classification;
      previousDecision: BrandBrainReviewDecision;
      nextDecision: BrandBrainReviewDecision;
      previousBaseline: string;
      nextBaseline: string;
      proposedUnchanged: boolean;
    }[] = [];

    for (const review of reviewsBefore) {
      if (review.decision === "APPLIED" || review.appliedAt) continue;
      const spec = getBrandBrainApplyField(review.fieldKey);
      if (!spec) continue;

      const previousBaseline = String(review.existingValue ?? "");
      const previousProposed = String(review.proposedValue ?? "");
      const nextBaseline = captureBrandBrainFieldBaseline(spec.kind, brand[spec.brandColumn]);
      const classification = classifyBaseline({
        fieldKey: review.fieldKey,
        kind: spec.kind,
        previousBaseline,
        canonicalBaseline: nextBaseline,
      });

      let nextDecision = review.decision;
      if (review.decision === "APPROVED_FOR_WRITE" && classification === "uncertain_placeholder_baseline") {
        nextDecision = "PENDING";
      }

      if (previousBaseline === nextBaseline && nextDecision === review.decision) {
        changes.push({
          fieldKey: review.fieldKey,
          classification,
          previousDecision: review.decision,
          nextDecision,
          previousBaseline,
          nextBaseline,
          proposedUnchanged: true,
        });
        continue;
      }

      await prisma.brandBrainFieldReview.update({
        where: { id: review.id },
        data: {
          existingValue: nextBaseline,
          proposedValue: previousProposed,
          decision: nextDecision,
          updatedById: actor.id,
        },
      });

      changes.push({
        fieldKey: review.fieldKey,
        classification,
        previousDecision: review.decision,
        nextDecision,
        previousBaseline,
        nextBaseline,
        proposedUnchanged: true,
      });
    }

    await prisma.auditEvent.create({
      data: {
        actorId: actor.id,
        action: "brand_brain_review.baseline_repair",
        entityType: "Brand",
        entityId: brand.id,
        metadata: {
          brandKey: "exactstat",
          phase: "exactstat-bb-baseline-fix-2026-12-03",
          appliedToBrand: false,
          changes: changes.map((change) => ({
            fieldKey: change.fieldKey,
            classification: change.classification,
            previousDecision: change.previousDecision,
            nextDecision: change.nextDecision,
            baselineChanged: change.previousBaseline !== change.nextBaseline,
          })),
        },
      },
    });

    const reviewsAfter = await prisma.brandBrainFieldReview.findMany({
      where: { brandId: brand.id },
      orderBy: { fieldKey: "asc" },
    });
    const previewAfter = buildBrandBrainApplyPreview({ brand, reviews: reviewsAfter });
    const decisionsAfter = reviewsAfter.reduce<Record<string, number>>((acc, row) => {
      acc[row.decision] = (acc[row.decision] ?? 0) + 1;
      return acc;
    }, {});

    const brandAfter = await prisma.brand.findUnique({
      where: { id: brand.id },
      select: { corePromise: true, brandBrainVersion: true },
    });

    console.log(
      JSON.stringify(
        {
          database: "sng_growth_os_dev@localhost",
          brandId: brand.id,
          mappedFieldCount: BRAND_BRAIN_APPLY_FIELDS.length,
          decisionsBefore,
          decisionsAfter,
          previewBefore: {
            applyableCount: previewBefore.applyableCount,
            staleApproved: previewBefore.rows.filter((row) => row.decision === "APPROVED_FOR_WRITE" && row.stale).map((row) => row.fieldKey),
            applyableApproved: previewBefore.rows.filter((row) => row.applyable).map((row) => row.fieldKey),
            pending: previewBefore.rows.filter((row) => row.decision === "PENDING").map((row) => row.fieldKey),
          },
          previewAfter: {
            applyableCount: previewAfter.applyableCount,
            staleApproved: previewAfter.rows.filter((row) => row.decision === "APPROVED_FOR_WRITE" && row.stale).map((row) => row.fieldKey),
            applyableApproved: previewAfter.rows.filter((row) => row.applyable).map((row) => row.fieldKey),
            pending: previewAfter.rows.filter((row) => row.decision === "PENDING").map((row) => row.fieldKey),
            blockedApproved: previewAfter.rows
              .filter((row) => row.decision === "APPROVED_FOR_WRITE" && !row.applyable)
              .map((row) => ({ fieldKey: row.fieldKey, reason: row.blockReason })),
          },
          changes,
          brandUnchanged: brandAfter,
          appliedBrandBrain: false,
          growthBriefUntouched: true,
          productRealityUntouched: true,
        },
        null,
        2,
      ),
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

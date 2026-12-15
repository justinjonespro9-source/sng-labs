/**
 * ExactStat Brand Brain final editorial update for four PENDING proposals only.
 * Isolated local DB. Does not change decisions, baselines, approvals, Brand, Product Reality, or Growth Brief.
 */
import { PrismaClient } from "@prisma/client";
import { brandBrainV2Proposals } from "../lib/command-center/brand-brain-v2-proposals";
import { buildBrandBrainApplyPreview } from "../lib/command-center/brand-brain-apply";

const TARGET_FIELDS = ["coreProposition", "description", "purpose", "voice"] as const;
const REVIEW_FIELDS = ["communicationPatterns", "secondaryAudiences", "jobsToBeDone"] as const;

function assertIsolatedDatabase() {
  const raw = process.env.DATABASE_URL ?? "";
  const url = new URL(raw);
  if (!["localhost", "127.0.0.1"].includes(url.hostname)) throw new Error(`REFUSE non-local host: ${url.hostname}`);
  if (url.pathname.replace(/^\//, "") !== "sng_growth_os_dev") throw new Error(`REFUSE unexpected database: ${url.pathname}`);
}

async function main() {
  assertIsolatedDatabase();
  const prisma = new PrismaClient();
  try {
    const brand = await prisma.brand.findUnique({ where: { key: "exactstat" } });
    if (!brand) throw new Error("ExactStat brand not found");
    const actor = await prisma.user.findFirst({ where: { email: "admin@snglabs.com" }, select: { id: true } });
    if (!actor) throw new Error("admin@snglabs.com not found");

    const proposalsByKey = new Map(brandBrainV2Proposals.exactstat.map((field) => [field.fieldKey, field]));
    const updates: { fieldKey: string; previousProposed: string; nextProposed: string; decision: string; baselineUnchanged: boolean }[] = [];

    for (const fieldKey of TARGET_FIELDS) {
      const proposal = proposalsByKey.get(fieldKey);
      if (!proposal) throw new Error(`Missing proposal for ${fieldKey}`);
      const review = await prisma.brandBrainFieldReview.findUnique({
        where: { brandId_fieldKey: { brandId: brand.id, fieldKey } },
      });
      if (!review) throw new Error(`Missing review row for ${fieldKey}`);
      if (review.decision !== "PENDING") {
        throw new Error(`Refusing to edit ${fieldKey}: decision is ${review.decision}, expected PENDING`);
      }
      if (review.appliedAt) throw new Error(`Refusing to edit applied row ${fieldKey}`);

      await prisma.brandBrainFieldReview.update({
        where: { id: review.id },
        data: {
          proposedValue: proposal.proposedValue,
          reason: proposal.reason,
          verificationDependency: proposal.verificationDependency,
          // Preserve baseline + PENDING decision.
          existingValue: review.existingValue,
          decision: "PENDING",
          updatedById: actor.id,
        },
      });

      updates.push({
        fieldKey,
        previousProposed: String(review.proposedValue ?? ""),
        nextProposed: proposal.proposedValue,
        decision: "PENDING",
        baselineUnchanged: true,
      });
    }

    await prisma.auditEvent.create({
      data: {
        actorId: actor.id,
        action: "brand_brain_review.editorial_update",
        entityType: "Brand",
        entityId: brand.id,
        metadata: {
          brandKey: "exactstat",
          phase: "exactstat-bb-final-editorial-2026-12-09",
          updatedFieldKeys: [...TARGET_FIELDS],
          decisionsPreserved: true,
          baselinesPreserved: true,
          appliedToBrand: false,
        },
      },
    });

    const reviews = await prisma.brandBrainFieldReview.findMany({
      where: { brandId: brand.id },
      orderBy: { fieldKey: "asc" },
    });
    const preview = buildBrandBrainApplyPreview({ brand, reviews });
    const decisions = reviews.reduce<Record<string, number>>((acc, row) => {
      acc[row.decision] = (acc[row.decision] ?? 0) + 1;
      return acc;
    }, {});

    const pendingForOwnerReview = Object.fromEntries(
      REVIEW_FIELDS.map((fieldKey) => {
        const row = reviews.find((review) => review.fieldKey === fieldKey);
        return [
          fieldKey,
          {
            decision: row?.decision ?? null,
            proposedValue: row?.proposedValue ?? null,
            existingValue: row?.existingValue ?? null,
          },
        ];
      }),
    );

    const updatedPending = Object.fromEntries(
      TARGET_FIELDS.map((fieldKey) => {
        const row = reviews.find((review) => review.fieldKey === fieldKey);
        return [fieldKey, { decision: row?.decision ?? null, proposedValue: row?.proposedValue ?? null }];
      }),
    );

    const [productRealities, growthBriefs] = await Promise.all([
      prisma.brandProductReality.findMany({
        where: { brandId: brand.id },
        select: { id: true, status: true, revision: true, readiness: true, publicParticipationAvailable: true },
        orderBy: { revision: "desc" },
      }),
      prisma.brandGrowthBrief.findMany({
        where: { brandId: brand.id },
        select: { id: true, status: true, revision: true, stage: true },
        orderBy: { revision: "desc" },
      }),
    ]);

    console.log(
      JSON.stringify(
        {
          database: "sng_growth_os_dev@localhost",
          brandId: brand.id,
          brandBrainVersion: brand.brandBrainVersion,
          corePromise: brand.corePromise,
          decisions,
          preview: {
            applyableCount: preview.applyableCount,
            staleApproved: preview.rows.filter((row) => row.decision === "APPROVED_FOR_WRITE" && row.stale).map((row) => row.fieldKey),
            staleAny: preview.rows.filter((row) => row.stale).map((row) => row.fieldKey),
            pending: preview.rows.filter((row) => row.decision === "PENDING").map((row) => row.fieldKey),
            approved: preview.rows.filter((row) => row.decision === "APPROVED_FOR_WRITE").map((row) => row.fieldKey),
          },
          updatedPending,
          pendingForOwnerReview,
          productRealities,
          growthBriefs,
          updates,
          appliedBrandBrain: false,
          approvedProductReality: false,
          activatedGrowthBrief: false,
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

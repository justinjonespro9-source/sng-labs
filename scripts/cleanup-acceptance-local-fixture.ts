import { PrismaClient } from "@prisma/client";

/**
 * Narrowly scoped cleanup for the Acceptance Local (test) brand fixture.
 * Refuses Production Neon hosts. Intended for isolated local/preview DBs only.
 */
async function main() {
  const url = process.env.DATABASE_URL || "";
  if (!url) throw new Error("DATABASE_URL is required");
  if (url.includes("ep-snowy-star")) throw new Error("Refusing to run against Production Neon host");
  if (!url.includes("localhost") && !url.includes("127.0.0.1") && !url.includes("ep-cold-sun")) {
    throw new Error("Refusing unknown remote database host. Use isolated local or verified Preview only.");
  }

  const prisma = new PrismaClient();
  try {
    const brand = await prisma.brand.findUnique({
      where: { key: "acceptance-local" },
      include: {
        socialAccounts: true,
        angles: { include: { drafts: { include: { approvals: true, publication: true } }, opportunity: true } },
        generationRuns: true,
        growthBriefs: true,
        portfolioPriorities: true,
        campaignTargets: true,
        opportunityRecommendations: true,
        sportsRelevancePolicies: true,
        growthMeasurements: true,
        metricDefinitions: true,
        growthActions: true,
        metricSnapshots: true,
      },
    });

    if (!brand) {
      console.log(JSON.stringify({ status: "absent", message: "acceptance-local not present" }));
      return;
    }

    if (brand.name !== "Acceptance Local (test)") {
      throw new Error(`Refusing cleanup: unexpected brand name "${brand.name}"`);
    }

    const before = {
      brand: 1,
      socialAccounts: brand.socialAccounts.length,
      angles: brand.angles.length,
      drafts: brand.angles.reduce((n, angle) => n + angle.drafts.length, 0),
      publications: brand.angles.reduce((n, angle) => n + angle.drafts.filter((d) => d.publication).length, 0),
      approvals: brand.angles.reduce((n, angle) => n + angle.drafts.reduce((m, d) => m + d.approvals.length, 0), 0),
      opportunities: new Set(brand.angles.map((a) => a.opportunityId)).size,
      generationRuns: brand.generationRuns.length,
      growthMeasurements: brand.growthMeasurements.length,
      metricDefinitions: brand.metricDefinitions.length,
      growthActions: brand.growthActions.length,
      metricSnapshots: brand.metricSnapshots.length,
    };

    const opportunityIds = [...new Set(brand.angles.map((a) => a.opportunityId))];

    await prisma.$transaction(async (tx) => {
      for (const angle of brand.angles) {
        for (const draft of angle.drafts) {
          if (draft.publication) await tx.publication.delete({ where: { id: draft.publication.id } });
          if (draft.approvals.length) await tx.approval.deleteMany({ where: { draftId: draft.id } });
          await tx.contentDraft.delete({ where: { id: draft.id } });
        }
        await tx.brandAngle.delete({ where: { id: angle.id } });
      }

      for (const opportunityId of opportunityIds) {
        const remainingAngles = await tx.brandAngle.count({ where: { opportunityId } });
        if (remainingAngles === 0) {
          await tx.campaignOpportunity.deleteMany({ where: { opportunityId } });
          await tx.opportunityRecommendation.updateMany({ where: { acceptedOpportunityId: opportunityId }, data: { acceptedOpportunityId: null } });
          await tx.opportunity.delete({ where: { id: opportunityId } });
        }
      }

      await tx.socialAccount.deleteMany({ where: { brandId: brand.id } });
      await tx.generationRun.deleteMany({ where: { brandId: brand.id } });
      await tx.brandGrowthBrief.deleteMany({ where: { brandId: brand.id } });
      await tx.brandPortfolioPriority.deleteMany({ where: { brandId: brand.id } });
      await tx.campaignTarget.deleteMany({ where: { brandId: brand.id } });
      await tx.opportunityRecommendation.deleteMany({ where: { brandId: brand.id } });
      await tx.brandSportsRelevance.deleteMany({ where: { brandId: brand.id } });
      await tx.growthMeasurement.deleteMany({ where: { brandId: brand.id } });
      await tx.growthMetricDefinition.deleteMany({ where: { brandId: brand.id } });
      await tx.growthAction.deleteMany({ where: { brandId: brand.id } });
      await tx.metricSnapshot.deleteMany({ where: { brandId: brand.id } });

      // Disconnect M2M without deleting shared campaigns/programs/teams
      await tx.brand.update({
        where: { id: brand.id },
        data: {
          campaigns: { set: [] },
          growthPrograms: { set: [] },
          activations: { set: [] },
          organizations: { set: [] },
          relationships: { set: [] },
          teams: { set: [] },
        },
      });

      await tx.brand.delete({ where: { id: brand.id } });
    });

    const afterBrand = await prisma.brand.findUnique({ where: { key: "acceptance-local" } });
    console.log(JSON.stringify({ status: "removed", before, afterPresent: Boolean(afterBrand) }, null, 2));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

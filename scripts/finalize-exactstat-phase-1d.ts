/**
 * Phase 1D finalization editorial updates for ExactStat on isolated local DB only.
 * Reseeds Brand Brain review proposals, updates Growth Brief DRAFT + Product Reality DRAFT notes/CTAs.
 * Does NOT approve Product Reality, activate Growth Brief, or apply Brand Brain.
 */
import { PrismaClient } from "@prisma/client";
import { baselineForBrandBrainProposal } from "../lib/command-center/brand-brain-apply";
import { brandBrainV2Proposals } from "../lib/command-center/brand-brain-v2-proposals";
import { updateGrowthBriefDraft } from "../lib/growth/strategy-store";
import { parseCentralInput } from "../lib/growth/time";
import { updateProductRealityDraft } from "../lib/product-reality/store";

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
    const brand = await prisma.brand.findUnique({
      where: { key: "exactstat" },
      include: {
        growthBriefs: { where: { status: "DRAFT" }, orderBy: { revision: "desc" }, take: 1 },
        productRealities: { where: { status: "DRAFT" }, orderBy: { revision: "desc" }, take: 1 },
      },
    });
    if (!brand) throw new Error("ExactStat brand not found");
    const actor = await prisma.user.findFirst({ where: { email: "admin@snglabs.com" }, select: { id: true, email: true } });
    if (!actor) throw new Error("admin@snglabs.com not found");

    const proposals = brandBrainV2Proposals.exactstat;
    let seeded = 0;
    for (const field of proposals) {
      const existing = await prisma.brandBrainFieldReview.findUnique({
        where: { brandId_fieldKey: { brandId: brand.id, fieldKey: field.fieldKey } },
        select: { decision: true, appliedAt: true },
      });
      if (existing?.decision === "APPLIED" || existing?.appliedAt) continue;
      if (existing?.decision === "APPROVED_FOR_WRITE") continue;
      const existingValue = baselineForBrandBrainProposal(brand, field.fieldKey, field.existingValue);
      await prisma.brandBrainFieldReview.upsert({
        where: { brandId_fieldKey: { brandId: brand.id, fieldKey: field.fieldKey } },
        create: {
          brandId: brand.id,
          fieldKey: field.fieldKey,
          existingValue,
          proposedValue: field.proposedValue,
          reason: field.reason,
          verificationDependency: field.verificationDependency,
          decision: "PENDING",
          updatedById: actor.id,
        },
        update: {
          existingValue,
          proposedValue: field.proposedValue,
          reason: field.reason,
          verificationDependency: field.verificationDependency,
          updatedById: actor.id,
          // Keep existing decision if still pending/approved/rejected; do not force PENDING overwrite of APPROVED_FOR_WRITE
        },
      });
      seeded += 1;
    }
    await prisma.auditEvent.create({
      data: {
        actorId: actor.id,
        action: "brand_brain_review.seed",
        entityType: "Brand",
        entityId: brand.id,
        metadata: { fieldCount: seeded, appliedToBrand: false, phase: "1D-finalization" },
      },
    });

    const draftBrief = brand.growthBriefs[0];
    if (!draftBrief) throw new Error("ExactStat DRAFT Growth Brief missing");
    const effectiveAt = parseCentralInput("2026-12-02");
    const reviewAt = parseCentralInput("2027-03-02");
    if (!effectiveAt || !reviewAt) throw new Error("Invalid strategy dates");

    await updateGrowthBriefDraft(prisma, {
      briefId: draftBrief.id,
      actorId: actor.id,
      content: {
        stage: "VALIDATION",
        priorityAudience:
          "Stat-focused fans participating in recurring exact-number prediction challenges; sports operators, gaming technology companies, teams, and fan engagement executives evaluating ExactStat.",
        marketId: null,
        geographyNotes: "United States initially.",
        offer:
          "Consumer offer: Predict the exact number and return to discover the result. Commercial offer: Explore the ExactStat demonstration and evaluate potential commercial applications.",
        activationDefinition:
          "Consumer activation: voluntary exact-number prediction through a supported channel (initially social comment/discussion unless ExactStat product participation is separately verified). Commercial activation: qualified inquiry, demonstration request, or substantive commercial evaluation conversation.",
        repeatDefinition: "A fan participates in another identifiable prediction campaign (repeat participation).",
        bottleneck: "Limited awareness and measurable evidence of consumer demand.",
        primaryMotion: "Recurring prediction campaigns supported by verified market data (Predict → Watch → Reveal → React → Return), with simulation education and targeted commercial outreach.",
        capacityNotes: "Founder-led operations supported by AI-assisted content generation and human approval.",
        effectiveAt,
        reviewAt,
        notes: [
          "Phase 1D finalization DRAFT (not CURRENT).",
          "Primary objective: Establish measurable consumer interest in exact-number sports predictions and convert evidence of that interest into commercial opportunities.",
          "Three complementary tracks: (1) consumer prediction participation; (2) commercial market innovation / operator evaluation; (3) potential F2P, sponsorship, and team loyalty applications (proposed).",
          "Flexible editorial guidance (not quotas): ~55% consumer prediction/result engagement; ~30% market education/simulation/commercial innovation; ~15% potential loyalty/fan-engagement applications.",
          "Lifecycle stage: public demonstration / commercial validation → nearest GrowthStage VALIDATION.",
          "Social comment predictions ≠ saved ExactStat product predictions. Product participation remains unverified; Product Reality publicParticipationAvailable stays false.",
          "Success indicators below are proposed goals, not established measured performance.",
          "Guardrails: Demo $ / simulation labeling; no real-money/customer-winnings/guaranteed-returns/unverified-integration claims.",
        ].join("\n\n"),
      },
    });

    await prisma.brandGrowthBrief.update({
      where: { id: draftBrief.id },
      data: {
        evidence: {
          strategyPeriodDays: 90,
          secondaryObjective: "Build commercial opportunities from demonstrated consumer interest; explore free-to-play engagement and loyalty applications as proposed only.",
          channelPriorities: "Primary: X and Instagram; secondary: Discord and TikTok.",
          contentCadence:
            "5–7 meaningful original opportunities per week when verified context exists. Flexible allocation ~55% consumer prediction/result engagement; ~30% education/simulation/commercial; ~15% potential loyalty applications. Not mandatory posting quotas.",
          successIndicators:
            "Prediction submissions (including identifiable social predictions), repeat participation, result engagement, demonstration visits, and qualified commercial conversations. Proposed goals — not established performance baselines.",
          readinessDependencies:
            "CURRENT Product Reality for authoritative demo claims; explicit Brand Brain apply after APPROVED_FOR_WRITE; no Buffer publishing until separately authorized.",
          participationDistinction:
            "Informal social comment predictions are allowed as discussion CTAs. Saved ExactStat product predictions, play, rewards, and account participation remain unverified and must not be claimed.",
          campaignTemplate:
            "Pregame prediction challenge → optional deadline reminder → verified final result reveal → simulated market recap → repeat participation invitation. Uses existing Campaign / Opportunity / Draft / publishing structures; no ExactStat-specific marketing system.",
          phase: "1D-finalization",
          goalsVsPerformance: "All success indicators are proposed goals for Dec 2, 2026–Mar 2, 2027. No measured baselines established in this DRAFT.",
        },
      },
    });

    const reality = brand.productRealities[0];
    if (!reality) throw new Error("ExactStat Product Reality DRAFT missing");
    await updateProductRealityDraft(prisma, {
      realityId: reality.id,
      actorId: actor.id,
      content: {
        readiness: reality.readiness,
        verifiedCapabilities: reality.verifiedCapabilities,
        knownLimitations: reality.knownLimitations,
        proposedFutureCapabilities: reality.proposedFutureCapabilities,
        unverifiedClaims: [
          ...reality.unverifiedClaims.filter((item) => !/public participation workflow/i.test(item)),
          "End-to-end public ExactStat product participation workflow (Account / My Positions exist; join/play/save/rewards not owner-verified). Informal social comment predictions are not product participation.",
        ],
        publicParticipationAvailable: false,
        publicParticipationNotes:
          "Product participation disabled. Social discussion CTAs (What's your exact number?; Drop your prediction in the comments; How close were you?) do not claim saved ExactStat predictions, play, or rewards. Explore/demo destination CTAs still require CURRENT Product Reality verification/approval before authoritative use.",
        verifiedDestinations: Array.isArray(reality.verifiedDestinations) ? (reality.verifiedDestinations as never) : [],
        approvedCtas: [
          "What's your exact number?",
          "Drop your prediction in the comments.",
          "How close were you?",
          "Explore the ExactStat demonstration.",
          "See how exact-outcome markets work.",
          "Explore simulation results.",
          "Contact us to discuss potential commercial applications.",
        ],
        trustedDataSources: reality.trustedDataSources,
        verifiedAt: reality.verifiedAt,
        notes:
          "Phase 1D finalization DRAFT. Preserves prior verification evidence. publicParticipationAvailable remains false. Social discussion ≠ product participation. Historical fingerprints, pari-mutuel terminology, and loyalty applications remain appropriately unverified/proposed.",
        evidence: {
          ...(typeof reality.evidence === "object" && reality.evidence ? (reality.evidence as object) : {}),
          phase: "1D-finalization",
          socialVsProductParticipation: "distinguished",
        },
      },
    });

    const brandAfter = await prisma.brand.findUnique({
      where: { id: brand.id },
      select: { brandBrainVersion: true, corePromise: true },
    });

    console.log(
      JSON.stringify(
        {
          database: "sng_growth_os_dev@localhost",
          brandId: brand.id,
          seededOrUpdatedReviews: seeded,
          proposalCount: proposals.length,
          growthBriefId: draftBrief.id,
          productRealityId: reality.id,
          brandBrainVersionUnchanged: brandAfter?.brandBrainVersion ?? null,
          corePromiseUnchanged: brandAfter?.corePromise,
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

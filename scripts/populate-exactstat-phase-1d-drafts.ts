/**
 * Phase 1D ExactStat editorial draft population (isolated local DB only).
 * Seeds Brand Brain V2 review rows, creates Product Reality DRAFT, updates Growth Brief DRAFT.
 * Does NOT approve Product Reality, activate Growth Brief, or apply Brand Brain writes.
 */
import { PrismaClient } from "@prisma/client";
import { baselineForBrandBrainProposal } from "../lib/command-center/brand-brain-apply";
import { brandBrainV2Proposals } from "../lib/command-center/brand-brain-v2-proposals";
import { updateGrowthBriefDraft } from "../lib/growth/strategy-store";
import { parseCentralInput } from "../lib/growth/time";
import { createProductRealityDraft } from "../lib/product-reality/store";

function assertIsolatedDatabase() {
  const raw = process.env.DATABASE_URL ?? "";
  const url = new URL(raw);
  if (!["localhost", "127.0.0.1"].includes(url.hostname)) {
    throw new Error(`REFUSE non-local DATABASE_URL host: ${url.hostname}`);
  }
  if (url.pathname.replace(/^\//, "") !== "sng_growth_os_dev") {
    throw new Error(`REFUSE unexpected database: ${url.pathname}`);
  }
}

async function main() {
  assertIsolatedDatabase();
  const prisma = new PrismaClient();
  try {
    const brand = await prisma.brand.findUnique({
      where: { key: "exactstat" },
      include: {
        growthBriefs: { where: { status: "DRAFT" }, orderBy: { revision: "desc" } },
        productRealities: { where: { status: "DRAFT" } },
        brainFieldReviews: true,
      },
    });
    if (!brand) throw new Error("ExactStat brand not found");

    const actor = await prisma.user.findFirst({
      where: { email: "admin@snglabs.com" },
      select: { id: true, email: true },
    });
    if (!actor) throw new Error("admin@snglabs.com user not found for audit actor");

    const proposals = brandBrainV2Proposals.exactstat;
    for (const field of proposals) {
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
        },
      });
    }
    await prisma.auditEvent.create({
      data: {
        actorId: actor.id,
        action: "brand_brain_review.seed",
        entityType: "Brand",
        entityId: brand.id,
        metadata: { fieldCount: proposals.length, appliedToBrand: false, phase: "1D" },
      },
    });

    if (brand.productRealities.length > 0) {
      throw new Error(`ExactStat already has ${brand.productRealities.length} DRAFT Product Reality row(s); refusing to create a duplicate`);
    }

    const verifiedAt = parseCentralInput("2026-12-02");
    const reality = await createProductRealityDraft(prisma, {
      brandId: brand.id,
      actorId: actor.id,
      content: {
        readiness: "PUBLIC_DEMO",
        verifiedCapabilities: [
          "Public simulation demonstration at exact-stat.com with explicit Demo $ / no real-money disclosure",
          "Player exact-stat markets (passing/rushing/receiving yards, points, saves, and related listed markets)",
          "Combined game outcome markets (e.g. total points / total goals)",
          "Exact-number board selection and supported range selection (range splits stake across exact results; overflow buckets such as 400+ are separate exact outcomes)",
          "Simulated Demo Pool liquidity with calculated Demo $ returns after disclosed operator fee",
          "Finalized market results with official finals and hypothetical Demo $1 return illustrations from frozen books",
          "Recurring market demonstrations across multiple events and dates on the public Markets board",
        ],
        knownLimitations: [
          "Financial results are simulated; Demo $ has no cash value",
          "No actual customer winnings may be claimed",
          "Commercial operator integrations are not confirmed",
          "Team loyalty and rewards integrations are not confirmed",
          "Real-money wagering availability must not be claimed",
          "Licensed multi-operator shared-liquidity network described on the homepage is a vision, not an operating market",
        ],
        proposedFutureCapabilities: [
          "Free-to-play exact-number contests",
          "Team loyalty points and rewards",
          "Sponsored fan engagement",
          "Commercial operator licensing and integrations",
          "Expanded statistic and sport coverage",
        ],
        unverifiedClaims: [
          "Historical statistical fingerprints as a standalone marketing-ready capability — page payloads reference historicalFingerprints, but a dedicated public fingerprint storytelling surface was not independently verified for claim language",
          "Explicit 'pari-mutuel' branding/terminology — simulated pool mechanics and calculated returns are visible, but the public site does not use that term",
          "End-to-end public participation workflow (Account / My Positions routes exist; join/play eligibility and guest vs account requirements are not owner-verified)",
          "Season-long / championship markets as actively settling public demonstrations beyond listing — season-long finals category currently shows no finalized markets",
        ],
        publicParticipationAvailable: false,
        publicParticipationNotes:
          "Leave participation CTAs disabled until owner verifies the public demo participation workflow. Public nav exposes Account and My Positions (HTTP 200), but signup/play completion was not verified in Phase 1D.",
        verifiedDestinations: [
          {
            url: "https://exact-stat.com",
            label: "ExactStat homepage",
            purpose: "Public simulation demonstration marketing site (Beyond Binary; Demo $ disclosure)",
            verifiedAt: "2026-12-02",
          },
          {
            url: "https://exact-stat.com/markets",
            label: "Markets board",
            purpose: "Browse open/listed player, game, and season/championship simulation markets",
            verifiedAt: "2026-12-02",
          },
          {
            url: "https://exact-stat.com/results",
            label: "Final outcomes",
            purpose: "Finalized simulation results with hypothetical Demo $ illustrations",
            verifiedAt: "2026-12-02",
          },
          {
            url: "https://exact-stat.com/how-it-works",
            label: "How it works",
            purpose: "Explain exact/range selection, Demo Pool, calculated returns, and simulation disclosure",
            verifiedAt: "2026-12-02",
          },
        ],
        approvedCtas: [
          "Explore the ExactStat demonstration.",
          "See how exact-outcome markets work.",
          "Explore simulation results.",
          "Predict the exact number in the comments.",
          "Contact us to discuss potential commercial applications.",
        ],
        trustedDataSources: [
          "Reviewed ExactStat market records on exact-stat.com/markets",
          "Finalized simulation results on exact-stat.com/results",
          "Market detail frozen-book / Demo Pool disclosures on public market pages",
          "Historical fingerprint records (only when a specific reviewed source is attached to the claim)",
          "Verified sports results used for settlement context",
          "Owner-approved documentation and CURRENT Product Reality (once approved)",
        ],
        verifiedAt,
        notes:
          "Phase 1D DRAFT for owner review. Readiness PUBLIC_DEMO reflects observed public simulation surfaces as of 2026-12-02 CT. Capabilities listed as verified were observed on public ExactStat pages; candidates that could not be fully evidenced remain under unverifiedClaims. publicParticipationAvailable stays false. Do not treat this DRAFT as marketing fact until approved CURRENT.",
        evidence: {
          phase: "1D",
          checkedAtCentral: "2026-12-02",
          surfaces: ["/", "/markets", "/results", "/how-it-works", "/markets/patrick-mahomes-passing-yards-chiefs-at-rams"],
          http: {
            home: 200,
            markets: 200,
            results: 200,
            howItWorks: 200,
            account: 200,
            positions: 200,
          },
        },
      },
    });

    const draftBrief = brand.growthBriefs[0];
    if (!draftBrief) throw new Error("ExactStat DRAFT Growth Brief not found");
    if (draftBrief.status !== "DRAFT") throw new Error("Expected DRAFT Growth Brief");

    const effectiveAt = parseCentralInput("2026-12-02");
    const reviewAt = parseCentralInput("2027-03-02");
    if (!effectiveAt || !reviewAt) throw new Error("Failed to parse strategy dates");

    await updateGrowthBriefDraft(prisma, {
      briefId: draftBrief.id,
      actorId: actor.id,
      content: {
        stage: "VALIDATION",
        priorityAudience:
          "Sports operators, gaming technology companies, teams, fan engagement executives, and stat-focused fans engaging the public simulation demonstration.",
        marketId: null,
        geographyNotes: "United States initially.",
        offer:
          "Explore a functioning demonstration of exact-outcome markets and discuss potential commercial and fan engagement applications.",
        activationDefinition:
          "Qualified commercial inquiry, demonstration request, or substantive evaluation conversation.",
        repeatDefinition: "Returning demonstration visits, repeat engagement, or continued commercial discussions.",
        bottleneck: "Limited awareness, commercial exposure, and verified audience adoption.",
        primaryMotion:
          "Simulation showcases, educational content, exact-number discussions, and targeted commercial outreach.",
        capacityNotes: "Founder-led operations supported by AI-assisted content generation and human approval.",
        effectiveAt,
        reviewAt,
        notes: [
          "Phase 1D reconciled DRAFT (not CURRENT).",
          "Lifecycle intent: public demonstration / commercial validation.",
          "Nearest supported GrowthStage enum value: VALIDATION (labels as Validation). Documented mismatch: there is no PUBLIC_DEMO GrowthStage; Product Reality readiness PUBLIC_DEMO is the product-readiness counterpart.",
          "Secondary objective (evidence): Build fan awareness and explore free-to-play engagement and loyalty applications (proposed — not verified capabilities).",
          "Proposed goals are not established performance. Do not invent traction metrics.",
          "Removed obsolete prototype-only / no-public-destination strategy language from this active DRAFT. Prior wording remains recoverable via growth_brief.edit audit metadata and previous notes in audit history where captured.",
          "Guardrails: simulation labeling; no real-money/customer-winnings/guaranteed-returns/unverified-integration claims.",
          "Readiness dependency: owner-approved CURRENT Product Reality for authoritative demo claims; Brand Brain apply step remains separate after V2 decisions.",
        ].join("\n\n"),
      },
    });

    await prisma.brandGrowthBrief.update({
      where: { id: draftBrief.id },
      data: {
        evidence: {
          strategyPeriodDays: 90,
          secondaryObjective:
            "Build fan awareness and explore free-to-play engagement and loyalty applications (proposed applications — not established capabilities).",
          channelPriorities: "Primary: X and Instagram; secondary: Discord and TikTok.",
          contentCadence:
            "5–7 meaningful original content opportunities per week, conditional on verified context (open/finalized markets, trusted results, or owner-approved commercial talking points). No invented volume.",
          successIndicators:
            "Qualified conversations, demonstration requests, website visits, meaningful engagement, and pilot discussions. These are proposed indicators, not established performance baselines.",
          readinessDependencies:
            "CURRENT Product Reality with verified exact-stat.com simulation labeling; owner Brand Brain V2 apply after decisions; no Buffer publishing until separately authorized.",
          phase: "1D",
          goalsVsPerformance:
            "All success indicators above are proposed goals for the 90-day horizon. No CURRENT brief performance baselines are established in this DRAFT.",
        },
      },
    });

    const summary = {
      database: "sng_growth_os_dev@localhost",
      brandId: brand.id,
      actor: actor.email,
      brainReviewFields: proposals.length,
      productReality: { id: reality.id, revision: reality.revision, status: reality.status, readiness: reality.readiness },
      growthBrief: { id: draftBrief.id, revision: draftBrief.revision, status: "DRAFT", stage: "VALIDATION" },
      appliedBrandBrain: false,
      approvedProductReality: false,
      activatedGrowthBrief: false,
    };
    console.log(JSON.stringify(summary, null, 2));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

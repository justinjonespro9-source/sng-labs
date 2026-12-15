/**
 * Final ExactStat Product Reality reconciliation from owner-supplied production verification
 * dated 2026-12-02 ~9:43–9:46 PM CST. Isolated local DB only.
 * Does NOT approve Product Reality, activate Growth Brief, or apply Brand Brain.
 */
import { PrismaClient } from "@prisma/client";
import { baselineForBrandBrainProposal } from "../lib/command-center/brand-brain-apply";
import { brandBrainV2Proposals } from "../lib/command-center/brand-brain-v2-proposals";
import { updateGrowthBriefDraft } from "../lib/growth/strategy-store";
import { parseCentralInput } from "../lib/growth/time";
import { updateProductRealityDraft } from "../lib/product-reality/store";

const PROVENANCE_REF = "ops/sng-labs-command-center/exactstat-product-reality-2026-12-02.md";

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
        metadata: {
          fieldCount: seeded,
          appliedToBrand: false,
          phase: "product-reality-reconciliation-2026-12-02",
          provenance: {
            type: "owner_supplied_verification",
            referencePath: PROVENANCE_REF,
            inspectedInThisRepository: false,
            verifiedAtCentralApprox: "2026-12-02 21:43–21:46 CST",
          },
        },
      },
    });

    const reality = brand.productRealities[0];
    if (!reality || reality.status !== "DRAFT") throw new Error("ExactStat Product Reality DRAFT missing");

    const verifiedAt = parseCentralInput("2026-12-02");
    await updateProductRealityDraft(prisma, {
      realityId: reality.id,
      actorId: actor.id,
      content: {
        readiness: "PUBLIC_DEMO",
        verifiedCapabilities: [
          "Live Demo $ / simulated-liquidity exact-outcome market demonstration (not a sportsbook)",
          "Public market browsing on exact-stat.com/markets",
          "Player exact-stat markets",
          "Combined game outcome markets",
          "Exact-number and range selection interfaces",
          "The Pocket and simulated return estimates",
          "Scheduled market locking, frozen pools, and finalization",
          "Simulated pari-mutuel calculations using seeded liquidity and a 15% takeout",
          "Finalized market results and calculated Demo $ returns",
          "Public historical statistical fingerprints for limited supported players and statistics (not universal across all players/sports/stats)",
        ],
        knownLimitations: [
          "New Demo $ positions are paused",
          "New cookie-based demo profiles are paused",
          "No public login or account signup workflow should be advertised",
          "Season and Championship markets are examples only and not currently open",
          "Public Fan Challenge is not available",
          "No actual cash, prizes, or loyalty rewards",
          "No public team integrations",
          "No verified real-money operator deployment",
          "Real-money commercial applications remain future possibilities",
          "Demo $ has no cash value; ExactStat does not accept real-money wagers or pay real-money winnings",
        ],
        proposedFutureCapabilities: [
          "Resumed Demo $ product participation (when unpaused and verified)",
          "Free-to-play exact-number contests",
          "Team loyalty points and rewards",
          "Sponsored fan engagement",
          "Commercial operator licensing and integrations",
          "Expanded statistic and sport coverage",
          "Broader fingerprint coverage beyond currently supported players/statistics",
        ],
        unverifiedClaims: [
          "Universal historical fingerprints across all players, sports, or statistics — not claimed; only limited supported players/statistics are verified",
          "Current ability for public visitors to place or save new Demo $ positions — paused as of 2026-12-02 verification",
          "Public login / account signup availability — must not be advertised",
          "Open Season/Championship markets — examples only, not currently open",
          "Fan Challenge availability — not available",
          "Public team integrations, cash/prizes/loyalty rewards, or real-money operator deployment — not verified",
        ],
        publicParticipationAvailable: false,
        publicParticipationNotes:
          "Product participation disabled. Distinguish: (1) informal social participation (prediction questions/comments/discussion/result reveals) — allowed as discussion CTAs; (2) Demo $ product participation — currently paused; (3) commercial operator/team participation — future potential. Do not imply visitors can currently place or save Demo $ positions.",
        verifiedDestinations: [
          {
            url: "https://exact-stat.com",
            label: "ExactStat homepage",
            purpose: "Public Demo $ exact-outcome market demonstration (Beyond Binary; not a sportsbook)",
            verifiedAt: "2026-12-02",
          },
          {
            url: "https://exact-stat.com/markets",
            label: "Markets board",
            purpose: "Browse public player and combined game outcome simulation markets",
            verifiedAt: "2026-12-02",
          },
          {
            url: "https://exact-stat.com/results",
            label: "Final outcomes",
            purpose: "Finalized simulation results and calculated Demo $ returns",
            verifiedAt: "2026-12-02",
          },
          {
            url: "https://exact-stat.com/how-it-works",
            label: "How it works",
            purpose: "Explain exact/range selection, Demo Pool, The Pocket, returns, and simulation disclosure",
            verifiedAt: "2026-12-02",
          },
          {
            url: "https://exact-stat.com/demo-disclosure",
            label: "Demo disclosure",
            purpose: "Official Demo $ / simulation disclosure",
            verifiedAt: "2026-12-02",
          },
          {
            url: "https://exact-stat.com/operators",
            label: "Operators",
            purpose: "Commercial operator evaluation / inquiry surface",
            verifiedAt: "2026-12-02",
          },
        ],
        approvedCtas: [
          "What's your exact number?",
          "Drop your prediction in the comments.",
          "How close were you?",
          "Explore the ExactStat demonstration.",
          "See how exact-outcome markets work.",
          "Explore simulation results.",
          "Contact us to discuss potential commercial applications.",
        ],
        trustedDataSources: [
          "Owner-supplied ExactStat production verification 2026-12-02 (~9:43–9:46 PM CST)",
          `Referenced ExactStat agent report path (not inspected in sng-labs repo): ${PROVENANCE_REF}`,
          "Reviewed ExactStat market records on exact-stat.com/markets",
          "Finalized simulation results on exact-stat.com/results",
          "Demo disclosure and how-it-works public pages",
          "Limited supported historical fingerprint surfaces (player/stat specific)",
          "Verified sports results used for settlement context",
          "Owner-approved documentation and CURRENT Product Reality (once approved)",
        ],
        verifiedAt,
        notes: [
          "Final Product Reality reconciliation DRAFT (not CURRENT).",
          "Readiness PUBLIC_DEMO retained; publicParticipationAvailable remains false.",
          "Dated verification evidence (not permanent Brand Brain facts): production verification observed 17 open and 140 finalized markets on 2026-12-02.",
          "Commercial inquiries: info@snglabs.com.",
          "Provenance: owner-supplied verification findings. The referenced report path was unavailable within the sng-labs repository and was not inspected here.",
        ].join("\n\n"),
        evidence: {
          phase: "product-reality-reconciliation-2026-12-02",
          provenance: {
            type: "owner_supplied_verification",
            referencePath: PROVENANCE_REF,
            inspectedInThisRepository: false,
            verifiedAtCentralApprox: "2026-12-02 21:43–21:46 CST",
            source: "ExactStat project agent read-only production verification relayed by owner",
          },
          datedMarketSnapshot: {
            observedAtCentral: "2026-12-02",
            openMarkets: 17,
            finalizedMarkets: 140,
            note: "Dated verification evidence only — not a permanent Brand Brain fact",
          },
          participationLevels: {
            informalSocial: "allowed as discussion CTAs",
            demoProduct: "paused",
            commercialOperatorOrTeam: "future potential",
          },
        },
      },
    });

    const brief = brand.growthBriefs[0];
    if (!brief || brief.status !== "DRAFT") throw new Error("ExactStat Growth Brief DRAFT missing");
    const effectiveAt = parseCentralInput("2026-12-02");
    const reviewAt = parseCentralInput("2027-03-02");
    if (!effectiveAt || !reviewAt) throw new Error("Invalid strategy dates");

    await updateGrowthBriefDraft(prisma, {
      briefId: brief.id,
      actorId: actor.id,
      content: {
        stage: "VALIDATION",
        priorityAudience:
          "Stat-focused fans engaging recurring exact-number prediction challenges (primarily social while Demo $ position placement is paused); sports operators, gaming technology companies, teams, and fan engagement executives evaluating ExactStat.",
        marketId: null,
        geographyNotes: "United States initially.",
        offer:
          "Consumer offer: Predict the exact number and return to discover the result (social discussion while Demo $ product placement is paused). Commercial offer: Explore the ExactStat demonstration and evaluate potential commercial applications (exact-stat.com/operators · info@snglabs.com).",
        activationDefinition:
          "Consumer activation: voluntary exact-number prediction through a supported social channel. Do not treat paused Demo $ position placement as an active activation path. Commercial activation: qualified inquiry, demonstration request, or substantive commercial evaluation conversation.",
        repeatDefinition: "A fan participates in another identifiable prediction campaign (repeat social participation). Measure social predictions separately from Demo $ product submissions.",
        bottleneck: "Limited awareness and measurable evidence of consumer demand.",
        primaryMotion:
          "Recurring prediction campaigns supported by verified market data (Predict → Watch → Reveal → React → Return), with simulation education and targeted commercial outreach. Flexible editorial guidance ~55% consumer participation/result engagement; ~30% commercial innovation/product education; ~15% potential team fan engagement/loyalty applications.",
        capacityNotes: "Founder-led operations supported by AI-assisted content generation and human approval.",
        effectiveAt,
        reviewAt,
        notes: [
          "Phase 1D final Product Reality reconciliation DRAFT (not CURRENT).",
          "Primary objective unchanged: establish measurable consumer interest in exact-number sports predictions and convert evidence of that interest into commercial opportunities.",
          "Demo $ product participation is paused as of 2026-12-02 verification — do not invent product submissions, return visits, commercial interest, or customer activity.",
          "Social predictions must be measured separately from Demo $ product submissions.",
          "Dated market counts (17 open / 140 finalized on 2026-12-02) are verification evidence only, not permanent strategy facts.",
          "Lifecycle stage remains VALIDATION (public demonstration / commercial validation).",
          "Provenance reference (not inspected in this repo): ops/sng-labs-command-center/exactstat-product-reality-2026-12-02.md",
        ].join("\n\n"),
      },
    });

    await prisma.brandGrowthBrief.update({
      where: { id: brief.id },
      data: {
        evidence: {
          strategyPeriodDays: 90,
          secondaryObjective: "Build commercial opportunities from demonstrated consumer interest; explore free-to-play engagement and loyalty applications as future possibilities only.",
          channelPriorities: "Primary: X and Instagram; secondary: Discord and TikTok.",
          contentCadence:
            "5–7 meaningful original opportunities per week when verified context exists. Flexible allocation ~55% consumer prediction/result engagement; ~30% education/simulation/commercial; ~15% potential loyalty applications. Not mandatory posting quotas.",
          successIndicators:
            "Social prediction submissions, repeat social participation, result engagement, demonstration visits, and qualified commercial conversations. Proposed goals — not established performance. Measure social predictions separately from Demo $ product submissions (currently paused).",
          readinessDependencies:
            "CURRENT Product Reality for authoritative demo claims; explicit Brand Brain apply after APPROVED_FOR_WRITE; no Buffer publishing until separately authorized.",
          participationDistinction:
            "Informal social participation allowed. Demo product participation paused. Commercial operator/team participation is future potential.",
          provenance: {
            type: "owner_supplied_verification",
            referencePath: PROVENANCE_REF,
            inspectedInThisRepository: false,
            verifiedAtCentralApprox: "2026-12-02 21:43–21:46 CST",
          },
          phase: "product-reality-reconciliation-2026-12-02",
          goalsVsPerformance: "All success indicators are proposed goals for Dec 2, 2026–Mar 2, 2027. No measured baselines established in this DRAFT.",
        },
      },
    });

    const brandAfter = await prisma.brand.findUnique({
      where: { id: brand.id },
      select: { corePromise: true, brandBrainVersion: true },
    });
    const realityAfter = await prisma.brandProductReality.findUnique({ where: { id: reality.id } });
    const briefAfter = await prisma.brandGrowthBrief.findUnique({ where: { id: brief.id } });

    console.log(
      JSON.stringify(
        {
          database: "sng_growth_os_dev@localhost",
          brandId: brand.id,
          reviewFieldsUpdated: seeded,
          productReality: {
            id: realityAfter?.id,
            status: realityAfter?.status,
            readiness: realityAfter?.readiness,
            participation: realityAfter?.publicParticipationAvailable,
            verifiedCount: realityAfter?.verifiedCapabilities.length,
            limitationCount: realityAfter?.knownLimitations.length,
            destinationCount: Array.isArray(realityAfter?.verifiedDestinations) ? realityAfter?.verifiedDestinations.length : 0,
          },
          growthBrief: { id: briefAfter?.id, status: briefAfter?.status, stage: briefAfter?.stage },
          brandBrainUnchanged: { version: brandAfter?.brandBrainVersion, corePromise: brandAfter?.corePromise },
          provenanceReference: PROVENANCE_REF,
          inspectedInThisRepository: false,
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

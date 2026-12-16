/**
 * Phase C Outreach Matrix local / isolated-rehearsal validation.
 * Refuses Production Neon host. Creates fictional fixtures only; cleans them up.
 * Does not seed Production or modify owner business records outside validation keys.
 */
import { resolve } from "node:path";
import { config as loadDotenv } from "dotenv";
import { PrismaClient } from "@prisma/client";
import { listCrmBrandOptions, EXPECTED_PORTFOLIO_BRAND_COUNT } from "../lib/command-center/crm-brands";
import { commercialLanes } from "../lib/crm/commercial-lanes";
import { loadOutreachMatrix, parseOutreachMatrixFilters } from "../lib/crm/outreach-matrix";
import { deriveOrgEngagement } from "../lib/crm/outreach-matrix-engagement";
import { buildOutreachMatrixSummary } from "../lib/crm/outreach-matrix-metrics";

const PRODUCTION_HOST_FRAGMENT = "ep-snowy-star-awqzs6ol";
const FIXTURE_PREFIX = "phase-c-validation";

function assertSafeTarget() {
  const raw = process.env.DATABASE_URL;
  if (!raw) throw new Error("DATABASE_URL missing");
  const url = new URL(raw);
  if (url.hostname.includes(PRODUCTION_HOST_FRAGMENT)) {
    throw new Error("REFUSE Production host — Phase C validation is local/rehearsal only");
  }
  return {
    host: url.hostname,
    db: url.pathname.replace(/^\//, "").split("?")[0],
    local: url.hostname === "localhost" || url.hostname === "127.0.0.1",
  };
}

async function main() {
  const envFile = process.env.CRM_PHASE_C_ENV_FILE || ".env.phase1a.local";
  loadDotenv({ path: resolve(process.cwd(), envFile), override: true });
  const identity = assertSafeTarget();
  const prisma = new PrismaClient();
  const stamp = Date.now();
  const createdOrgIds: string[] = [];
  const createdContactIds: string[] = [];
  const createdRelationshipIds: string[] = [];
  const createdCampaignIds: string[] = [];

  const failures: string[] = [];
  const pass = (name: string, ok: boolean, detail?: string) => {
    if (ok) console.log(`PASS ${name}${detail ? ` — ${detail}` : ""}`);
    else {
      failures.push(name);
      console.error(`FAIL ${name}${detail ? ` — ${detail}` : ""}`);
    }
  };

  try {
    console.log(JSON.stringify({ phase: "C", identity, commercialLanes: commercialLanes.length }));

    const brands = await listCrmBrandOptions(prisma);
    pass("nine_portfolio_brands", brands.length === EXPECTED_PORTFOLIO_BRAND_COUNT, `${brands.length}/${EXPECTED_PORTFOLIO_BRAND_COUNT}`);
    const brandByKey = new Map(brands.map((brand) => [brand.key, brand]));
    for (const key of [
      "sng-labs",
      "stadium-slop",
      "exactstat",
      "eyez-on-the-prize",
      "fantasytrack",
      "handicap-hero",
      "rank-eye-q",
      "team-m8tes",
      "vote-your-cast",
    ]) {
      pass(`brand_${key}`, Boolean(brandByKey.get(key)));
    }

    const beforeOrgs = await prisma.organization.count();

    const untouched = await prisma.organization.create({
      data: {
        key: `${FIXTURE_PREFIX}:untouched:${stamp}`,
        name: `${FIXTURE_PREFIX} Untouched Org ${stamp}`,
        type: "OTHER",
        notes: "phase-c-validation",
      },
    });
    createdOrgIds.push(untouched.id);

    const nonSports = await prisma.organization.create({
      data: {
        key: `${FIXTURE_PREFIX}:studio:${stamp}`,
        name: `${FIXTURE_PREFIX} VoteYourCast Studio ${stamp}`,
        type: "MEDIA",
        notes: "phase-c-validation-non-sports",
      },
    });
    createdOrgIds.push(nonSports.id);

    const operator = await prisma.organization.create({
      data: {
        key: `${FIXTURE_PREFIX}:operator:${stamp}`,
        name: `${FIXTURE_PREFIX} ExactStat Operator ${stamp}`,
        type: "PARTNER",
        notes: "phase-c-validation-operator",
      },
    });
    createdOrgIds.push(operator.id);

    const multipath = await prisma.organization.create({
      data: {
        key: `${FIXTURE_PREFIX}:multipath:${stamp}`,
        name: `${FIXTURE_PREFIX} Multipath Team ${stamp}`,
        type: "TEAM",
        franchiseLifecycle: "ACTIVE",
        notes: "phase-c-validation-multipath",
      },
    });
    createdOrgIds.push(multipath.id);

    const partnerOrg = await prisma.organization.create({
      data: {
        key: `${FIXTURE_PREFIX}:partner:${stamp}`,
        name: `${FIXTURE_PREFIX} Partner Org ${stamp}`,
        type: "PARTNER",
        notes: "phase-c-validation-partner",
      },
    });
    createdOrgIds.push(partnerOrg.id);

    const campaign = await prisma.campaign.create({
      data: {
        name: `${FIXTURE_PREFIX} Campaign ${stamp}`,
        status: "ACTIVE",
        objectiveType: "INDUSTRY_OUTREACH",
      },
    });
    createdCampaignIds.push(campaign.id);

    const voteBrand = brandByKey.get("vote-your-cast")!;
    const exactBrand = brandByKey.get("exactstat")!;

    const studioContact = await prisma.contact.create({
      data: {
        name: `${FIXTURE_PREFIX} Studio Contact ${stamp}`,
        organizationId: nonSports.id,
        department: "Business Development",
        employmentStatus: "CURRENT",
        informationSource: "phase-c-validation",
        productInterests: {
          create: {
            brandId: voteBrand.id,
            status: "INTERESTED",
            evidence: "validation expressed interest",
          },
        },
      },
    });
    createdContactIds.push(studioContact.id);

    const studioRel = await prisma.relationship.create({
      data: {
        name: `${FIXTURE_PREFIX} studio rel ${stamp}`,
        organizationId: nonSports.id,
        contactId: studioContact.id,
        stage: "INTRODUCED",
        nextAction: "Send VoteYourCast deck",
      },
    });
    createdRelationshipIds.push(studioRel.id);

    await prisma.relationshipActivity.create({
      data: {
        relationshipId: studioRel.id,
        contactId: studioContact.id,
        type: "INTRODUCTION",
        direction: "OUTBOUND",
        summary: "Introduced VoteYourCast (unattributed historical)",
      },
    });

    const operatorContact = await prisma.contact.create({
      data: {
        name: `${FIXTURE_PREFIX} Operator Contact ${stamp}`,
        organizationId: operator.id,
        department: "Product",
        employmentStatus: "CURRENT",
        informationSource: "phase-c-validation",
        productInterests: {
          create: {
            brandId: exactBrand.id,
            status: "INTRODUCED",
            evidence: "validation introduction only",
          },
        },
      },
    });
    createdContactIds.push(operatorContact.id);

    const operatorRel = await prisma.relationship.create({
      data: {
        name: `${FIXTURE_PREFIX} operator rel ${stamp}`,
        organizationId: operator.id,
        contactId: operatorContact.id,
        stage: "CONNECTED",
        campaignId: campaign.id,
        campaignLinks: { create: [{ campaignId: campaign.id, source: "VALIDATION" }] },
      },
    });
    createdRelationshipIds.push(operatorRel.id);

    // Historical activity without campaign attribution — must not count as campaign execution.
    await prisma.relationshipActivity.create({
      data: {
        relationshipId: operatorRel.id,
        contactId: operatorContact.id,
        type: "LINKEDIN",
        direction: "OUTBOUND",
        summary: "Pre-campaign outreach (unattributed)",
        occurredAt: new Date(Date.now() - 7 * 86400000),
      },
    });
    await prisma.relationshipActivity.create({
      data: {
        relationshipId: operatorRel.id,
        contactId: operatorContact.id,
        campaignId: campaign.id,
        type: "EMAIL",
        direction: "OUTBOUND",
        summary: "Campaign-attributed follow-up",
        occurredAt: new Date(),
      },
    });

    const requested = await prisma.contact.create({
      data: {
        name: `${FIXTURE_PREFIX} Requested ${stamp}`,
        organizationId: multipath.id,
        department: "Fan Engagement",
        employmentStatus: "CURRENT",
        informationSource: "phase-c-validation",
      },
    });
    createdContactIds.push(requested.id);
    const requestedRel = await prisma.relationship.create({
      data: {
        name: `${FIXTURE_PREFIX} requested rel ${stamp}`,
        organizationId: multipath.id,
        contactId: requested.id,
        stage: "CONNECTION_REQUESTED",
      },
    });
    createdRelationshipIds.push(requestedRel.id);

    const dnc = await prisma.contact.create({
      data: {
        name: `${FIXTURE_PREFIX} DNC ${stamp}`,
        organizationId: multipath.id,
        department: "Marketing",
        doNotContact: true,
        employmentStatus: "CURRENT",
        informationSource: "phase-c-validation",
      },
    });
    createdContactIds.push(dnc.id);
    const dncRel = await prisma.relationship.create({
      data: {
        name: `${FIXTURE_PREFIX} dnc rel ${stamp}`,
        organizationId: multipath.id,
        contactId: dnc.id,
        stage: "INTERESTED",
      },
    });
    createdRelationshipIds.push(dncRel.id);

    const activeAlt = await prisma.contact.create({
      data: {
        name: `${FIXTURE_PREFIX} Alt Path ${stamp}`,
        organizationId: multipath.id,
        department: "Corporate Partnerships",
        employmentStatus: "CURRENT",
        informationSource: "phase-c-validation",
      },
    });
    createdContactIds.push(activeAlt.id);
    const activeRel = await prisma.relationship.create({
      data: {
        name: `${FIXTURE_PREFIX} alt rel ${stamp}`,
        organizationId: multipath.id,
        contactId: activeAlt.id,
        stage: "IDENTIFIED",
        nextAction: "Research decision-maker",
        nextFollowUpAt: new Date(Date.now() - 86400000),
      },
    });
    createdRelationshipIds.push(activeRel.id);

    const partnerContact = await prisma.contact.create({
      data: {
        name: `${FIXTURE_PREFIX} Partner Contact ${stamp}`,
        organizationId: partnerOrg.id,
        employmentStatus: "CURRENT",
        informationSource: "phase-c-validation",
      },
    });
    createdContactIds.push(partnerContact.id);
    const partnerRel = await prisma.relationship.create({
      data: {
        name: `${FIXTURE_PREFIX} partner rel ${stamp}`,
        organizationId: partnerOrg.id,
        contactId: partnerContact.id,
        stage: "PARTNER",
      },
    });
    createdRelationshipIds.push(partnerRel.id);

    // --- Assertions ---
    const allTime = await loadOutreachMatrix(
      prisma,
      parseOutreachMatrixFilters({ q: FIXTURE_PREFIX, sort: "name", page: "1" }),
    );
    pass("fixture_population", allTime.summary.populationSize >= 5, String(allTime.summary.populationSize));
    pass("summary_not_page_only", allTime.summary.populationSize === allTime.total);

    const untouchedRow = allTime.rows.find((row) => row.organization.id === untouched.id) ||
      (await loadOutreachMatrix(prisma, parseOutreachMatrixFilters({ q: untouched.name }))).rows[0];
    // May be paginated out — fetch specifically
    const untouchedMatrix = await loadOutreachMatrix(
      prisma,
      parseOutreachMatrixFilters({ q: `${FIXTURE_PREFIX} Untouched` }),
    );
    pass(
      "untouched_org_present",
      untouchedMatrix.rows.some((row) => row.organization.id === untouched.id) &&
        untouchedMatrix.rows.find((row) => row.organization.id === untouched.id)?.engagement.currentEngagement ===
          "UNTOUCHED",
    );

    const requestMatrix = await loadOutreachMatrix(
      prisma,
      parseOutreachMatrixFilters({ q: `${FIXTURE_PREFIX} Multipath` }),
    );
    const multiRow = requestMatrix.rows.find((row) => row.organization.id === multipath.id);
    pass(
      "connection_request_tracked_separately",
      Boolean(multiRow && multiRow.connectionRequestedCount >= 1),
      multiRow ? `requested=${multiRow.connectionRequestedCount} connected=${multiRow.connectedContacts}` : "missing",
    );
    // Dedicated request-only evidence: CONNECTION_REQUESTED must not satisfy connection coverage alone.
    const requestOnlyEngagement = deriveOrgEngagement({
      personnelCount: 1,
      paths: [
        {
          stage: "CONNECTION_REQUESTED",
          doNotContact: false,
          employmentStatus: "CURRENT",
          lastDirection: null,
          hasAnyActivity: false,
          hasMeetingActivity: false,
          hasIntroductionActivity: false,
          productInterestStatuses: [],
          hasOwnerNextAction: false,
          nextFollowUpAt: null,
        },
      ],
    });
    pass(
      "connection_request_not_connected",
      requestOnlyEngagement.currentEngagement === "CONNECTION_REQUESTED" &&
        requestOnlyEngagement.pathCounts.connectedOrStronger === 0,
    );
    pass(
      "peak_vs_current_dnc",
      Boolean(
        multiRow &&
          multiRow.engagement.peakEngagement === "INTERESTED" &&
          multiRow.engagement.currentEngagement !== "INTERESTED",
      ),
      multiRow
        ? `${multiRow.engagement.currentEngagement}/${multiRow.engagement.peakEngagement}`
        : "missing row",
    );
    pass("not_commercially_exhausted", Boolean(multiRow && !multiRow.engagement.commerciallyExhausted));
    pass(
      "owner_action_precedence",
      Boolean(multiRow && multiRow.ownerNextActions.includes("Research decision-maker")),
    );
    pass("dnc_not_recommended", Boolean(multiRow && !multiRow.gaps.suggestions.some((s) => /do not contact/i.test(s.label))));

    const partnerMatrix = await loadOutreachMatrix(
      prisma,
      parseOutreachMatrixFilters({ q: `${FIXTURE_PREFIX} Partner Org` }),
    );
    const partnerRow = partnerMatrix.rows.find((row) => row.organization.id === partnerOrg.id);
    pass("partner_not_open_commercial", Boolean(partnerRow && partnerRow.securedPartnership && !partnerRow.openCommercialDiscussion));

    const nonSportsMatrix = await loadOutreachMatrix(
      prisma,
      parseOutreachMatrixFilters({ q: `${FIXTURE_PREFIX} VoteYourCast`, lane: "entertainment-media" }),
    );
    pass(
      "non_sports_without_league",
      nonSportsMatrix.rows.some(
        (row) => row.organization.id === nonSports.id && !row.organization.league && !row.organization.market,
      ),
    );
    pass(
      "voteyourcast_interest",
      nonSportsMatrix.productInterest.some((row) => row.brandKey === "vote-your-cast" && row.orgsInterested >= 1),
    );

    const campaignAllTimeInterest = await loadOutreachMatrix(
      prisma,
      parseOutreachMatrixFilters({ q: FIXTURE_PREFIX, scope: "campaign", campaignId: campaign.id }),
    );
    pass(
      "campaign_membership_vs_activity",
      campaignAllTimeInterest.summary.campaignMembers >= 1 &&
        campaignAllTimeInterest.summary.withAttributedCampaignActivity >= 1,
    );
    pass(
      "product_interest_not_campaign_attributed",
      campaignAllTimeInterest.productInterest.every((row) => row.campaignAttributed === false),
    );

    const gamingLane = await loadOutreachMatrix(
      prisma,
      parseOutreachMatrixFilters({ q: FIXTURE_PREFIX, lane: "sports-gaming", brandId: exactBrand.id }),
    );
    pass("exactstat_operator_lane", gamingLane.rows.some((row) => row.organization.id === operator.id));

    // Pagination integrity: metrics on page 2 still reflect full population when filtered set > page size
    const pageCheck = buildOutreachMatrixSummary(
      Array.from({ length: 55 }, (_, index) => {
        const engagement = deriveOrgEngagement({
          personnelCount: index % 2,
          paths: [],
        });
        return {
          id: String(index),
          engagement,
          hasPersonnel: index % 2 === 1,
          connectionRequestedOnly: false,
          hasAttributedCampaignActivity: false,
          isCampaignMember: false,
          productsIntroduced: [],
          productsInterested: [],
          openCommercialDiscussion: false,
          securedPartnership: false,
          overdueFollowUps: 0,
        };
      }),
    );
    pass("pagination_metric_helper_full_population", pageCheck.populationSize === 55 && pageCheck.withPersonnel === 27);

    const afterOrgs = await prisma.organization.count();
    pass("orgs_increased_by_fixtures", afterOrgs === beforeOrgs + createdOrgIds.length, `${beforeOrgs} -> ${afterOrgs}`);

    console.log(
      JSON.stringify({
        summary: allTime.summary,
        peakHistoryLimitation: allTime.peakHistoryLimitation,
        scopeNote: campaignAllTimeInterest.scopeNote,
      }),
    );
  } finally {
    // Cleanup fixtures only
    if (createdRelationshipIds.length) {
      await prisma.relationshipActivity.deleteMany({ where: { relationshipId: { in: createdRelationshipIds } } });
      await prisma.relationshipCampaign.deleteMany({ where: { relationshipId: { in: createdRelationshipIds } } });
      await prisma.relationship.deleteMany({ where: { id: { in: createdRelationshipIds } } });
    }
    if (createdContactIds.length) {
      await prisma.contactProductInterest.deleteMany({ where: { contactId: { in: createdContactIds } } });
      await prisma.contact.deleteMany({ where: { id: { in: createdContactIds } } });
    }
    if (createdOrgIds.length) {
      await prisma.organization.deleteMany({ where: { id: { in: createdOrgIds } } });
    }
    if (createdCampaignIds.length) {
      await prisma.campaign.deleteMany({ where: { id: { in: createdCampaignIds } } });
    }
    await prisma.$disconnect();
  }

  if (failures.length) {
    console.error(JSON.stringify({ ok: false, failures }));
    process.exit(1);
  }
  console.log(JSON.stringify({ ok: true, failures: [] }));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

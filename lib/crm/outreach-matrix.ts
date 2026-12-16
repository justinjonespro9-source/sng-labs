import type { Prisma, PrismaClient } from "@prisma/client";
import { listCrmBrandOptions } from "@/lib/command-center/crm-brands";
import {
  applyOutreachPreset,
  buildOutreachMatrixStructuralWhere,
  OUTREACH_MATRIX_PAGE_SIZE,
  type OutreachMatrixFilters,
  type OutreachStatusFilter,
} from "./outreach-matrix-filters";
import {
  deriveOrgEngagement,
  deriveOrgGaps,
  orgEngagementLevels,
  type OrgEngagementLevel,
  type PathEvidenceInput,
} from "./outreach-matrix-engagement";
import {
  buildOutreachMatrixSummary,
  emptyProductInterestRollup,
  type OutreachMatrixOrgMetricSource,
  type OutreachMatrixSummary,
  type ProductInterestRollup,
} from "./outreach-matrix-metrics";

export {
  applyOutreachPreset,
  buildOutreachMatrixStructuralWhere,
  OUTREACH_MATRIX_PAGE_SIZE,
  outreachMatrixHref,
  parseOutreachMatrixFilters,
  type OutreachFollowUpFilter,
  type OutreachMatrixFilters,
  type OutreachMatrixSort,
  type OutreachScope,
  type OutreachStatusFilter,
} from "./outreach-matrix-filters";

function matchesOutreachStatus(
  status: OutreachStatusFilter,
  source: OutreachMatrixOrgMetricSource,
  overdue: number,
): boolean {
  if (!status) return true;
  const { engagement } = source;
  switch (status) {
    case "untouched":
      return engagement.currentEngagement === "UNTOUCHED";
    case "personnel":
      return source.hasPersonnel;
    case "no_contacts":
      return !source.hasPersonnel;
    case "connection_requested":
      return engagement.pathCounts.connectionRequested > 0;
    case "connected":
    case "has_connections":
      return engagement.pathCounts.connectedOrStronger > 0;
    case "introduced":
      return engagement.pathCounts.introduced > 0;
    case "awaiting":
      return engagement.pathCounts.awaitingResponse > 0;
    case "engaged":
      return engagement.pathCounts.engaged > 0;
    case "interested":
      return engagement.pathCounts.interested > 0;
    case "meeting":
      return engagement.pathCounts.meetingScheduled > 0;
    case "demo":
      return engagement.pathCounts.demonstrationCompleted > 0;
    case "pilot":
      return engagement.pathCounts.pilotDiscussion > 0;
    case "partnership":
      return engagement.hasSecuredPartnership;
    case "open_commercial":
      return engagement.hasOpenCommercialDiscussion;
    case "overdue":
      return overdue > 0;
    default:
      return true;
  }
}

export type OutreachMatrixRow = {
  organization: {
    id: string;
    name: string;
    type: string;
    franchiseLifecycle: string | null;
    market: { id: string; name: string } | null;
    /** Resolved from Organization.league, else primaryTeam/teams league bridge. */
    league: { id: string; name: string; code: string } | null;
  };
  engagement: ReturnType<typeof deriveOrgEngagement>;
  personnelCount: number;
  connectedContacts: number;
  introducedContacts: number;
  respondedContacts: number;
  interestedContacts: number;
  productsIntroduced: Array<{ id: string; name: string; key: string }>;
  productsInterested: Array<{ id: string; name: string; key: string }>;
  meetingsScheduled: number;
  demonstrationsCompleted: number;
  openCommercialDiscussion: boolean;
  securedPartnership: boolean;
  lastActivityAt: Date | null;
  nextFollowUpAt: Date | null;
  ownerNextActions: string[];
  gaps: ReturnType<typeof deriveOrgGaps>;
  isCampaignMember: boolean;
  hasAttributedCampaignActivity: boolean;
  connectionRequestedCount: number;
};

export type OutreachMatrixResult = {
  filters: OutreachMatrixFilters;
  rows: OutreachMatrixRow[];
  summary: OutreachMatrixSummary;
  productInterest: ProductInterestRollup[];
  total: number;
  totalPages: number;
  activeTeamDenominator: number | null;
  peakHistoryLimitation: string;
  scopeNote: string;
};

const RELEVANT_DEPTS_DEFAULT = [
  "Fan Engagement",
  "Fan Experience",
  "Corporate Partnerships",
  "Marketing",
  "Digital Strategy",
  "Executive Leadership",
  "Business Development",
];

export async function loadOutreachMatrix(
  db: PrismaClient,
  rawFilters: OutreachMatrixFilters,
  now = new Date(),
): Promise<OutreachMatrixResult> {
  const filters = applyOutreachPreset(rawFilters);
  const structuralWhere = buildOutreachMatrixStructuralWhere(filters);
  const campaignScoped = filters.scope === "campaign" && Boolean(filters.campaignId);

  const organizations = await db.organization.findMany({
    where: structuralWhere,
    select: {
      id: true,
      name: true,
      type: true,
      franchiseLifecycle: true,
      market: { select: { id: true, name: true } },
      league: { select: { id: true, name: true, code: true } },
      primaryTeam: { select: { canonicalLeague: { select: { id: true, name: true, code: true } } } },
      teams: {
        take: 1,
        select: { canonicalLeague: { select: { id: true, name: true, code: true } } },
      },
    },
    orderBy: { name: "asc" },
  });

  const orgIds = organizations.map((org) => org.id);

  if (orgIds.length === 0) {
    return {
      filters,
      rows: [],
      summary: buildOutreachMatrixSummary([]),
      productInterest: [],
      total: 0,
      totalPages: 1,
      activeTeamDenominator: null,
      peakHistoryLimitation:
        "Peak engagement uses current relationship stage snapshots and dated activities. No stage-transition history table exists; unsupported historical states are not reconstructed.",
      scopeNote: campaignScoped
        ? "Campaign scope: activity counts require RelationshipActivity.campaignId attribution. Membership ≠ execution."
        : "All-time CRM coverage across brands and campaigns.",
    };
  }

  const [contacts, relationships, brands] = await Promise.all([
    db.contact.findMany({
      where: { organizationId: { in: orgIds } },
      select: {
        id: true,
        organizationId: true,
        department: true,
        doNotContact: true,
        employmentStatus: true,
        productInterests: {
          select: {
            brandId: true,
            status: true,
            brand: { select: { id: true, name: true, key: true } },
          },
        },
      },
    }),
    db.relationship.findMany({
      where: { organizationId: { in: orgIds } },
      select: {
        id: true,
        organizationId: true,
        contactId: true,
        stage: true,
        nextAction: true,
        nextFollowUpAt: true,
        lastOutreachAt: true,
        campaignId: true,
        campaignLinks: { select: { campaignId: true } },
        contact: {
          select: {
            id: true,
            doNotContact: true,
            employmentStatus: true,
            department: true,
            productInterests: {
              select: {
                brandId: true,
                status: true,
                brand: { select: { id: true, name: true, key: true } },
              },
            },
          },
        },
      },
    }),
    listCrmBrandOptions(db),
  ]);

  const relationshipIds = relationships.map((row) => row.id);

  const activityWhereBase: Prisma.RelationshipActivityWhereInput = {
    relationshipId: { in: relationshipIds },
  };
  if (campaignScoped) {
    activityWhereBase.campaignId = filters.campaignId;
  }

  const [latestActivities, meetingActivities, introActivities, campaignMemberOrgs] = await Promise.all([
    relationshipIds.length
      ? db.relationshipActivity.groupBy({
          by: ["relationshipId"],
          where: activityWhereBase,
          _max: { occurredAt: true },
        })
      : Promise.resolve([]),
    relationshipIds.length
      ? db.relationshipActivity.groupBy({
          by: ["relationshipId"],
          where: { ...activityWhereBase, type: "MEETING" },
          _count: { _all: true },
        })
      : Promise.resolve([]),
    relationshipIds.length
      ? db.relationshipActivity.groupBy({
          by: ["relationshipId"],
          where: { ...activityWhereBase, type: "INTRODUCTION" },
          _count: { _all: true },
        })
      : Promise.resolve([]),
    filters.campaignId
      ? db.organization.findMany({
          where: {
            id: { in: orgIds },
            OR: [
              { campaigns: { some: { id: filters.campaignId } } },
              {
                relationships: {
                  some: {
                    OR: [
                      { campaignId: filters.campaignId },
                      { campaignLinks: { some: { campaignId: filters.campaignId } } },
                      { activations: { some: { campaignId: filters.campaignId } } },
                    ],
                  },
                },
              },
            ],
          },
          select: { id: true },
        })
      : Promise.resolve([]),
  ]);

  const latestAt = new Map(latestActivities.map((row) => [row.relationshipId, row._max.occurredAt]));
  const meetingSet = new Set(meetingActivities.map((row) => row.relationshipId));
  const introSet = new Set(introActivities.map((row) => row.relationshipId));
  const campaignMemberSet = new Set(campaignMemberOrgs.map((row) => row.id));

  const latestDirectionRows =
    latestAt.size > 0
      ? await db.relationshipActivity.findMany({
          where: {
            relationshipId: { in: [...latestAt.keys()] },
            ...(campaignScoped ? { campaignId: filters.campaignId } : {}),
          },
          orderBy: { occurredAt: "desc" },
          distinct: ["relationshipId"],
          select: { relationshipId: true, direction: true, occurredAt: true },
        })
      : [];
  const latestDirection = new Map(
    latestDirectionRows.map((row) => [row.relationshipId, row.direction as PathEvidenceInput["lastDirection"]]),
  );

  const contactsByOrg = new Map<string, typeof contacts>();
  for (const contact of contacts) {
    if (!contact.organizationId) continue;
    const list = contactsByOrg.get(contact.organizationId) ?? [];
    list.push(contact);
    contactsByOrg.set(contact.organizationId, list);
  }

  const relationshipsByOrg = new Map<string, typeof relationships>();
  for (const relationship of relationships) {
    const list = relationshipsByOrg.get(relationship.organizationId) ?? [];
    list.push(relationship);
    relationshipsByOrg.set(relationship.organizationId, list);
  }

  type Built = OutreachMatrixRow & {
    metricSource: OutreachMatrixOrgMetricSource;
    orgContacts: typeof contacts;
  };
  const built: Built[] = [];

  for (const org of organizations) {
    const orgContacts = contactsByOrg.get(org.id) ?? [];
    const orgRelationships = relationshipsByOrg.get(org.id) ?? [];

    const paths: PathEvidenceInput[] = orgRelationships.map((relationship) => {
      const contact = relationship.contact;
      const interests = contact?.productInterests ?? [];
      const lastDir = latestDirection.get(relationship.id) ?? null;
      const lastOcc = latestAt.get(relationship.id) ?? null;
      return {
        stage: relationship.stage,
        doNotContact: Boolean(contact?.doNotContact),
        employmentStatus: contact?.employmentStatus ?? null,
        lastDirection: lastDir,
        hasAnyActivity: Boolean(lastOcc),
        hasMeetingActivity: meetingSet.has(relationship.id),
        hasIntroductionActivity: introSet.has(relationship.id),
        productInterestStatuses: interests.map((row) => row.status),
        hasOwnerNextAction: Boolean(relationship.nextAction?.trim()),
        nextFollowUpAt: relationship.nextFollowUpAt,
      };
    });

    const relatedContactIds = new Set(orgRelationships.map((row) => row.contactId).filter(Boolean));
    for (const contact of orgContacts) {
      if (relatedContactIds.has(contact.id)) continue;
      paths.push({
        stage: "IDENTIFIED",
        doNotContact: contact.doNotContact,
        employmentStatus: contact.employmentStatus,
        lastDirection: null,
        hasAnyActivity: false,
        hasMeetingActivity: false,
        hasIntroductionActivity: false,
        productInterestStatuses: contact.productInterests.map((row) => row.status),
        hasOwnerNextAction: false,
        nextFollowUpAt: null,
      });
    }

    const engagement = deriveOrgEngagement({
      personnelCount: orgContacts.length,
      paths,
    });

    const overdueFollowUps = orgRelationships.filter(
      (row) =>
        row.nextFollowUpAt &&
        row.nextFollowUpAt < now &&
        !["CLOSED", "NOT_PURSUING", "NOT_INTERESTED", "DO_NOT_CONTACT"].includes(row.stage) &&
        !row.contact?.doNotContact,
    ).length;

    const upcomingFollowUps = orgRelationships.filter(
      (row) =>
        row.nextFollowUpAt &&
        row.nextFollowUpAt >= now &&
        !["CLOSED", "NOT_PURSUING", "NOT_INTERESTED", "DO_NOT_CONTACT"].includes(row.stage) &&
        !row.contact?.doNotContact,
    ).length;

    const ownerNextActions = orgRelationships
      .map((row) => row.nextAction?.trim())
      .filter((value): value is string => Boolean(value));

    const departmentsCovered = Array.from(
      new Set(
        [...orgContacts, ...orgRelationships.map((row) => row.contact)]
          .map((contact) => contact?.department)
          .filter((value): value is string => Boolean(value)),
      ),
    );

    const gaps = deriveOrgGaps({
      engagement,
      departmentsCovered,
      relevantDepartments: RELEVANT_DEPTS_DEFAULT,
      ownerNextActions,
      overdueFollowUpCount: overdueFollowUps,
      upcomingFollowUpCount: upcomingFollowUps,
    });

    const introducedBrandMap = new Map<string, { id: string; name: string; key: string }>();
    const interestedBrandMap = new Map<string, { id: string; name: string; key: string }>();

    for (const contact of orgContacts) {
      for (const interest of contact.productInterests) {
        if (["INTRODUCED", "INTERESTED", "DEMONSTRATION_REQUESTED", "PILOT_DISCUSSION"].includes(interest.status)) {
          introducedBrandMap.set(interest.brandId, interest.brand);
        }
        if (["INTERESTED", "DEMONSTRATION_REQUESTED", "PILOT_DISCUSSION"].includes(interest.status)) {
          interestedBrandMap.set(interest.brandId, interest.brand);
        }
      }
    }

    const isCampaignMember = campaignMemberSet.has(org.id);
    const hasAttributedCampaignActivity = orgRelationships.some((row) => latestAt.has(row.id));

    const nextFollowUpAt =
      orgRelationships
        .map((row) => row.nextFollowUpAt)
        .filter((value): value is Date => Boolean(value))
        .sort((a, b) => a.getTime() - b.getTime())[0] ?? null;

    const lastActivityAt =
      orgRelationships
        .map((row) => latestAt.get(row.id) ?? row.lastOutreachAt)
        .filter((value): value is Date => Boolean(value))
        .sort((a, b) => b.getTime() - a.getTime())[0] ?? null;

    if (filters.followUp === "overdue" && overdueFollowUps === 0) continue;
    if (filters.followUp === "upcoming" && upcomingFollowUps === 0) continue;
    if (filters.followUp === "missing") {
      const hasMissing =
        orgRelationships.length === 0 ||
        orgRelationships.some(
          (row) =>
            !row.nextFollowUpAt &&
            !["CLOSED", "NOT_PURSUING", "NOT_INTERESTED", "DO_NOT_CONTACT"].includes(row.stage) &&
            !row.contact?.doNotContact,
        );
      if (!hasMissing) continue;
    }

    const metricSource: OutreachMatrixOrgMetricSource = {
      id: org.id,
      engagement,
      hasPersonnel: orgContacts.length > 0,
      connectionRequestedOnly:
        engagement.pathCounts.connectionRequested > 0 && engagement.pathCounts.connectedOrStronger === 0,
      hasAttributedCampaignActivity: campaignScoped ? hasAttributedCampaignActivity : false,
      isCampaignMember,
      productsIntroduced: [...introducedBrandMap.keys()],
      productsInterested: [...interestedBrandMap.keys()],
      openCommercialDiscussion: engagement.hasOpenCommercialDiscussion,
      securedPartnership: engagement.hasSecuredPartnership,
      overdueFollowUps,
    };

    if (!matchesOutreachStatus(filters.outreachStatus, metricSource, overdueFollowUps)) continue;

    const resolvedLeague =
      org.league ??
      org.primaryTeam?.canonicalLeague ??
      org.teams[0]?.canonicalLeague ??
      null;

    built.push({
      organization: {
        id: org.id,
        name: org.name,
        type: org.type,
        franchiseLifecycle: org.franchiseLifecycle,
        market: org.market,
        league: resolvedLeague,
      },
      engagement,
      personnelCount: orgContacts.length,
      connectedContacts: engagement.pathCounts.connectedOrStronger,
      introducedContacts: engagement.pathCounts.introduced,
      respondedContacts: engagement.pathCounts.engaged,
      interestedContacts: engagement.pathCounts.interested,
      productsIntroduced: [...introducedBrandMap.values()],
      productsInterested: [...interestedBrandMap.values()],
      meetingsScheduled: engagement.pathCounts.meetingScheduled,
      demonstrationsCompleted: engagement.pathCounts.demonstrationCompleted,
      openCommercialDiscussion: engagement.hasOpenCommercialDiscussion,
      securedPartnership: engagement.hasSecuredPartnership,
      lastActivityAt,
      nextFollowUpAt,
      ownerNextActions,
      gaps,
      isCampaignMember,
      hasAttributedCampaignActivity: campaignScoped ? hasAttributedCampaignActivity : false,
      connectionRequestedCount: engagement.pathCounts.connectionRequested,
      metricSource,
      orgContacts,
    });
  }

  const productRollups = new Map(brands.map((brand) => [brand.id, emptyProductInterestRollup(brand)]));
  for (const row of built) {
    const orgIntroducedIds = new Set<string>();
    const orgInterestedIds = new Set<string>();
    for (const contact of row.orgContacts) {
      for (const interest of contact.productInterests) {
        const rollup = productRollups.get(interest.brandId);
        if (!rollup) continue;
        if (["INTRODUCED", "INTERESTED", "DEMONSTRATION_REQUESTED", "PILOT_DISCUSSION"].includes(interest.status)) {
          if (!orgIntroducedIds.has(interest.brandId)) {
            orgIntroducedIds.add(interest.brandId);
            rollup.orgsIntroduced += 1;
          }
        }
        if (["INTERESTED", "DEMONSTRATION_REQUESTED", "PILOT_DISCUSSION"].includes(interest.status)) {
          if (!orgInterestedIds.has(interest.brandId)) {
            orgInterestedIds.add(interest.brandId);
            rollup.orgsInterested += 1;
          }
          rollup.contactsInterested += 1;
        }
        if (interest.status === "DEMONSTRATION_REQUESTED") rollup.demonstrationRequests += 1;
        if (interest.status === "PILOT_DISCUSSION") rollup.pilotDiscussions += 1;
      }
    }
  }
  const productInterest = [...productRollups.values()].filter(
    (row) =>
      row.orgsIntroduced > 0 ||
      row.orgsInterested > 0 ||
      row.contactsInterested > 0 ||
      row.demonstrationRequests > 0 ||
      row.pilotDiscussions > 0,
  );

  built.sort((a, b) => {
    if (filters.sort === "engagement") {
      const aRank = orgEngagementLevels.indexOf(a.engagement.currentEngagement);
      const bRank = orgEngagementLevels.indexOf(b.engagement.currentEngagement);
      if (aRank !== bRank) return aRank - bRank;
      return a.organization.name.localeCompare(b.organization.name);
    }
    if (filters.sort === "nextFollowUp") {
      const aTime = a.nextFollowUpAt?.getTime() ?? Number.POSITIVE_INFINITY;
      const bTime = b.nextFollowUpAt?.getTime() ?? Number.POSITIVE_INFINITY;
      if (aTime !== bTime) return aTime - bTime;
      return a.organization.name.localeCompare(b.organization.name);
    }
    if (filters.sort === "lastActivity") {
      const aTime = a.lastActivityAt?.getTime() ?? 0;
      const bTime = b.lastActivityAt?.getTime() ?? 0;
      if (bTime !== aTime) return bTime - aTime;
      return a.organization.name.localeCompare(b.organization.name);
    }
    if (filters.sort === "personnel") {
      if (b.personnelCount !== a.personnelCount) return b.personnelCount - a.personnelCount;
      return a.organization.name.localeCompare(b.organization.name);
    }
    return a.organization.name.localeCompare(b.organization.name);
  });

  const summary = buildOutreachMatrixSummary(built.map((row) => row.metricSource));
  const total = built.length;
  const totalPages = Math.max(1, Math.ceil(total / OUTREACH_MATRIX_PAGE_SIZE));
  const skip = (filters.page - 1) * OUTREACH_MATRIX_PAGE_SIZE;
  const pageRows = built
    .slice(skip, skip + OUTREACH_MATRIX_PAGE_SIZE)
    .map(({ metricSource: _m, orgContacts: _c, ...row }) => row);

  let activeTeamDenominator: number | null = null;
  if (
    filters.leagueId &&
    (filters.preset === "active_teams" || filters.franchiseLifecycle === "ACTIVE" || filters.type === "TEAM")
  ) {
    activeTeamDenominator = await db.organization.count({
      where: {
        type: "TEAM",
        franchiseLifecycle: "ACTIVE",
        OR: [
          { leagueId: filters.leagueId },
          { primaryTeam: { leagueId: filters.leagueId } },
          { teams: { some: { leagueId: filters.leagueId } } },
        ],
      },
    });
  }

  return {
    filters,
    rows: pageRows,
    summary,
    productInterest,
    total,
    totalPages,
    activeTeamDenominator,
    peakHistoryLimitation:
      "Peak engagement uses current relationship stage snapshots and dated activity evidence. No RelationshipStageHistory table exists; unsupported historical stage transitions are not reconstructed.",
    scopeNote: campaignScoped
      ? "Campaign-specific view: attributed activity requires RelationshipActivity.campaignId. Campaign membership and brand-level product interest are shown separately and are not treated as campaign-generated interest."
      : "All-time CRM coverage. Product interest remains brand-scoped evidence.",
  };
}

export function isOrgEngagementLevel(value: string): value is OrgEngagementLevel {
  return (orgEngagementLevels as readonly string[]).includes(value);
}

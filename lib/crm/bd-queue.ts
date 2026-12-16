import type { PrismaClient } from "@prisma/client";
import { listCrmBrandOptions } from "@/lib/command-center/crm-brands";
import { getCommercialLane, commercialLanes } from "@/lib/crm/commercial-lanes";
import { closedPhaseBStages } from "@/lib/crm/stages";
import { isActiveRelationship } from "@/lib/growth/relationships";
import {
  addCentralDays,
  CENTRAL_TIME_ZONE,
  centralWallTimeToDate,
  normalizeCalendarDate,
  startOfCentralDay,
} from "@/lib/growth/time";
import {
  classifyDueAt,
  compareBdPriority,
  dedupeBdItems,
  deriveWaitingState,
  pickDerivedPriority,
  stableSourceId,
  upcomingWithin,
  type BdDateBucket,
  type BdItemKind,
  type BdWaitingState,
} from "./bd-queue-rules";
import { type BdQueueFilters } from "./bd-queue-filters";

export type BdQueueItem = {
  sourceId: string;
  kind: BdItemKind;
  /** Persisted owner commitment vs derived suggestion */
  persisted: boolean;
  title: string;
  organizationId: string | null;
  organizationName: string | null;
  contactId: string | null;
  contactName: string | null;
  contactDoNotContact: boolean;
  relationshipId: string | null;
  stage: string | null;
  brandIds: string[];
  brandNames: string[];
  campaignId: string | null;
  campaignName: string | null;
  commercialLane: string | null;
  ownerId: string | null;
  ownerName: string | null;
  dueAt: Date | null;
  bucket: BdDateBucket;
  ownerPriority: number | null;
  derivedRank: number;
  priorityReason: string;
  waiting: BdWaitingState;
  context: string;
  href: string;
  status: string;
};

export type BdQueueSummary = {
  overdueCommitments: number;
  dueToday: number;
  upcoming: number;
  unscheduled: number;
  awaitingResponses: number;
  waitingOnUs: number;
  interestedWithoutNextAction: number;
  suggestions: number;
  tasksCompletedInPeriod: number;
  outreachLoggedInPeriod: number;
  timezone: string;
};

export type BdActivityPeriodCounts = {
  period: BdQueueFilters["period"];
  from: Date;
  to: Date;
  newOrganizations: number;
  newContacts: number;
  introductions: number;
  followUpsLogged: number;
  inboundResponses: number;
  meetingsLogged: number;
  tasksCompleted: number;
  productInterestsChanged: number;
};

export type BdQueueResult = {
  filters: BdQueueFilters;
  summary: BdQueueSummary;
  commitments: BdQueueItem[];
  awaiting: BdQueueItem[];
  suggestions: BdQueueItem[];
  completed: BdQueueItem[];
  displayed: BdQueueItem[];
  activity: BdActivityPeriodCounts;
  dateRulesNote: string;
  dedupeNote: string;
};

const SUGGESTION_LIMIT = 25;

function laneForBrands(brandKeys: string[]): string | null {
  for (const lane of commercialLanes) {
    if (brandKeys.some((key) => lane.brandKeys.includes(key))) return lane.label;
  }
  return null;
}

function periodWindow(period: BdQueueFilters["period"], now: Date) {
  const today = startOfCentralDay(now);
  if (period === "yesterday") {
    const from = startOfCentralDay(addCentralDays(now, -1));
    return { from, to: today };
  }
  if (period === "this_week") {
    // Monday-start approximation: go back (dayOfWeek CT) — use Sunday=0 style via key
    const day = now.toLocaleDateString("en-US", { timeZone: CENTRAL_TIME_ZONE, weekday: "short" });
    const map: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    const dow = map[day] ?? 1;
    const from = startOfCentralDay(addCentralDays(now, -((dow + 6) % 7))); // Monday
    const to = startOfCentralDay(addCentralDays(now, 1));
    return { from, to };
  }
  if (period === "last_week") {
    const day = now.toLocaleDateString("en-US", { timeZone: CENTRAL_TIME_ZONE, weekday: "short" });
    const map: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    const dow = map[day] ?? 1;
    const thisMonday = startOfCentralDay(addCentralDays(now, -((dow + 6) % 7)));
    const from = startOfCentralDay(addCentralDays(thisMonday, -7));
    return { from, to: thisMonday };
  }
  if (period === "this_month") {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: CENTRAL_TIME_ZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(now);
    const year = Number(parts.find((p) => p.type === "year")?.value);
    const month = Number(parts.find((p) => p.type === "month")?.value);
    const from = centralWallTimeToDate(year, month, 1);
    const to = startOfCentralDay(addCentralDays(now, 1));
    return { from, to };
  }
  return { from: today, to: startOfCentralDay(addCentralDays(now, 1)) };
}

export async function loadBdQueue(db: PrismaClient, filters: BdQueueFilters, now = new Date()): Promise<BdQueueResult> {
  const lane = getCommercialLane(filters.lane);
  const upcomingDays = filters.upcomingRange === "7" ? 7 : 30;
  const brands = await listCrmBrandOptions(db);
  const brandById = new Map(brands.map((b) => [b.id, b]));

  const relationshipWhere: Record<string, unknown> = {
    stage: { notIn: [...closedPhaseBStages] },
  };
  if (filters.campaignId) {
    relationshipWhere.OR = [
      { campaignId: filters.campaignId },
      { campaignLinks: { some: { campaignId: filters.campaignId } } },
    ];
  }
  if (filters.organizationId) relationshipWhere.organizationId = filters.organizationId;
  if (filters.stage) relationshipWhere.stage = filters.stage;
  if (filters.ownerId) relationshipWhere.ownerId = filters.ownerId;
  if (filters.brandId) {
    relationshipWhere.relevantBrands = { some: { id: filters.brandId } };
  }
  if (filters.organizationType || filters.leagueId || filters.marketId || filters.q || lane) {
    const orgAnd: Record<string, unknown>[] = [];
    if (filters.organizationType) orgAnd.push({ type: filters.organizationType });
    if (filters.marketId) orgAnd.push({ marketId: filters.marketId });
    if (filters.leagueId) {
      orgAnd.push({
        OR: [
          { leagueId: filters.leagueId },
          { primaryTeam: { leagueId: filters.leagueId } },
          { teams: { some: { leagueId: filters.leagueId } } },
        ],
      });
    }
    if (filters.q) orgAnd.push({ name: { contains: filters.q, mode: "insensitive" } });
    if (lane && !filters.organizationType) {
      orgAnd.push({
        OR: [
          { type: { in: lane.organizationTypes } },
          { relevantBrands: { some: { key: { in: lane.brandKeys } } } },
        ],
      });
    }
    if (orgAnd.length) relationshipWhere.organization = { AND: orgAnd };
  }

  const [relationships, growthActions, periodBounds] = await Promise.all([
    db.relationship.findMany({
      where: relationshipWhere as never,
      select: {
        id: true,
        name: true,
        stage: true,
        nextAction: true,
        nextFollowUpAt: true,
        lastOutreachAt: true,
        priority: true,
        organizationId: true,
        contactId: true,
        ownerId: true,
        campaignId: true,
        organization: { select: { id: true, name: true, type: true } },
        contact: {
          select: {
            id: true,
            name: true,
            doNotContact: true,
            employmentStatus: true,
            productInterests: { select: { status: true, brandId: true, brand: { select: { key: true, name: true } } } },
          },
        },
        owner: { select: { id: true, name: true } },
        campaign: { select: { id: true, name: true } },
        campaignLinks: { select: { campaignId: true, campaign: { select: { id: true, name: true } } } },
        relevantBrands: { select: { id: true, name: true, key: true } },
        activities: {
          orderBy: { occurredAt: "desc" },
          take: 1,
          select: { direction: true, type: true, occurredAt: true, summary: true },
        },
      },
      take: 2000,
    }),
    db.growthAction.findMany({
      where: {
        status: { in: ["OPEN", "IN_PROGRESS", "BLOCKED"] },
        ...(filters.campaignId ? { campaignId: filters.campaignId } : {}),
        ...(filters.brandId ? { brandId: filters.brandId } : {}),
        ...(filters.ownerId ? { ownerId: filters.ownerId } : {}),
      },
      select: {
        id: true,
        title: true,
        status: true,
        dueAt: true,
        operatorPriority: true,
        rationale: true,
        relationshipId: true,
        brandId: true,
        campaignId: true,
        ownerId: true,
        brand: { select: { id: true, name: true, key: true } },
        campaign: { select: { id: true, name: true } },
        owner: { select: { id: true, name: true } },
        relationship: {
          select: {
            id: true,
            organizationId: true,
            contactId: true,
            stage: true,
            organization: { select: { id: true, name: true } },
            contact: { select: { id: true, name: true, doNotContact: true } },
          },
        },
      },
      take: 500,
    }),
    Promise.resolve(periodWindow(filters.period, now)),
  ]);

  const commitmentItems: BdQueueItem[] = [];
  const awaitingItems: BdQueueItem[] = [];
  const suggestionItems: BdQueueItem[] = [];

  for (const relationship of relationships) {
    const dueAt = normalizeCalendarDate(relationship.nextFollowUpAt);
    const last = relationship.activities[0];
    const lastDirection = (last?.direction as "INBOUND" | "OUTBOUND" | "INTERNAL" | null) ?? null;
    const introduced =
      ["INTRODUCED", "RESPONDED", "INTERESTED", "MEETING_SCHEDULED", "DEMONSTRATION_COMPLETED"].includes(
        relationship.stage,
      ) || last?.type === "INTRODUCTION";
    const awaitingOutbound =
      isActiveRelationship(relationship.stage) &&
      !relationship.contact?.doNotContact &&
      introduced &&
      (!last || last.direction === "OUTBOUND");

    const waiting = deriveWaitingState({
      hasOwnerNextAction: Boolean(relationship.nextAction?.trim()),
      lastDirection,
      awaitingOutbound,
    });

    const brandRows = relationship.relevantBrands;
    const brandKeys = brandRows.map((b) => b.key);
    const campaign =
      relationship.campaign ||
      relationship.campaignLinks[0]?.campaign ||
      null;

    const contactIsFormer = relationship.contact?.employmentStatus === "FORMER";
    const contactIsDnc = Boolean(relationship.contact?.doNotContact);
    const hasPersistedCommitment = Boolean(relationship.nextAction?.trim() || dueAt);
    if (hasPersistedCommitment && isActiveRelationship(relationship.stage)) {
      const bucket = classifyDueAt(dueAt, now, { upcomingHorizonDays: upcomingDays });
      const kind: BdItemKind =
        relationship.stage === "MEETING_SCHEDULED" || last?.type === "MEETING" ? "MEETING" : "RELATIONSHIP_COMMITMENT";
      const derived = pickDerivedPriority({
        bucket,
        kind,
        stage: relationship.stage,
        waiting,
        hasCampaign: Boolean(campaign),
        isSuggestion: false,
      });
      const title = relationship.nextAction?.trim() || `Follow up: ${relationship.organization.name}`;
      const conflictNotes = [
        contactIsDnc ? "Do-not-contact conflict — review before any outreach" : null,
        contactIsFormer ? "Former employee — verify before treating as current decision-maker" : null,
      ]
        .filter(Boolean)
        .join(". ");
      commitmentItems.push({
        sourceId: stableSourceId(kind === "MEETING" ? "MEETING" : "RELATIONSHIP_COMMITMENT", relationship.id),
        kind,
        persisted: true,
        title,
        organizationId: relationship.organization.id,
        organizationName: relationship.organization.name,
        contactId: relationship.contact?.id ?? null,
        contactName: relationship.contact?.name ?? null,
        contactDoNotContact: contactIsDnc,
        relationshipId: relationship.id,
        stage: relationship.stage,
        brandIds: brandRows.map((b) => b.id),
        brandNames: brandRows.map((b) => b.name),
        campaignId: campaign?.id ?? null,
        campaignName: campaign?.name ?? null,
        commercialLane: laneForBrands(brandKeys),
        ownerId: relationship.owner?.id ?? null,
        ownerName: relationship.owner?.name ?? null,
        dueAt,
        bucket,
        ownerPriority: null,
        derivedRank: derived.rank,
        priorityReason: derived.reason,
        waiting,
        context: [
          `Relationship ${relationship.stage}${campaign ? ` · ${campaign.name}` : ""}`,
          conflictNotes || null,
        ]
          .filter(Boolean)
          .join(". "),
        href: relationship.contactId
          ? `/command-center/contacts/${relationship.contactId}`
          : `/command-center/relationships/${relationship.id}`,
        status: dueAt ? bucket : "unscheduled",
      });
    }

    // Informational awaiting / suggestions never recommend outreach to DNC or former contacts
    if (awaitingOutbound && !hasPersistedCommitment && !contactIsDnc && !contactIsFormer) {
      awaitingItems.push({
        sourceId: stableSourceId("SUGGESTION", `awaiting:${relationship.id}`),
        kind: "SUGGESTION",
        persisted: false,
        title: "Review unanswered outbound introduction",
        organizationId: relationship.organization.id,
        organizationName: relationship.organization.name,
        contactId: relationship.contact?.id ?? null,
        contactName: relationship.contact?.name ?? null,
        contactDoNotContact: false,
        relationshipId: relationship.id,
        stage: relationship.stage,
        brandIds: brandRows.map((b) => b.id),
        brandNames: brandRows.map((b) => b.name),
        campaignId: campaign?.id ?? null,
        campaignName: campaign?.name ?? null,
        commercialLane: laneForBrands(brandKeys),
        ownerId: relationship.owner?.id ?? null,
        ownerName: relationship.owner?.name ?? null,
        dueAt: null,
        bucket: "unscheduled",
        ownerPriority: null,
        derivedRank: 20,
        priorityReason: "Waiting on them — informational unless a follow-up is approved",
        waiting: "waiting_on_them",
        context: "Outbound introduction without subsequent inbound response. Not automatically overdue.",
        href: relationship.contactId
          ? `/command-center/contacts/${relationship.contactId}`
          : `/command-center/organizations/${relationship.organization.id}`,
        status: "awaiting_them",
      });
    }

    const interested =
      relationship.stage === "INTERESTED" ||
      relationship.contact?.productInterests.some((row) =>
        ["INTERESTED", "DEMONSTRATION_REQUESTED", "PILOT_DISCUSSION"].includes(row.status),
      );
    if (
      interested &&
      !relationship.nextAction?.trim() &&
      isActiveRelationship(relationship.stage) &&
      !contactIsDnc &&
      !contactIsFormer
    ) {
      suggestionItems.push({
        sourceId: stableSourceId("SUGGESTION", `interest-no-next:${relationship.id}`),
        kind: "SUGGESTION",
        persisted: false,
        title: "Schedule next action for interested contact",
        organizationId: relationship.organization.id,
        organizationName: relationship.organization.name,
        contactId: relationship.contact?.id ?? null,
        contactName: relationship.contact?.name ?? null,
        contactDoNotContact: false,
        relationshipId: relationship.id,
        stage: relationship.stage,
        brandIds: brandRows.map((b) => b.id),
        brandNames: brandRows.map((b) => b.name),
        campaignId: campaign?.id ?? null,
        campaignName: campaign?.name ?? null,
        commercialLane: laneForBrands(brandKeys),
        ownerId: null,
        ownerName: null,
        dueAt: null,
        bucket: "unscheduled",
        ownerPriority: null,
        derivedRank: 20,
        priorityReason: "Derived suggestion — approve before it becomes a commitment",
        waiting: "waiting_on_us",
        context: "Expressed interest or interested stage without an owner next action.",
        href: relationship.contactId
          ? `/command-center/contacts/${relationship.contactId}`
          : `/command-center/relationships/${relationship.id}`,
        status: "suggested",
      });
    }
  }

  for (const action of growthActions) {
    if (filters.q) {
      const q = filters.q.toLowerCase();
      const haystack = [
        action.title,
        action.relationship?.organization?.name,
        action.relationship?.contact?.name,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(q)) continue;
    }
    const dueAt = action.dueAt ? normalizeCalendarDate(action.dueAt) : null;
    const bucket = classifyDueAt(dueAt, now, { upcomingHorizonDays: upcomingDays });
    const brand = action.brand;
    const derived = pickDerivedPriority({
      bucket,
      kind: "GROWTH_ACTION",
      stage: action.relationship?.stage ?? null,
      waiting: "no_active_obligation",
      hasCampaign: Boolean(action.campaignId),
      isSuggestion: false,
    });
    commitmentItems.push({
      sourceId: stableSourceId("GROWTH_ACTION", action.id),
      kind: "GROWTH_ACTION",
      persisted: true,
      title: action.title,
      organizationId: action.relationship?.organization?.id ?? null,
      organizationName: action.relationship?.organization?.name ?? null,
      contactId: action.relationship?.contact?.id ?? null,
      contactName: action.relationship?.contact?.name ?? null,
      contactDoNotContact: Boolean(action.relationship?.contact?.doNotContact),
      relationshipId: action.relationshipId,
      stage: action.relationship?.stage ?? null,
      brandIds: brand ? [brand.id] : [],
      brandNames: brand ? [brand.name] : [],
      campaignId: action.campaign?.id ?? null,
      campaignName: action.campaign?.name ?? null,
      commercialLane: brand ? laneForBrands([brand.key]) : null,
      ownerId: action.owner?.id ?? null,
      ownerName: action.owner?.name ?? null,
      dueAt,
      bucket,
      ownerPriority: action.operatorPriority,
      derivedRank: derived.rank,
      priorityReason:
        action.operatorPriority != null
          ? `Owner priority ${action.operatorPriority} (overrides derived ranking for display order)`
          : derived.reason,
      waiting: "no_active_obligation",
      context: action.rationale || `GrowthAction · ${action.status}`,
      href: action.relationshipId
        ? `/command-center/relationships/${action.relationshipId}`
        : "/command-center/growth",
      status: action.status,
    });
  }

  const dedupedCommitments = dedupeBdItems(commitmentItems).sort(compareBdPriority);
  const dedupedAwaiting = dedupeBdItems(awaitingItems).sort(compareBdPriority);
  const dedupedSuggestions = dedupeBdItems(suggestionItems)
    .sort(compareBdPriority)
    .slice(0, SUGGESTION_LIMIT);

  // Completed in period
  const [doneActions, periodActivities, periodInterests, newOrgs, newContacts] = await Promise.all([
    db.growthAction.findMany({
      where: {
        status: "DONE",
        completedAt: { gte: periodBounds.from, lt: periodBounds.to },
      },
      select: {
        id: true,
        title: true,
        completedAt: true,
        relationshipId: true,
        brand: { select: { id: true, name: true, key: true } },
        campaign: { select: { id: true, name: true } },
        relationship: {
          select: {
            organization: { select: { id: true, name: true } },
            contact: { select: { id: true, name: true, doNotContact: true } },
          },
        },
      },
      take: 100,
    }),
    db.relationshipActivity.findMany({
      where: { occurredAt: { gte: periodBounds.from, lt: periodBounds.to } },
      select: { id: true, type: true, direction: true, summary: true, occurredAt: true, relationshipId: true },
      take: 500,
    }),
    db.contactProductInterest.count({
      where: { statusChangedAt: { gte: periodBounds.from, lt: periodBounds.to } },
    }),
    db.organization.count({ where: { createdAt: { gte: periodBounds.from, lt: periodBounds.to } } }),
    db.contact.count({ where: { createdAt: { gte: periodBounds.from, lt: periodBounds.to } } }),
  ]);

  const completed: BdQueueItem[] = doneActions.map((action) => ({
    sourceId: stableSourceId("GROWTH_ACTION", action.id),
    kind: "ACTIVITY_COMPLETED" as const,
    persisted: true,
    title: action.title,
    organizationId: action.relationship?.organization?.id ?? null,
    organizationName: action.relationship?.organization?.name ?? null,
    contactId: action.relationship?.contact?.id ?? null,
    contactName: action.relationship?.contact?.name ?? null,
    contactDoNotContact: Boolean(action.relationship?.contact?.doNotContact),
    relationshipId: action.relationshipId,
    stage: null,
    brandIds: action.brand ? [action.brand.id] : [],
    brandNames: action.brand ? [action.brand.name] : [],
    campaignId: action.campaign?.id ?? null,
    campaignName: action.campaign?.name ?? null,
    commercialLane: action.brand ? laneForBrands([action.brand.key]) : null,
    ownerId: null,
    ownerName: null,
    dueAt: action.completedAt,
    bucket: "completed" as const,
    ownerPriority: null,
    derivedRank: 0,
    priorityReason: "Completed GrowthAction",
    waiting: "no_active_obligation" as const,
    context: "Owner-approved task marked DONE",
    href: action.relationshipId
      ? `/command-center/relationships/${action.relationshipId}`
      : "/command-center/growth",
    status: "DONE",
  }));

  const outreachLogged = periodActivities.filter((row) => row.direction === "OUTBOUND").length;
  const interestedWithoutNextAction = suggestionItems.filter((row) =>
    row.sourceId.includes("interest-no-next"),
  ).length;

  const summary: BdQueueSummary = {
    overdueCommitments: dedupedCommitments.filter((row) => row.bucket === "overdue").length,
    dueToday: dedupedCommitments.filter((row) => row.bucket === "today").length,
    upcoming: dedupedCommitments.filter(
      (row) => row.dueAt && upcomingWithin(row.dueAt, now, upcomingDays),
    ).length,
    unscheduled: dedupedCommitments.filter((row) => row.bucket === "unscheduled").length,
    awaitingResponses: dedupedAwaiting.length,
    waitingOnUs: dedupedCommitments.filter((row) => row.waiting === "waiting_on_us").length,
    interestedWithoutNextAction,
    suggestions: dedupedSuggestions.length,
    tasksCompletedInPeriod: doneActions.length,
    outreachLoggedInPeriod: outreachLogged,
    timezone: CENTRAL_TIME_ZONE,
  };

  const activity: BdActivityPeriodCounts = {
    period: filters.period,
    from: periodBounds.from,
    to: periodBounds.to,
    newOrganizations: newOrgs,
    newContacts: newContacts,
    introductions: periodActivities.filter((row) => row.type === "INTRODUCTION").length,
    followUpsLogged: periodActivities.filter((row) => row.type === "FOLLOW_UP").length,
    inboundResponses: periodActivities.filter((row) => row.direction === "INBOUND").length,
    meetingsLogged: periodActivities.filter((row) => row.type === "MEETING").length,
    tasksCompleted: doneActions.length,
    productInterestsChanged: periodInterests,
  };

  let displayed: BdQueueItem[] = [];
  switch (filters.section) {
    case "overdue":
      displayed = dedupedCommitments.filter((row) => row.bucket === "overdue");
      break;
    case "today":
      displayed = dedupedCommitments.filter((row) => row.bucket === "today");
      break;
    case "upcoming":
      displayed = dedupedCommitments.filter(
        (row) => row.dueAt && upcomingWithin(row.dueAt, now, upcomingDays),
      );
      break;
    case "unscheduled":
      displayed = dedupedCommitments.filter((row) => row.bucket === "unscheduled");
      break;
    case "awaiting":
      displayed = dedupedAwaiting;
      break;
    case "suggested":
      displayed = dedupedSuggestions;
      break;
    case "completed":
      displayed = completed;
      break;
    default:
      displayed = [
        ...dedupedCommitments.filter((row) => row.bucket === "overdue" || row.bucket === "today"),
        ...dedupedCommitments.filter((row) => row.dueAt && upcomingWithin(row.dueAt, now, Math.min(7, upcomingDays))),
        ...dedupedCommitments.filter((row) => row.bucket === "unscheduled").slice(0, 20),
      ];
  }

  void brandById;

  return {
    filters,
    summary,
    commitments: dedupedCommitments,
    awaiting: dedupedAwaiting,
    suggestions: dedupedSuggestions,
    completed,
    displayed,
    activity,
    dateRulesNote:
      "Due dates use America/Chicago day boundaries. Items due later today are not overdue. Date-only values use Central midnight of that calendar day.",
    dedupeNote:
      "Relationship nextAction/nextFollowUpAt is the primary commitment source. GrowthActions with the same relationship and matching title are suppressed. Suggestions are never auto-persisted and are suppressed when a commitment already exists for that relationship.",
  };
}

/**
 * Derived organization engagement indicators for Phase C Outreach Matrix.
 *
 * Rules (owner-approved):
 * - CONNECTION_REQUESTED is never CONNECTED.
 * - Connection coverage uses established CONNECTED or stronger only.
 * - currentEngagement reflects actionable active paths only.
 * - peakEngagement uses recorded stage snapshots + dated activity evidence;
 *   there is no RelationshipStageHistory table — peak cannot reconstruct unsupported transitions.
 * - One unsuccessful path never exhausts the organization.
 * - DNC / closed not-interested / unresponsive-only paths do not inflate current actionable engagement.
 * - PARTNER is secured partnership; it does not inflate open commercial discussion counts.
 */

export const orgEngagementLevels = [
  "PARTNERSHIP",
  "PILOT_DISCUSSION",
  "DEMONSTRATION_COMPLETED",
  "MEETING_SCHEDULED",
  "INTERESTED",
  "ENGAGED",
  "AWAITING_RESPONSE",
  "INTRODUCED",
  "CONNECTED",
  "CONNECTION_REQUESTED",
  "PERSONNEL_IDENTIFIED",
  "UNTOUCHED",
] as const;

export type OrgEngagementLevel = (typeof orgEngagementLevels)[number];

export const orgEngagementLabels: Record<OrgEngagementLevel, string> = {
  PARTNERSHIP: "Partnership",
  PILOT_DISCUSSION: "Pilot discussion",
  DEMONSTRATION_COMPLETED: "Demonstration completed",
  MEETING_SCHEDULED: "Meeting scheduled",
  INTERESTED: "Interested",
  ENGAGED: "Engaged",
  AWAITING_RESPONSE: "Awaiting response",
  INTRODUCED: "Introduced",
  CONNECTED: "Connected",
  CONNECTION_REQUESTED: "Connection requested",
  PERSONNEL_IDENTIFIED: "Personnel identified",
  UNTOUCHED: "Untouched",
};

/** Higher number = stronger commercial evidence. */
export const orgEngagementRank: Record<OrgEngagementLevel, number> = {
  UNTOUCHED: 0,
  PERSONNEL_IDENTIFIED: 1,
  CONNECTION_REQUESTED: 2,
  CONNECTED: 3,
  INTRODUCED: 4,
  AWAITING_RESPONSE: 5,
  ENGAGED: 6,
  INTERESTED: 7,
  MEETING_SCHEDULED: 8,
  DEMONSTRATION_COMPLETED: 9,
  PILOT_DISCUSSION: 10,
  PARTNERSHIP: 11,
};

/** Established connection or stronger — excludes CONNECTION_REQUESTED. */
export const connectionCoverageLevels = new Set<OrgEngagementLevel>([
  "CONNECTED",
  "INTRODUCED",
  "AWAITING_RESPONSE",
  "ENGAGED",
  "INTERESTED",
  "MEETING_SCHEDULED",
  "DEMONSTRATION_COMPLETED",
  "PILOT_DISCUSSION",
  "PARTNERSHIP",
]);

/** Open commercial discussion indicators — excludes secured PARTNERSHIP. */
export const openCommercialDiscussionLevels = new Set<OrgEngagementLevel>([
  "INTERESTED",
  "MEETING_SCHEDULED",
  "DEMONSTRATION_COMPLETED",
  "PILOT_DISCUSSION",
]);

const closedStages = new Set(["NOT_INTERESTED", "DO_NOT_CONTACT", "CLOSED", "NOT_PURSUING"]);
const inactiveEmployment = new Set(["FORMER"]);

export type PathEvidenceInput = {
  stage: string;
  doNotContact: boolean;
  employmentStatus: string | null;
  /** Latest activity direction on this path (scope-aware). */
  lastDirection: "INBOUND" | "OUTBOUND" | "INTERNAL" | null;
  hasAnyActivity: boolean;
  hasMeetingActivity: boolean;
  hasIntroductionActivity: boolean;
  productInterestStatuses: string[];
  /** Owner-approved next action / follow-up present. */
  hasOwnerNextAction: boolean;
  nextFollowUpAt: Date | null;
};

export type DerivedPathEngagement = {
  level: OrgEngagementLevel;
  actionable: boolean;
  exhausted: boolean;
  awaitingResponse: boolean;
};

function maxLevel(a: OrgEngagementLevel, b: OrgEngagementLevel): OrgEngagementLevel {
  return orgEngagementRank[a] >= orgEngagementRank[b] ? a : b;
}

function stageToLevel(stage: string): OrgEngagementLevel | null {
  switch (stage) {
    case "PARTNER":
      return "PARTNERSHIP";
    case "OPPORTUNITY":
      return "PILOT_DISCUSSION";
    case "DEMONSTRATION_COMPLETED":
      return "DEMONSTRATION_COMPLETED";
    case "MEETING_SCHEDULED":
      return "MEETING_SCHEDULED";
    case "INTERESTED":
      return "INTERESTED";
    case "RESPONDED":
    case "CONVERSATION":
      return "ENGAGED";
    case "INTRODUCED":
    case "CONTACTED":
      return "INTRODUCED";
    case "CONNECTED":
      return "CONNECTED";
    case "CONNECTION_REQUESTED":
      return "CONNECTION_REQUESTED";
    case "IDENTIFIED":
    case "PROSPECT":
    case "REFERRED":
      return "PERSONNEL_IDENTIFIED";
    case "UNRESPONSIVE":
    case "NOT_INTERESTED":
    case "DO_NOT_CONTACT":
    case "CLOSED":
    case "NOT_PURSUING":
      return null;
    default:
      return null;
  }
}

function interestToLevel(status: string): OrgEngagementLevel | null {
  switch (status) {
    case "PILOT_DISCUSSION":
      return "PILOT_DISCUSSION";
    case "DEMONSTRATION_REQUESTED":
      return "MEETING_SCHEDULED";
    case "INTERESTED":
      return "INTERESTED";
    case "INTRODUCED":
      return "INTRODUCED";
    default:
      return null;
  }
}

/**
 * Derive engagement for a single relationship/contact path from recorded evidence only.
 */
export function derivePathEngagement(path: PathEvidenceInput): DerivedPathEngagement {
  const former = path.employmentStatus ? inactiveEmployment.has(path.employmentStatus) : false;
  const closed = closedStages.has(path.stage);
  const dnc = path.doNotContact || path.stage === "DO_NOT_CONTACT";
  const unresponsive = path.stage === "UNRESPONSIVE";
  const exhausted = dnc || closed || unresponsive;

  let level: OrgEngagementLevel = "PERSONNEL_IDENTIFIED";
  const fromStage = stageToLevel(path.stage);
  if (fromStage) level = maxLevel(level, fromStage);

  for (const status of path.productInterestStatuses) {
    const fromInterest = interestToLevel(status);
    if (fromInterest) level = maxLevel(level, fromInterest);
  }

  if (path.hasMeetingActivity) level = maxLevel(level, "MEETING_SCHEDULED");
  if (path.hasIntroductionActivity) level = maxLevel(level, "INTRODUCED");

  const introducedOrStronger = orgEngagementRank[level] >= orgEngagementRank.INTRODUCED;
  const awaitingResponse =
    !dnc &&
    !closed &&
    !unresponsive &&
    introducedOrStronger &&
    orgEngagementRank[level] < orgEngagementRank.ENGAGED &&
    (!path.hasAnyActivity || path.lastDirection === "OUTBOUND");

  if (awaitingResponse) level = maxLevel(level, "AWAITING_RESPONSE");

  if (path.lastDirection === "INBOUND" && !dnc && !closed) {
    level = maxLevel(level, "ENGAGED");
  }

  // Historical evidence on exhausted paths still counts for peak; not for current.
  const actionable = !dnc && !closed && !unresponsive && !former;

  return { level, actionable, exhausted, awaitingResponse: awaitingResponse && actionable };
}

export type OrgEngagementInput = {
  personnelCount: number;
  paths: PathEvidenceInput[];
};

export type OrgEngagementResult = {
  currentEngagement: OrgEngagementLevel;
  peakEngagement: OrgEngagementLevel;
  /** True when peak relies only on current stage snapshots / dated activities (no stage history table). */
  peakHistoryLimited: boolean;
  pathCounts: {
    personnel: number;
    connectionRequested: number;
    connectedOrStronger: number;
    introduced: number;
    awaitingResponse: number;
    engaged: number;
    interested: number;
    meetingScheduled: number;
    demonstrationCompleted: number;
    pilotDiscussion: number;
    partnership: number;
    unresponsiveOrClosed: number;
    doNotContact: number;
  };
  hasOpenCommercialDiscussion: boolean;
  hasSecuredPartnership: boolean;
  commerciallyExhausted: boolean;
};

export function deriveOrgEngagement(input: OrgEngagementInput): OrgEngagementResult {
  const pathResults = input.paths.map(derivePathEngagement);

  let peak: OrgEngagementLevel = input.personnelCount > 0 || input.paths.length > 0 ? "PERSONNEL_IDENTIFIED" : "UNTOUCHED";
  let current: OrgEngagementLevel = input.personnelCount > 0 ? "PERSONNEL_IDENTIFIED" : "UNTOUCHED";

  const counts = {
    personnel: input.personnelCount,
    connectionRequested: 0,
    connectedOrStronger: 0,
    introduced: 0,
    awaitingResponse: 0,
    engaged: 0,
    interested: 0,
    meetingScheduled: 0,
    demonstrationCompleted: 0,
    pilotDiscussion: 0,
    partnership: 0,
    unresponsiveOrClosed: 0,
    doNotContact: 0,
  };

  let actionablePaths = 0;
  let exhaustedPaths = 0;

  for (let i = 0; i < pathResults.length; i += 1) {
    const result = pathResults[i]!;
    const path = input.paths[i]!;
    peak = maxLevel(peak, result.level);

    if (result.actionable) {
      actionablePaths += 1;
      current = maxLevel(current, result.level);
    } else {
      exhaustedPaths += 1;
    }

    if (path.doNotContact || path.stage === "DO_NOT_CONTACT") counts.doNotContact += 1;
    if (result.exhausted) counts.unresponsiveOrClosed += 1;
    if (result.awaitingResponse) counts.awaitingResponse += 1;

    if (result.level === "CONNECTION_REQUESTED") counts.connectionRequested += 1;
    if (connectionCoverageLevels.has(result.level)) counts.connectedOrStronger += 1;
    if (orgEngagementRank[result.level] >= orgEngagementRank.INTRODUCED) counts.introduced += 1;
    if (orgEngagementRank[result.level] >= orgEngagementRank.ENGAGED) counts.engaged += 1;
    if (orgEngagementRank[result.level] >= orgEngagementRank.INTERESTED) counts.interested += 1;
    if (orgEngagementRank[result.level] >= orgEngagementRank.MEETING_SCHEDULED) counts.meetingScheduled += 1;
    if (orgEngagementRank[result.level] >= orgEngagementRank.DEMONSTRATION_COMPLETED) counts.demonstrationCompleted += 1;
    if (orgEngagementRank[result.level] >= orgEngagementRank.PILOT_DISCUSSION) counts.pilotDiscussion += 1;
    if (result.level === "PARTNERSHIP") counts.partnership += 1;
  }

  if (input.personnelCount > 0 && pathResults.length === 0) {
    peak = maxLevel(peak, "PERSONNEL_IDENTIFIED");
    current = maxLevel(current, "PERSONNEL_IDENTIFIED");
  }

  const hasOpenCommercialDiscussion = pathResults.some(
    (result) => result.actionable && openCommercialDiscussionLevels.has(result.level),
  );
  const hasSecuredPartnership = pathResults.some((result) => result.level === "PARTNERSHIP");

  // Org is only "exhausted" when every path is exhausted AND there are no actionable alternatives / personnel gaps remain discoverable.
  const commerciallyExhausted =
    pathResults.length > 0 && actionablePaths === 0 && exhaustedPaths === pathResults.length && input.personnelCount === pathResults.length;

  return {
    currentEngagement: current,
    peakEngagement: peak,
    peakHistoryLimited: true,
    pathCounts: counts,
    hasOpenCommercialDiscussion,
    hasSecuredPartnership,
    commerciallyExhausted,
  };
}

export function engagementMeetsMinimum(level: OrgEngagementLevel, minimum: OrgEngagementLevel) {
  return orgEngagementRank[level] >= orgEngagementRank[minimum];
}

export function coveragePercent(numerator: number, denominator: number): number | null {
  if (denominator <= 0) return null;
  return Math.round((numerator / denominator) * 1000) / 10;
}

export type GapSuggestion = {
  code: string;
  label: string;
  /** Inferred suggestion — not an owner-approved task. */
  inferred: true;
};

export function deriveOrgGaps(input: {
  engagement: OrgEngagementResult;
  departmentsCovered: string[];
  relevantDepartments: string[];
  ownerNextActions: string[];
  overdueFollowUpCount: number;
  upcomingFollowUpCount: number;
}): { ownerActions: string[]; suggestions: GapSuggestion[] } {
  const suggestions: GapSuggestion[] = [];
  const { engagement } = input;

  if (engagement.pathCounts.personnel === 0) {
    suggestions.push({ code: "no_personnel", label: "No personnel identified", inferred: true });
  } else if (engagement.pathCounts.personnel === 1 && engagement.currentEngagement !== "PARTNERSHIP") {
    suggestions.push({ code: "single_contact", label: "Only one contact path — consider alternative personnel", inferred: true });
  }

  if (engagement.pathCounts.connectionRequested > 0 && engagement.pathCounts.connectedOrStronger === 0) {
    suggestions.push({
      code: "connection_pending",
      label: "Connection requested but not yet established",
      inferred: true,
    });
  }

  if (engagement.pathCounts.awaitingResponse > 0) {
    suggestions.push({
      code: "awaiting_response",
      label: `${engagement.pathCounts.awaitingResponse} path(s) awaiting response — review alternative contacts`,
      inferred: true,
    });
  }

  if (input.overdueFollowUpCount > 0) {
    suggestions.push({
      code: "overdue_follow_up",
      label: `${input.overdueFollowUpCount} overdue follow-up(s)`,
      inferred: true,
    });
  }

  if (engagement.pathCounts.interested > 0 && input.upcomingFollowUpCount === 0 && input.ownerNextActions.length === 0) {
    suggestions.push({
      code: "interest_no_next",
      label: "Expressed interest without scheduled next action",
      inferred: true,
    });
  }

  const missingDepts = input.relevantDepartments.filter(
    (dept) => !input.departmentsCovered.some((covered) => covered.toLowerCase() === dept.toLowerCase()),
  );
  if (engagement.pathCounts.personnel > 0 && missingDepts.length > 0 && missingDepts.length <= 4) {
    suggestions.push({
      code: "dept_gap",
      label: `Departments not yet represented: ${missingDepts.slice(0, 3).join(", ")}`,
      inferred: true,
    });
  }

  if (engagement.commerciallyExhausted) {
    suggestions.push({
      code: "paths_exhausted",
      label: "Existing contact paths exhausted — identify alternative personnel",
      inferred: true,
    });
  }

  return { ownerActions: input.ownerNextActions, suggestions };
}

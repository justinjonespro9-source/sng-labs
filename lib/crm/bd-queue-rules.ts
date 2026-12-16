/**
 * Phase D Daily Business Development Queue — pure date, priority, and dedupe rules.
 *
 * Timezone: America/Chicago (CENTRAL_TIME_ZONE) day boundaries.
 * Items due later today are never overdue.
 * Date-only commitments use Central midnight of that calendar day.
 */

import { addCentralDays, centralDayKey, startOfCentralDay } from "../growth/time";

export type BdDateBucket = "overdue" | "today" | "upcoming" | "unscheduled" | "completed";

export type BdItemKind =
  | "RELATIONSHIP_COMMITMENT"
  | "GROWTH_ACTION"
  | "MEETING"
  | "SUGGESTION"
  | "ACTIVITY_COMPLETED";

export type BdWaitingState = "waiting_on_us" | "waiting_on_them" | "no_active_obligation" | "ambiguous";

/** Higher number = higher urgency for derived ordering (owner priority still wins when present). */
export const bdDerivedPriorityRank = {
  overdue_commitment: 100,
  meeting_or_prep: 90,
  waiting_on_us: 80,
  interested_due: 70,
  campaign_due: 60,
  introduction_due: 50,
  general_relationship: 40,
  research_suggestion: 20,
} as const;

export type BdDerivedPriorityKey = keyof typeof bdDerivedPriorityRank;

export function classifyDueAt(
  dueAt: Date | null | undefined,
  now: Date,
  options?: { upcomingHorizonDays?: number },
): BdDateBucket {
  if (!dueAt) return "unscheduled";
  const todayStart = startOfCentralDay(now);
  const tomorrowStart = startOfCentralDay(addCentralDays(now, 1));
  const horizonDays = options?.upcomingHorizonDays ?? 30;
  const upcomingEnd = startOfCentralDay(addCentralDays(now, horizonDays + 1));

  if (dueAt < todayStart) return "overdue";
  if (dueAt < tomorrowStart) return "today";
  if (dueAt < upcomingEnd) return "upcoming";
  return "upcoming";
}

export function isDueToday(dueAt: Date, now: Date) {
  return centralDayKey(dueAt) === centralDayKey(now);
}

/** True when dueAt falls after today (Central) and before end of +days Central days. */
export function upcomingWithin(dueAt: Date, now: Date, days: number) {
  const from = startOfCentralDay(addCentralDays(now, 1));
  const to = startOfCentralDay(addCentralDays(now, days + 1));
  return dueAt >= from && dueAt < to;
}

export function stableSourceId(kind: BdItemKind, id: string) {
  return `${kind}:${id}`;
}

export type BdDedupeCandidate = {
  sourceId: string;
  kind: BdItemKind;
  relationshipId: string | null;
  title: string;
};

/**
 * Source precedence:
 * 1. RELATIONSHIP_COMMITMENT for a relationship
 * 2. GROWTH_ACTION linked to same relationship (kept only if title clearly different)
 * 3. SUGGESTION for same relationship suppressed when a commitment already exists
 * 4. Unlinked GROWTH_ACTION kept
 */
export function dedupeBdItems<T extends BdDedupeCandidate>(items: T[]): T[] {
  const byRelationshipCommitment = new Set<string>();
  const kept: T[] = [];
  const pendingGrowth: T[] = [];
  const pendingSuggestions: T[] = [];
  const others: T[] = [];

  for (const item of items) {
    if (item.kind === "RELATIONSHIP_COMMITMENT" || item.kind === "MEETING") {
      if (item.relationshipId) byRelationshipCommitment.add(item.relationshipId);
      kept.push(item);
    } else if (item.kind === "GROWTH_ACTION") {
      pendingGrowth.push(item);
    } else if (item.kind === "SUGGESTION") {
      pendingSuggestions.push(item);
    } else {
      others.push(item);
    }
  }

  for (const item of pendingGrowth) {
    if (item.relationshipId && byRelationshipCommitment.has(item.relationshipId)) {
      const commitment = kept.find(
        (row) =>
          (row.kind === "RELATIONSHIP_COMMITMENT" || row.kind === "MEETING") &&
          row.relationshipId === item.relationshipId,
      );
      if (commitment && normalizeTitle(commitment.title) === normalizeTitle(item.title)) {
        continue; // same commitment — drop GrowthAction duplicate
      }
    }
    kept.push(item);
  }

  for (const item of pendingSuggestions) {
    if (item.relationshipId && byRelationshipCommitment.has(item.relationshipId)) continue;
    kept.push(item);
  }

  return [...kept, ...others];
}

export function normalizeTitle(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

export function deriveWaitingState(input: {
  hasOwnerNextAction: boolean;
  lastDirection: "INBOUND" | "OUTBOUND" | "INTERNAL" | null;
  awaitingOutbound: boolean;
}): BdWaitingState {
  if (input.hasOwnerNextAction && input.lastDirection === "INBOUND") return "waiting_on_us";
  if (input.awaitingOutbound) return "waiting_on_them";
  if (!input.hasOwnerNextAction && !input.awaitingOutbound) return "no_active_obligation";
  if (input.hasOwnerNextAction) return "waiting_on_us";
  return "ambiguous";
}

export function explainDerivedPriority(key: BdDerivedPriorityKey): string {
  switch (key) {
    case "overdue_commitment":
      return "Overdue explicit commitment";
    case "meeting_or_prep":
      return "Confirmed meeting or preparation commitment";
    case "waiting_on_us":
      return "Waiting on us (inbound or promised response)";
    case "interested_due":
      return "Due follow-up with interested/engaged contact";
    case "campaign_due":
      return "Due follow-up on an active campaign";
    case "introduction_due":
      return "Introduction or outreach commitment";
    case "general_relationship":
      return "General relationship development";
    case "research_suggestion":
      return "Derived research / coverage suggestion";
    default:
      return "Derived priority";
  }
}

export function pickDerivedPriority(input: {
  bucket: BdDateBucket;
  kind: BdItemKind;
  stage: string | null;
  waiting: BdWaitingState;
  hasCampaign: boolean;
  isSuggestion: boolean;
}): { key: BdDerivedPriorityKey; rank: number; reason: string } {
  if (input.isSuggestion || input.kind === "SUGGESTION") {
    return {
      key: "research_suggestion",
      rank: bdDerivedPriorityRank.research_suggestion,
      reason: explainDerivedPriority("research_suggestion"),
    };
  }
  if (input.bucket === "overdue") {
    return {
      key: "overdue_commitment",
      rank: bdDerivedPriorityRank.overdue_commitment,
      reason: explainDerivedPriority("overdue_commitment"),
    };
  }
  if (input.kind === "MEETING" || input.stage === "MEETING_SCHEDULED") {
    return {
      key: "meeting_or_prep",
      rank: bdDerivedPriorityRank.meeting_or_prep,
      reason: explainDerivedPriority("meeting_or_prep"),
    };
  }
  if (input.waiting === "waiting_on_us") {
    return {
      key: "waiting_on_us",
      rank: bdDerivedPriorityRank.waiting_on_us,
      reason: explainDerivedPriority("waiting_on_us"),
    };
  }
  if (input.stage === "INTERESTED" || input.stage === "RESPONDED" || input.stage === "DEMONSTRATION_COMPLETED") {
    return {
      key: "interested_due",
      rank: bdDerivedPriorityRank.interested_due,
      reason: explainDerivedPriority("interested_due"),
    };
  }
  if (input.hasCampaign && (input.bucket === "today" || input.bucket === "upcoming")) {
    return {
      key: "campaign_due",
      rank: bdDerivedPriorityRank.campaign_due,
      reason: explainDerivedPriority("campaign_due"),
    };
  }
  if (input.stage === "INTRODUCED" || input.stage === "CONNECTED") {
    return {
      key: "introduction_due",
      rank: bdDerivedPriorityRank.introduction_due,
      reason: explainDerivedPriority("introduction_due"),
    };
  }
  return {
    key: "general_relationship",
    rank: bdDerivedPriorityRank.general_relationship,
    reason: explainDerivedPriority("general_relationship"),
  };
}

export function compareBdPriority(
  a: { ownerPriority: number | null; derivedRank: number; dueAt: Date | null; title: string },
  b: { ownerPriority: number | null; derivedRank: number; dueAt: Date | null; title: string },
) {
  // Owner-defined priority wins (lower number = higher priority when present, matching GrowthAction.operatorPriority)
  const aOwner = a.ownerPriority;
  const bOwner = b.ownerPriority;
  if (aOwner != null && bOwner != null && aOwner !== bOwner) return aOwner - bOwner;
  if (aOwner != null && bOwner == null) return -1;
  if (aOwner == null && bOwner != null) return 1;
  if (b.derivedRank !== a.derivedRank) return b.derivedRank - a.derivedRank;
  const aDue = a.dueAt?.getTime() ?? Number.POSITIVE_INFINITY;
  const bDue = b.dueAt?.getTime() ?? Number.POSITIVE_INFINITY;
  if (aDue !== bDue) return aDue - bDue;
  return a.title.localeCompare(b.title);
}

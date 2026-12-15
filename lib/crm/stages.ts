import type { RelationshipStageName } from "@/lib/growth/relationships";

/** Phase B outreach-oriented stages shown first in operator UI. */
export const phaseBRelationshipStages = [
  "IDENTIFIED",
  "CONNECTION_REQUESTED",
  "CONNECTED",
  "INTRODUCED",
  "RESPONDED",
  "INTERESTED",
  "MEETING_SCHEDULED",
  "DEMONSTRATION_COMPLETED",
  "REFERRED",
  "UNRESPONSIVE",
  "NOT_INTERESTED",
  "DO_NOT_CONTACT",
] as const;

export type PhaseBRelationshipStage = (typeof phaseBRelationshipStages)[number];

export const phaseBRelationshipStageLabels: Record<PhaseBRelationshipStage, string> = {
  IDENTIFIED: "Identified",
  CONNECTION_REQUESTED: "Connection requested",
  CONNECTED: "Connected",
  INTRODUCED: "Introduced",
  RESPONDED: "Responded",
  INTERESTED: "Interested",
  MEETING_SCHEDULED: "Meeting scheduled",
  DEMONSTRATION_COMPLETED: "Demonstration completed",
  REFERRED: "Referred",
  UNRESPONSIVE: "Unresponsive",
  NOT_INTERESTED: "Not interested",
  DO_NOT_CONTACT: "Do not contact",
};

/** Stages that close active follow-up requirements. Contact-level doNotContact still wins. */
export const closedPhaseBStages = new Set<string>(["NOT_INTERESTED", "DO_NOT_CONTACT", "CLOSED", "NOT_PURSUING"]);

export const productInterestStatuses = [
  "NOT_INTRODUCED",
  "INTRODUCED",
  "INTERESTED",
  "DEMONSTRATION_REQUESTED",
  "PILOT_DISCUSSION",
  "NOT_INTERESTED",
  "UNKNOWN",
] as const;

export type ProductInterestStatusName = (typeof productInterestStatuses)[number];

export const productInterestStatusLabels: Record<ProductInterestStatusName, string> = {
  NOT_INTRODUCED: "Not introduced",
  INTRODUCED: "Introduced",
  INTERESTED: "Interested",
  DEMONSTRATION_REQUESTED: "Demonstration requested",
  PILOT_DISCUSSION: "Pilot discussion",
  NOT_INTERESTED: "Not interested",
  UNKNOWN: "Unknown",
};

export const activityTypeLabels: Record<string, string> = {
  EMAIL: "Email",
  DM: "Direct message",
  CALL: "Call",
  MEETING: "Meeting",
  NOTE: "Note",
  FOLLOW_UP: "Follow-up",
  LINKEDIN: "LinkedIn",
  INTRODUCTION: "Introduction",
  REFERRAL: "Referral",
  OTHER: "Other",
};

export function isClosedRelationshipStage(stage: string) {
  return closedPhaseBStages.has(stage);
}

/** Ordered stage list for selects: Phase B first, then legacy. */
export function orderedRelationshipStagesForSelect(all: readonly RelationshipStageName[]): RelationshipStageName[] {
  const phaseB = new Set<string>(phaseBRelationshipStages);
  const primary = all.filter((stage) => phaseB.has(stage));
  const legacy = all.filter((stage) => !phaseB.has(stage));
  return [...primary, ...legacy];
}

export type BdQueueSection =
  | "overdue"
  | "today"
  | "upcoming"
  | "unscheduled"
  | "awaiting"
  | "suggested"
  | "completed"
  | "all_commitments";

export type BdUpcomingRange = "7" | "30";

export type BdQueueFilters = {
  section: BdQueueSection;
  q: string;
  lane: string;
  brandId: string;
  campaignId: string;
  organizationId: string;
  organizationType: string;
  leagueId: string;
  marketId: string;
  stage: string;
  ownerId: string;
  upcomingRange: BdUpcomingRange;
  period: "today" | "yesterday" | "this_week" | "last_week" | "this_month";
};

export function parseBdQueueFilters(input: Record<string, string | undefined>): BdQueueFilters {
  const sectionRaw = input.section || "all_commitments";
  const sections: BdQueueSection[] = [
    "overdue",
    "today",
    "upcoming",
    "unscheduled",
    "awaiting",
    "suggested",
    "completed",
    "all_commitments",
  ];
  const section = sections.includes(sectionRaw as BdQueueSection)
    ? (sectionRaw as BdQueueSection)
    : "all_commitments";

  const upcomingRange: BdUpcomingRange = input.upcomingRange === "7" ? "7" : "30";
  const periodRaw = input.period || "today";
  const period =
    periodRaw === "yesterday" ||
    periodRaw === "this_week" ||
    periodRaw === "last_week" ||
    periodRaw === "this_month"
      ? periodRaw
      : "today";

  return {
    section,
    q: (input.q || "").trim(),
    lane: input.lane || "",
    brandId: input.brandId || "",
    campaignId: input.campaignId || "",
    organizationId: input.organizationId || "",
    organizationType: input.organizationType || "",
    leagueId: input.leagueId || "",
    marketId: input.marketId || "",
    stage: input.stage || "",
    ownerId: input.ownerId || "",
    upcomingRange,
    period,
  };
}

export function bdQueueHref(filters: Partial<BdQueueFilters>) {
  const params = new URLSearchParams();
  const entries: Array<[string, string | undefined]> = [
    ["section", filters.section && filters.section !== "all_commitments" ? filters.section : undefined],
    ["q", filters.q],
    ["lane", filters.lane],
    ["brandId", filters.brandId],
    ["campaignId", filters.campaignId],
    ["organizationId", filters.organizationId],
    ["organizationType", filters.organizationType],
    ["leagueId", filters.leagueId],
    ["marketId", filters.marketId],
    ["stage", filters.stage],
    ["ownerId", filters.ownerId],
    ["upcomingRange", filters.upcomingRange && filters.upcomingRange !== "30" ? filters.upcomingRange : undefined],
    ["period", filters.period && filters.period !== "today" ? filters.period : undefined],
  ];
  for (const [key, value] of entries) {
    if (value) params.set(key, value);
  }
  const value = params.toString();
  return value ? `/command-center/business-development?${value}` : "/command-center/business-development";
}

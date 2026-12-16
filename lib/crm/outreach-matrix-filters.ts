import type { Prisma } from "@prisma/client";
import { getCommercialLane } from "./commercial-lanes";

export const OUTREACH_MATRIX_PAGE_SIZE = 50;

export type OutreachScope = "all_time" | "campaign";
export type OutreachMatrixSort =
  | "name"
  | "engagement"
  | "nextFollowUp"
  | "lastActivity"
  | "personnel";
export type OutreachFollowUpFilter = "" | "overdue" | "upcoming" | "missing";
export type OutreachStatusFilter =
  | ""
  | "untouched"
  | "personnel"
  | "connection_requested"
  | "connected"
  | "introduced"
  | "awaiting"
  | "engaged"
  | "interested"
  | "meeting"
  | "demo"
  | "pilot"
  | "partnership"
  | "open_commercial"
  | "no_contacts"
  | "has_connections"
  | "overdue";

export type OutreachMatrixFilters = {
  q: string;
  lane: string;
  type: string;
  leagueId: string;
  sportId: string;
  marketId: string;
  franchiseLifecycle: string;
  campaignId: string;
  brandId: string;
  department: string;
  stage: string;
  productInterest: string;
  outreachStatus: OutreachStatusFilter;
  followUp: OutreachFollowUpFilter;
  scope: OutreachScope;
  preset: string;
  sort: OutreachMatrixSort;
  page: number;
};

export function parseOutreachMatrixFilters(input: Record<string, string | undefined>): OutreachMatrixFilters {
  const sortRaw = input.sort || "name";
  const sort: OutreachMatrixSort =
    sortRaw === "engagement" ||
    sortRaw === "nextFollowUp" ||
    sortRaw === "lastActivity" ||
    sortRaw === "personnel"
      ? sortRaw
      : "name";

  const followRaw = input.followUp || "";
  const followUp: OutreachFollowUpFilter =
    followRaw === "overdue" || followRaw === "upcoming" || followRaw === "missing" ? followRaw : "";

  const statusRaw = input.outreachStatus || "";
  const statusOptions: Exclude<OutreachStatusFilter, "">[] = [
    "untouched",
    "personnel",
    "connection_requested",
    "connected",
    "introduced",
    "awaiting",
    "engaged",
    "interested",
    "meeting",
    "demo",
    "pilot",
    "partnership",
    "open_commercial",
    "no_contacts",
    "has_connections",
    "overdue",
  ];
  const outreachStatus: OutreachStatusFilter = statusOptions.includes(statusRaw as Exclude<OutreachStatusFilter, "">)
    ? (statusRaw as Exclude<OutreachStatusFilter, "">)
    : "";

  const scope: OutreachScope = input.scope === "campaign" ? "campaign" : "all_time";
  const page = Math.max(1, Number.parseInt(input.page || "1", 10) || 1);

  return {
    q: (input.q || "").trim(),
    lane: input.lane || "",
    type: input.type || "",
    leagueId: input.leagueId || "",
    sportId: input.sportId || "",
    marketId: input.marketId || "",
    franchiseLifecycle: input.franchiseLifecycle || "",
    campaignId: input.campaignId || "",
    brandId: input.brandId || "",
    department: input.department || "",
    stage: input.stage || "",
    productInterest: input.productInterest || "",
    outreachStatus,
    followUp,
    scope,
    preset: input.preset || "",
    sort,
    page,
  };
}

export function outreachMatrixHref(filters: Partial<OutreachMatrixFilters> & { page?: number }) {
  const params = new URLSearchParams();
  const entries: Array<[string, string | undefined]> = [
    ["q", filters.q],
    ["lane", filters.lane],
    ["type", filters.type],
    ["leagueId", filters.leagueId],
    ["sportId", filters.sportId],
    ["marketId", filters.marketId],
    ["franchiseLifecycle", filters.franchiseLifecycle],
    ["campaignId", filters.campaignId],
    ["brandId", filters.brandId],
    ["department", filters.department],
    ["stage", filters.stage],
    ["productInterest", filters.productInterest],
    ["outreachStatus", filters.outreachStatus],
    ["followUp", filters.followUp],
    ["scope", filters.scope && filters.scope !== "all_time" ? filters.scope : undefined],
    ["preset", filters.preset],
    ["sort", filters.sort && filters.sort !== "name" ? filters.sort : undefined],
    ["page", filters.page && filters.page > 1 ? String(filters.page) : undefined],
  ];
  for (const [key, value] of entries) {
    if (value) params.set(key, value);
  }
  const value = params.toString();
  return value ? `/command-center/outreach-matrix?${value}` : "/command-center/outreach-matrix";
}

export function applyOutreachPreset(filters: OutreachMatrixFilters): OutreachMatrixFilters {
  const next = { ...filters };
  switch (filters.preset) {
    case "active_teams":
      next.type = "TEAM";
      next.franchiseLifecycle = "ACTIVE";
      break;
    case "future_expansion":
      next.type = "TEAM";
      next.franchiseLifecycle = "FUTURE_EXPANSION";
      break;
    case "league_offices":
      next.type = "LEAGUE";
      break;
    case "no_contacts":
      next.outreachStatus = "no_contacts";
      break;
    case "has_connections":
      next.outreachStatus = "has_connections";
      break;
    case "awaiting":
      next.outreachStatus = "awaiting";
      break;
    case "overdue":
      next.outreachStatus = "overdue";
      next.followUp = "overdue";
      break;
    case "interested":
      next.outreachStatus = "interested";
      break;
    case "meetings":
      next.outreachStatus = "meeting";
      break;
    case "investors":
      next.type = "INVESTOR";
      break;
    case "media":
      next.type = "MEDIA";
      break;
    case "partners":
      next.type = "PARTNER";
      break;
    default:
      break;
  }
  return next;
}

export function buildOutreachMatrixStructuralWhere(filters: OutreachMatrixFilters): Prisma.OrganizationWhereInput {
  const and: Prisma.OrganizationWhereInput[] = [];
  const lane = getCommercialLane(filters.lane);

  if (filters.q) {
    and.push({ name: { contains: filters.q, mode: "insensitive" } });
  }

  if (filters.type) {
    and.push({ type: filters.type as never });
  } else if (lane) {
    and.push({
      OR: [
        { type: { in: lane.organizationTypes } },
        { relevantBrands: { some: { key: { in: lane.brandKeys } } } },
        {
          contacts: {
            some: { productInterests: { some: { brand: { key: { in: lane.brandKeys } } } } },
          },
        },
        {
          relationships: {
            some: { relevantBrands: { some: { key: { in: lane.brandKeys } } } },
          },
        },
      ],
    });
  }

  if (filters.franchiseLifecycle) {
    and.push({ franchiseLifecycle: filters.franchiseLifecycle as never });
  }

  if (filters.marketId) and.push({ marketId: filters.marketId });

  if (filters.leagueId) {
    and.push({
      OR: [
        { leagueId: filters.leagueId },
        { primaryTeam: { leagueId: filters.leagueId } },
        { teams: { some: { leagueId: filters.leagueId } } },
      ],
    });
  }

  if (filters.sportId) {
    and.push({
      OR: [
        { league: { sportId: filters.sportId } },
        { primaryTeam: { canonicalLeague: { sportId: filters.sportId } } },
        { teams: { some: { canonicalLeague: { sportId: filters.sportId } } } },
      ],
    });
  }

  if (filters.brandId) {
    and.push({
      OR: [
        { relevantBrands: { some: { id: filters.brandId } } },
        { relationships: { some: { relevantBrands: { some: { id: filters.brandId } } } } },
        { contacts: { some: { productInterests: { some: { brandId: filters.brandId } } } } },
      ],
    });
  }

  if (filters.department) {
    and.push({
      contacts: { some: { department: { equals: filters.department, mode: "insensitive" } } },
    });
  }

  if (filters.stage) {
    and.push({ relationships: { some: { stage: filters.stage as never } } });
  }

  if (filters.productInterest) {
    and.push({
      contacts: {
        some: {
          productInterests: {
            some: {
              status: filters.productInterest as never,
              ...(filters.brandId ? { brandId: filters.brandId } : {}),
            },
          },
        },
      },
    });
  }

  if (filters.campaignId) {
    and.push({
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
    });
  }

  return and.length ? { AND: and } : {};
}

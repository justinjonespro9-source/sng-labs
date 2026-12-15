import type { Prisma } from "@prisma/client";

export const CONTACT_DIRECTORY_PAGE_SIZE = 50;

export type ContactDirectorySort = "name" | "organization" | "lastCommunication" | "nextFollowUp";
export type ContactDirectoryFollowUpFilter = "" | "overdue" | "upcoming" | "missing" | "none";

export type ContactDirectoryFilters = {
  q: string;
  organizationId: string;
  leagueId: string;
  marketId: string;
  department: string;
  stage: string;
  campaignId: string;
  productInterestBrandId: string;
  followUp: ContactDirectoryFollowUpFilter;
  sort: ContactDirectorySort;
  page: number;
};

export function parseContactDirectoryFilters(input: Record<string, string | undefined>): ContactDirectoryFilters {
  const sortRaw = input.sort || "name";
  const sort: ContactDirectorySort =
    sortRaw === "organization" || sortRaw === "lastCommunication" || sortRaw === "nextFollowUp" ? sortRaw : "name";
  const followRaw = input.followUp || "";
  const followUp: ContactDirectoryFollowUpFilter =
    followRaw === "overdue" || followRaw === "upcoming" || followRaw === "missing" || followRaw === "none"
      ? followRaw
      : "";
  const page = Math.max(1, Number.parseInt(input.page || "1", 10) || 1);

  return {
    q: (input.q || "").trim(),
    organizationId: input.organizationId || "",
    leagueId: input.leagueId || "",
    marketId: input.marketId || "",
    department: input.department || "",
    stage: input.stage || "",
    campaignId: input.campaignId || "",
    productInterestBrandId: input.productInterestBrandId || "",
    followUp,
    sort,
    page,
  };
}

export function contactDirectoryHref(filters: Partial<ContactDirectoryFilters> & { page?: number }) {
  const params = new URLSearchParams();
  const entries: Array<[string, string | undefined]> = [
    ["q", filters.q],
    ["organizationId", filters.organizationId],
    ["leagueId", filters.leagueId],
    ["marketId", filters.marketId],
    ["department", filters.department],
    ["stage", filters.stage],
    ["campaignId", filters.campaignId],
    ["productInterestBrandId", filters.productInterestBrandId],
    ["followUp", filters.followUp],
    ["sort", filters.sort && filters.sort !== "name" ? filters.sort : undefined],
    ["page", filters.page && filters.page > 1 ? String(filters.page) : undefined],
  ];
  for (const [key, value] of entries) {
    if (value) params.set(key, value);
  }
  const value = params.toString();
  return value ? `/command-center/contacts?${value}` : "/command-center/contacts";
}

export function buildContactDirectoryWhere(
  filters: ContactDirectoryFilters,
  now = new Date(),
): Prisma.ContactWhereInput {
  const and: Prisma.ContactWhereInput[] = [];

  if (filters.q) {
    and.push({
      OR: [
        { name: { contains: filters.q, mode: "insensitive" } },
        { title: { contains: filters.q, mode: "insensitive" } },
        { department: { contains: filters.q, mode: "insensitive" } },
        { organization: { name: { contains: filters.q, mode: "insensitive" } } },
      ],
    });
  }

  if (filters.organizationId) and.push({ organizationId: filters.organizationId });
  if (filters.department) and.push({ department: { equals: filters.department, mode: "insensitive" } });
  if (filters.marketId) and.push({ organization: { marketId: filters.marketId } });

  if (filters.leagueId) {
    and.push({
      organization: {
        OR: [
          { leagueId: filters.leagueId },
          { primaryTeam: { leagueId: filters.leagueId } },
          { teams: { some: { leagueId: filters.leagueId } } },
        ],
      },
    });
  }

  if (filters.stage) {
    and.push({ relationships: { some: { stage: filters.stage as never } } });
  }

  if (filters.campaignId) {
    and.push({
      relationships: {
        some: {
          OR: [{ campaignId: filters.campaignId }, { campaignLinks: { some: { campaignId: filters.campaignId } } }],
        },
      },
    });
  }

  if (filters.productInterestBrandId) {
    and.push({ productInterests: { some: { brandId: filters.productInterestBrandId } } });
  }

  if (filters.followUp === "overdue") {
    and.push({
      relationships: {
        some: {
          nextFollowUpAt: { lt: now },
          stage: { notIn: ["CLOSED", "NOT_PURSUING", "NOT_INTERESTED", "DO_NOT_CONTACT"] },
        },
      },
    });
  } else if (filters.followUp === "upcoming") {
    and.push({
      relationships: {
        some: {
          nextFollowUpAt: { gte: now },
          stage: { notIn: ["CLOSED", "NOT_PURSUING", "NOT_INTERESTED", "DO_NOT_CONTACT"] },
        },
      },
    });
  } else if (filters.followUp === "missing") {
    and.push({
      OR: [
        { relationships: { none: {} } },
        {
          relationships: {
            some: {
              nextFollowUpAt: null,
              stage: { notIn: ["CLOSED", "NOT_PURSUING", "NOT_INTERESTED", "DO_NOT_CONTACT"] },
            },
          },
        },
      ],
    });
  } else if (filters.followUp === "none") {
    and.push({ doNotContact: true });
  }

  return and.length ? { AND: and } : {};
}

export function prismaOrderByForContactDirectory(
  sort: ContactDirectorySort,
): Prisma.ContactOrderByWithRelationInput[] {
  if (sort === "organization") {
    return [{ organization: { name: "asc" } }, { name: "asc" }];
  }
  // lastCommunication / nextFollowUp sorted in memory after fetch
  return [{ name: "asc" }];
}

export type ContactDirectoryRowInput = {
  id: string;
  name: string;
  title: string | null;
  department: string | null;
  doNotContact: boolean;
  organization: { id: string; name: string } | null;
  relationships: Array<{
    id: string;
    stage: string;
    nextAction: string | null;
    nextFollowUpAt: Date | null;
    lastOutreachAt: Date | null;
    updatedAt: Date;
  }>;
  activities: Array<{ occurredAt: Date }>;
};

export function deriveContactDirectoryMetrics(contact: ContactDirectoryRowInput) {
  const primary =
    [...contact.relationships].sort((a, b) => {
      const aDue = a.nextFollowUpAt?.getTime() ?? Number.POSITIVE_INFINITY;
      const bDue = b.nextFollowUpAt?.getTime() ?? Number.POSITIVE_INFINITY;
      if (aDue !== bDue) return aDue - bDue;
      return b.updatedAt.getTime() - a.updatedAt.getTime();
    })[0] ?? null;

  const lastFromActivities = contact.activities[0]?.occurredAt ?? null;
  const lastFromRelationships = contact.relationships
    .map((row) => row.lastOutreachAt)
    .filter((value): value is Date => Boolean(value))
    .sort((a, b) => b.getTime() - a.getTime())[0];

  const lastCommunication =
    [lastFromActivities, lastFromRelationships]
      .filter((value): value is Date => Boolean(value))
      .sort((a, b) => b.getTime() - a.getTime())[0] ?? null;

  const nextFollowUpAt = primary?.nextFollowUpAt ?? null;

  return {
    primaryRelationship: primary,
    relationshipStage: primary?.stage ?? null,
    nextAction: primary?.nextAction ?? null,
    nextFollowUpAt,
    lastCommunication,
  };
}

export function sortContactDirectoryRows<T extends ContactDirectoryRowInput>(
  rows: T[],
  sort: ContactDirectorySort,
): Array<T & ReturnType<typeof deriveContactDirectoryMetrics>> {
  const enriched = rows.map((row) => ({ ...row, ...deriveContactDirectoryMetrics(row) }));

  if (sort === "lastCommunication") {
    return enriched.sort((a, b) => {
      const aTime = a.lastCommunication?.getTime() ?? 0;
      const bTime = b.lastCommunication?.getTime() ?? 0;
      if (bTime !== aTime) return bTime - aTime;
      return a.name.localeCompare(b.name);
    });
  }

  if (sort === "nextFollowUp") {
    return enriched.sort((a, b) => {
      const aTime = a.nextFollowUpAt?.getTime() ?? Number.POSITIVE_INFINITY;
      const bTime = b.nextFollowUpAt?.getTime() ?? Number.POSITIVE_INFINITY;
      if (aTime !== bTime) return aTime - bTime;
      return a.name.localeCompare(b.name);
    });
  }

  if (sort === "organization") {
    return enriched.sort((a, b) => {
      const org = (a.organization?.name || "").localeCompare(b.organization?.name || "");
      if (org !== 0) return org;
      return a.name.localeCompare(b.name);
    });
  }

  return enriched.sort((a, b) => a.name.localeCompare(b.name));
}

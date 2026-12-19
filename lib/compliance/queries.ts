import type { ComplianceCategory, Prisma, PrismaClient } from "@prisma/client";
import { COMPLIANCE_ENTITY_TYPE } from "./store";
import { COMPLIANCE_CATEGORIES, bucketComplianceOccurrences, deriveComplianceStatus } from "./rules";

const occurrenceInclude = {
  obligation: { include: { brand: { select: { id: true, key: true, name: true } } } },
} satisfies Prisma.ComplianceOccurrenceInclude;

export type ComplianceOccurrenceRow = Prisma.ComplianceOccurrenceGetPayload<{ include: typeof occurrenceInclude }>;

export type ComplianceFilters = {
  category?: string | null;
  /** "company" for company-wide, otherwise a brand id. */
  scope?: string | null;
  status?: string | null;
};

export async function listComplianceOccurrences(db: PrismaClient, filters: ComplianceFilters = {}) {
  const obligation: Prisma.ComplianceObligationWhereInput = {};
  if (filters.category && (COMPLIANCE_CATEGORIES as readonly string[]).includes(filters.category)) obligation.category = filters.category as ComplianceCategory;
  if (filters.scope === "company") obligation.brandId = null;
  else if (filters.scope) obligation.brandId = filters.scope;
  const rows = await db.complianceOccurrence.findMany({ where: { obligation }, include: occurrenceInclude, orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }] });
  if (!filters.status) return rows;
  const now = new Date();
  return rows.filter((row) => deriveComplianceStatus(row, now) === filters.status);
}

/** Dashboard summary used by the compliance page and the Command Center home. Reads occurrences directly; nothing is copied. */
export async function getComplianceDashboard(db: PrismaClient, now = new Date()) {
  const rows = await db.complianceOccurrence.findMany({ include: occurrenceInclude, orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }] });
  return { rows, buckets: bucketComplianceOccurrences(rows, now) };
}

/** Open, dated occurrences due on or before `to` (including overdue) for the Today read model. Unverified dates are included and labelled. */
export async function listComplianceForToday(db: PrismaClient, to: Date) {
  return db.complianceOccurrence.findMany({
    where: { status: { in: ["UPCOMING", "NEEDS_VERIFICATION"] }, dueDate: { not: null, lte: to }, obligation: { active: true } },
    include: occurrenceInclude,
    orderBy: { dueDate: "asc" },
  });
}

export async function getComplianceObligationDetail(db: PrismaClient, obligationId: string) {
  const obligation = await db.complianceObligation.findUnique({
    where: { id: obligationId },
    include: {
      brand: { select: { id: true, key: true, name: true } },
      occurrences: { orderBy: [{ dueDate: { sort: "desc", nulls: "first" } }, { createdAt: "desc" }] },
    },
  });
  if (!obligation) return null;
  const auditEvents = await db.auditEvent.findMany({
    where: { entityType: COMPLIANCE_ENTITY_TYPE, entityId: obligationId },
    include: { actor: { select: { name: true, email: true } } },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  return { obligation, auditEvents };
}

/** Per-brand IP and domain coverage so gaps are visible without inventing records. */
export async function getPortfolioIpCoverage(db: PrismaClient, brands: { id: string; name: string; key: string }[]) {
  const grouped = await db.complianceObligation.groupBy({
    by: ["brandId", "category"],
    where: { category: { in: ["PATENT", "TRADEMARK", "DOMAIN"] }, brandId: { not: null } },
    _count: { _all: true },
  });
  return brands.map((brand) => {
    const count = (category: string) => grouped.find((row) => row.brandId === brand.id && row.category === category)?._count._all ?? 0;
    return { ...brand, patents: count("PATENT"), trademarks: count("TRADEMARK"), domains: count("DOMAIN") };
  });
}

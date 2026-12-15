import type { Prisma, PrismaClient } from "@prisma/client";
import { brandDefinitions } from "./brand-definitions";
import { isOperationalBrandKey, NON_OPERATIONAL_BRAND_KEYS } from "./operational-brands";

/**
 * Canonical SNG portfolio keys for general-purpose CRM / campaign association selectors.
 * Derived from brandDefinitions so newly registered brands appear without hardcoded UI lists.
 * Excludes acceptance/dev fixtures only.
 */
export const canonicalPortfolioBrandKeys = brandDefinitions
  .map((brand) => brand.key)
  .filter(isOperationalBrandKey);

export const EXPECTED_PORTFOLIO_BRAND_COUNT = 9;

/** Prisma filter for CRM association selectors. Does not require Brand.active — pre-launch / deferred products remain associable. */
export const crmBrandSelectorWhere: Prisma.BrandWhereInput = {
  key: { in: [...canonicalPortfolioBrandKeys] },
};

export type CrmBrandOption = { id: string; name: string; key: string };

type BrandDb = Pick<PrismaClient, "brand">;

export async function listCrmBrandOptions(db: BrandDb): Promise<CrmBrandOption[]> {
  const rows = await db.brand.findMany({
    where: crmBrandSelectorWhere,
    orderBy: { name: "asc" },
    select: { id: true, name: true, key: true },
  });
  return rows;
}

/**
 * Create missing canonical portfolio Brand rows from brandDefinitions.
 * Never updates existing brands (no overwrite of associations or operator-managed fields).
 */
export async function ensureCanonicalPortfolioBrands(db: BrandDb) {
  const existing = await db.brand.findMany({
    where: { key: { in: [...canonicalPortfolioBrandKeys] } },
    select: { key: true },
  });
  const have = new Set(existing.map((row) => row.key));
  const created: string[] = [];

  for (const definition of brandDefinitions) {
    if (!isOperationalBrandKey(definition.key)) continue;
    if (have.has(definition.key)) continue;

    await db.brand.create({
      data: {
        key: definition.key,
        name: definition.name,
        shortName: definition.shortName,
        kind: definition.kind,
        description: definition.description,
        audience: definition.audience,
        voice: definition.voice,
        objectives: definition.objectives,
        preferredContent: definition.preferredContent,
        prohibitedContent: definition.prohibitedContent,
        callToActionRules: definition.callToActionRules,
        visualDirection: definition.visualDirection,
        defaultCadenceNotes: definition.defaultCadenceNotes,
        purpose: definition.objectives[0],
        coreProposition: definition.description,
        contentPillars: definition.preferredContent,
        relevantUrls: [],
        active: true,
        // Pre-launch marketing status must not block CRM; Social Desk can still defer publishing separately.
        socialDeskPriority: definition.key === "vote-your-cast" ? "DEFERRED" : "PRIORITY",
      },
    });
    created.push(definition.key);
  }

  const after = await listCrmBrandOptions(db);
  return {
    created,
    portfolioCount: after.length,
    expectedCount: EXPECTED_PORTFOLIO_BRAND_COUNT,
    missingKeys: canonicalPortfolioBrandKeys.filter((key) => !after.some((row) => row.key === key)),
    names: after.map((row) => row.name),
    excludedFixtureKeys: [...NON_OPERATIONAL_BRAND_KEYS],
  };
}

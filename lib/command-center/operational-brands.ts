/** Brands excluded from operational Command Center views (acceptance/dev fixtures only). */
export const NON_OPERATIONAL_BRAND_KEYS = ["acceptance-local"] as const;

export function isOperationalBrandKey(key: string) {
  return !(NON_OPERATIONAL_BRAND_KEYS as readonly string[]).includes(key);
}

export const operationalBrandWhere: { key: { notIn: string[] } } = {
  key: { notIn: [...NON_OPERATIONAL_BRAND_KEYS] },
};

export function brandSortForSocialDesk<T extends { socialDeskPriority?: string | null; name: string; kind?: string }>(a: T, b: T) {
  const priorityRank = (value: string | null | undefined) => (value === "DEFERRED" ? 1 : 0);
  const kindRank = (value: string | null | undefined) => (value === "CORPORATE" ? 0 : 1);
  return priorityRank(a.socialDeskPriority) - priorityRank(b.socialDeskPriority) || kindRank(a.kind) - kindRank(b.kind) || a.name.localeCompare(b.name);
}

export type ContactDuplicateCandidate = {
  id: string;
  name: string;
  organizationId: string | null;
  organizationName: string | null;
  email: string | null;
  linkedInUrl: string | null;
  reason: "email" | "linkedin" | "name-org";
};

function normalizeLinkedIn(url: string | null | undefined) {
  if (!url) return null;
  try {
    const parsed = new URL(url.trim());
    const path = parsed.pathname.replace(/\/+$/, "").toLowerCase();
    return `${parsed.hostname.replace(/^www\./, "").toLowerCase()}${path}`;
  } catch {
    return url.trim().toLowerCase();
  }
}

function normalizeEmail(email: string | null | undefined) {
  return email?.trim().toLowerCase() || null;
}

function normalizeName(name: string) {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * Find likely duplicate contacts. Never merges — caller must warn the operator.
 */
export function findContactDuplicateWarnings(
  input: { name: string; organizationId?: string | null; email?: string | null; linkedInUrl?: string | null },
  existing: Array<{
    id: string;
    name: string;
    organizationId: string | null;
    organizationName?: string | null;
    email: string | null;
    linkedInUrl: string | null;
  }>,
): ContactDuplicateCandidate[] {
  const email = normalizeEmail(input.email);
  const linkedIn = normalizeLinkedIn(input.linkedInUrl);
  const name = normalizeName(input.name);
  const out: ContactDuplicateCandidate[] = [];

  for (const row of existing) {
    const reasons: ContactDuplicateCandidate["reason"][] = [];
    if (email && normalizeEmail(row.email) === email) reasons.push("email");
    if (linkedIn && normalizeLinkedIn(row.linkedInUrl) === linkedIn) reasons.push("linkedin");
    if (
      input.organizationId &&
      row.organizationId === input.organizationId &&
      normalizeName(row.name) === name
    ) {
      reasons.push("name-org");
    }
    for (const reason of reasons) {
      out.push({
        id: row.id,
        name: row.name,
        organizationId: row.organizationId,
        organizationName: row.organizationName ?? null,
        email: row.email,
        linkedInUrl: row.linkedInUrl,
        reason,
      });
    }
  }

  // De-dupe by contact id keeping first reason priority
  const seen = new Set<string>();
  return out.filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

export function findOrganizationNameDuplicates(
  name: string,
  existing: Array<{ id: string; name: string }>,
): Array<{ id: string; name: string }> {
  const needle = normalizeName(name);
  return existing.filter((row) => normalizeName(row.name) === needle);
}

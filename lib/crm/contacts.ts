import type { Prisma, PrismaClient } from "@prisma/client";
import { findContactDuplicateWarnings } from "./duplicates";

type Db = PrismaClient | Prisma.TransactionClient;

export type ContactEnrichmentInput = {
  name: string;
  title?: string | null;
  department?: string | null;
  seniority?: string | null;
  organizationId?: string | null;
  email?: string | null;
  phone?: string | null;
  socialHandle?: string | null;
  profileUrl?: string | null;
  linkedInUrl?: string | null;
  informationSource?: string | null;
  lastVerifiedAt?: Date | null;
  notes?: string | null;
  preferences?: string | null;
  doNotContact?: boolean;
  employmentStatus?: string | null;
};

const seniorityValues = new Set(["EXECUTIVE", "VP", "DIRECTOR", "MANAGER", "SPECIALIST", "COORDINATOR", "INTERN", "OTHER", "UNKNOWN"]);
const employmentValues = new Set(["CURRENT", "FORMER", "UNKNOWN"]);

function asSeniority(value: string | null | undefined) {
  if (!value || !seniorityValues.has(value)) return "UNKNOWN" as const;
  return value as "EXECUTIVE" | "VP" | "DIRECTOR" | "MANAGER" | "SPECIALIST" | "COORDINATOR" | "INTERN" | "OTHER" | "UNKNOWN";
}

function asEmployment(value: string | null | undefined) {
  if (!value || !employmentValues.has(value)) return "UNKNOWN" as const;
  return value as "CURRENT" | "FORMER" | "UNKNOWN";
}

export async function loadContactDuplicateCandidates(db: Db, organizationId?: string | null) {
  return db.contact.findMany({
    where: organizationId ? { OR: [{ organizationId }, { email: { not: null } }, { linkedInUrl: { not: null } }] } : undefined,
    select: {
      id: true,
      name: true,
      organizationId: true,
      email: true,
      linkedInUrl: true,
      organization: { select: { name: true } },
    },
    take: 5000,
  });
}

export async function warnContactDuplicates(db: Db, input: ContactEnrichmentInput) {
  const rows = await loadContactDuplicateCandidates(db, input.organizationId);
  return findContactDuplicateWarnings(
    {
      name: input.name,
      organizationId: input.organizationId,
      email: input.email,
      linkedInUrl: input.linkedInUrl,
    },
    rows.map((row) => ({
      id: row.id,
      name: row.name,
      organizationId: row.organizationId,
      organizationName: row.organization?.name ?? null,
      email: row.email,
      linkedInUrl: row.linkedInUrl,
    })),
  );
}

/**
 * Create a contact. Incomplete fields are allowed.
 * Does not auto-merge duplicates — pass acknowledgeDuplicates=true after operator warning.
 */
export async function createEnrichedContact(
  db: Db,
  input: ContactEnrichmentInput,
  options?: { acknowledgeDuplicates?: boolean },
) {
  if (!options?.acknowledgeDuplicates) {
    const warnings = await warnContactDuplicates(db, input);
    if (warnings.length) {
      return { ok: false as const, warnings, contact: null };
    }
  }

  const contact = await db.contact.create({
    data: {
      name: input.name.trim(),
      title: input.title || null,
      department: input.department || null,
      seniority: asSeniority(input.seniority),
      organizationId: input.organizationId || null,
      email: input.email || null,
      phone: input.phone || null,
      socialHandle: input.socialHandle || null,
      profileUrl: input.profileUrl || input.linkedInUrl || null,
      linkedInUrl: input.linkedInUrl || null,
      informationSource: input.informationSource || null,
      lastVerifiedAt: input.lastVerifiedAt ?? null,
      notes: input.notes || null,
      preferences: input.preferences || null,
      doNotContact: Boolean(input.doNotContact),
      employmentStatus: asEmployment(input.employmentStatus),
    },
  });

  if (contact.organizationId && contact.employmentStatus === "CURRENT") {
    await db.contactEmployment.create({
      data: {
        contactId: contact.id,
        organizationId: contact.organizationId,
        title: contact.title,
        department: contact.department,
        isCurrent: true,
        startedAt: new Date(),
      },
    });
  }

  return { ok: true as const, warnings: [], contact };
}

/**
 * Move a contact to a new organization while preserving historical affiliation rows.
 */
export async function reassignContactOrganization(
  db: Db,
  contactId: string,
  nextOrganizationId: string | null,
  options?: { title?: string | null; department?: string | null; endedAt?: Date },
) {
  const contact = await db.contact.findUnique({ where: { id: contactId } });
  if (!contact) throw new Error("Contact not found");
  if (contact.organizationId === nextOrganizationId) return contact;

  if (contact.organizationId) {
    await db.contactEmployment.updateMany({
      where: { contactId, organizationId: contact.organizationId, isCurrent: true },
      data: { isCurrent: false, endedAt: options?.endedAt ?? new Date() },
    });
    // Ensure a historical row exists even if none was current
    const prior = await db.contactEmployment.count({
      where: { contactId, organizationId: contact.organizationId },
    });
    if (!prior) {
      await db.contactEmployment.create({
        data: {
          contactId,
          organizationId: contact.organizationId,
          title: contact.title,
          department: contact.department,
          isCurrent: false,
          endedAt: options?.endedAt ?? new Date(),
        },
      });
    }
  }

  const updated = await db.contact.update({
    where: { id: contactId },
    data: {
      organizationId: nextOrganizationId,
      title: options?.title === undefined ? undefined : options.title,
      department: options?.department === undefined ? undefined : options.department,
      employmentStatus: nextOrganizationId ? "CURRENT" : "FORMER",
    },
  });

  if (nextOrganizationId) {
    await db.contactEmployment.create({
      data: {
        contactId,
        organizationId: nextOrganizationId,
        title: updated.title,
        department: updated.department,
        isCurrent: true,
        startedAt: new Date(),
      },
    });
  }

  return updated;
}

export async function upsertProductInterest(
  db: Db,
  input: {
    contactId: string;
    brandId: string;
    status: string;
    evidence?: string | null;
    notes?: string | null;
    introducedAt?: Date | null;
  },
) {
  const allowed = new Set([
    "NOT_INTRODUCED",
    "INTRODUCED",
    "INTERESTED",
    "DEMONSTRATION_REQUESTED",
    "PILOT_DISCUSSION",
    "NOT_INTERESTED",
    "UNKNOWN",
  ]);
  if (!allowed.has(input.status)) throw new Error("Invalid product interest status");
  if (input.status === "INTERESTED" && !input.evidence?.trim()) {
    throw new Error("Evidence is required when marking product interest as Interested — introduction alone is not enough");
  }

  const existing = await db.contactProductInterest.findUnique({
    where: { contactId_brandId: { contactId: input.contactId, brandId: input.brandId } },
  });

  const introducedAt =
    input.introducedAt ??
    (input.status === "INTRODUCED" || input.status === "INTERESTED" || input.status === "DEMONSTRATION_REQUESTED" || input.status === "PILOT_DISCUSSION"
      ? existing?.introducedAt ?? new Date()
      : existing?.introducedAt ?? null);

  return db.contactProductInterest.upsert({
    where: { contactId_brandId: { contactId: input.contactId, brandId: input.brandId } },
    create: {
      contactId: input.contactId,
      brandId: input.brandId,
      status: input.status as never,
      evidence: input.evidence || null,
      notes: input.notes || null,
      introducedAt,
      statusChangedAt: new Date(),
    },
    update: {
      status: input.status as never,
      evidence: input.evidence || null,
      notes: input.notes || null,
      introducedAt,
      statusChangedAt: new Date(),
    },
  });
}

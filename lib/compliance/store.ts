import type { ComplianceCategory, ComplianceRecurrence, Prisma, PrismaClient } from "@prisma/client";
import { nextPeriodLabel, projectNextDueDate, recurrenceMonths } from "./rules";

type Db = PrismaClient | Prisma.TransactionClient;
type AuditValue = string | number | boolean | null;

export const COMPLIANCE_ENTITY_TYPE = "ComplianceObligation";

async function writeAudit(db: Db, actorId: string | null, action: string, obligationId: string, metadata: Record<string, AuditValue>) {
  await db.auditEvent.create({ data: { actorId, action, entityType: COMPLIANCE_ENTITY_TYPE, entityId: obligationId, metadata } });
}

function dayIso(date: Date | null | undefined) {
  return date ? date.toISOString() : null;
}

export type ObligationFields = {
  title: string;
  description?: string | null;
  category: ComplianceCategory;
  brandId?: string | null;
  jurisdiction?: string | null;
  authority?: string | null;
  filingReference?: string | null;
  recurrence: ComplianceRecurrence;
  recurrenceIntervalMonths?: number | null;
  filingFeeCents?: number | null;
  responsibleParty?: string | null;
  officialUrl?: string | null;
  notes?: string | null;
  documentReferences?: string[];
};

export type FirstOccurrenceFields = {
  periodLabel?: string | null;
  dueDate?: Date | null;
  verificationSource?: string | null;
  verifiedAt?: Date | null;
};

function assertRecurrence(fields: Pick<ObligationFields, "recurrence" | "recurrenceIntervalMonths">) {
  if (fields.recurrence === "CUSTOM" && recurrenceMonths("CUSTOM", fields.recurrenceIntervalMonths) === null) {
    throw new Error("Custom recurrence needs an interval in months");
  }
}

/** A due date only counts as verified when it has a source; otherwise the occurrence stays NEEDS_VERIFICATION. */
function occurrenceVerificationState(input: FirstOccurrenceFields, now: Date) {
  const source = input.verificationSource?.trim() || null;
  const verified = Boolean(input.dueDate && source);
  return {
    status: verified ? ("UPCOMING" as const) : ("NEEDS_VERIFICATION" as const),
    verificationSource: source,
    verifiedAt: verified ? input.verifiedAt ?? now : null,
  };
}

export async function createComplianceObligation(db: PrismaClient, actorId: string, fields: ObligationFields, first: FirstOccurrenceFields, now = new Date()) {
  assertRecurrence(fields);
  return db.$transaction(async (tx) => {
    const obligation = await tx.complianceObligation.create({
      data: { ...fields, recurrenceIntervalMonths: fields.recurrence === "CUSTOM" ? fields.recurrenceIntervalMonths : null, documentReferences: fields.documentReferences ?? [] },
    });
    const state = occurrenceVerificationState(first, now);
    const occurrence = await tx.complianceOccurrence.create({
      data: { obligationId: obligation.id, periodLabel: first.periodLabel?.trim() || null, dueDate: first.dueDate ?? null, ...state },
    });
    await writeAudit(tx, actorId, "compliance.obligation.created", obligation.id, {
      title: obligation.title,
      category: obligation.category,
      brandId: obligation.brandId,
      occurrenceId: occurrence.id,
      dueDate: dayIso(occurrence.dueDate),
      status: occurrence.status,
    });
    return { obligation, occurrence };
  });
}

export async function updateComplianceObligation(db: PrismaClient, actorId: string, obligationId: string, fields: ObligationFields) {
  assertRecurrence(fields);
  return db.$transaction(async (tx) => {
    const before = await tx.complianceObligation.findUniqueOrThrow({ where: { id: obligationId } });
    const after = await tx.complianceObligation.update({
      where: { id: obligationId },
      data: { ...fields, recurrenceIntervalMonths: fields.recurrence === "CUSTOM" ? fields.recurrenceIntervalMonths : null, documentReferences: fields.documentReferences ?? [] },
    });
    const changed = (Object.keys(fields) as (keyof ObligationFields)[]).filter((key) => JSON.stringify(before[key] ?? null) !== JSON.stringify(after[key] ?? null));
    if (changed.length) await writeAudit(tx, actorId, "compliance.obligation.updated", obligationId, { changedFields: changed.join(",") });
    return after;
  });
}

export type CompleteOccurrenceInput = {
  occurrenceId: string;
  completedAt: Date;
  confirmationReference?: string | null;
  feePaidCents?: number | null;
  notes?: string | null;
  /** Owner-entered next deadline. Without it, the next date is a cadence projection that stays NEEDS_VERIFICATION. */
  nextDueDate?: Date | null;
  nextDueDateSource?: string | null;
};

export type CompleteOccurrenceResult = {
  alreadyCompleted: boolean;
  nextOccurrenceId: string | null;
  nextSkippedReason: string | null;
};

/**
 * Completes one occurrence and, for recurring obligations, creates at most one successor.
 * Repeat submissions are no-ops; an existing open occurrence or an occurrence on the same due date blocks generation.
 */
export async function completeComplianceOccurrence(db: PrismaClient, actorId: string, input: CompleteOccurrenceInput, now = new Date()): Promise<CompleteOccurrenceResult> {
  return db.$transaction(async (tx) => {
    const occurrence = await tx.complianceOccurrence.findUniqueOrThrow({ where: { id: input.occurrenceId }, include: { obligation: true } });
    if (occurrence.status === "NOT_APPLICABLE") throw new Error("This occurrence is marked not applicable. Reopen it by verifying a due date first.");
    const claimed = await tx.complianceOccurrence.updateMany({
      where: { id: occurrence.id, status: { not: "COMPLETED" } },
      data: {
        status: "COMPLETED",
        completedAt: input.completedAt,
        confirmationReference: input.confirmationReference?.trim() || null,
        feePaidCents: input.feePaidCents ?? null,
        notes: input.notes?.trim() ? [occurrence.notes, input.notes.trim()].filter(Boolean).join("\n") : occurrence.notes,
      },
    });
    if (claimed.count === 0) {
      const successor = await tx.complianceOccurrence.findUnique({ where: { generatedFromId: occurrence.id } });
      return { alreadyCompleted: true, nextOccurrenceId: successor?.id ?? null, nextSkippedReason: "already completed" };
    }

    const { obligation } = occurrence;
    let nextOccurrenceId: string | null = null;
    let nextSkippedReason: string | null = null;
    let nextDueDate: Date | null = null;
    let nextProjected = false;

    if (!obligation.active) nextSkippedReason = "obligation inactive";
    else if (recurrenceMonths(obligation.recurrence, obligation.recurrenceIntervalMonths) === null) nextSkippedReason = "non-recurring";
    else {
      const openSibling = await tx.complianceOccurrence.findFirst({
        where: { obligationId: obligation.id, id: { not: occurrence.id }, status: { in: ["UPCOMING", "NEEDS_VERIFICATION"] } },
        select: { id: true },
      });
      const ownerDate = input.nextDueDate ?? null;
      nextDueDate = ownerDate ?? projectNextDueDate(occurrence.dueDate, obligation.recurrence, obligation.recurrenceIntervalMonths);
      nextProjected = !ownerDate;
      const sameDate = nextDueDate
        ? await tx.complianceOccurrence.findFirst({ where: { obligationId: obligation.id, dueDate: nextDueDate }, select: { id: true } })
        : null;
      if (openSibling) nextSkippedReason = "an open occurrence already exists";
      else if (sameDate) nextSkippedReason = "an occurrence already exists on that due date";
      else {
        const ownerSource = input.nextDueDateSource?.trim() || (ownerDate ? "Owner-entered at completion" : null);
        const next = await tx.complianceOccurrence.create({
          data: {
            obligationId: obligation.id,
            generatedFromId: occurrence.id,
            periodLabel: nextPeriodLabel(occurrence.periodLabel, obligation.recurrence),
            dueDate: nextDueDate,
            status: ownerDate ? "UPCOMING" : "NEEDS_VERIFICATION",
            verifiedAt: ownerDate ? now : null,
            verificationSource: ownerDate ? ownerSource : null,
            notes: nextProjected && nextDueDate ? "Projected from recurrence cadence; confirm the deadline with the authority before relying on it." : null,
          },
        });
        nextOccurrenceId = next.id;
      }
    }

    await writeAudit(tx, actorId, "compliance.occurrence.completed", obligation.id, {
      occurrenceId: occurrence.id,
      periodLabel: occurrence.periodLabel,
      completedAt: input.completedAt.toISOString(),
      confirmationReference: input.confirmationReference?.trim() || null,
      feePaidCents: input.feePaidCents ?? null,
      nextOccurrenceId,
      nextDueDate: nextOccurrenceId ? dayIso(nextDueDate) : null,
      nextDueDateProjected: nextOccurrenceId ? nextProjected : null,
      nextSkippedReason,
    });
    return { alreadyCompleted: false, nextOccurrenceId, nextSkippedReason };
  });
}

export async function verifyComplianceOccurrence(
  db: PrismaClient,
  actorId: string,
  input: { occurrenceId: string; dueDate: Date | null; verificationSource: string; verifiedAt?: Date | null },
  now = new Date(),
) {
  const source = input.verificationSource.trim();
  if (!source) throw new Error("Verification source is required (for example the authority website or filing confirmation)");
  return db.$transaction(async (tx) => {
    const occurrence = await tx.complianceOccurrence.findUniqueOrThrow({ where: { id: input.occurrenceId } });
    if (occurrence.status === "COMPLETED") throw new Error("Completed occurrences keep their historical record and cannot be re-verified");
    const dueDate = input.dueDate ?? occurrence.dueDate;
    if (!dueDate) throw new Error("Enter the verified due date");
    const updated = await tx.complianceOccurrence.update({
      where: { id: occurrence.id },
      data: { dueDate, status: "UPCOMING", verificationSource: source, verifiedAt: input.verifiedAt ?? now },
    });
    await writeAudit(tx, actorId, "compliance.occurrence.verified", occurrence.obligationId, {
      occurrenceId: occurrence.id,
      previousStatus: occurrence.status,
      previousDueDate: dayIso(occurrence.dueDate),
      dueDate: dayIso(updated.dueDate),
      verificationSource: source,
    });
    return updated;
  });
}

export async function markComplianceOccurrenceNotApplicable(
  db: PrismaClient,
  actorId: string,
  input: { occurrenceId: string; reason: string; verificationSource?: string | null },
  now = new Date(),
) {
  const reason = input.reason.trim();
  if (!reason) throw new Error("Record why this obligation does not apply");
  return db.$transaction(async (tx) => {
    const occurrence = await tx.complianceOccurrence.findUniqueOrThrow({ where: { id: input.occurrenceId } });
    if (occurrence.status === "COMPLETED") throw new Error("Completed occurrences cannot be marked not applicable");
    const source = input.verificationSource?.trim() || null;
    const updated = await tx.complianceOccurrence.update({
      where: { id: occurrence.id },
      data: {
        status: "NOT_APPLICABLE",
        notes: [occurrence.notes, `Not applicable: ${reason}`].filter(Boolean).join("\n"),
        verificationSource: source ?? occurrence.verificationSource,
        verifiedAt: source ? now : occurrence.verifiedAt,
      },
    });
    await writeAudit(tx, actorId, "compliance.occurrence.not_applicable", occurrence.obligationId, {
      occurrenceId: occurrence.id,
      previousStatus: occurrence.status,
      reason,
      verificationSource: source,
    });
    return updated;
  });
}

export async function addComplianceOccurrence(db: PrismaClient, actorId: string, obligationId: string, input: FirstOccurrenceFields, now = new Date()) {
  return db.$transaction(async (tx) => {
    await tx.complianceObligation.findUniqueOrThrow({ where: { id: obligationId }, select: { id: true } });
    if (input.dueDate) {
      const existing = await tx.complianceOccurrence.findFirst({ where: { obligationId, dueDate: input.dueDate }, select: { id: true } });
      if (existing) throw new Error("An occurrence already exists on that due date");
    }
    const state = occurrenceVerificationState(input, now);
    const occurrence = await tx.complianceOccurrence.create({
      data: { obligationId, periodLabel: input.periodLabel?.trim() || null, dueDate: input.dueDate ?? null, ...state },
    });
    await writeAudit(tx, actorId, "compliance.occurrence.added", obligationId, {
      occurrenceId: occurrence.id,
      periodLabel: occurrence.periodLabel,
      dueDate: dayIso(occurrence.dueDate),
      status: occurrence.status,
    });
    return occurrence;
  });
}

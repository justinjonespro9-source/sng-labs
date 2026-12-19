"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireCommandCenterUser } from "@/lib/auth/session";
import { crmBrandSelectorWhere } from "@/lib/command-center/crm-brands";
import { COMPLIANCE_CATEGORIES, COMPLIANCE_RECURRENCES, assertCanEditCompliance, parseMoneyToCents } from "@/lib/compliance/rules";
import {
  addComplianceOccurrence,
  completeComplianceOccurrence,
  createComplianceObligation,
  markComplianceOccurrenceNotApplicable,
  updateComplianceObligation,
  verifyComplianceOccurrence,
  type ObligationFields,
} from "@/lib/compliance/store";
import { runFormAction } from "@/lib/growth/form-action";
import { parseCentralInput } from "@/lib/growth/time";
import { prisma } from "@/lib/prisma";

const COMPLIANCE_PATH = "/command-center/compliance";

async function requireComplianceEditor() {
  const user = await requireCommandCenterUser();
  assertCanEditCompliance(user.role);
  return user;
}

function text(formData: FormData, key: string) {
  const value = String(formData.get(key) ?? "").trim();
  return value || null;
}

function obligationPath(id: string) {
  return `${COMPLIANCE_PATH}/${id}`;
}

function revalidateCompliance(obligationId?: string) {
  revalidatePath(COMPLIANCE_PATH);
  if (obligationId) revalidatePath(obligationPath(obligationId));
  revalidatePath("/command-center/today");
  revalidatePath("/command-center");
}

const obligationSchema = z.object({
  title: z.string().trim().min(3, "Title is required").max(200),
  description: z.string().trim().max(4000).nullable(),
  category: z.enum(COMPLIANCE_CATEGORIES),
  brandId: z.string().nullable(),
  jurisdiction: z.string().trim().max(120).nullable(),
  authority: z.string().trim().max(200).nullable(),
  filingReference: z.string().trim().max(200).nullable(),
  recurrence: z.enum(COMPLIANCE_RECURRENCES),
  recurrenceIntervalMonths: z.number().int().min(1).max(120).nullable(),
  filingFeeCents: z.number().int().min(0).nullable(),
  responsibleParty: z.string().trim().max(200).nullable(),
  officialUrl: z.string().trim().url("Official website must be a full URL (https://…)").nullable(),
  notes: z.string().trim().max(8000).nullable(),
  documentReferences: z.array(z.string().trim().min(1).max(500)).max(50),
});

async function parseObligation(formData: FormData): Promise<ObligationFields> {
  const interval = text(formData, "recurrenceIntervalMonths");
  const scope = text(formData, "scope");
  const fields = obligationSchema.parse({
    title: String(formData.get("title") ?? ""),
    description: text(formData, "description"),
    category: text(formData, "category"),
    brandId: scope && scope !== "company" ? scope : null,
    jurisdiction: text(formData, "jurisdiction"),
    authority: text(formData, "authority"),
    filingReference: text(formData, "filingReference"),
    recurrence: text(formData, "recurrence") ?? "ONE_TIME",
    recurrenceIntervalMonths: interval ? Number(interval) : null,
    filingFeeCents: parseMoneyToCents(formData.get("filingFee")),
    responsibleParty: text(formData, "responsibleParty"),
    officialUrl: text(formData, "officialUrl"),
    notes: text(formData, "notes"),
    documentReferences: String(formData.get("documentReferences") ?? "")
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean),
  });
  if (fields.brandId) {
    const brand = await prisma.brand.findFirst({ where: { AND: [crmBrandSelectorWhere, { id: fields.brandId }] }, select: { id: true } });
    if (!brand) throw new Error("Choose a portfolio brand or company-wide");
  }
  return fields;
}

export async function createComplianceObligationAction(formData: FormData) {
  await runFormAction(COMPLIANCE_PATH, async () => {
    const user = await requireComplianceEditor();
    const fields = await parseObligation(formData);
    const { obligation } = await createComplianceObligation(prisma, user.id, fields, {
      periodLabel: text(formData, "periodLabel"),
      dueDate: parseCentralInput(formData.get("dueDate")),
      verificationSource: text(formData, "verificationSource"),
      verifiedAt: parseCentralInput(formData.get("verifiedAt")),
    });
    revalidateCompliance(obligation.id);
    return { redirectTo: obligationPath(obligation.id), saved: "compliance-created" };
  });
}

export async function updateComplianceObligationAction(formData: FormData) {
  const obligationId = String(formData.get("obligationId") ?? "");
  await runFormAction(obligationPath(obligationId), async () => {
    const user = await requireComplianceEditor();
    const fields = await parseObligation(formData);
    await updateComplianceObligation(prisma, user.id, obligationId, fields);
    revalidateCompliance(obligationId);
    return { saved: "compliance-updated" };
  });
}

export async function completeComplianceOccurrenceAction(formData: FormData) {
  const obligationId = String(formData.get("obligationId") ?? "");
  await runFormAction(obligationPath(obligationId), async () => {
    const user = await requireComplianceEditor();
    const completedAt = parseCentralInput(formData.get("completedAt"));
    if (!completedAt) throw new Error("Completion date is required");
    if (completedAt.getTime() > Date.now() + 86_400_000) throw new Error("Completion date cannot be in the future");
    const result = await completeComplianceOccurrence(prisma, user.id, {
      occurrenceId: String(formData.get("occurrenceId") ?? ""),
      completedAt,
      confirmationReference: text(formData, "confirmationReference"),
      feePaidCents: parseMoneyToCents(formData.get("feePaid")),
      notes: text(formData, "notes"),
      nextDueDate: parseCentralInput(formData.get("nextDueDate")),
      nextDueDateSource: text(formData, "nextDueDateSource"),
    });
    revalidateCompliance(obligationId);
    return { saved: result.alreadyCompleted ? "compliance-already-completed" : result.nextOccurrenceId ? "compliance-completed-next" : "compliance-completed" };
  });
}

export async function verifyComplianceOccurrenceAction(formData: FormData) {
  const obligationId = String(formData.get("obligationId") ?? "");
  await runFormAction(obligationPath(obligationId), async () => {
    const user = await requireComplianceEditor();
    await verifyComplianceOccurrence(prisma, user.id, {
      occurrenceId: String(formData.get("occurrenceId") ?? ""),
      dueDate: parseCentralInput(formData.get("dueDate")),
      verificationSource: String(formData.get("verificationSource") ?? ""),
      verifiedAt: parseCentralInput(formData.get("verifiedAt")),
    });
    revalidateCompliance(obligationId);
    return { saved: "compliance-verified" };
  });
}

export async function markComplianceNotApplicableAction(formData: FormData) {
  const obligationId = String(formData.get("obligationId") ?? "");
  await runFormAction(obligationPath(obligationId), async () => {
    const user = await requireComplianceEditor();
    await markComplianceOccurrenceNotApplicable(prisma, user.id, {
      occurrenceId: String(formData.get("occurrenceId") ?? ""),
      reason: String(formData.get("reason") ?? ""),
      verificationSource: text(formData, "verificationSource"),
    });
    revalidateCompliance(obligationId);
    return { saved: "compliance-not-applicable" };
  });
}

export async function addComplianceOccurrenceAction(formData: FormData) {
  const obligationId = String(formData.get("obligationId") ?? "");
  await runFormAction(obligationPath(obligationId), async () => {
    const user = await requireComplianceEditor();
    await addComplianceOccurrence(prisma, user.id, obligationId, {
      periodLabel: text(formData, "periodLabel"),
      dueDate: parseCentralInput(formData.get("dueDate")),
      verificationSource: text(formData, "verificationSource"),
      verifiedAt: parseCentralInput(formData.get("verifiedAt")),
    });
    revalidateCompliance(obligationId);
    return { saved: "compliance-occurrence-added" };
  });
}

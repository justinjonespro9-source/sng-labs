import Link from "next/link";
import { Field, Select, TextArea } from "@/components/command-center/form-fields";
import {
  COMPLIANCE_CATEGORIES,
  COMPLIANCE_CATEGORY_LABELS,
  COMPLIANCE_RECURRENCES,
  COMPLIANCE_RECURRENCE_LABELS,
  COMPLIANCE_STATUS_LABELS,
  activeReminderThreshold,
  centralDaysUntil,
  deriveComplianceStatus,
  type ComplianceStatusValue,
} from "@/lib/compliance/rules";
import type { ComplianceOccurrenceRow } from "@/lib/compliance/queries";
import { formatCalendarDay } from "@/lib/growth/time";

const statusTone: Record<ComplianceStatusValue, string> = {
  UPCOMING: "border-white/15 text-[#b8bcba]",
  DUE_SOON: "border-[#f0bd65]/40 text-[#f0bd65]",
  OVERDUE: "border-[#ec7f72]/40 text-[#ec7f72]",
  COMPLETED: "border-[#87d2ac]/40 text-[#87d2ac]",
  NEEDS_VERIFICATION: "border-[#a8bdd4]/40 text-[#a8bdd4]",
  NOT_APPLICABLE: "border-white/10 text-[#747976]",
};

export function ComplianceStatusBadge({ status }: { status: ComplianceStatusValue }) {
  return <span className={`rounded-full border px-2 py-0.5 text-[10px] uppercase tracking-[.12em] ${statusTone[status]}`}>{COMPLIANCE_STATUS_LABELS[status]}</span>;
}

export function complianceScopeLabel(brand: { name: string } | null | undefined) {
  return brand ? brand.name : "SNG Labs LLC (company-wide)";
}

export function dueSummary(occurrence: { dueDate: Date | null; status: string }, now: Date) {
  const effective = deriveComplianceStatus(occurrence, now);
  if (!occurrence.dueDate) return effective === "COMPLETED" || effective === "NOT_APPLICABLE" ? "Due date not recorded" : "Due date unknown — needs verification";
  const day = formatCalendarDay(occurrence.dueDate);
  if (effective === "COMPLETED" || effective === "NOT_APPLICABLE") return `Due ${day}`;
  const days = centralDaysUntil(occurrence.dueDate, now);
  if (days < 0) return `Due ${day} · ${Math.abs(days)} day${days === -1 ? "" : "s"} past due`;
  if (days === 0) return `Due ${day} · due today`;
  const threshold = activeReminderThreshold(days);
  return `Due ${day} · in ${days} day${days === 1 ? "" : "s"}${threshold ? ` · ${threshold}-day reminder` : ""}`;
}

export function ComplianceOccurrenceItem({ occurrence, now }: { occurrence: ComplianceOccurrenceRow; now: Date }) {
  const effective = deriveComplianceStatus(occurrence, now);
  const projectedPast = effective === "NEEDS_VERIFICATION" && occurrence.dueDate && centralDaysUntil(occurrence.dueDate, now) < 0;
  return (
    <Link
      href={`/command-center/compliance/${occurrence.obligationId}`}
      className="grid gap-2 rounded-xl border border-white/8 bg-[#121416] p-3 hover:border-[#b8d4c8]/30 sm:grid-cols-[1fr_auto]"
    >
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-medium text-white">{occurrence.obligation.title}</p>
          {occurrence.periodLabel ? <span className="text-[11px] text-[#8f9391]">{occurrence.periodLabel}</span> : null}
        </div>
        <p className="mt-1 text-xs text-[#8f9391]">
          {[complianceScopeLabel(occurrence.obligation.brand), COMPLIANCE_CATEGORY_LABELS[occurrence.obligation.category], occurrence.obligation.jurisdiction].filter(Boolean).join(" · ")}
        </p>
        <p className="mt-1 text-[11px] text-[#747976]">
          {effective === "COMPLETED" && occurrence.completedAt ? `Completed ${formatCalendarDay(occurrence.completedAt)}` : dueSummary(occurrence, now)}
          {projectedPast ? " · date has passed — verify status with the authority" : ""}
        </p>
      </div>
      <div className="self-start">
        <ComplianceStatusBadge status={effective} />
      </div>
    </Link>
  );
}

export type ObligationFormDefaults = {
  title?: string;
  description?: string | null;
  category?: string;
  brandId?: string | null;
  jurisdiction?: string | null;
  authority?: string | null;
  filingReference?: string | null;
  recurrence?: string;
  recurrenceIntervalMonths?: number | null;
  filingFeeCents?: number | null;
  responsibleParty?: string | null;
  officialUrl?: string | null;
  notes?: string | null;
  documentReferences?: string[];
};

export function ObligationFields({ brands, defaults = {} }: { brands: { id: string; name: string }[]; defaults?: ObligationFormDefaults }) {
  return (
    <>
      <div className="lg:col-span-2">
        <Field label="Title" name="title" required minLength={3} defaultValue={defaults.title} placeholder="Minnesota LLC annual renewal" />
      </div>
      <Select label="Category" name="category" defaultValue={defaults.category ?? "CORPORATE_REGISTRATION"}>
        {COMPLIANCE_CATEGORIES.map((category) => (
          <option key={category} value={category}>
            {COMPLIANCE_CATEGORY_LABELS[category]}
          </option>
        ))}
      </Select>
      <Select label="Applies to" name="scope" defaultValue={defaults.brandId ?? "company"}>
        <option value="company">SNG Labs LLC (company-wide)</option>
        {brands.map((brand) => (
          <option key={brand.id} value={brand.id}>
            {brand.name}
          </option>
        ))}
      </Select>
      <Field label="Jurisdiction" name="jurisdiction" defaultValue={defaults.jurisdiction ?? ""} placeholder="Minnesota" />
      <Field label="Governing authority" name="authority" defaultValue={defaults.authority ?? ""} placeholder="Minnesota Secretary of State" />
      <Field label="Filing / registration reference" name="filingReference" defaultValue={defaults.filingReference ?? ""} />
      <Field label="Responsible party" name="responsibleParty" defaultValue={defaults.responsibleParty ?? ""} />
      <Select label="Recurrence" name="recurrence" defaultValue={defaults.recurrence ?? "ONE_TIME"}>
        {COMPLIANCE_RECURRENCES.map((recurrence) => (
          <option key={recurrence} value={recurrence}>
            {COMPLIANCE_RECURRENCE_LABELS[recurrence]}
          </option>
        ))}
      </Select>
      <Field
        label="Custom interval (months)"
        name="recurrenceIntervalMonths"
        type="number"
        min={1}
        max={120}
        defaultValue={defaults.recurrenceIntervalMonths ?? ""}
      />
      <Field
        label="Filing fee (USD, blank if unknown)"
        name="filingFee"
        inputMode="decimal"
        defaultValue={defaults.filingFeeCents === null || defaults.filingFeeCents === undefined ? "" : (defaults.filingFeeCents / 100).toFixed(2)}
      />
      <Field label="Official website" name="officialUrl" type="url" defaultValue={defaults.officialUrl ?? ""} placeholder="https://" />
      <div className="lg:col-span-2">
        <TextArea label="Description" name="description" rows={2} defaultValue={defaults.description ?? ""} />
      </div>
      <div className="lg:col-span-2">
        <TextArea label="Notes" name="notes" rows={3} defaultValue={defaults.notes ?? ""} />
      </div>
      <div className="lg:col-span-2">
        <TextArea
          label="Supporting document references (one per line — file locations or URLs, not uploads)"
          name="documentReferences"
          rows={2}
          defaultValue={(defaults.documentReferences ?? []).join("\n")}
        />
      </div>
    </>
  );
}

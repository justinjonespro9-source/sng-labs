import Link from "next/link";
import { notFound } from "next/navigation";
import { ComplianceStatusBadge, ObligationFields, complianceScopeLabel, dueSummary } from "@/components/command-center/compliance-ui";
import { Field, SubmitButton, TextArea } from "@/components/command-center/form-fields";
import { FormNotice } from "@/components/command-center/form-notice";
import { PageHeader } from "@/components/command-center/page-header";
import { requireCommandCenterUser } from "@/lib/auth/session";
import {
  addComplianceOccurrenceAction,
  completeComplianceOccurrenceAction,
  markComplianceNotApplicableAction,
  updateComplianceObligationAction,
  verifyComplianceOccurrenceAction,
} from "@/lib/command-center/compliance-actions";
import { listCrmBrandOptions } from "@/lib/command-center/crm-brands";
import { getComplianceObligationDetail } from "@/lib/compliance/queries";
import {
  COMPLIANCE_CATEGORY_LABELS,
  COMPLIANCE_RECURRENCE_LABELS,
  canEditCompliance,
  deriveComplianceStatus,
  formatCents,
  isOpenStatus,
  recurrenceMonths,
} from "@/lib/compliance/rules";
import { centralDayKey, formatCalendarDay, formatCentralDateTime, toCentralDateInputValue } from "@/lib/growth/time";
import { prisma } from "@/lib/prisma";

function Fact({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <p className="text-[10px] uppercase tracking-[.12em] text-[#747976]">{label}</p>
      <div className="mt-1 text-sm text-[#d4d7d5]">{value || <span className="text-[#747976]">Not recorded</span>}</div>
    </div>
  );
}

function auditSummary(metadata: unknown) {
  if (!metadata || typeof metadata !== "object") return "";
  return Object.entries(metadata as Record<string, unknown>)
    .filter(([, value]) => value !== null && value !== "")
    .map(([key, value]) => `${key}: ${String(value)}`)
    .join(" · ");
}

export default async function ComplianceObligationPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const [{ id }, notice, user] = await Promise.all([params, searchParams, requireCommandCenterUser()]);
  const [detail, brands] = await Promise.all([getComplianceObligationDetail(prisma, id), listCrmBrandOptions(prisma)]);
  if (!detail) notFound();
  const { obligation, auditEvents } = detail;
  const now = new Date();
  const today = centralDayKey(now);
  const canEdit = canEditCompliance(user.role);
  const recurring = recurrenceMonths(obligation.recurrence, obligation.recurrenceIntervalMonths) !== null;

  return (
    <div>
      <Link href="/command-center/compliance" className="text-xs text-[#b8d4c8] hover:underline">
        ← Corporate Compliance
      </Link>
      <PageHeader eyebrow={COMPLIANCE_CATEGORY_LABELS[obligation.category]} title={obligation.title} description={obligation.description ?? complianceScopeLabel(obligation.brand)} />
      <FormNotice saved={notice.saved} error={notice.error} />

      <section className="mt-6 grid gap-4 rounded-2xl border border-white/8 bg-[#101214] p-4 sm:grid-cols-2 lg:grid-cols-4">
        <Fact label="Applies to" value={complianceScopeLabel(obligation.brand)} />
        <Fact label="Jurisdiction" value={obligation.jurisdiction} />
        <Fact label="Authority" value={obligation.authority} />
        <Fact label="Filing / registration reference" value={obligation.filingReference} />
        <Fact
          label="Recurrence"
          value={`${COMPLIANCE_RECURRENCE_LABELS[obligation.recurrence]}${obligation.recurrence === "CUSTOM" && obligation.recurrenceIntervalMonths ? ` · every ${obligation.recurrenceIntervalMonths} months` : ""}`}
        />
        <Fact label="Filing fee" value={formatCents(obligation.filingFeeCents)} />
        <Fact label="Responsible party" value={obligation.responsibleParty} />
        <Fact
          label="Official website"
          value={
            obligation.officialUrl ? (
              <a href={obligation.officialUrl} target="_blank" rel="noreferrer" className="text-[#b8d4c8] hover:underline">
                {obligation.officialUrl}
              </a>
            ) : null
          }
        />
        <div className="sm:col-span-2 lg:col-span-4">
          <Fact label="Notes" value={obligation.notes ? <p className="whitespace-pre-wrap">{obligation.notes}</p> : null} />
        </div>
        <div className="sm:col-span-2 lg:col-span-4">
          <Fact
            label="Supporting documents"
            value={
              obligation.documentReferences.length ? (
                <ul className="list-disc pl-5">
                  {obligation.documentReferences.map((reference) => (
                    <li key={reference}>{reference}</li>
                  ))}
                </ul>
              ) : null
            }
          />
        </div>
      </section>

      {obligation.category === "PATENT" || obligation.category === "TRADEMARK" ? (
        <section className="mt-6 rounded-2xl border border-[#a8bdd4]/20 bg-[#101214] p-4 text-xs text-[#b8bcba]">
          <h2 className="text-sm font-medium text-white">{obligation.category === "PATENT" ? "Patent verification workflow" : "Trademark verification workflow"}</h2>
          <ol className="mt-2 list-decimal space-y-1 pl-5">
            <li>Edit the obligation: put the {obligation.category === "PATENT" ? "application number" : "serial or registration number"} in Filing reference and the filing type and date in Notes, from the official filing receipt.</li>
            <li>For each deadline counsel confirms ({obligation.category === "PATENT" ? "non-provisional conversion, office action response, issue fee, maintenance fee" : "office action response, Section 8/15 declarations, renewal"}), use Add occurrence with the due date and the source.</li>
            <li>Use Verify due date on the placeholder occurrence once its status is confirmed, or Mark not applicable if it is superseded by the dated occurrences.</li>
            <li>Keep application details here — never in documents committed to the repository.</li>
          </ol>
        </section>
      ) : null}

      <section className="mt-6 rounded-2xl border border-white/8 bg-[#101214] p-4">
        <h2 className="text-sm font-medium text-white">Occurrences</h2>
        <p className="mt-1 text-[11px] text-[#747976]">
          Each filing period is its own record. Completed occurrences are kept as history.
          {recurring ? " Completing an occurrence creates the next one once; a cadence-projected date stays Needs verification unless you enter the confirmed next deadline." : ""}
        </p>
        <div className="mt-4 space-y-4">
          {obligation.occurrences.map((occurrence) => {
            const effective = deriveComplianceStatus(occurrence, now);
            const open = isOpenStatus(effective);
            return (
              <article key={occurrence.id} className="rounded-xl border border-white/8 bg-[#121416] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-medium text-white">{occurrence.periodLabel ?? "Occurrence"}</p>
                    <p className="mt-1 text-xs text-[#8f9391]">{dueSummary(occurrence, now)}</p>
                  </div>
                  <ComplianceStatusBadge status={effective} />
                </div>
                <dl className="mt-3 grid gap-2 text-xs text-[#b8bcba] sm:grid-cols-2 lg:grid-cols-3">
                  <div>
                    <dt className="text-[#747976]">Verification</dt>
                    <dd>{occurrence.verificationSource ? `${occurrence.verificationSource}${occurrence.verifiedAt ? ` (${formatCalendarDay(occurrence.verifiedAt)})` : ""}` : "Unverified"}</dd>
                  </div>
                  <div>
                    <dt className="text-[#747976]">Completed</dt>
                    <dd>{occurrence.completedAt ? formatCalendarDay(occurrence.completedAt) : "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-[#747976]">Confirmation reference</dt>
                    <dd>{occurrence.confirmationReference ?? "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-[#747976]">Fee paid</dt>
                    <dd>{occurrence.completedAt ? formatCents(occurrence.feePaidCents) : "—"}</dd>
                  </div>
                  {occurrence.notes ? (
                    <div className="sm:col-span-2 lg:col-span-3">
                      <dt className="text-[#747976]">Notes</dt>
                      <dd className="whitespace-pre-wrap">{occurrence.notes}</dd>
                    </div>
                  ) : null}
                </dl>

                {canEdit && open ? (
                  <div className="mt-4 grid gap-4 lg:grid-cols-3">
                    <form action={completeComplianceOccurrenceAction} className="space-y-2 rounded-lg border border-white/8 p-3">
                      <p className="text-xs font-medium text-white">Record completion</p>
                      <input type="hidden" name="obligationId" value={obligation.id} />
                      <input type="hidden" name="occurrenceId" value={occurrence.id} />
                      <Field label="Completed on" name="completedAt" type="date" required max={today} defaultValue={today} />
                      <Field label="Confirmation reference" name="confirmationReference" />
                      <Field label="Fee paid (USD)" name="feePaid" inputMode="decimal" />
                      {recurring ? (
                        <>
                          <Field label="Confirmed next due date (optional)" name="nextDueDate" type="date" />
                          <Field label="Next date source" name="nextDueDateSource" placeholder="Authority notice, website" />
                        </>
                      ) : null}
                      <TextArea label="Notes" name="notes" rows={2} />
                      <SubmitButton>Mark completed</SubmitButton>
                    </form>
                    <form action={verifyComplianceOccurrenceAction} className="space-y-2 rounded-lg border border-white/8 p-3">
                      <p className="text-xs font-medium text-white">Verify due date</p>
                      <input type="hidden" name="obligationId" value={obligation.id} />
                      <input type="hidden" name="occurrenceId" value={occurrence.id} />
                      <Field label="Due date (Central)" name="dueDate" type="date" defaultValue={toCentralDateInputValue(occurrence.dueDate)} />
                      <Field label="Verification source" name="verificationSource" required placeholder="https://… or document" />
                      <Field label="Verified on" name="verifiedAt" type="date" defaultValue={today} />
                      <SubmitButton>Save verification</SubmitButton>
                    </form>
                    <form action={markComplianceNotApplicableAction} className="space-y-2 rounded-lg border border-white/8 p-3">
                      <p className="text-xs font-medium text-white">Mark not applicable</p>
                      <input type="hidden" name="obligationId" value={obligation.id} />
                      <input type="hidden" name="occurrenceId" value={occurrence.id} />
                      <TextArea label="Reason" name="reason" rows={2} required />
                      <Field label="Source (optional)" name="verificationSource" />
                      <SubmitButton>Mark not applicable</SubmitButton>
                    </form>
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      </section>

      {canEdit ? (
        <>
          <section className="mt-6 rounded-2xl border border-white/8 bg-[#101214] p-4">
            <h2 className="text-sm font-medium text-white">Add occurrence</h2>
            <form action={addComplianceOccurrenceAction} className="mt-3 grid gap-3 lg:grid-cols-4">
              <input type="hidden" name="obligationId" value={obligation.id} />
              <Field label="Period label" name="periodLabel" />
              <Field label="Due date (Central)" name="dueDate" type="date" />
              <Field label="Verification source" name="verificationSource" />
              <Field label="Verified on" name="verifiedAt" type="date" />
              <div className="lg:col-span-4">
                <SubmitButton>Add occurrence</SubmitButton>
              </div>
            </form>
          </section>

          <details className="mt-6 rounded-2xl border border-white/8 bg-[#101214] p-4">
            <summary className="cursor-pointer text-sm font-medium text-white">Edit obligation</summary>
            <form action={updateComplianceObligationAction} className="mt-4 grid gap-3 lg:grid-cols-2">
              <input type="hidden" name="obligationId" value={obligation.id} />
              <ObligationFields brands={brands} defaults={obligation} />
              <div className="lg:col-span-2">
                <SubmitButton>Save obligation</SubmitButton>
              </div>
            </form>
          </details>
        </>
      ) : null}

      <section className="mt-6 rounded-2xl border border-white/8 bg-[#101214] p-4">
        <h2 className="text-sm font-medium text-white">Audit history</h2>
        <ul className="mt-3 space-y-2 text-xs">
          {auditEvents.map((event) => (
            <li key={event.id} className="rounded-lg border border-white/5 p-2">
              <p className="text-[#d4d7d5]">
                {event.action} · <span className="text-[#8f9391]">{event.actor?.name ?? event.actor?.email ?? "System seed"}</span> ·{" "}
                <span className="text-[#747976]">{formatCentralDateTime(event.createdAt)}</span>
              </p>
              <p className="mt-1 break-words text-[#747976]">{auditSummary(event.metadata)}</p>
            </li>
          ))}
          {auditEvents.length === 0 ? <li className="text-[#8f9391]">No audit events yet.</li> : null}
        </ul>
      </section>
    </div>
  );
}

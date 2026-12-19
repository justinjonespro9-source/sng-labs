import Link from "next/link";
import { ComplianceOccurrenceItem, ComplianceStatusBadge, ObligationFields, type ObligationFormDefaults } from "@/components/command-center/compliance-ui";
import { Field, Select, SubmitButton } from "@/components/command-center/form-fields";
import { FormNotice } from "@/components/command-center/form-notice";
import { PageHeader } from "@/components/command-center/page-header";
import { requireCommandCenterUser } from "@/lib/auth/session";
import { createComplianceObligationAction } from "@/lib/command-center/compliance-actions";
import { listCrmBrandOptions } from "@/lib/command-center/crm-brands";
import { getComplianceDashboard, getPortfolioIpCoverage, listComplianceOccurrences, type ComplianceOccurrenceRow } from "@/lib/compliance/queries";
import {
  COMPLIANCE_CATEGORIES,
  COMPLIANCE_CATEGORY_LABELS,
  COMPLIANCE_REMINDER_THRESHOLDS,
  COMPLIANCE_STATUSES,
  COMPLIANCE_STATUS_LABELS,
  canEditCompliance,
  deriveComplianceStatus,
  groupOccurrencesByMonth,
} from "@/lib/compliance/rules";
import { centralDayKey, formatCalendarDay } from "@/lib/growth/time";
import { prisma } from "@/lib/prisma";

function Metric({ label, value, hint, tone }: { label: string; value: number; hint?: string; tone?: string }) {
  return (
    <div className="rounded-xl border border-white/8 bg-[#121416] px-3 py-3">
      <p className="text-[10px] uppercase tracking-[.12em] text-[#747976]">{label}</p>
      <p className={`mt-1 text-xl font-medium ${tone ?? "text-white"}`}>{value}</p>
      {hint ? <p className="mt-1 text-[11px] text-[#747976]">{hint}</p> : null}
    </div>
  );
}

function OccurrenceSection({ title, hint, items, now, empty }: { title: string; hint?: string; items: ComplianceOccurrenceRow[]; now: Date; empty: string }) {
  return (
    <section className="rounded-2xl border border-white/8 bg-[#101214] p-4">
      <h2 className="text-sm font-medium text-white">
        {title} <span className="text-[#747976]">({items.length})</span>
      </h2>
      {hint ? <p className="mt-1 text-[11px] text-[#747976]">{hint}</p> : null}
      <div className="mt-3 space-y-2">
        {items.map((item) => (
          <ComplianceOccurrenceItem key={item.id} occurrence={item} now={now} />
        ))}
        {items.length === 0 ? <p className="rounded-xl border border-dashed border-white/10 p-4 text-xs text-[#8f9391]">{empty}</p> : null}
      </div>
    </section>
  );
}

const templates: Record<string, { label: string; defaults: ObligationFormDefaults }> = {
  patent: {
    label: "patent application",
    defaults: {
      category: "PATENT",
      jurisdiction: "United States (federal)",
      authority: "United States Patent and Trademark Office",
      officialUrl: "https://www.uspto.gov/patents",
      recurrence: "ONE_TIME",
      responsibleParty: "Owner / patent counsel",
      notes: "Filing reference: application number from the USPTO filing receipt. Record filing type (provisional or non-provisional) and filing date here. Add each counsel-confirmed deadline as its own occurrence with the source.",
    },
  },
  trademark: {
    label: "trademark",
    defaults: {
      category: "TRADEMARK",
      jurisdiction: "United States (federal)",
      authority: "United States Patent and Trademark Office",
      officialUrl: "https://www.uspto.gov/trademarks",
      recurrence: "ONE_TIME",
      responsibleParty: "Owner / trademark counsel",
      notes: "Filing reference: serial or registration number. Record status only from USPTO records; add maintenance and response deadlines as occurrences with the source.",
    },
  },
  domain: {
    label: "domain",
    defaults: {
      category: "DOMAIN",
      recurrence: "ANNUAL",
      responsibleParty: "Owner",
      notes: "Record the registrar and auto-renew setting. Enter the expiration date only from the registrar account.",
    },
  },
};

function monthLabel(month: string) {
  const [year, value] = month.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", year: "numeric" }).format(new Date(Date.UTC(year, value - 1, 1)));
}

export default async function CompliancePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const [params, user] = await Promise.all([searchParams, requireCommandCenterUser()]);
  const now = new Date();
  const filters = { category: params.category || null, scope: params.scope || null, status: params.status || null };
  const filtered = Boolean(filters.category || filters.scope || filters.status);
  const [brands, dashboard, filteredRows] = await Promise.all([
    listCrmBrandOptions(prisma),
    getComplianceDashboard(prisma, now),
    filtered ? listComplianceOccurrences(prisma, filters) : Promise.resolve(null),
  ]);
  const coverage = await getPortfolioIpCoverage(prisma, brands);
  const { buckets, rows } = dashboard;
  const canEdit = canEditCompliance(user.role);
  const currentMonth = centralDayKey(now).slice(0, 7);
  const calendar = groupOccurrencesByMonth(rows).filter(({ month }) => month >= currentMonth).slice(0, 12);
  const template = params.template ? templates[params.template] : undefined;
  const dueWithin31To90 = buckets.dueWithin90.filter((item) => !buckets.dueWithin30.includes(item));

  return (
    <div>
      <PageHeader
        eyebrow="Operate"
        title="Corporate Compliance & Renewals"
        description="Private register of corporate filings, tax, IP, domains, insurance and contracts for SNG Labs LLC and the portfolio. Deadlines are only as reliable as their verification source — unknown dates stay Needs verification. In-app reminders only."
      />
      <FormNotice saved={params.saved} error={params.error} />

      <section className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Metric label="Overdue" value={buckets.overdue.length} hint="Verified open items past due" tone={buckets.overdue.length ? "text-[#ec7f72]" : undefined} />
        <Metric label="Due within 30 days" value={buckets.dueWithin30.length} />
        <Metric label="Due within 90 days" value={buckets.dueWithin90.length} hint="Includes the 30-day items" />
        <Metric label={`Completed in ${centralDayKey(now).slice(0, 4)}`} value={buckets.completedThisYear.length} />
        <Metric label="Needs verification" value={buckets.unverified.length} hint="Unknown or unconfirmed dates" tone={buckets.unverified.length ? "text-[#a8bdd4]" : undefined} />
      </section>
      <p className="mt-2 text-[11px] text-[#747976]">
        Reminder thresholds: {COMPLIANCE_REMINDER_THRESHOLDS.join(" / ")} days before the due date, evaluated on America/Chicago calendar days. A deadline is overdue starting the day after it is due.
      </p>

      <form method="get" className="mt-5 grid gap-3 rounded-2xl border border-white/8 bg-[#101214] p-4 lg:grid-cols-4">
        <Select label="Category" name="category" defaultValue={filters.category ?? ""}>
          <option value="">All categories</option>
          {COMPLIANCE_CATEGORIES.map((category) => (
            <option key={category} value={category}>
              {COMPLIANCE_CATEGORY_LABELS[category]}
            </option>
          ))}
        </Select>
        <Select label="Applies to" name="scope" defaultValue={filters.scope ?? ""}>
          <option value="">Company and all brands</option>
          <option value="company">SNG Labs LLC (company-wide)</option>
          {brands.map((brand) => (
            <option key={brand.id} value={brand.id}>
              {brand.name}
            </option>
          ))}
        </Select>
        <Select label="Status" name="status" defaultValue={filters.status ?? ""}>
          <option value="">All statuses</option>
          {COMPLIANCE_STATUSES.map((status) => (
            <option key={status} value={status}>
              {COMPLIANCE_STATUS_LABELS[status]}
            </option>
          ))}
        </Select>
        <div className="flex items-end gap-2">
          <button className="rounded-lg border border-white/10 px-4 py-2.5 text-sm text-white">Apply filters</button>
          <Link href="/command-center/compliance" className="rounded-lg border border-white/10 px-4 py-2.5 text-sm text-[#8f9391] hover:text-white">
            Clear
          </Link>
        </div>
      </form>

      {filteredRows ? (
        <div className="mt-6">
          <OccurrenceSection title="Filtered occurrences" items={filteredRows} now={now} empty="No occurrences match these filters." />
        </div>
      ) : (
        <div className="mt-6 grid gap-4 lg:grid-cols-2">
          <OccurrenceSection title="Overdue" items={buckets.overdue} now={now} empty="Nothing overdue." />
          <OccurrenceSection title="Due within 30 days" items={buckets.dueWithin30} now={now} empty="Nothing due in the next 30 days." />
          <OccurrenceSection title="Due in 31–90 days" items={dueWithin31To90} now={now} empty="Nothing due in 31–90 days." />
          <OccurrenceSection
            title="Needs verification"
            hint="Dates that are unknown, projected from cadence, or awaiting professional confirmation. Verify against the authority before relying on them."
            items={buckets.unverified}
            now={now}
            empty="Every open date has a verification source."
          />
          <OccurrenceSection title={`Completed in ${centralDayKey(now).slice(0, 4)}`} items={buckets.completedThisYear} now={now} empty="No completions recorded this year." />
        </div>
      )}

      <section className="mt-6 rounded-2xl border border-white/8 bg-[#101214] p-4">
        <h2 className="text-sm font-medium text-white">Compliance calendar</h2>
        <p className="mt-1 text-[11px] text-[#747976]">Dated occurrences from this month forward (next 12 months with entries). Undated items appear under Needs verification.</p>
        <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {calendar.map(({ month, items }) => (
            <div key={month} className="rounded-xl border border-white/8 bg-[#121416] p-3">
              <p className="text-xs font-medium text-white">{monthLabel(month)}</p>
              <ul className="mt-2 space-y-2">
                {items.map((item) => (
                  <li key={item.id} className="flex items-start justify-between gap-2 text-xs">
                    <Link href={`/command-center/compliance/${item.obligationId}`} className="text-[#d4d7d5] hover:text-white">
                      <span className="text-[#8f9391]">{formatCalendarDay(item.dueDate)}</span> · {item.obligation.title}
                    </Link>
                    <ComplianceStatusBadge status={deriveComplianceStatus(item, now)} />
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {calendar.length === 0 ? <p className="text-xs text-[#8f9391]">No dated occurrences ahead.</p> : null}
        </div>
      </section>

      <section className="mt-6 rounded-2xl border border-white/8 bg-[#101214] p-4">
        <h2 className="text-sm font-medium text-white">Portfolio IP & domain coverage</h2>
        <p className="mt-1 text-[11px] text-[#747976]">
          Count of recorded patent, trademark and domain obligations per brand. Zero means nothing is on record — not that nothing exists. Add records only from verified sources.
        </p>
        {canEdit ? (
          <div className="mt-3 flex flex-wrap gap-2 text-xs">
            {Object.entries(templates).map(([key, item]) => (
              <Link key={key} href={`/command-center/compliance?template=${key}#add`} className="rounded-full border border-[#b8d4c8]/30 px-3 py-1 text-[#b8d4c8] hover:text-white">
                Add {item.label}
              </Link>
            ))}
          </div>
        ) : null}
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-[10px] uppercase tracking-[.12em] text-[#747976]">
              <tr>
                <th className="py-2 pr-4 font-normal">Brand</th>
                <th className="py-2 pr-4 font-normal">Patents</th>
                <th className="py-2 pr-4 font-normal">Trademarks</th>
                <th className="py-2 pr-4 font-normal">Domains</th>
              </tr>
            </thead>
            <tbody className="text-[#d4d7d5]">
              {coverage.map((brand) => (
                <tr key={brand.id} className="border-t border-white/5">
                  <td className="py-2 pr-4">
                    <Link href={`/command-center/compliance?scope=${brand.id}`} className="hover:text-white">
                      {brand.name}
                    </Link>
                  </td>
                  <td className="py-2 pr-4">{brand.patents}</td>
                  <td className="py-2 pr-4">{brand.trademarks}</td>
                  <td className="py-2 pr-4">{brand.domains}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {canEdit ? (
        <section id="add" className="mt-6 rounded-2xl border border-white/8 bg-[#101214] p-4">
          <h2 className="text-sm font-medium text-white">{template ? `Add ${template.label}` : "Add obligation"}</h2>
          <p className="mt-1 text-[11px] text-[#747976]">
            Enter only what is confirmed. A due date without a verification source is saved as Needs verification. The Command Center does not calculate jurisdiction-specific legal deadlines.
          </p>
          <form action={createComplianceObligationAction} className="mt-4 grid gap-3 lg:grid-cols-2">
            <ObligationFields key={params.template ?? "blank"} brands={brands} defaults={template?.defaults} />
            <Field label="First period label (e.g. 2027)" name="periodLabel" />
            <Field label="First due date (Central)" name="dueDate" type="date" />
            <Field label="Due date verification source" name="verificationSource" placeholder="Authority website, notice, CPA confirmation" />
            <Field label="Verified on" name="verifiedAt" type="date" />
            <div className="lg:col-span-2">
              <SubmitButton>Create obligation</SubmitButton>
            </div>
          </form>
        </section>
      ) : (
        <p className="mt-6 text-xs text-[#8f9391]">Read-only: compliance changes require an Owner or Admin.</p>
      )}
    </div>
  );
}

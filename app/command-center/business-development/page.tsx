import Link from "next/link";
import { Field, Select } from "@/components/command-center/form-fields";
import { PageHeader } from "@/components/command-center/page-header";
import { requireCommandCenterUser } from "@/lib/auth/session";
import { listCrmBrandOptions } from "@/lib/command-center/crm-brands";
import { loadBdQueue } from "@/lib/crm/bd-queue";
import { bdQueueHref, parseBdQueueFilters } from "@/lib/crm/bd-queue-filters";
import { commercialLaneOptions } from "@/lib/crm/commercial-lanes";
import { formatCentralDate, formatCentralDateTime } from "@/lib/growth/time";
import { organizationTypeGuidance } from "@/lib/growth/relationships";
import { prisma } from "@/lib/prisma";

function Metric({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return (
    <div className="rounded-xl border border-white/8 bg-[#121416] px-3 py-3">
      <p className="text-[10px] uppercase tracking-[.12em] text-[#747976]">{label}</p>
      <p className="mt-1 text-xl font-medium text-white">{value}</p>
      {hint ? <p className="mt-1 text-[11px] text-[#747976]">{hint}</p> : null}
    </div>
  );
}

function sectionLink(
  filters: ReturnType<typeof parseBdQueueFilters>,
  section: ReturnType<typeof parseBdQueueFilters>["section"],
  label: string,
  count?: number,
) {
  const active = filters.section === section || (section === "all_commitments" && filters.section === "all_commitments");
  return (
    <Link
      href={bdQueueHref({ ...filters, section })}
      className={`rounded-full border px-3 py-1 text-[11px] ${
        active ? "border-[#b8d4c8]/40 text-[#b8d4c8]" : "border-white/10 text-[#8f9391] hover:text-white"
      }`}
    >
      {label}
      {typeof count === "number" ? ` (${count})` : ""}
    </Link>
  );
}

export default async function BusinessDevelopmentPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const [raw, user] = await Promise.all([searchParams, requireCommandCenterUser()]);
  void user;
  const filters = parseBdQueueFilters(raw);
  const queue = await loadBdQueue(prisma, filters);
  const { summary, displayed, activity, dateRulesNote, dedupeNote } = queue;

  const [leagues, markets, campaigns, brands] = await Promise.all([
    prisma.league.findMany({
      where: { active: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, code: true },
    }),
    prisma.market.findMany({
      where: { active: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    prisma.campaign.findMany({
      where: { status: { in: ["PLANNING", "ACTIVE", "PAUSED"] } },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    listCrmBrandOptions(prisma),
  ]);

  const lanes = commercialLaneOptions();
  const orgTypes = Object.keys(organizationTypeGuidance);

  return (
    <div>
      <PageHeader
        title="Business Development"
        description="Daily execution queue for owner-approved commitments, follow-ups, and evidence-based suggestions. Derived from existing CRM records — not a parallel task system. Human-controlled outreach only."
      />

      <p className="mt-3 text-xs text-[#8f9391]">{dateRulesNote}</p>
      <p className="mt-1 text-[11px] text-[#747976]">{dedupeNote}</p>

      <div className="mt-4 flex flex-wrap gap-3 text-xs">
        <Link href="/command-center/today" className="text-[#b8d4c8] hover:underline">
          ← Today (general calendar)
        </Link>
        <Link href="/command-center/outreach-matrix" className="text-[#b8d4c8] hover:underline">
          Outreach Matrix
        </Link>
        <Link href="/command-center/relationships" className="text-[#b8d4c8] hover:underline">
          Relationships
        </Link>
        <Link href="/command-center/contacts" className="text-[#b8d4c8] hover:underline">
          Contacts
        </Link>
      </div>

      <section className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
        <Metric label="Overdue commitments" value={summary.overdueCommitments} hint="Persisted only" />
        <Metric label="Due today" value={summary.dueToday} hint={`${summary.timezone}`} />
        <Metric label="Upcoming" value={summary.upcoming} hint={`Next ${filters.upcomingRange} days`} />
        <Metric label="Unscheduled next actions" value={summary.unscheduled} />
        <Metric
          label="Awaiting responses"
          value={summary.awaitingResponses}
          hint="Informational — not auto-overdue"
        />
        <Metric label="Waiting on us" value={summary.waitingOnUs} hint="Among commitments" />
        <Metric label="Interest without next action" value={summary.interestedWithoutNextAction} hint="Suggestions" />
        <Metric label="Suggestions shown" value={summary.suggestions} hint="Not tasks until approved" />
        <Metric label="Tasks completed (period)" value={summary.tasksCompletedInPeriod} />
        <Metric label="Outreach logged (period)" value={summary.outreachLoggedInPeriod} hint="Actual recorded activities" />
      </section>

      <div className="mt-5 flex flex-wrap gap-2">
        {sectionLink(filters, "all_commitments", "Focus queue")}
        {sectionLink(filters, "overdue", "Overdue", summary.overdueCommitments)}
        {sectionLink(filters, "today", "Today", summary.dueToday)}
        {sectionLink(filters, "upcoming", "Upcoming", summary.upcoming)}
        {sectionLink(filters, "unscheduled", "Unscheduled", summary.unscheduled)}
        {sectionLink(filters, "awaiting", "Awaiting them", summary.awaitingResponses)}
        {sectionLink(filters, "suggested", "Suggestions", summary.suggestions)}
        {sectionLink(filters, "completed", "Completed", summary.tasksCompletedInPeriod)}
      </div>

      <form method="get" className="mt-5 grid gap-3 rounded-2xl border border-white/8 bg-[#101214] p-4 lg:grid-cols-4">
        <input type="hidden" name="section" value={filters.section} />
        <Field label="Search" name="q" defaultValue={filters.q} placeholder="Organization or action" />
        <Select label="Commercial lane" name="lane" defaultValue={filters.lane}>
          <option value="">All lanes</option>
          {lanes.map((lane) => (
            <option key={lane.value} value={lane.value}>
              {lane.label}
            </option>
          ))}
        </Select>
        <Select label="Brand" name="brandId" defaultValue={filters.brandId}>
          <option value="">All brands</option>
          {brands.map((brand) => (
            <option key={brand.id} value={brand.id}>
              {brand.name}
            </option>
          ))}
        </Select>
        <Select label="Campaign" name="campaignId" defaultValue={filters.campaignId}>
          <option value="">All campaigns</option>
          {campaigns.map((campaign) => (
            <option key={campaign.id} value={campaign.id}>
              {campaign.name}
            </option>
          ))}
        </Select>
        <Select label="Organization type" name="organizationType" defaultValue={filters.organizationType}>
          <option value="">All types</option>
          {orgTypes.map((type) => (
            <option key={type} value={type}>
              {type}
            </option>
          ))}
        </Select>
        <Select label="League" name="leagueId" defaultValue={filters.leagueId}>
          <option value="">All leagues</option>
          {leagues.map((league) => (
            <option key={league.id} value={league.id}>
              {league.name} ({league.code})
            </option>
          ))}
        </Select>
        <Select label="Market" name="marketId" defaultValue={filters.marketId}>
          <option value="">All markets</option>
          {markets.map((market) => (
            <option key={market.id} value={market.id}>
              {market.name}
            </option>
          ))}
        </Select>
        <Select label="Upcoming range" name="upcomingRange" defaultValue={filters.upcomingRange}>
          <option value="7">Next 7 days</option>
          <option value="30">Next 30 days</option>
        </Select>
        <Select label="Activity period" name="period" defaultValue={filters.period}>
          <option value="today">Today</option>
          <option value="yesterday">Yesterday</option>
          <option value="this_week">This week</option>
          <option value="last_week">Last week</option>
          <option value="this_month">This month</option>
        </Select>
        <div className="flex items-end gap-2 lg:col-span-2">
          <button className="rounded-lg border border-white/10 px-4 py-2.5 text-sm text-white">Apply filters</button>
          <Link
            href="/command-center/business-development"
            className="rounded-lg border border-white/10 px-4 py-2.5 text-sm text-[#8f9391] hover:text-white"
          >
            Clear
          </Link>
        </div>
      </form>

      <section className="mt-6 rounded-2xl border border-white/8 bg-[#101214] p-4">
        <h2 className="text-sm font-medium text-white">Queue</h2>
        <p className="mt-1 text-[11px] text-[#747976]">
          Persisted commitments update the authoritative CRM record via existing contact / relationship workflows.
          Suggestions are not tasks until you approve them.
        </p>
        <div className="mt-4 space-y-3">
          {displayed.map((item) => (
            <article
              key={item.sourceId}
              className="grid gap-3 rounded-xl border border-white/8 bg-[#121416] p-4 lg:grid-cols-[1fr_auto]"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-medium text-white">{item.title}</p>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] uppercase tracking-[.12em] ${
                      item.persisted
                        ? "border-[#b8d4c8]/30 text-[#b8d4c8]"
                        : "border-[#f0bd65]/30 text-[#f0bd65]"
                    }`}
                  >
                    {item.persisted ? "Commitment" : "Suggestion"}
                  </span>
                  <span className="text-[10px] uppercase tracking-[.12em] text-[#747976]">{item.kind}</span>
                </div>
                <p className="mt-1 text-xs text-[#8f9391]">
                  {[item.organizationName, item.contactName, item.campaignName, item.brandNames.join(", ")]
                    .filter(Boolean)
                    .join(" · ") || "No organization context"}
                </p>
                <p className="mt-2 text-xs text-[#d4d7d5]">{item.context}</p>
                <p className="mt-1 text-[11px] text-[#747976]">
                  Priority: {item.priorityReason}
                  {item.commercialLane ? ` · Lane: ${item.commercialLane}` : ""}
                  {item.waiting !== "no_active_obligation" ? ` · ${item.waiting.replaceAll("_", " ")}` : ""}
                </p>
                {item.contactDoNotContact ? (
                  <p className="mt-1 text-[11px] text-[#ec7f72]">
                    Do-not-contact — review conflict; do not recommend outreach
                  </p>
                ) : null}
              </div>
              <div className="text-right text-xs text-[#8f9391]">
                <p>{item.dueAt ? formatCentralDateTime(item.dueAt) : "Unscheduled"}</p>
                <p className="mt-1 uppercase tracking-[.12em] text-[10px]">{item.bucket}</p>
                <div className="mt-3 flex flex-col items-end gap-1">
                  <Link href={item.href} className="text-[#b8d4c8] hover:underline">
                    Open workflow
                  </Link>
                  {item.organizationId ? (
                    <Link
                      href={`/command-center/organizations/${item.organizationId}`}
                      className="text-[#b8d4c8] hover:underline"
                    >
                      Organization
                    </Link>
                  ) : null}
                  {item.contactId ? (
                    <Link href={`/command-center/contacts/${item.contactId}`} className="text-[#b8d4c8] hover:underline">
                      Contact
                    </Link>
                  ) : null}
                  {item.campaignId ? (
                    <Link
                      href={`/command-center/campaigns/${item.campaignId}`}
                      className="text-[#b8d4c8] hover:underline"
                    >
                      Campaign
                    </Link>
                  ) : null}
                </div>
              </div>
            </article>
          ))}
          {displayed.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/10 p-8 text-center">
              <p className="text-sm text-white">Nothing in this section</p>
              <p className="mt-2 text-xs text-[#8f9391]">
                Empty queues are expected when there are no owner-approved commitments. Use Outreach Matrix to find
                coverage gaps, then approve next actions on contacts.
              </p>
            </div>
          ) : null}
        </div>
      </section>

      <section className="mt-6 grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-white/8 bg-[#101214] p-4">
          <h2 className="text-sm font-medium text-white">Activity ({filters.period.replaceAll("_", " ")})</h2>
          <p className="mt-1 text-[11px] text-[#747976]">
            Evidence-based operational counts for the selected period across the CRM (not limited by queue search
            filters) — not reviewed Scorecard measurements. {formatCentralDate(activity.from)} →{" "}
            {formatCentralDate(activity.to)}
          </p>
          <ul className="mt-3 space-y-1 text-sm text-[#d4d7d5]">
            <li>New organizations: {activity.newOrganizations}</li>
            <li>New contacts: {activity.newContacts}</li>
            <li>Introductions logged: {activity.introductions}</li>
            <li>Follow-ups logged: {activity.followUpsLogged}</li>
            <li>Inbound responses: {activity.inboundResponses}</li>
            <li>Meetings logged: {activity.meetingsLogged}</li>
            <li>Tasks completed: {activity.tasksCompleted}</li>
            <li>Product interest status changes: {activity.productInterestsChanged}</li>
          </ul>
        </div>
        <div className="rounded-2xl border border-white/8 bg-[#101214] p-4">
          <h2 className="text-sm font-medium text-white">Execution reminder</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-[#d4d7d5]">
            <li>Open the contact, review history, then communicate manually outside the Command Center.</li>
            <li>Return and log the communication only after it actually occurred.</li>
            <li>Opening LinkedIn or email is not evidence of completed outreach.</li>
            <li>Complete or reschedule the commitment on the source relationship / GrowthAction record.</li>
            <li>Suggestions never auto-create tasks or send messages.</li>
          </ul>
        </div>
      </section>
    </div>
  );
}

import Link from "next/link";
import { Field, Select } from "@/components/command-center/form-fields";
import { PageHeader } from "@/components/command-center/page-header";
import { requireCommandCenterUser } from "@/lib/auth/session";
import { listCrmBrandOptions } from "@/lib/command-center/crm-brands";
import { commercialLaneOptions } from "@/lib/crm/commercial-lanes";
import { suggestedContactDepartments } from "@/lib/crm/departments";
import {
  loadOutreachMatrix,
  outreachMatrixHref,
  parseOutreachMatrixFilters,
} from "@/lib/crm/outreach-matrix";
import { orgEngagementLabels } from "@/lib/crm/outreach-matrix-engagement";
import { productInterestStatusLabels, productInterestStatuses } from "@/lib/crm/stages";
import { formatCentralDate } from "@/lib/growth/time";
import { organizationTypeGuidance } from "@/lib/growth/relationships";
import { prisma } from "@/lib/prisma";

function formatPercent(value: number | null) {
  if (value === null) return "—";
  return `${value}%`;
}

function MetricCard({
  label,
  value,
  percent,
  hint,
}: {
  label: string;
  value: number;
  percent?: number | null;
  hint?: string;
}) {
  return (
    <div className="rounded-xl border border-white/8 bg-[#121416] px-3 py-3">
      <p className="text-[10px] uppercase tracking-[.12em] text-[#747976]">{label}</p>
      <p className="mt-1 text-xl font-medium text-white">
        {value}
        {percent !== undefined ? (
          <span className="ml-2 text-sm font-normal text-[#8f9391]">{formatPercent(percent ?? null)}</span>
        ) : null}
      </p>
      {hint ? <p className="mt-1 text-[11px] text-[#747976]">{hint}</p> : null}
    </div>
  );
}

export default async function OutreachMatrixPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const [rawFilters] = await Promise.all([searchParams, requireCommandCenterUser()]);
  const filters = parseOutreachMatrixFilters(rawFilters);
  const matrix = await loadOutreachMatrix(prisma, filters);
  const { summary, rows, productInterest, total, totalPages, activeTeamDenominator, scopeNote, peakHistoryLimitation } =
    matrix;

  const [leagues, sports, markets, campaigns, brands, departmentsUsed] = await Promise.all([
    prisma.league.findMany({
      where: { active: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, code: true },
    }),
    prisma.sport.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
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
    prisma.contact.findMany({
      where: { department: { not: null } },
      select: { department: true },
      distinct: ["department"],
      take: 200,
    }),
  ]);

  const departmentOptions = Array.from(
    new Set([
      ...suggestedContactDepartments,
      ...departmentsUsed.map((row) => row.department).filter((value): value is string => Boolean(value)),
    ]),
  ).sort((a, b) => a.localeCompare(b));

  const orgTypes = Object.keys(organizationTypeGuidance);
  const lanes = commercialLaneOptions();
  const returnHref = outreachMatrixHref(matrix.filters);

  const sortLink = (sort: typeof filters.sort, label: string) => {
    const active = matrix.filters.sort === sort;
    return (
      <Link
        href={outreachMatrixHref({ ...matrix.filters, sort, page: 1 })}
        className={active ? "text-[#b8d4c8]" : "text-[#747976] hover:text-[#b8d4c8]"}
      >
        {label}
        {active ? " ↑" : ""}
      </Link>
    );
  };

  const presetLink = (preset: string, label: string) => {
    const active = matrix.filters.preset === preset;
    return (
      <Link
        href={outreachMatrixHref({ ...matrix.filters, preset, page: 1 })}
        className={`rounded-full border px-3 py-1 text-[11px] ${
          active ? "border-[#b8d4c8]/40 text-[#b8d4c8]" : "border-white/10 text-[#8f9391] hover:text-white"
        }`}
      >
        {label}
      </Link>
    );
  };

  return (
    <div>
      <PageHeader
        title="Organization Outreach Matrix"
        description="Commercial intelligence across the SNG LABS portfolio. Derived from existing CRM records — not a parallel CRM. Human-controlled outreach only."
      />

      <p className="mt-3 text-xs text-[#8f9391]">{scopeNote}</p>
      <p className="mt-1 text-[11px] text-[#747976]">{peakHistoryLimitation}</p>

      <section className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
        <MetricCard
          label="Eligible organizations"
          value={summary.populationSize}
          hint="Complete selected population (all pages)"
        />
        <MetricCard
          label="With personnel"
          value={summary.withPersonnel}
          percent={summary.percents.personnel}
        />
        <MetricCard
          label="Established connections"
          value={summary.withEstablishedConnection}
          percent={summary.percents.connection}
          hint={`Connection requests (separate): ${summary.withConnectionRequested}`}
        />
        <MetricCard
          label="Introduced"
          value={summary.introduced}
          percent={summary.percents.introduced}
        />
        <MetricCard
          label="Responded"
          value={summary.responded}
          percent={summary.percents.responseRate}
          hint="% of introduced orgs"
        />
        <MetricCard
          label="Expressed interest"
          value={summary.expressedInterest}
          percent={summary.percents.interestRate}
          hint="CRM indicator — not a confirmed deal"
        />
        <MetricCard label="Meetings scheduled" value={summary.meetingScheduled} percent={summary.percents.meetingConversion} />
        <MetricCard label="Open commercial discussions" value={summary.openCommercialDiscussion} hint="Excludes secured partnerships" />
        <MetricCard label="Secured partnerships" value={summary.securedPartnership} />
        <MetricCard label="Overdue follow-ups" value={summary.overdueFollowUps} />
        <MetricCard label="Untouched" value={summary.untouched} />
        {matrix.filters.scope === "campaign" ? (
          <>
            <MetricCard label="Campaign members" value={summary.campaignMembers} hint="Membership ≠ attributed activity" />
            <MetricCard
              label="Attributed campaign activity"
              value={summary.withAttributedCampaignActivity}
              hint="Requires activity.campaignId"
            />
          </>
        ) : null}
        {activeTeamDenominator !== null ? (
          <MetricCard
            label="Active-team foundation denominator"
            value={activeTeamDenominator}
            hint={`Coverage vs live foundation count (${summary.withPersonnel}/${activeTeamDenominator} personnel = ${formatPercent(
              activeTeamDenominator > 0
                ? Math.round((summary.withPersonnel / activeTeamDenominator) * 1000) / 10
                : null,
            )})`}
          />
        ) : null}
      </section>

      <div className="mt-5 flex flex-wrap gap-2">
        {presetLink("", "All organizations")}
        {presetLink("active_teams", "Active professional teams")}
        {presetLink("future_expansion", "Future expansion")}
        {presetLink("league_offices", "League offices")}
        {presetLink("no_contacts", "Without contacts")}
        {presetLink("has_connections", "With connections")}
        {presetLink("awaiting", "Awaiting response")}
        {presetLink("overdue", "Overdue follow-ups")}
        {presetLink("interested", "Expressed interest")}
        {presetLink("meetings", "Meetings scheduled")}
        {presetLink("media", "Media")}
        {presetLink("partners", "Strategic partners")}
        {presetLink("investors", "Investors")}
      </div>

      <form method="get" className="mt-5 grid gap-3 rounded-2xl border border-white/8 bg-[#101214] p-4 lg:grid-cols-4">
        <Field label="Search organizations" name="q" defaultValue={matrix.filters.q} placeholder="Organization name" />
        <Select label="Commercial lane" name="lane" defaultValue={matrix.filters.lane}>
          <option value="">All lanes</option>
          {lanes.map((lane) => (
            <option key={lane.value} value={lane.value}>
              {lane.label}
            </option>
          ))}
        </Select>
        <Select label="Organization type" name="type" defaultValue={matrix.filters.type}>
          <option value="">All types</option>
          {orgTypes.map((type) => (
            <option key={type} value={type}>
              {type}
            </option>
          ))}
        </Select>
        <Select label="League" name="leagueId" defaultValue={matrix.filters.leagueId}>
          <option value="">All leagues</option>
          {leagues.map((league) => (
            <option key={league.id} value={league.id}>
              {league.name} ({league.code})
            </option>
          ))}
        </Select>
        <Select label="Sport" name="sportId" defaultValue={matrix.filters.sportId}>
          <option value="">All sports</option>
          {sports.map((sport) => (
            <option key={sport.id} value={sport.id}>
              {sport.name}
            </option>
          ))}
        </Select>
        <Select label="Market" name="marketId" defaultValue={matrix.filters.marketId}>
          <option value="">All markets</option>
          {markets.map((market) => (
            <option key={market.id} value={market.id}>
              {market.name}
            </option>
          ))}
        </Select>
        <Select label="Franchise lifecycle" name="franchiseLifecycle" defaultValue={matrix.filters.franchiseLifecycle}>
          <option value="">Any / unset</option>
          <option value="ACTIVE">Active</option>
          <option value="FUTURE_EXPANSION">Future expansion</option>
          <option value="INACTIVE">Inactive</option>
          <option value="HISTORICAL">Historical</option>
        </Select>
        <Select label="Reporting scope" name="scope" defaultValue={matrix.filters.scope}>
          <option value="all_time">All-time CRM coverage</option>
          <option value="campaign">Campaign-specific</option>
        </Select>
        <Select label="Campaign" name="campaignId" defaultValue={matrix.filters.campaignId}>
          <option value="">Select campaign</option>
          {campaigns.map((campaign) => (
            <option key={campaign.id} value={campaign.id}>
              {campaign.name}
            </option>
          ))}
        </Select>
        <Select label="Brand / product" name="brandId" defaultValue={matrix.filters.brandId}>
          <option value="">All brands</option>
          {brands.map((brand) => (
            <option key={brand.id} value={brand.id}>
              {brand.name}
            </option>
          ))}
        </Select>
        <Select label="Department" name="department" defaultValue={matrix.filters.department}>
          <option value="">All departments</option>
          {departmentOptions.map((department) => (
            <option key={department} value={department}>
              {department}
            </option>
          ))}
        </Select>
        <Select label="Product interest status" name="productInterest" defaultValue={matrix.filters.productInterest}>
          <option value="">Any</option>
          {productInterestStatuses.map((status) => (
            <option key={status} value={status}>
              {productInterestStatusLabels[status]}
            </option>
          ))}
        </Select>
        <Select label="Engagement / outreach status" name="outreachStatus" defaultValue={matrix.filters.outreachStatus}>
          <option value="">Any</option>
          <option value="untouched">Untouched</option>
          <option value="personnel">Personnel identified</option>
          <option value="connection_requested">Connection requested</option>
          <option value="connected">Established connection+</option>
          <option value="introduced">Introduced</option>
          <option value="awaiting">Awaiting response</option>
          <option value="engaged">Engaged</option>
          <option value="interested">Interested</option>
          <option value="meeting">Meeting scheduled</option>
          <option value="demo">Demonstration completed</option>
          <option value="pilot">Pilot discussion</option>
          <option value="partnership">Partnership</option>
          <option value="open_commercial">Open commercial discussion</option>
          <option value="no_contacts">Without contacts</option>
          <option value="overdue">Overdue follow-ups</option>
        </Select>
        <Select label="Follow-up" name="followUp" defaultValue={matrix.filters.followUp}>
          <option value="">Any</option>
          <option value="overdue">Overdue</option>
          <option value="upcoming">Upcoming</option>
          <option value="missing">Missing follow-up</option>
        </Select>
        <Select label="Sort" name="sort" defaultValue={matrix.filters.sort}>
          <option value="name">Name</option>
          <option value="engagement">Current engagement</option>
          <option value="nextFollowUp">Next follow-up</option>
          <option value="lastActivity">Last activity</option>
          <option value="personnel">Personnel count</option>
        </Select>
        {matrix.filters.preset ? <input type="hidden" name="preset" value={matrix.filters.preset} /> : null}
        <div className="flex items-end gap-2 lg:col-span-2">
          <button className="rounded-lg border border-white/10 px-4 py-2.5 text-sm text-white">Apply filters</button>
          <Link
            href="/command-center/outreach-matrix"
            className="rounded-lg border border-white/10 px-4 py-2.5 text-sm text-[#8f9391] hover:text-white"
          >
            Clear
          </Link>
        </div>
      </form>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-[#8f9391]">
        <p>
          {total} organization{total === 1 ? "" : "s"} in filtered population
          {totalPages > 1 ? ` · showing page ${matrix.filters.page} of ${totalPages}` : ""}
          {" · "}
          metrics above use the full population, not only this page
        </p>
        <p className="flex flex-wrap gap-3">
          Sort: {sortLink("name", "Name")} · {sortLink("engagement", "Engagement")} · {sortLink("nextFollowUp", "Follow-up")} ·{" "}
          {sortLink("lastActivity", "Activity")} · {sortLink("personnel", "Personnel")}
        </p>
      </div>

      <section className="mt-4 overflow-x-auto rounded-2xl border border-white/8 bg-[#101214]">
        <table className="w-full min-w-[1100px] text-left text-sm">
          <thead className="text-[10px] uppercase tracking-[.12em] text-[#747976]">
            <tr>
              <th className="px-4 py-3">Organization</th>
              <th className="pr-3">Type / league</th>
              <th className="pr-3">Personnel</th>
              <th className="pr-3">Coverage</th>
              <th className="pr-3">Products</th>
              <th className="pr-3">Current / peak</th>
              <th className="pr-3">Next</th>
              <th className="pr-3">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const orgHref = `/command-center/organizations/${row.organization.id}?from=${encodeURIComponent(returnHref)}`;
              return (
                <tr key={row.organization.id} className="border-t border-white/7 text-[#d4d7d5] align-top">
                  <td className="px-4 py-3">
                    <Link href={orgHref} className="font-medium text-white hover:text-[#b8d4c8]">
                      {row.organization.name}
                    </Link>
                    {row.organization.market ? (
                      <p className="mt-1 text-[11px] text-[#747976]">{row.organization.market.name}</p>
                    ) : null}
                    {row.organization.franchiseLifecycle ? (
                      <p className="mt-1 text-[10px] uppercase tracking-[.12em] text-[#8f9391]">
                        {row.organization.franchiseLifecycle.replaceAll("_", " ")}
                      </p>
                    ) : null}
                    {matrix.filters.scope === "campaign" ? (
                      <p className="mt-1 text-[10px] text-[#747976]">
                        {row.isCampaignMember ? "Campaign member" : "Not a campaign member"}
                        {row.hasAttributedCampaignActivity ? " · attributed activity" : " · no attributed activity"}
                      </p>
                    ) : null}
                  </td>
                  <td className="pr-3">
                    <p>{row.organization.type}</p>
                    <p className="mt-1 text-[11px] text-[#747976]">
                      {row.organization.league
                        ? `${row.organization.league.name} (${row.organization.league.code})`
                        : "No league required"}
                    </p>
                  </td>
                  <td className="pr-3 whitespace-nowrap">{row.personnelCount}</td>
                  <td className="pr-3 text-[12px]">
                    <p>Connected: {row.connectedContacts}</p>
                    <p className="text-[#747976]">Conn. requested: {row.connectionRequestedCount}</p>
                    <p>Introduced: {row.introducedContacts}</p>
                    <p>Responded: {row.respondedContacts}</p>
                    <p>Interested: {row.interestedContacts}</p>
                  </td>
                  <td className="pr-3 text-[12px]">
                    <p>
                      Introduced:{" "}
                      {row.productsIntroduced.length
                        ? row.productsIntroduced.map((brand) => brand.name).join(", ")
                        : "—"}
                    </p>
                    <p className="mt-1">
                      Interest:{" "}
                      {row.productsInterested.length
                        ? row.productsInterested.map((brand) => brand.name).join(", ")
                        : "—"}
                    </p>
                    {row.openCommercialDiscussion ? (
                      <p className="mt-1 text-[#b8d4c8]">Open commercial discussion</p>
                    ) : null}
                    {row.securedPartnership ? <p className="mt-1 text-[#b8d4c8]">Secured partnership</p> : null}
                  </td>
                  <td className="pr-3 text-[12px]">
                    <p className="text-white">{orgEngagementLabels[row.engagement.currentEngagement]}</p>
                    <p className="mt-1 text-[#747976]">
                      Peak: {orgEngagementLabels[row.engagement.peakEngagement]}
                      {row.engagement.peakHistoryLimited ? " *" : ""}
                    </p>
                  </td>
                  <td className="pr-3 text-[12px]">
                    {row.ownerNextActions.length ? (
                      <p className="text-[#d4d7d5]">{row.ownerNextActions[0]}</p>
                    ) : row.gaps.suggestions[0] ? (
                      <p className="text-[#f0bd65]">
                        Suggested: {row.gaps.suggestions[0].label}
                        <span className="block text-[10px] text-[#747976]">Inferred — not an approved task</span>
                      </p>
                    ) : (
                      <p className="text-[#747976]">—</p>
                    )}
                    <p className="mt-1 text-[11px] text-[#747976]">
                      Follow-up: {formatCentralDate(row.nextFollowUpAt)}
                    </p>
                    <p className="mt-1 text-[11px] text-[#747976]">
                      Last activity: {formatCentralDate(row.lastActivityAt)}
                    </p>
                  </td>
                  <td className="pr-3 text-[12px]">
                    <div className="flex flex-col gap-1">
                      <Link href={orgHref} className="text-[#b8d4c8] hover:underline">
                        View organization
                      </Link>
                      <Link
                        href={`/command-center/contacts?organizationId=${row.organization.id}`}
                        className="text-[#b8d4c8] hover:underline"
                      >
                        View contacts
                      </Link>
                      <Link
                        href={`/command-center/organizations/${row.organization.id}#add-contact`}
                        className="text-[#b8d4c8] hover:underline"
                      >
                        Add contact
                      </Link>
                      <Link
                        href={`/command-center/relationships?organizationId=${row.organization.id}`}
                        className="text-[#b8d4c8] hover:underline"
                      >
                        Relationships
                      </Link>
                    </div>
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-[#747976]">
                  No organizations match the selected filters.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </section>

      {totalPages > 1 ? (
        <div className="mt-4 flex flex-wrap gap-2 text-sm">
          {matrix.filters.page > 1 ? (
            <Link
              href={outreachMatrixHref({ ...matrix.filters, page: matrix.filters.page - 1 })}
              className="rounded-lg border border-white/10 px-3 py-1.5 text-[#b8d4c8]"
            >
              Previous
            </Link>
          ) : null}
          <span className="px-2 py-1.5 text-[#8f9391]">
            Page {matrix.filters.page} / {totalPages}
          </span>
          {matrix.filters.page < totalPages ? (
            <Link
              href={outreachMatrixHref({ ...matrix.filters, page: matrix.filters.page + 1 })}
              className="rounded-lg border border-white/10 px-3 py-1.5 text-[#b8d4c8]"
            >
              Next
            </Link>
          ) : null}
        </div>
      ) : null}

      <section className="mt-8 grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-white/8 bg-[#101214] p-4">
          <h2 className="text-sm font-medium text-white">Relationship coverage gaps</h2>
          <p className="mt-1 text-[11px] text-[#747976]">
            Owner-approved next actions take precedence. Suggestions are inferred and never auto-create tasks or outreach.
          </p>
          <ul className="mt-4 space-y-3 text-sm text-[#d4d7d5]">
            {rows
              .filter((row) => row.gaps.suggestions.length > 0 || row.gaps.ownerActions.length > 0)
              .slice(0, 12)
              .map((row) => (
                <li key={`gap-${row.organization.id}`} className="border-t border-white/7 pt-3">
                  <Link href={`/command-center/organizations/${row.organization.id}`} className="text-[#b8d4c8]">
                    {row.organization.name}
                  </Link>
                  {row.gaps.ownerActions[0] ? (
                    <p className="mt-1">Owner next action: {row.gaps.ownerActions[0]}</p>
                  ) : null}
                  {row.gaps.suggestions.slice(0, 2).map((suggestion) => (
                    <p key={suggestion.code} className="mt-1 text-[#f0bd65]">
                      Suggested: {suggestion.label}
                    </p>
                  ))}
                </li>
              ))}
            {rows.every((row) => row.gaps.suggestions.length === 0 && row.gaps.ownerActions.length === 0) ? (
              <li className="text-[#747976]">No gaps on this page.</li>
            ) : null}
          </ul>
        </div>

        <div className="rounded-2xl border border-white/8 bg-[#101214] p-4">
          <h2 className="text-sm font-medium text-white">Product interest summary</h2>
          <p className="mt-1 text-[11px] text-[#747976]">
            Brand-scoped ContactProductInterest evidence only. Potential org brand associations are not counted as interest.
            {matrix.filters.scope === "campaign"
              ? " Campaign views show this separately — not as campaign-generated interest."
              : ""}
          </p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-[10px] uppercase tracking-[.12em] text-[#747976]">
                <tr>
                  <th className="py-2 pr-3">Product</th>
                  <th className="pr-3">Orgs introduced</th>
                  <th className="pr-3">Orgs interested</th>
                  <th className="pr-3">Contacts</th>
                  <th className="pr-3">Demo req.</th>
                  <th className="pr-3">Pilots</th>
                </tr>
              </thead>
              <tbody>
                {productInterest.map((row) => (
                  <tr key={row.brandId} className="border-t border-white/7 text-[#d4d7d5]">
                    <td className="py-2 pr-3">{row.brandName}</td>
                    <td className="pr-3">{row.orgsIntroduced}</td>
                    <td className="pr-3">{row.orgsInterested}</td>
                    <td className="pr-3">{row.contactsInterested}</td>
                    <td className="pr-3">{row.demonstrationRequests}</td>
                    <td className="pr-3">{row.pilotDiscussions}</td>
                  </tr>
                ))}
                {productInterest.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-4 text-[#747976]">
                      No expressed product interest in the selected population.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-[10px] text-[#747976]">campaignAttributed: false on all rows</p>
        </div>
      </section>
    </div>
  );
}

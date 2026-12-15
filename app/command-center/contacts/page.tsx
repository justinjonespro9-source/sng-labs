import Link from "next/link";
import { Field, Select, SubmitButton, TextArea } from "@/components/command-center/form-fields";
import { FormNotice } from "@/components/command-center/form-notice";
import { PageHeader } from "@/components/command-center/page-header";
import { requireCommandCenterUser } from "@/lib/auth/session";
import { createContactFromDirectory } from "@/lib/command-center/crm-actions";
import {
  buildContactDirectoryWhere,
  CONTACT_DIRECTORY_PAGE_SIZE,
  contactDirectoryHref,
  parseContactDirectoryFilters,
  prismaOrderByForContactDirectory,
  sortContactDirectoryRows,
} from "@/lib/crm/contact-directory";
import { suggestedContactDepartments } from "@/lib/crm/departments";
import { orderedRelationshipStagesForSelect } from "@/lib/crm/stages";
import { canEditGrowth } from "@/lib/growth/permissions";
import { relationshipStageLabels, relationshipStages } from "@/lib/growth/relationships";
import { formatCentralDate } from "@/lib/growth/time";
import { prisma } from "@/lib/prisma";

export default async function ContactsDirectoryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const [rawFilters, user] = await Promise.all([searchParams, requireCommandCenterUser()]);
  const editable = canEditGrowth(user.role);
  const filters = parseContactDirectoryFilters(rawFilters);
  const where = buildContactDirectoryWhere(filters);
  const needsMemorySort = filters.sort === "lastCommunication" || filters.sort === "nextFollowUp";
  const skip = (filters.page - 1) * CONTACT_DIRECTORY_PAGE_SIZE;

  const contactInclude = {
    organization: { select: { id: true, name: true } },
    relationships: {
      select: {
        id: true,
        stage: true,
        nextAction: true,
        nextFollowUpAt: true,
        lastOutreachAt: true,
        updatedAt: true,
      },
      orderBy: { updatedAt: "desc" as const },
    },
    activities: {
      select: { occurredAt: true },
      orderBy: { occurredAt: "desc" as const },
      take: 1,
    },
  };

  const [total, fetched, organizations, leagues, markets, campaigns, brands, departmentsUsed] = await Promise.all([
    prisma.contact.count({ where }),
    needsMemorySort
      ? prisma.contact.findMany({
          where,
          include: contactInclude,
          orderBy: prismaOrderByForContactDirectory("name"),
          take: 2000,
        })
      : prisma.contact.findMany({
          where,
          include: contactInclude,
          orderBy: prismaOrderByForContactDirectory(filters.sort),
          skip,
          take: CONTACT_DIRECTORY_PAGE_SIZE,
        }),
    prisma.organization.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true }, take: 500 }),
    prisma.league.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, code: true } }),
    prisma.market.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.campaign.findMany({
      where: { status: { in: ["PLANNING", "ACTIVE", "PAUSED"] } },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    prisma.brand.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.contact.findMany({
      where: { department: { not: null } },
      select: { department: true },
      distinct: ["department"],
      take: 200,
    }),
  ]);

  const sorted = sortContactDirectoryRows(fetched, filters.sort);
  const rows = needsMemorySort ? sorted.slice(skip, skip + CONTACT_DIRECTORY_PAGE_SIZE) : sorted;
  const totalPages = Math.max(1, Math.ceil(total / CONTACT_DIRECTORY_PAGE_SIZE));
  const stages = orderedRelationshipStagesForSelect(relationshipStages);
  const departmentOptions = Array.from(
    new Set([
      ...suggestedContactDepartments,
      ...departmentsUsed.map((row) => row.department).filter((value): value is string => Boolean(value)),
    ]),
  ).sort((a, b) => a.localeCompare(b));

  const sortLink = (sort: typeof filters.sort, label: string) => {
    const active = filters.sort === sort;
    return (
      <Link
        href={contactDirectoryHref({ ...filters, sort, page: 1 })}
        className={active ? "text-[#b8d4c8]" : "text-[#747976] hover:text-[#b8d4c8]"}
      >
        {label}
        {active ? " ↑" : ""}
      </Link>
    );
  };

  return (
    <div>
      <PageHeader
        title="Contacts"
        description="Master directory of CRM contacts across sports organizations. Same Contact records as organization workspaces and relationship pipeline — not a parallel CRM."
      />
      <FormNotice saved={rawFilters.saved} error={rawFilters.error} />

      <form className="mt-7 grid gap-3 rounded-2xl border border-white/8 bg-[#101214] p-4 lg:grid-cols-4">
        <Field label="Search" name="q" defaultValue={filters.q} placeholder="Name, org, title, department" />
        <Select label="Organization" name="organizationId" defaultValue={filters.organizationId}>
          <option value="">All organizations</option>
          {organizations.map((org) => (
            <option key={org.id} value={org.id}>
              {org.name}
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
        <Select label="Department" name="department" defaultValue={filters.department}>
          <option value="">All departments</option>
          {departmentOptions.map((department) => (
            <option key={department} value={department}>
              {department}
            </option>
          ))}
        </Select>
        <Select label="Relationship stage" name="stage" defaultValue={filters.stage}>
          <option value="">All stages</option>
          {stages.map((stage) => (
            <option key={stage} value={stage}>
              {relationshipStageLabels[stage]}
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
        <Select label="Product interest" name="productInterestBrandId" defaultValue={filters.productInterestBrandId}>
          <option value="">Any / none</option>
          {brands.map((brand) => (
            <option key={brand.id} value={brand.id}>
              {brand.name}
            </option>
          ))}
        </Select>
        <Select label="Follow-up status" name="followUp" defaultValue={filters.followUp}>
          <option value="">Any</option>
          <option value="overdue">Overdue</option>
          <option value="upcoming">Upcoming</option>
          <option value="missing">Missing follow-up</option>
          <option value="none">Do not contact only</option>
        </Select>
        <Select label="Sort" name="sort" defaultValue={filters.sort}>
          <option value="name">Name</option>
          <option value="organization">Organization</option>
          <option value="lastCommunication">Last communication</option>
          <option value="nextFollowUp">Next follow-up</option>
        </Select>
        <div className="flex items-end gap-2 lg:col-span-2">
          <button className="rounded-lg border border-white/10 px-4 py-2.5 text-sm text-white">Apply filters</button>
          <Link href="/command-center/contacts" className="rounded-lg border border-white/10 px-4 py-2.5 text-sm text-[#8f9391] hover:text-white">
            Clear
          </Link>
        </div>
      </form>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-[#8f9391]">
        <p>
          {total} contact{total === 1 ? "" : "s"}
          {totalPages > 1 ? ` · page ${filters.page} of ${totalPages}` : ""}
        </p>
        <p className="flex flex-wrap gap-3">
          Sort: {sortLink("name", "Name")} · {sortLink("organization", "Organization")} · {sortLink("lastCommunication", "Last communication")} ·{" "}
          {sortLink("nextFollowUp", "Next follow-up")}
        </p>
      </div>

      <section className="mt-4 overflow-x-auto rounded-2xl border border-white/8 bg-[#101214]">
        <table className="w-full min-w-[960px] text-left text-sm">
          <thead className="text-[10px] uppercase tracking-[.12em] text-[#747976]">
            <tr>
              <th className="px-4 py-3">Contact</th>
              <th className="pr-3">Organization</th>
              <th className="pr-3">Position</th>
              <th className="pr-3">Department</th>
              <th className="pr-3">Relationship</th>
              <th className="pr-3">Last communication</th>
              <th className="pr-3">Next action</th>
              <th className="pr-3">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((contact) => (
              <tr key={contact.id} className="border-t border-white/7 text-[#d4d7d5] align-top">
                <td className="px-4 py-3">
                  <Link href={`/command-center/contacts/${contact.id}`} className="font-medium text-white hover:text-[#b8d4c8]">
                    {contact.name}
                  </Link>
                  {contact.doNotContact ? (
                    <span className="mt-1 block text-[10px] uppercase tracking-[.12em] text-[#ec7f72]">Do not contact</span>
                  ) : null}
                </td>
                <td className="pr-3">
                  {contact.organization ? (
                    <Link href={`/command-center/organizations/${contact.organization.id}`} className="text-[#b8d4c8] hover:underline">
                      {contact.organization.name}
                    </Link>
                  ) : (
                    <span className="text-[#747976]">—</span>
                  )}
                </td>
                <td className="pr-3">{contact.title || <span className="text-[#747976]">—</span>}</td>
                <td className="pr-3">{contact.department || <span className="text-[#747976]">—</span>}</td>
                <td className="pr-3">
                  {contact.relationshipStage ? (
                    relationshipStageLabels[contact.relationshipStage as keyof typeof relationshipStageLabels] ||
                    contact.relationshipStage
                  ) : (
                    <span className="text-[#747976]">No relationship</span>
                  )}
                </td>
                <td className="pr-3 whitespace-nowrap">{formatCentralDate(contact.lastCommunication)}</td>
                <td className="pr-3">
                  <p className={contact.nextAction ? "text-[#d4d7d5]" : "text-[#f0bd65]"}>
                    {contact.nextAction || "No next action"}
                  </p>
                  <p className="mt-1 text-[11px] text-[#747976]">
                    {contact.nextFollowUpAt ? `Due ${formatCentralDate(contact.nextFollowUpAt)}` : "No follow-up date"}
                  </p>
                </td>
                <td className="pr-3">
                  <div className="flex flex-wrap gap-1.5">
                    <Link
                      href={`/command-center/contacts/${contact.id}`}
                      className="rounded-md border border-white/10 px-2 py-1 text-[11px] text-[#d4d7d5] hover:border-[#b8d4c8]/40 hover:text-[#b8d4c8]"
                    >
                      View
                    </Link>
                    {editable ? (
                      <>
                        <Link
                          href={`/command-center/contacts/${contact.id}?edit=1#edit-contact`}
                          className="rounded-md border border-[#b8d4c8]/30 bg-[#b8d4c8]/8 px-2 py-1 text-[11px] text-[#b8d4c8]"
                        >
                          Edit
                        </Link>
                        <Link
                          href={`/command-center/contacts/${contact.id}#log-communication`}
                          className="rounded-md border border-white/10 px-2 py-1 text-[11px] text-[#d4d7d5] hover:border-[#b8d4c8]/40 hover:text-[#b8d4c8]"
                        >
                          Log
                        </Link>
                        <Link
                          href={`/command-center/contacts/${contact.id}#relationship`}
                          className="rounded-md border border-white/10 px-2 py-1 text-[11px] text-[#d4d7d5] hover:border-[#b8d4c8]/40 hover:text-[#b8d4c8]"
                        >
                          Follow-up
                        </Link>
                      </>
                    ) : null}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && (
          <div className="p-8 text-center">
            <p className="text-sm text-[#777b78]">No contacts match these filters.</p>
            <p className="mt-2 text-xs text-[#5f6361]">
              Create a contact from an organization workspace, or use Add contact below. Progressive enrichment is expected — name alone is enough to start.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-3 text-xs">
              <Link href="/command-center/organizations" className="text-[#b8d4c8]">
                Open Organizations →
              </Link>
              <Link href={contactDirectoryHref({})} className="text-[#8f9391] hover:text-white">
                Clear filters
              </Link>
            </div>
          </div>
        )}
      </section>

      {totalPages > 1 ? (
        <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
          {filters.page > 1 ? (
            <Link
              href={contactDirectoryHref({ ...filters, page: filters.page - 1 })}
              className="rounded-lg border border-white/10 px-3 py-1.5 text-[#d4d7d5] hover:text-[#b8d4c8]"
            >
              Previous
            </Link>
          ) : null}
          <span className="text-xs text-[#747976]">
            Page {filters.page} / {totalPages}
          </span>
          {filters.page < totalPages ? (
            <Link
              href={contactDirectoryHref({ ...filters, page: filters.page + 1 })}
              className="rounded-lg border border-white/10 px-3 py-1.5 text-[#d4d7d5] hover:text-[#b8d4c8]"
            >
              Next
            </Link>
          ) : null}
        </div>
      ) : null}

      {editable ? (
        <details className="mt-8 rounded-2xl border border-white/8 bg-[#101214] p-6" open={!rows.length}>
          <summary className="cursor-pointer font-display text-lg text-white">Add contact</summary>
          <p className="mt-2 max-w-3xl text-xs leading-5 text-[#8f9391]">
            Minimal create is intentional. Name and organization are enough — title, email, LinkedIn, and relationship details can be added later on the contact workspace.
            Duplicates warn; records are never silently merged.
          </p>
          <form action={createContactFromDirectory} className="mt-5 grid gap-4 sm:grid-cols-2">
            <Select label="Organization" name="organizationId" required>
              <option value="">Choose…</option>
              {organizations.map((org) => (
                <option key={org.id} value={org.id}>
                  {org.name}
                </option>
              ))}
            </Select>
            <Field label="Full name" name="name" required />
            <Field label="Job title" name="title" />
            <Select label="Department" name="department">
              <option value="">Unknown / later</option>
              {suggestedContactDepartments.map((department) => (
                <option key={department} value={department}>
                  {department}
                </option>
              ))}
            </Select>
            <Field label="Custom department" name="departmentCustom" />
            <Field label="LinkedIn URL" name="linkedInUrl" type="url" />
            <Field label="Business email" name="email" type="email" />
            <Field label="Telephone" name="phone" />
            <div className="sm:col-span-2">
              <TextArea label="Notes" name="notes" rows={2} />
            </div>
            <label className="flex items-center gap-2 text-xs text-[#b8bcba] sm:col-span-2">
              <input type="checkbox" name="acknowledgeDuplicates" value="yes" className="rounded border-white/20 bg-transparent" />
              Acknowledge possible duplicates and create anyway
            </label>
            <div>
              <SubmitButton>Add contact</SubmitButton>
            </div>
          </form>
        </details>
      ) : null}
    </div>
  );
}

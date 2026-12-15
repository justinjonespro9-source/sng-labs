import Link from "next/link";
import { CheckboxGroup, Field, Select, SubmitButton, TextArea } from "@/components/command-center/form-fields";
import { FormNotice } from "@/components/command-center/form-notice";
import { PageHeader } from "@/components/command-center/page-header";
import { requireCommandCenterUser } from "@/lib/auth/session";
import { createFastLinkedInRelationship, createOrganizationPhaseB, redirectToOrganization } from "@/lib/command-center/crm-actions";
import { suggestedContactDepartments } from "@/lib/crm/departments";
import { orderedRelationshipStagesForSelect, phaseBRelationshipStages } from "@/lib/crm/stages";
import { canEditGrowth } from "@/lib/growth/permissions";
import { organizationTypeGuidance, relationshipStageLabels, relationshipStages } from "@/lib/growth/relationships";
import { prisma } from "@/lib/prisma";

const types = ["TEAM", "LEAGUE", "MEDIA", "CREATOR_NETWORK", "CREATOR", "PODCAST", "VENUE", "PARTNER", "AGENCY", "INVESTOR", "OTHER"] as const;

export default async function OrganizationsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; type?: string; saved?: string; error?: string }>;
}) {
  const [filters, user] = await Promise.all([searchParams, requireCommandCenterUser()]);
  const editable = canEditGrowth(user.role);
  const q = filters.q?.trim() || "";
  const type = filters.type || "";

  const [organizations, markets, brands, campaigns] = await Promise.all([
    prisma.organization.findMany({
      where: {
        ...(type ? { type: type as never } : {}),
        ...(q
          ? {
              OR: [
                { name: { contains: q, mode: "insensitive" } },
                { key: { contains: q, mode: "insensitive" } },
                { contacts: { some: { name: { contains: q, mode: "insensitive" } } } },
              ],
            }
          : {}),
      },
      include: {
        market: true,
        _count: { select: { contacts: true, relationships: true, campaigns: true } },
      },
      orderBy: { name: "asc" },
      take: 500,
    }),
    prisma.market.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.brand.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.campaign.findMany({
      where: { status: { in: ["PLANNING", "ACTIVE", "PAUSED"] } },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
  ]);

  const stages = orderedRelationshipStagesForSelect(relationshipStages);

  return (
    <div>
      <PageHeader
        title="Organizations"
        description="CRM organization workspace for teams, leagues, media, and partners. Multiple personnel per organization. Phase A sports shells remain the org graph — this is not a parallel CRM."
      />
      <FormNotice saved={filters.saved} error={filters.error} />

      <form className="mt-7 flex flex-wrap gap-3">
        <Field label="Search" name="q" defaultValue={q} placeholder="Org or contact name" />
        <Select label="Type" name="type" defaultValue={type}>
          <option value="">All types</option>
          {types.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </Select>
        <button className="self-end rounded-lg border border-white/10 px-4 py-2.5 text-sm text-white">Filter</button>
      </form>

      <section className="mt-6 overflow-x-auto rounded-2xl border border-white/8 bg-[#101214]">
        <table className="w-full min-w-[780px] text-left text-sm">
          <thead className="text-[10px] uppercase tracking-[.12em] text-[#747976]">
            <tr>
              <th className="px-4 py-3">Organization</th>
              <th className="pr-3">Type</th>
              <th className="pr-3">Market</th>
              <th className="pr-3">Contacts</th>
              <th className="pr-3">Relationships</th>
              <th className="pr-3">Campaigns</th>
            </tr>
          </thead>
          <tbody>
            {organizations.map((org) => (
              <tr key={org.id} className="border-t border-white/7 text-[#d4d7d5]">
                <td className="px-4 py-3">
                  <Link href={`/command-center/organizations/${org.id}`} className="text-white hover:text-[#b8d4c8]">
                    {org.name}
                  </Link>
                  {org.key ? <small className="mt-1 block text-[#747976]">{org.key}</small> : null}
                </td>
                <td className="pr-3">{org.type}</td>
                <td className="pr-3">{org.market?.name || "—"}</td>
                <td className="pr-3">{org._count.contacts}</td>
                <td className="pr-3">{org._count.relationships}</td>
                <td className="pr-3">{org._count.campaigns}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!organizations.length && <p className="p-6 text-sm text-[#777b78]">No organizations match.</p>}
      </section>

      {editable && (
        <details className="mt-8 rounded-2xl border border-white/8 bg-[#101214] p-6" open>
          <summary className="cursor-pointer font-display text-lg text-white">Fast LinkedIn relationship entry</summary>
          <p className="mt-2 max-w-3xl text-xs leading-5 text-[#8f9391]">
            Manual entry only. Select an existing organization, add the person, set relationship status, and optionally log a prior communication.
            Incomplete fields are allowed. Duplicates warn — they are never silently merged. No scraping or automated messaging.
          </p>
          <form action={createFastLinkedInRelationship} className="mt-5 grid gap-4 lg:grid-cols-2">
            <input type="hidden" name="returnTo" value="/command-center/organizations" />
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
            <Field label="Custom department" name="departmentCustom" placeholder="Overrides select when set" />
            <Field label="LinkedIn profile URL" name="linkedInUrl" type="url" />
            <Select label="Relationship status" name="stage" defaultValue="CONNECTED">
              {stages.map((stage) => (
                <option key={stage} value={stage}>
                  {relationshipStageLabels[stage]}
                  {phaseBRelationshipStages.includes(stage as never) ? "" : ""}
                </option>
              ))}
            </Select>
            <TextArea label="Next action" name="nextAction" rows={2} placeholder="Required unless closed / do-not-contact" />
            <Field label="Next follow-up (CT)" name="nextFollowUpAt" type="date" />
            <Select label="Campaign (optional)" name="campaignId">
              <option value="">None</option>
              {campaigns.map((campaign) => (
                <option key={campaign.id} value={campaign.id}>
                  {campaign.name}
                </option>
              ))}
            </Select>
            <Select label="Prior activity type" name="priorActivityType" defaultValue="LINKEDIN">
              {["LINKEDIN", "INTRODUCTION", "EMAIL", "DM", "CALL", "MEETING", "NOTE", "FOLLOW_UP", "REFERRAL", "OTHER"].map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </Select>
            <Select label="Prior activity direction" name="priorActivityDirection" defaultValue="OUTBOUND">
              <option value="OUTBOUND">Outbound</option>
              <option value="INBOUND">Inbound</option>
              <option value="INTERNAL">Internal</option>
            </Select>
            <div className="lg:col-span-2">
              <TextArea label="Prior communication summary (optional)" name="priorActivitySummary" rows={3} placeholder="e.g. Connected on LinkedIn Dec 2025; intro via KFAN" />
            </div>
            <div className="lg:col-span-2">
              <p className="mb-2 text-xs text-[#747976]">Products this relationship covers</p>
              <CheckboxGroup name="brandIds" items={brands} />
            </div>
            <label className="flex items-center gap-2 text-xs text-[#b8bcba] lg:col-span-2">
              <input type="checkbox" name="acknowledgeDuplicates" value="yes" className="rounded border-white/20 bg-transparent" />
              Acknowledge possible duplicates and create anyway (never auto-merge)
            </label>
            <div>
              <SubmitButton>Save LinkedIn relationship</SubmitButton>
            </div>
          </form>
        </details>
      )}

      {editable && (
        <details className="mt-6 rounded-2xl border border-white/8 bg-[#101214] p-6">
          <summary className="cursor-pointer font-display text-lg text-white">Add organization</summary>
          <form action={createOrganizationPhaseB} className="mt-5 grid gap-4 sm:grid-cols-2">
            <Field label="Name" name="name" required />
            <Select label="Type" name="type" defaultValue="TEAM">
              {types.map((typeValue) => (
                <option key={typeValue} value={typeValue}>
                  {typeValue} — {organizationTypeGuidance[typeValue]}
                </option>
              ))}
            </Select>
            <Select label="Market" name="marketId">
              <option value="">None</option>
              {markets.map((market) => (
                <option key={market.id} value={market.id}>
                  {market.name}
                </option>
              ))}
            </Select>
            <Field label="Website" name="websiteUrl" type="url" />
            <div className="sm:col-span-2">
              <TextArea label="Notes" name="notes" />
            </div>
            <div className="sm:col-span-2">
              <p className="mb-2 text-xs text-[#747976]">Relevant products</p>
              <CheckboxGroup name="brandIds" items={brands} />
            </div>
            <label className="flex items-center gap-2 text-xs text-[#b8bcba] sm:col-span-2">
              <input type="checkbox" name="acknowledgeDuplicate" value="yes" className="rounded border-white/20 bg-transparent" />
              Acknowledge possible duplicate organization name
            </label>
            <div>
              <SubmitButton>Add organization</SubmitButton>
            </div>
          </form>
        </details>
      )}

      {editable && (
        <form action={redirectToOrganization} className="mt-6 flex flex-wrap items-end gap-3 rounded-2xl border border-white/8 bg-[#101214] p-5">
          <Select label="Jump to organization" name="organizationId">
            <option value="">Choose…</option>
            {organizations.map((org) => (
              <option key={org.id} value={org.id}>
                {org.name}
              </option>
            ))}
          </Select>
          <button className="rounded-lg border border-white/10 px-4 py-2.5 text-sm text-white">Open</button>
        </form>
      )}
    </div>
  );
}

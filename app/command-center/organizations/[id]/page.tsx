import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckboxGroup, Field, Select, SubmitButton, TextArea } from "@/components/command-center/form-fields";
import { FormNotice } from "@/components/command-center/form-notice";
import { requireCommandCenterUser } from "@/lib/auth/session";
import {
  createContactOnOrganization,
  createFastLinkedInRelationship,
} from "@/lib/command-center/crm-actions";
import { suggestedContactDepartments } from "@/lib/crm/departments";
import { activityTypeLabels, orderedRelationshipStagesForSelect, productInterestStatusLabels } from "@/lib/crm/stages";
import { canEditGrowth } from "@/lib/growth/permissions";
import { isActiveRelationship, relationshipStageLabels, relationshipStages } from "@/lib/growth/relationships";
import { formatCalendarDay, formatCentralDateTime } from "@/lib/growth/time";
import { prisma } from "@/lib/prisma";

export default async function OrganizationDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const [{ id }, notice, user] = await Promise.all([params, searchParams, requireCommandCenterUser()]);
  const editable = canEditGrowth(user.role);

  const [organization, brands, campaigns] = await Promise.all([
    prisma.organization.findUnique({
      where: { id },
      include: {
        market: true,
        primaryTeam: true,
        league: true,
        teams: { orderBy: { name: "asc" } },
        relevantBrands: true,
        campaigns: { orderBy: { name: "asc" }, select: { id: true, name: true, status: true } },
        contacts: {
          include: {
            relationships: {
              include: {
                owner: true,
                campaignLinks: { include: { campaign: true } },
                activities: { orderBy: { occurredAt: "desc" }, take: 1 },
              },
            },
            employmentHistory: {
              include: { organization: { select: { id: true, name: true } } },
              orderBy: [{ isCurrent: "desc" }, { endedAt: "desc" }],
            },
            productInterests: { include: { brand: true }, orderBy: { statusChangedAt: "desc" } },
          },
          orderBy: [{ doNotContact: "asc" }, { name: "asc" }],
        },
        relationships: {
          include: {
            contact: true,
            owner: true,
            campaignLinks: { include: { campaign: true } },
            activities: { orderBy: { occurredAt: "desc" }, take: 3, include: { campaign: true } },
          },
          orderBy: { updatedAt: "desc" },
        },
        employmentHistory: {
          where: { isCurrent: false },
          include: { contact: true },
          orderBy: { endedAt: "desc" },
          take: 40,
        },
      },
    }),
    prisma.brand.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.campaign.findMany({
      where: { status: { in: ["PLANNING", "ACTIVE", "PAUSED"] } },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
  ]);
  if (!organization) notFound();

  const unanswered = organization.relationships.filter((relationship) => {
    if (!isActiveRelationship(relationship.stage)) return false;
    if (relationship.contact?.doNotContact) return false;
    const last = relationship.activities[0];
    return !last || last.direction === "OUTBOUND";
  });

  const followUps = organization.relationships
    .filter((relationship) => isActiveRelationship(relationship.stage) && relationship.nextFollowUpAt)
    .sort((a, b) => (a.nextFollowUpAt?.getTime() ?? 0) - (b.nextFollowUpAt?.getTime() ?? 0));

  const timeline = organization.relationships
    .flatMap((relationship) =>
      relationship.activities.map((activity) => ({
        ...activity,
        relationshipId: relationship.id,
        contactName: relationship.contact?.name || relationship.name,
      })),
    )
    .sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime())
    .slice(0, 40);

  const stages = orderedRelationshipStagesForSelect(relationshipStages);
  const contentOpportunities = await prisma.opportunity.findMany({
    where: {
      OR: [
        { teams: { some: { id: { in: organization.teams.map((team) => team.id) } } } },
        { campaigns: { some: { campaignId: { in: organization.campaigns.map((campaign) => campaign.id) } } } },
      ],
    },
    orderBy: { updatedAt: "desc" },
    take: 12,
    select: { id: true, title: true, status: true },
  });

  return (
    <div>
      <Link href="/command-center/organizations" className="text-xs text-[#b8d4c8]">
        ← Organizations
      </Link>
      <div className="mt-5 flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div>
          <p className="text-xs text-[#747976]">
            {organization.type}
            {organization.market ? ` · ${organization.market.name}` : ""}
            {organization.key ? ` · ${organization.key}` : ""}
          </p>
          <h1 className="mt-2 font-display text-3xl text-white">{organization.name}</h1>
          <p className="mt-2 max-w-3xl text-sm text-[#929795]">
            Organization-level status is not inferred from a single contact. One unanswered person does not mark the whole organization unresponsive.
          </p>
        </div>
        <div className="grid grid-cols-3 gap-3 text-center">
          <div className="rounded-xl border border-white/8 bg-[#101214] px-4 py-3">
            <p className="text-2xl text-white">{organization.contacts.length}</p>
            <p className="text-[10px] uppercase tracking-[.12em] text-[#747976]">Personnel</p>
          </div>
          <div className="rounded-xl border border-white/8 bg-[#101214] px-4 py-3">
            <p className="text-2xl text-white">{organization.relationships.length}</p>
            <p className="text-[10px] uppercase tracking-[.12em] text-[#747976]">Relationships</p>
          </div>
          <div className="rounded-xl border border-white/8 bg-[#101214] px-4 py-3">
            <p className="text-2xl text-white">{unanswered.length}</p>
            <p className="text-[10px] uppercase tracking-[.12em] text-[#747976]">Unanswered</p>
          </div>
        </div>
      </div>
      <FormNotice saved={notice.saved} error={notice.error} />

      <section className="mt-7 grid gap-5 xl:grid-cols-[1.4fr_1fr]">
        <div className="space-y-5">
          <section className="rounded-2xl border border-white/8 bg-[#101214] p-6">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <h2 className="font-display text-lg text-white">Current personnel</h2>
              <p className="text-xs text-[#747976]">Click a name to open the contact workspace. Create with minimal info, enrich later.</p>
            </div>
            <div className="mt-4 space-y-3">
              {organization.contacts.map((contact) => {
                const primary = contact.relationships[0];
                return (
                  <article key={contact.id} className="rounded-xl border border-white/7 bg-white/[.02] p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-white">
                          <Link href={`/command-center/contacts/${contact.id}`} className="hover:text-[#b8d4c8]">
                            {contact.name}
                          </Link>
                          {contact.doNotContact ? <span className="ml-2 text-[10px] uppercase tracking-[.12em] text-[#ec7f72]">Do not contact</span> : null}
                        </p>
                        <p className="mt-1 text-xs text-[#8f9391]">
                          {[contact.title, contact.department, contact.seniority !== "UNKNOWN" ? contact.seniority : null]
                            .filter(Boolean)
                            .join(" · ") || "Title / department unknown — edit anytime"}
                        </p>
                        <p className="mt-1 text-xs text-[#747976]">
                          {[contact.email, contact.phone, contact.linkedInUrl ? "LinkedIn on file" : null, contact.employmentStatus]
                            .filter(Boolean)
                            .join(" · ") || "Contact details incomplete (allowed)"}
                        </p>
                      </div>
                      <div className="text-right text-xs text-[#747976]">
                        {primary ? (
                          <Link href={`/command-center/relationships/${primary.id}`} className="block text-[#b8d4c8]">
                            {relationshipStageLabels[primary.stage as keyof typeof relationshipStageLabels] || primary.stage}
                          </Link>
                        ) : (
                          <span>No relationship yet</span>
                        )}
                      </div>
                    </div>
                    {contact.productInterests.length > 0 && (
                      <ul className="mt-3 flex flex-wrap gap-2">
                        {contact.productInterests.map((interest) => (
                          <li key={interest.id} className="rounded-full border border-white/10 px-2.5 py-1 text-[10px] text-[#b8bcba]">
                            {interest.brand.name}: {productInterestStatusLabels[interest.status as keyof typeof productInterestStatusLabels] || interest.status}
                          </li>
                        ))}
                      </ul>
                    )}
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Link href={`/command-center/contacts/${contact.id}`} className="rounded-md border border-white/10 px-2.5 py-1.5 text-[11px] text-[#d4d7d5] hover:border-[#b8d4c8]/40 hover:text-[#b8d4c8]">
                        View contact
                      </Link>
                      <Link href={`/command-center/contacts/${contact.id}?edit=1#edit-contact`} className="rounded-md border border-[#b8d4c8]/30 bg-[#b8d4c8]/8 px-2.5 py-1.5 text-[11px] text-[#b8d4c8]">
                        Edit contact
                      </Link>
                      <Link href={`/command-center/contacts/${contact.id}#log-communication`} className="rounded-md border border-white/10 px-2.5 py-1.5 text-[11px] text-[#d4d7d5] hover:border-[#b8d4c8]/40 hover:text-[#b8d4c8]">
                        Log communication
                      </Link>
                      <Link href={`/command-center/contacts/${contact.id}#relationship`} className="rounded-md border border-white/10 px-2.5 py-1.5 text-[11px] text-[#d4d7d5] hover:border-[#b8d4c8]/40 hover:text-[#b8d4c8]">
                        Update status / follow-up
                      </Link>
                      <Link href={`/command-center/contacts/${contact.id}#product-interest`} className="rounded-md border border-white/10 px-2.5 py-1.5 text-[11px] text-[#d4d7d5] hover:border-[#b8d4c8]/40 hover:text-[#b8d4c8]">
                        Record product interest
                      </Link>
                    </div>
                  </article>
                );
              })}
              {!organization.contacts.length && <p className="text-sm text-[#777b78]">No contacts yet. Add personnel below.</p>}
            </div>
          </section>

          <section className="rounded-2xl border border-white/8 bg-[#101214] p-6">
            <h2 className="font-display text-lg text-white">Outreach timeline</h2>
            <p className="mt-1 text-xs text-[#747976]">Single dated activity stream across campaigns for relationships on this organization.</p>
            <div className="mt-5 space-y-4">
              {timeline.map((activity) => (
                <div key={activity.id} className="border-l border-[#b8d4c8]/30 pl-4">
                  <p className="text-xs text-[#b8d4c8]">
                    {activityTypeLabels[activity.type] || activity.type}
                    {activity.direction ? ` · ${activity.direction.toLowerCase()}` : ""}
                    {" · "}
                    {formatCentralDateTime(activity.occurredAt)}
                  </p>
                  <p className="mt-1 text-sm text-white">{activity.summary}</p>
                  <p className="mt-1 text-xs text-[#747976]">
                    <Link href={`/command-center/relationships/${activity.relationshipId}`} className="text-[#b8d4c8]">
                      {activity.contactName}
                    </Link>
                    {activity.campaign ? ` · ${activity.campaign.name}` : ""}
                  </p>
                </div>
              ))}
              {!timeline.length && <p className="text-sm text-[#777b78]">No outreach logged yet.</p>}
            </div>
          </section>
        </div>

        <div className="space-y-5">
          <section className="rounded-2xl border border-[#f0bd65]/20 bg-[#101214] p-6">
            <h2 className="font-display text-lg text-white">Upcoming follow-ups</h2>
            <ul className="mt-4 space-y-3">
              {followUps.map((relationship) => (
                <li key={relationship.id}>
                  <Link href={`/command-center/relationships/${relationship.id}`} className="block rounded-xl border border-white/7 p-3">
                    <div className="flex justify-between gap-3 text-sm">
                      <span className="text-white">{relationship.contact?.name || relationship.name}</span>
                      <span className="text-xs text-[#e2c58f]">{formatCalendarDay(relationship.nextFollowUpAt)}</span>
                    </div>
                    <p className={`mt-1 text-xs ${relationship.nextAction ? "text-[#b8bcba]" : "text-[#f0bd65]"}`}>
                      {relationship.nextAction || "No next action"}
                    </p>
                    <p className="mt-1 text-[11px] text-[#666b68]">
                      {relationshipStageLabels[relationship.stage as keyof typeof relationshipStageLabels] || relationship.stage}
                      {" · "}
                      {relationship.owner?.name || relationship.owner?.email || "Unowned"}
                    </p>
                  </Link>
                </li>
              ))}
              {!followUps.length && <p className="text-sm text-[#777b78]">No scheduled follow-ups.</p>}
            </ul>
          </section>

          <section className="rounded-2xl border border-white/8 bg-[#101214] p-6">
            <h2 className="font-display text-lg text-white">Unanswered outreach</h2>
            <p className="mt-1 text-xs text-[#747976]">Contact-scoped only — not an organization verdict.</p>
            <ul className="mt-4 space-y-2">
              {unanswered.map((relationship) => (
                <li key={relationship.id}>
                  <Link href={`/command-center/relationships/${relationship.id}`} className="text-sm text-[#b8d4c8]">
                    {relationship.contact?.name || relationship.name}
                  </Link>
                  <span className="text-xs text-[#747976]">
                    {" "}
                    · {relationshipStageLabels[relationship.stage as keyof typeof relationshipStageLabels] || relationship.stage}
                  </span>
                </li>
              ))}
              {!unanswered.length && <p className="text-sm text-[#777b78]">No unanswered active threads.</p>}
            </ul>
          </section>

          <section className="rounded-2xl border border-white/8 bg-[#101214] p-6">
            <h2 className="font-display text-lg text-white">Campaigns</h2>
            <ul className="mt-4 space-y-2">
              {organization.campaigns.map((campaign) => (
                <li key={campaign.id}>
                  <Link href={`/command-center/campaigns/${campaign.id}`} className="text-sm text-[#b8d4c8]">
                    {campaign.name}
                  </Link>
                  <span className="text-xs text-[#747976]"> · {campaign.status}</span>
                </li>
              ))}
              {!organization.campaigns.length && <p className="text-sm text-[#777b78]">No campaign associations.</p>}
            </ul>
          </section>

          <section className="rounded-2xl border border-white/8 bg-[#101214] p-6">
            <h2 className="font-display text-lg text-white">Related content opportunities</h2>
            <ul className="mt-4 space-y-2">
              {contentOpportunities.map((opportunity) => (
                <li key={opportunity.id}>
                  <Link href={`/command-center/opportunities/${opportunity.id}/edit`} className="text-sm text-[#b8d4c8]">
                    {opportunity.title}
                  </Link>
                  <span className="text-xs text-[#747976]"> · {opportunity.status}</span>
                </li>
              ))}
              {!contentOpportunities.length && <p className="text-sm text-[#777b78]">None linked via teams/campaigns.</p>}
            </ul>
          </section>

          <section className="rounded-2xl border border-white/8 bg-[#101214] p-6">
            <h2 className="font-display text-lg text-white">Historical personnel</h2>
            <ul className="mt-4 space-y-2">
              {organization.employmentHistory.map((row) => (
                <li key={row.id} className="text-sm text-[#d4d7d5]">
                  {row.contact.name}
                  <span className="text-xs text-[#747976]">
                    {" "}
                    · {row.title || "title unknown"}
                    {row.endedAt ? ` · ended ${formatCalendarDay(row.endedAt)}` : ""}
                  </span>
                </li>
              ))}
              {!organization.employmentHistory.length && <p className="text-sm text-[#777b78]">No former affiliations recorded.</p>}
            </ul>
          </section>
        </div>
      </section>

      {editable && (
        <section className="mt-8 grid gap-6 xl:grid-cols-2">
          <form action={createContactOnOrganization.bind(null, organization.id)} className="space-y-4 rounded-2xl border border-white/8 bg-[#101214] p-6">
            <h2 className="font-display text-lg text-white">Add contact</h2>
            <Field label="Full name" name="name" required />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Job title" name="title" />
              <Select label="Seniority" name="seniority" defaultValue="UNKNOWN">
                {["UNKNOWN", "EXECUTIVE", "VP", "DIRECTOR", "MANAGER", "SPECIALIST", "COORDINATOR", "INTERN", "OTHER"].map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </Select>
            </div>
            <Select label="Department" name="department">
              <option value="">Unknown</option>
              {suggestedContactDepartments.map((department) => (
                <option key={department} value={department}>
                  {department}
                </option>
              ))}
            </Select>
            <Field label="Custom department" name="departmentCustom" />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Business email" name="email" type="email" />
              <Field label="Telephone" name="phone" />
            </div>
            <Field label="LinkedIn URL" name="linkedInUrl" type="url" />
            <Field label="Information source" name="informationSource" placeholder="manual, referral, public page…" />
            <TextArea label="Notes" name="notes" rows={2} />
            <TextArea label="Contact preferences" name="preferences" rows={2} />
            <Select label="Employment status" name="employmentStatus" defaultValue="CURRENT">
              <option value="CURRENT">Current</option>
              <option value="FORMER">Former</option>
              <option value="UNKNOWN">Unknown</option>
            </Select>
            <label className="flex items-center gap-2 text-xs text-[#b8bcba]">
              <input type="checkbox" name="doNotContact" className="rounded border-white/20 bg-transparent" />
              Do not contact
            </label>
            <label className="flex items-center gap-2 text-xs text-[#b8bcba]">
              <input type="checkbox" name="acknowledgeDuplicates" value="yes" className="rounded border-white/20 bg-transparent" />
              Acknowledge possible duplicates
            </label>
            <SubmitButton>Add contact</SubmitButton>
          </form>

          <form action={createFastLinkedInRelationship} className="space-y-4 rounded-2xl border border-white/8 bg-[#101214] p-6">
            <h2 className="font-display text-lg text-white">Add LinkedIn relationship here</h2>
            <input type="hidden" name="organizationId" value={organization.id} />
            <input type="hidden" name="returnTo" value={`/command-center/organizations/${organization.id}`} />
            <Field label="Full name" name="name" required />
            <Field label="Job title" name="title" />
            <Select label="Department" name="department">
              <option value="">Unknown</option>
              {suggestedContactDepartments.map((department) => (
                <option key={department} value={department}>
                  {department}
                </option>
              ))}
            </Select>
            <Field label="Custom department" name="departmentCustom" />
            <Field label="LinkedIn URL" name="linkedInUrl" type="url" />
            <Select label="Relationship status" name="stage" defaultValue="CONNECTED">
              {stages.map((stage) => (
                <option key={stage} value={stage}>
                  {relationshipStageLabels[stage]}
                </option>
              ))}
            </Select>
            <TextArea label="Next action" name="nextAction" rows={2} />
            <Field label="Next follow-up (CT)" name="nextFollowUpAt" type="date" />
            <Select label="Campaign" name="campaignId">
              <option value="">None</option>
              {campaigns.map((campaign) => (
                <option key={campaign.id} value={campaign.id}>
                  {campaign.name}
                </option>
              ))}
            </Select>
            <Select label="Prior activity type" name="priorActivityType" defaultValue="LINKEDIN">
              {Object.keys(activityTypeLabels).map((type) => (
                <option key={type} value={type}>
                  {activityTypeLabels[type]}
                </option>
              ))}
            </Select>
            <TextArea label="Prior communication" name="priorActivitySummary" rows={3} />
            <p className="text-xs text-[#747976]">Products</p>
            <CheckboxGroup name="brandIds" items={brands} />
            <label className="flex items-center gap-2 text-xs text-[#b8bcba]">
              <input type="checkbox" name="acknowledgeDuplicates" value="yes" className="rounded border-white/20 bg-transparent" />
              Acknowledge possible duplicates
            </label>
            <SubmitButton>Save relationship</SubmitButton>
          </form>
        </section>
      )}
    </div>
  );
}

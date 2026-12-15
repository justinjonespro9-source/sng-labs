import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckboxGroup, Field, Select, SubmitButton, TextArea } from "@/components/command-center/form-fields";
import { FormNotice } from "@/components/command-center/form-notice";
import { requireCommandCenterUser } from "@/lib/auth/session";
import {
  logContactCommunication,
  updateContactEnrichment,
  updateContactRelationshipWorkspace,
  upsertContactProductInterest,
} from "@/lib/command-center/crm-actions";
import { suggestedContactDepartments } from "@/lib/crm/departments";
import {
  activityTypeLabels,
  orderedRelationshipStagesForSelect,
  productInterestStatuses,
  productInterestStatusLabels,
} from "@/lib/crm/stages";
import { canEditGrowth } from "@/lib/growth/permissions";
import { relationshipStageLabels, relationshipStages } from "@/lib/growth/relationships";
import { calendarDayKey, formatCalendarDay, formatCentralDateTime } from "@/lib/growth/time";
import { prisma } from "@/lib/prisma";

export default async function ContactDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string; error?: string; edit?: string }>;
}) {
  const [{ id }, notice, user] = await Promise.all([params, searchParams, requireCommandCenterUser()]);
  const editable = canEditGrowth(user.role);
  const openEdit = notice.edit === "1" || notice.saved === "contact";

  const [contact, brands, campaigns, organizations] = await Promise.all([
    prisma.contact.findUnique({
      where: { id },
      include: {
        organization: { include: { market: true } },
        employmentHistory: {
          include: { organization: { select: { id: true, name: true } } },
          orderBy: [{ isCurrent: "desc" }, { endedAt: "desc" }],
        },
        productInterests: { include: { brand: true }, orderBy: { statusChangedAt: "desc" } },
        relationships: {
          include: {
            owner: true,
            campaignLinks: { include: { campaign: true } },
            campaign: true,
            activities: {
              include: { campaign: true },
              orderBy: { occurredAt: "desc" },
            },
          },
          orderBy: { updatedAt: "desc" },
        },
        activities: {
          include: { campaign: true, relationship: true },
          orderBy: { occurredAt: "desc" },
          take: 50,
        },
      },
    }),
    prisma.brand.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.campaign.findMany({
      where: { status: { in: ["PLANNING", "ACTIVE", "PAUSED"] } },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    prisma.organization.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true }, take: 500 }),
  ]);
  if (!contact) notFound();

  const primary = contact.relationships[0] ?? null;
  const linkedCampaigns = new Map<string, { id: string; name: string }>();
  for (const relationship of contact.relationships) {
    if (relationship.campaign) linkedCampaigns.set(relationship.campaign.id, relationship.campaign);
    for (const link of relationship.campaignLinks) linkedCampaigns.set(link.campaign.id, link.campaign);
  }

  const timeline = [
    ...contact.activities.map((activity) => ({
      id: activity.id,
      occurredAt: activity.occurredAt,
      type: activity.type,
      direction: activity.direction,
      summary: activity.summary,
      campaignName: activity.campaign?.name,
      relationshipId: activity.relationshipId,
    })),
    ...contact.relationships.flatMap((relationship) =>
      relationship.activities
        .filter((activity) => !contact.activities.some((row) => row.id === activity.id))
        .map((activity) => ({
          id: activity.id,
          occurredAt: activity.occurredAt,
          type: activity.type,
          direction: activity.direction,
          summary: activity.summary,
          campaignName: activity.campaign?.name,
          relationshipId: relationship.id,
        })),
    ),
  ].sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime());

  const referrals = timeline.filter((item) => item.type === "REFERRAL" || item.type === "INTRODUCTION");
  const stages = orderedRelationshipStagesForSelect(relationshipStages);
  const departmentIsCustom = Boolean(contact.department && !(suggestedContactDepartments as readonly string[]).includes(contact.department));

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3 text-xs">
        {contact.organizationId ? (
          <Link href={`/command-center/organizations/${contact.organizationId}`} className="text-[#b8d4c8]">
            ← {contact.organization?.name || "Organization"}
          </Link>
        ) : (
          <Link href="/command-center/organizations" className="text-[#b8d4c8]">
            ← Organizations
          </Link>
        )}
        {primary ? (
          <Link href={`/command-center/relationships/${primary.id}`} className="text-[#8f9391] hover:text-[#b8d4c8]">
            Open relationship pipeline card →
          </Link>
        ) : null}
      </div>

      <div className="mt-5 flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div>
          <p className="text-xs text-[#747976]">
            Contact workspace
            {contact.organization ? ` · ${contact.organization.type}` : ""}
            {contact.organization?.market ? ` · ${contact.organization.market.name}` : ""}
          </p>
          <h1 className="mt-2 font-display text-3xl text-white">{contact.name}</h1>
          <p className="mt-2 text-sm text-[#929795]">
            {[contact.title, contact.department].filter(Boolean).join(" · ") || "Position incomplete — enrich anytime"}
            {contact.doNotContact ? <span className="ml-2 text-[10px] uppercase tracking-[.12em] text-[#ec7f72]">Do not contact</span> : null}
          </p>
        </div>
        {editable ? (
          <div className="flex flex-wrap gap-2">
            <a href="#edit-contact" className="rounded-lg border border-[#b8d4c8]/40 bg-[#b8d4c8]/10 px-3 py-2 text-xs font-semibold text-[#b8d4c8]">
              Edit contact
            </a>
            <a href="#log-communication" className="rounded-lg border border-white/10 px-3 py-2 text-xs text-white">
              Log communication
            </a>
            <a href="#relationship" className="rounded-lg border border-white/10 px-3 py-2 text-xs text-white">
              Update relationship
            </a>
            <a href="#product-interest" className="rounded-lg border border-white/10 px-3 py-2 text-xs text-white">
              Product interest
            </a>
          </div>
        ) : null}
      </div>
      <FormNotice saved={notice.saved} error={notice.error} />

      <section className="mt-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-white/8 bg-[#101214] p-5">
          <p className="text-[10px] uppercase tracking-[.12em] text-[#747976]">Organization</p>
          <p className="mt-2 text-sm text-white">{contact.organization?.name || "Unassigned"}</p>
          <p className="mt-1 text-xs text-[#8f9391]">{contact.employmentStatus}</p>
        </div>
        <div className="rounded-2xl border border-white/8 bg-[#101214] p-5">
          <p className="text-[10px] uppercase tracking-[.12em] text-[#747976]">Relationship</p>
          <p className="mt-2 text-sm text-white">
            {primary ? relationshipStageLabels[primary.stage as keyof typeof relationshipStageLabels] || primary.stage : "No relationship yet"}
          </p>
          <p className="mt-1 text-xs text-[#8f9391]">{primary?.owner?.name || primary?.owner?.email || "Unowned"}</p>
        </div>
        <div className="rounded-2xl border border-[#b8d4c8]/20 bg-[#101214] p-5">
          <p className="text-[10px] uppercase tracking-[.12em] text-[#747976]">Next action</p>
          <p className={`mt-2 text-sm ${primary?.nextAction ? "text-white" : "text-[#f0bd65]"}`}>{primary?.nextAction || "None scheduled"}</p>
          <p className="mt-1 text-xs text-[#8f9391]">Due {formatCalendarDay(primary?.nextFollowUpAt ?? null, "unscheduled")}</p>
        </div>
        <div className="rounded-2xl border border-white/8 bg-[#101214] p-5">
          <p className="text-[10px] uppercase tracking-[.12em] text-[#747976]">Campaigns</p>
          <p className="mt-2 text-sm text-white">{[...linkedCampaigns.values()].map((campaign) => campaign.name).join(" · ") || "None"}</p>
        </div>
      </section>

      <section className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {[
          ["Email", contact.email],
          ["Phone", contact.phone],
          ["LinkedIn", contact.linkedInUrl],
          ["Seniority", contact.seniority !== "UNKNOWN" ? contact.seniority : null],
          ["Source", contact.informationSource],
          ["Last verified", contact.lastVerifiedAt ? formatCalendarDay(contact.lastVerifiedAt) : null],
          ["Preferences", contact.preferences],
          ["Notes", contact.notes],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl border border-white/7 bg-[#0d0f10] p-4">
            <p className="text-[10px] uppercase tracking-[.12em] text-[#747976]">{label}</p>
            <p className="mt-2 break-words text-sm text-[#d4d7d5]">{value || "— not set yet"}</p>
          </div>
        ))}
      </section>

      <section className="mt-7 grid gap-6 xl:grid-cols-[1.35fr_1fr]">
        <div className="space-y-5">
          <section className="rounded-2xl border border-white/8 bg-[#101214] p-6">
            <h2 className="font-display text-lg text-white">Communication & activity history</h2>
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
                    {activity.campaignName || "No campaign"}
                    {activity.relationshipId ? (
                      <>
                        {" · "}
                        <Link href={`/command-center/relationships/${activity.relationshipId}`} className="text-[#b8d4c8]">
                          relationship
                        </Link>
                      </>
                    ) : null}
                  </p>
                </div>
              ))}
              {!timeline.length && <p className="text-sm text-[#777b78]">No communications logged yet.</p>}
            </div>
          </section>

          <section className="rounded-2xl border border-white/8 bg-[#101214] p-6">
            <h2 className="font-display text-lg text-white">Product interests</h2>
            <ul className="mt-4 space-y-2">
              {contact.productInterests.map((interest) => (
                <li key={interest.id} className="rounded-xl border border-white/7 p-3 text-sm text-white">
                  {interest.brand.name}: {productInterestStatusLabels[interest.status as keyof typeof productInterestStatusLabels] || interest.status}
                  {interest.evidence ? <p className="mt-1 text-xs text-[#8f9391]">{interest.evidence}</p> : null}
                  {interest.notes ? <p className="mt-1 text-xs text-[#747976]">{interest.notes}</p> : null}
                </li>
              ))}
              {!contact.productInterests.length && <p className="text-sm text-[#777b78]">No product interest recorded.</p>}
            </ul>
          </section>

          <section className="rounded-2xl border border-white/8 bg-[#101214] p-6">
            <h2 className="font-display text-lg text-white">Referrals & introductions</h2>
            <ul className="mt-4 space-y-2">
              {referrals.map((item) => (
                <li key={item.id} className="text-sm text-[#d4d7d5]">
                  <span className="text-[#b8d4c8]">{activityTypeLabels[item.type] || item.type}</span>
                  {" · "}
                  {item.summary}
                  <span className="block text-xs text-[#747976]">{formatCentralDateTime(item.occurredAt)}</span>
                </li>
              ))}
              {!referrals.length && <p className="text-sm text-[#777b78]">No referral or introduction activities yet.</p>}
            </ul>
          </section>
        </div>

        <div className="space-y-5">
          <section className="rounded-2xl border border-white/8 bg-[#101214] p-6">
            <h2 className="font-display text-lg text-white">Employment history</h2>
            <ul className="mt-4 space-y-3">
              {contact.employmentHistory.map((row) => (
                <li key={row.id} className="text-sm text-[#d4d7d5]">
                  <Link href={`/command-center/organizations/${row.organizationId}`} className="text-[#b8d4c8]">
                    {row.organization.name}
                  </Link>
                  <span className="text-xs text-[#747976]">
                    {" · "}
                    {row.title || "title unknown"}
                    {row.isCurrent ? " · current" : row.endedAt ? ` · ended ${formatCalendarDay(row.endedAt)}` : ""}
                  </span>
                </li>
              ))}
              {!contact.employmentHistory.length && <p className="text-sm text-[#777b78]">No affiliation history recorded.</p>}
            </ul>
          </section>

          {editable && (
            <>
              <details id="edit-contact" className="rounded-2xl border border-[#b8d4c8]/25 bg-[#101214] p-6" open={openEdit}>
                <summary className="cursor-pointer font-display text-lg text-white">Edit contact</summary>
                <p className="mt-2 text-xs text-[#8f9391]">Progressive enrichment — leave fields blank when unknown. Saves update this contact ID; history is preserved.</p>
                <form action={updateContactEnrichment.bind(null, contact.id)} className="mt-5 grid gap-4 sm:grid-cols-2">
                  <Field label="Full name" name="name" required defaultValue={contact.name} />
                  <Field label="Job title" name="title" defaultValue={contact.title ?? ""} />
                  <Select label="Department" name="department" defaultValue={departmentIsCustom ? "" : contact.department ?? ""}>
                    <option value="">Unknown / custom below</option>
                    {suggestedContactDepartments.map((department) => (
                      <option key={department} value={department}>
                        {department}
                      </option>
                    ))}
                  </Select>
                  <Field label="Custom department" name="departmentCustom" defaultValue={departmentIsCustom ? contact.department ?? "" : ""} />
                  <Select label="Seniority" name="seniority" defaultValue={contact.seniority}>
                    {["UNKNOWN", "EXECUTIVE", "VP", "DIRECTOR", "MANAGER", "SPECIALIST", "COORDINATOR", "INTERN", "OTHER"].map((value) => (
                      <option key={value} value={value}>
                        {value}
                      </option>
                    ))}
                  </Select>
                  <Select label="Current organization" name="organizationId" defaultValue={contact.organizationId ?? ""}>
                    <option value="">Unassigned</option>
                    {organizations.map((organization) => (
                      <option key={organization.id} value={organization.id}>
                        {organization.name}
                      </option>
                    ))}
                  </Select>
                  <Field label="Business email" name="email" type="email" defaultValue={contact.email ?? ""} />
                  <Field label="Telephone" name="phone" defaultValue={contact.phone ?? ""} />
                  <Field label="LinkedIn URL" name="linkedInUrl" type="url" defaultValue={contact.linkedInUrl ?? ""} />
                  <Field label="Information source" name="informationSource" defaultValue={contact.informationSource ?? ""} />
                  <Select label="Employment status" name="employmentStatus" defaultValue={contact.employmentStatus}>
                    <option value="CURRENT">Current</option>
                    <option value="FORMER">Former</option>
                    <option value="UNKNOWN">Unknown</option>
                  </Select>
                  <Field label="Last verified" name="lastVerifiedAt" type="date" defaultValue={calendarDayKey(contact.lastVerifiedAt)} />
                  <div className="sm:col-span-2">
                    <TextArea label="Notes" name="notes" rows={3} defaultValue={contact.notes ?? ""} />
                  </div>
                  <div className="sm:col-span-2">
                    <TextArea label="Contact preferences" name="preferences" rows={2} defaultValue={contact.preferences ?? ""} />
                  </div>
                  <label className="flex items-center gap-2 text-xs text-[#b8bcba] sm:col-span-2">
                    <input type="checkbox" name="doNotContact" defaultChecked={contact.doNotContact} className="rounded border-white/20 bg-transparent" />
                    Do not contact
                  </label>
                  <div>
                    <SubmitButton>Save contact</SubmitButton>
                  </div>
                </form>
              </details>

              <details id="relationship" className="rounded-2xl border border-white/8 bg-[#101214] p-6" open>
                <summary className="cursor-pointer font-display text-lg text-white">Update relationship / follow-up</summary>
                <form action={updateContactRelationshipWorkspace.bind(null, contact.id)} className="mt-5 grid gap-4">
                  <Select label="Relationship status" name="stage" defaultValue={primary?.stage ?? "IDENTIFIED"}>
                    {stages.map((stage) => (
                      <option key={stage} value={stage}>
                        {relationshipStageLabels[stage]}
                      </option>
                    ))}
                  </Select>
                  <TextArea label="Next action" name="nextAction" rows={2} defaultValue={primary?.nextAction ?? ""} />
                  <Field label="Follow-up due (CT)" name="nextFollowUpAt" type="date" defaultValue={calendarDayKey(primary?.nextFollowUpAt ?? null)} />
                  {!primary ? <Field label="Relationship name" name="relationshipName" defaultValue={`${contact.name} · outreach`} /> : null}
                  <div>
                    <p className="mb-2 text-xs text-[#747976]">Associate campaigns</p>
                    <CheckboxGroup name="campaignIds" items={campaigns} selectedIds={[...linkedCampaigns.keys()]} />
                  </div>
                  <SubmitButton>Save relationship</SubmitButton>
                </form>
              </details>

              <details id="log-communication" className="rounded-2xl border border-white/8 bg-[#101214] p-6">
                <summary className="cursor-pointer font-display text-lg text-white">Log communication</summary>
                <form action={logContactCommunication.bind(null, contact.id)} className="mt-5 grid gap-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Select label="Activity" name="type" defaultValue="INTRODUCTION">
                      {Object.keys(activityTypeLabels).map((type) => (
                        <option key={type} value={type}>
                          {activityTypeLabels[type]}
                        </option>
                      ))}
                    </Select>
                    <Select label="Direction" name="direction" defaultValue="OUTBOUND">
                      <option value="OUTBOUND">Outbound</option>
                      <option value="INBOUND">Inbound</option>
                      <option value="INTERNAL">Internal</option>
                    </Select>
                  </div>
                  <TextArea label="What happened?" name="summary" rows={3} required />
                  <Select label="Campaign" name="campaignId">
                    <option value="">None</option>
                    {campaigns.map((campaign) => (
                      <option key={campaign.id} value={campaign.id}>
                        {campaign.name}
                      </option>
                    ))}
                  </Select>
                  <Field label="Update next action (optional)" name="nextAction" />
                  <Field label="Update follow-up due (optional)" name="nextFollowUpAt" type="date" />
                  <SubmitButton>Save communication</SubmitButton>
                </form>
              </details>

              <details id="product-interest" className="rounded-2xl border border-white/8 bg-[#101214] p-6">
                <summary className="cursor-pointer font-display text-lg text-white">Record product interest</summary>
                <form action={upsertContactProductInterest.bind(null, contact.id)} className="mt-5 grid gap-4">
                  <Select label="Product / brand" name="brandId" required>
                    <option value="">Choose…</option>
                    {brands.map((brand) => (
                      <option key={brand.id} value={brand.id}>
                        {brand.name}
                      </option>
                    ))}
                  </Select>
                  <Select label="Interest status" name="status" defaultValue="INTRODUCED">
                    {productInterestStatuses.map((status) => (
                      <option key={status} value={status}>
                        {productInterestStatusLabels[status]}
                      </option>
                    ))}
                  </Select>
                  <TextArea label="Evidence (required for Interested)" name="evidence" rows={2} />
                  <TextArea label="Notes" name="notes" rows={2} />
                  <SubmitButton>Save interest</SubmitButton>
                </form>
              </details>
            </>
          )}
        </div>
      </section>
    </div>
  );
}

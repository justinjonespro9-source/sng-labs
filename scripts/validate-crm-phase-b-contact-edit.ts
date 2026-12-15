/**
 * Owner-acceptance demo: minimal create → reopen → enrich → persist.
 * Local / non-Production only.
 */
import { resolve } from "node:path";
import { config as loadDotenv } from "dotenv";
import { PrismaClient } from "@prisma/client";
import { createEnrichedContact, upsertProductInterest } from "../lib/crm/contacts";

const PRODUCTION_HOST_FRAGMENT = "ep-snowy-star-awqzs6ol";

async function main() {
  const envFile = process.env.CRM_PHASE_B_ENV_FILE || ".env.phase1a.local";
  loadDotenv({ path: resolve(process.cwd(), envFile), override: true });
  const raw = process.env.DATABASE_URL;
  if (!raw) throw new Error("DATABASE_URL missing");
  const url = new URL(raw);
  if (url.hostname.includes(PRODUCTION_HOST_FRAGMENT)) throw new Error("REFUSE Production");

  const prisma = new PrismaClient();
  const stamp = Date.now();
  try {
    const org = await prisma.organization.findFirst({ where: { key: "org:team:minnesota-vikings" } });
    if (!org) throw new Error("Vikings org missing");
    const brand = await prisma.brand.findFirst({ where: { active: true }, orderBy: { name: "asc" } });
    const campaign = await prisma.campaign.findFirst({ orderBy: { name: "asc" } });
    if (!brand || !campaign) throw new Error("brand/campaign missing");

    const beforeContacts = await prisma.contact.count({ where: { organizationId: org.id } });

    const created = await createEnrichedContact(prisma, {
      name: `Owner Edit Demo ${stamp}`,
      organizationId: org.id,
      employmentStatus: "CURRENT",
      informationSource: "owner-acceptance",
    });
    if (!created.ok || !created.contact) throw new Error("create failed");
    const contactId = created.contact.id;

    const afterCreate = await prisma.contact.findUnique({ where: { id: contactId } });
    if (!afterCreate || afterCreate.email || afterCreate.title) throw new Error("expected minimal create");

    await prisma.contact.update({
      where: { id: contactId },
      data: {
        title: "Manager, Fan Experience",
        department: "Fan Experience",
        seniority: "MANAGER",
        email: `owner-edit-demo-${stamp}@example.invalid`,
        phone: "+1-612-555-0199",
        linkedInUrl: `https://www.linkedin.com/in/owner-edit-demo-${stamp}`,
        notes: "Enriched after initial create",
        preferences: "Email preferred",
        lastVerifiedAt: new Date(),
      },
    });

    const relationship = await prisma.relationship.create({
      data: {
        name: `${afterCreate.name} · outreach`,
        organizationId: org.id,
        contactId,
        stage: "INTRODUCED",
        nextAction: "Send ExactStat overview",
        nextFollowUpAt: new Date(Date.now() + 3 * 86400000),
        campaignLinks: { create: [{ campaignId: campaign.id, source: "OWNER_ACCEPTANCE" }] },
      },
    });

    await prisma.relationshipActivity.create({
      data: {
        relationshipId: relationship.id,
        contactId,
        campaignId: campaign.id,
        type: "INTRODUCTION",
        direction: "OUTBOUND",
        summary: "Introduced ExactStat via LinkedIn message (owner acceptance demo)",
      },
    });

    await upsertProductInterest(prisma, {
      contactId,
      brandId: brand.id,
      status: "INTRODUCED",
      notes: "Introduction logged; not marking Interested without evidence",
    });

    await prisma.relationship.update({
      where: { id: relationship.id },
      data: { stage: "CONNECTED", nextAction: "Schedule 20-min call", nextFollowUpAt: new Date(Date.now() + 5 * 86400000) },
    });

    const reloaded = await prisma.contact.findUnique({
      where: { id: contactId },
      include: {
        relationships: { include: { campaignLinks: true, activities: true } },
        productInterests: true,
        employmentHistory: true,
      },
    });
    if (!reloaded) throw new Error("contact disappeared");
    if (reloaded.id !== contactId) throw new Error("id changed");
    if (!reloaded.title || !reloaded.email || !reloaded.linkedInUrl) throw new Error("enrichment missing");
    if (reloaded.relationships.length !== 1) throw new Error("unexpected relationship duplication");
    if (reloaded.relationships[0]?.activities.length !== 1) throw new Error("activity missing");
    if (reloaded.relationships[0]?.campaignLinks.length !== 1) throw new Error("campaign link missing");
    if (reloaded.productInterests.length !== 1) throw new Error("product interest missing");

    const afterContacts = await prisma.contact.count({ where: { organizationId: org.id } });
    if (afterContacts !== beforeContacts + 1) throw new Error("duplicate contact created during edit path");

    console.log(
      JSON.stringify(
        {
          ok: true,
          contactId,
          contactPath: `/command-center/contacts/${contactId}`,
          organizationId: org.id,
          assertions: {
            minimalCreate: true,
            sameIdAfterEdit: true,
            enrichmentPersisted: true,
            introductionLogged: true,
            relationshipUpdated: reloaded.relationships[0]?.stage === "CONNECTED",
            campaignAssociated: true,
            productInterestRecorded: true,
            followUpSet: Boolean(reloaded.relationships[0]?.nextFollowUpAt),
            noDuplicateContact: true,
            relationshipHistoryPreserved: true,
          },
        },
        null,
        2,
      ),
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

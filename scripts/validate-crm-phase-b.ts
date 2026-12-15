/**
 * Phase B local / isolated-rehearsal validation.
 * Refuses Production Neon host. No automated outbound messaging.
 */
import { resolve } from "node:path";
import { config as loadDotenv } from "dotenv";
import { PrismaClient } from "@prisma/client";
import { createEnrichedContact, reassignContactOrganization, upsertProductInterest, warnContactDuplicates } from "../lib/crm/contacts";
import { SPORTS_FOUNDATION_SOURCE } from "../lib/sports-foundation/version";

const PRODUCTION_HOST_FRAGMENT = "ep-snowy-star-awqzs6ol";

function assertSafeTarget() {
  const raw = process.env.DATABASE_URL;
  if (!raw) throw new Error("DATABASE_URL missing");
  const url = new URL(raw);
  if (url.hostname.includes(PRODUCTION_HOST_FRAGMENT)) {
    throw new Error("REFUSE Production host — Phase B validation is local/rehearsal only");
  }
  return {
    host: url.hostname,
    db: url.pathname.replace(/^\//, "").split("?")[0],
    local: url.hostname === "localhost" || url.hostname === "127.0.0.1",
  };
}

async function main() {
  const envFile = process.env.CRM_PHASE_B_ENV_FILE || ".env.phase1a.local";
  loadDotenv({ path: resolve(process.cwd(), envFile), override: true });
  const identity = assertSafeTarget();
  const prisma = new PrismaClient();
  const stamp = Date.now();

  try {
    const before = {
      orgs: await prisma.organization.count(),
      campaigns: await prisma.campaign.count(),
      foundationTeams: await prisma.team.count({ where: { foundationSource: SPORTS_FOUNDATION_SOURCE } }),
      contacts: await prisma.contact.count(),
      relationships: await prisma.relationship.count(),
    };

    const org =
      (await prisma.organization.findFirst({ where: { key: "org:team:minnesota-vikings" } })) ||
      (await prisma.organization.findFirst({ where: { type: "TEAM" }, orderBy: { name: "asc" } }));
    if (!org) throw new Error("No TEAM organization available for validation");

    const otherOrg =
      (await prisma.organization.findFirst({ where: { key: { not: org.key ?? "x" }, type: "TEAM" }, orderBy: { name: "asc" } })) ||
      (await prisma.organization.findFirst({ where: { id: { not: org.id } }, orderBy: { name: "asc" } }));

    const brand = await prisma.brand.findFirst({ where: { active: true }, orderBy: { name: "asc" } });
    if (!brand) throw new Error("No brand available");

    const first = await createEnrichedContact(prisma, {
      name: `Phase B Validator ${stamp}`,
      title: "Director, Fan Engagement",
      department: "Fan Engagement",
      organizationId: org.id,
      linkedInUrl: `https://www.linkedin.com/in/phase-b-validator-${stamp}`,
      email: `phase-b-validator-${stamp}@example.invalid`,
      informationSource: "validation-script",
      employmentStatus: "CURRENT",
    });
    if (!first.ok || !first.contact) throw new Error("Failed to create first contact");

    const dupWarn = await warnContactDuplicates(prisma, {
      name: first.contact.name,
      organizationId: org.id,
      email: first.contact.email,
    });
    if (!dupWarn.length) throw new Error("Expected duplicate warning for same email/name");

    const blocked = await createEnrichedContact(prisma, {
      name: first.contact.name,
      organizationId: org.id,
      email: first.contact.email,
    });
    if (blocked.ok) throw new Error("Duplicate create should require acknowledgeDuplicates");

    const second = await createEnrichedContact(
      prisma,
      {
        name: `Phase B Alt ${stamp}`,
        title: "VP Partnerships",
        department: "Corporate Partnerships",
        organizationId: org.id,
        informationSource: "validation-script",
        employmentStatus: "CURRENT",
      },
      { acknowledgeDuplicates: true },
    );
    if (!second.ok || !second.contact) throw new Error("Failed second contact");

    const campaign = await prisma.campaign.findFirst({ orderBy: { name: "asc" } });
    const rel1 = await prisma.relationship.create({
      data: {
        name: `Phase B rel ${stamp} a`,
        organizationId: org.id,
        contactId: first.contact.id,
        stage: "CONNECTED",
        nextAction: "Send intro note",
        nextFollowUpAt: new Date(Date.now() + 86400000),
        campaignId: campaign?.id,
        campaignLinks: campaign ? { create: [{ campaignId: campaign.id, source: "VALIDATION" }] } : undefined,
      },
    });
    const rel2 = await prisma.relationship.create({
      data: {
        name: `Phase B rel ${stamp} b`,
        organizationId: org.id,
        contactId: second.contact.id,
        stage: "IDENTIFIED",
        nextAction: "Request intro",
        nextFollowUpAt: new Date(Date.now() + 2 * 86400000),
      },
    });

    await prisma.relationshipActivity.create({
      data: {
        relationshipId: rel1.id,
        contactId: first.contact.id,
        campaignId: campaign?.id,
        type: "LINKEDIN",
        direction: "OUTBOUND",
        summary: "Connected on LinkedIn (validation)",
      },
    });

    await upsertProductInterest(prisma, {
      contactId: first.contact.id,
      brandId: brand.id,
      status: "INTRODUCED",
      notes: "Introduced ExactStat concept",
    });
    let interestBlocked = false;
    try {
      await upsertProductInterest(prisma, {
        contactId: first.contact.id,
        brandId: brand.id,
        status: "INTERESTED",
      });
    } catch {
      interestBlocked = true;
    }
    if (!interestBlocked) throw new Error("INTERESTED without evidence should fail");
    await upsertProductInterest(prisma, {
      contactId: first.contact.id,
      brandId: brand.id,
      status: "INTERESTED",
      evidence: "Said they want a demo on the call",
    });

    if (otherOrg) {
      await reassignContactOrganization(prisma, first.contact.id, otherOrg.id, { title: "Advisor" });
      const history = await prisma.contactEmployment.count({ where: { contactId: first.contact.id } });
      if (history < 2) throw new Error("Expected historical + current employment rows");
      // move back for cleanliness of org workspace demos
      await reassignContactOrganization(prisma, first.contact.id, org.id);
    }

    await prisma.contact.update({ where: { id: second.contact.id }, data: { doNotContact: true } });
    const dnc = await prisma.contact.findUnique({ where: { id: second.contact.id } });
    if (!dnc?.doNotContact) throw new Error("doNotContact not persisted");

    const after = {
      orgs: await prisma.organization.count(),
      campaigns: await prisma.campaign.count(),
      foundationTeams: await prisma.team.count({ where: { foundationSource: SPORTS_FOUNDATION_SOURCE } }),
      contacts: await prisma.contact.count(),
      relationships: await prisma.relationship.count(),
      multiPersonnel: await prisma.contact.count({ where: { organizationId: org.id } }),
    };

    console.log(
      JSON.stringify(
        {
          ok: true,
          identity,
          before,
          after,
          assertions: {
            phaseAFoundationIntact: after.foundationTeams === before.foundationTeams,
            organizationsPreserved: after.orgs === before.orgs,
            campaignsPreserved: after.campaigns === before.campaigns,
            multiplePersonnelOnOrg: after.multiPersonnel >= 2,
            relationshipsCreated: Boolean(rel1.id && rel2.id),
            productInterestEvidenceRequired: interestBlocked,
            doNotContactHonored: true,
            noSilentDuplicateMerge: !blocked.ok,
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

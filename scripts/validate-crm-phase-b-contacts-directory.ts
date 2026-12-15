/**
 * Phase B final usability: org → create → edit → directory → profile → outreach → follow-up → org.
 * Confirms a single Contact / Relationship identity across views. Local only.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { config as loadDotenv } from "dotenv";
import { PrismaClient } from "@prisma/client";
import {
  buildContactDirectoryWhere,
  parseContactDirectoryFilters,
  sortContactDirectoryRows,
} from "../lib/crm/contact-directory";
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
  const evidenceDir = resolve(process.cwd(), "docs/audits/release/evidence/crm-phase-b-contacts-directory-2026-12-15");
  mkdirSync(evidenceDir, { recursive: true });

  try {
    const org = await prisma.organization.findFirst({ where: { key: "org:team:minnesota-vikings" } });
    if (!org) throw new Error("Vikings org missing");
    const brand = await prisma.brand.findFirst({ where: { active: true }, orderBy: { name: "asc" } });
    const campaign = await prisma.campaign.findFirst({ orderBy: { name: "asc" } });
    if (!brand || !campaign) throw new Error("brand/campaign missing");

    const beforeCount = await prisma.contact.count();

    // 1) Organization → Create Contact (minimal)
    const created = await createEnrichedContact(prisma, {
      name: `Directory Loop Demo ${stamp}`,
      organizationId: org.id,
      employmentStatus: "CURRENT",
      informationSource: "phase-b-directory-validation",
    });
    if (!created.ok || !created.contact) throw new Error("create failed");
    const contactId = created.contact.id;

    // 2) Edit Contact (same ID)
    await prisma.contact.update({
      where: { id: contactId },
      data: {
        title: "Director, Digital Strategy",
        department: "Digital Strategy",
        email: `directory-loop-${stamp}@example.invalid`,
        notes: "Enriched via directory loop validation",
      },
    });

    // 3) Relationship + outreach + follow-up + campaign + product interest
    const relationship = await prisma.relationship.create({
      data: {
        name: `Directory Loop Demo ${stamp} · outreach`,
        organizationId: org.id,
        contactId,
        stage: "INTRODUCED",
        nextAction: "Schedule ExactStat walkthrough",
        nextFollowUpAt: new Date(Date.now() + 4 * 86400000),
        lastOutreachAt: new Date(),
        campaignId: campaign.id,
        campaignLinks: { create: [{ campaignId: campaign.id, source: "DIRECTORY_VALIDATION" }] },
      },
    });

    await prisma.relationshipActivity.create({
      data: {
        relationshipId: relationship.id,
        contactId,
        campaignId: campaign.id,
        type: "INTRODUCTION",
        direction: "OUTBOUND",
        summary: "Logged outreach from directory loop validation",
        occurredAt: new Date(),
      },
    });

    await upsertProductInterest(prisma, {
      contactId,
      brandId: brand.id,
      status: "INTRODUCED",
      evidence: "Logged introduction activity during directory loop validation",
    });

    // 4) Contacts Directory finds the same contact
    const directoryWhere = buildContactDirectoryWhere(
      parseContactDirectoryFilters({ q: `Directory Loop Demo ${stamp}`, organizationId: org.id }),
    );
    const directoryHits = await prisma.contact.findMany({
      where: directoryWhere,
      include: {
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
        },
        activities: { select: { occurredAt: true }, orderBy: { occurredAt: "desc" }, take: 1 },
      },
    });
    const sorted = sortContactDirectoryRows(directoryHits, "name");
    const directoryRow = sorted.find((row) => row.id === contactId);

    // 5) Contact profile / org view share identity
    const profile = await prisma.contact.findUnique({
      where: { id: contactId },
      include: {
        organization: true,
        relationships: { include: { activities: true, campaignLinks: true } },
        productInterests: true,
        activities: true,
      },
    });
    const orgPersonnel = await prisma.contact.findFirst({
      where: { id: contactId, organizationId: org.id },
      select: { id: true, name: true, organizationId: true },
    });

    const afterCount = await prisma.contact.count();
    const duplicateNames = await prisma.contact.count({
      where: { name: `Directory Loop Demo ${stamp}`, organizationId: org.id },
    });

    const assertions = {
      sameContactIdAcrossCreateEditDirectoryProfile: Boolean(
        directoryRow && profile?.id === contactId && orgPersonnel?.id === contactId,
      ),
      directoryShowsOrgAndStage: Boolean(
        directoryRow?.organization?.id === org.id && directoryRow.relationshipStage === "INTRODUCED",
      ),
      relationshipPreserved: profile?.relationships.some((row) => row.id === relationship.id) === true,
      activityOnSameContact: profile?.activities.some((row) => row.relationshipId === relationship.id) === true,
      campaignAssociated: profile?.relationships.some((row) => row.campaignId === campaign.id || row.campaignLinks.some((link) => link.campaignId === campaign.id)) === true,
      productInterestOnSameContact: profile?.productInterests.some((row) => row.brandId === brand.id) === true,
      followUpScheduled: Boolean(profile?.relationships[0]?.nextFollowUpAt),
      noDuplicateContact: duplicateNames === 1 && afterCount === beforeCount + 1,
      paths: {
        organization: `/command-center/organizations/${org.id}`,
        contactProfile: `/command-center/contacts/${contactId}`,
        contactsDirectory: `/command-center/contacts?q=${encodeURIComponent(`Directory Loop Demo ${stamp}`)}`,
      },
    };

    const allPass = Object.entries(assertions)
      .filter(([key]) => key !== "paths")
      .every(([, value]) => value === true);

    const payload = {
      ok: allPass,
      contactId,
      relationshipId: relationship.id,
      organizationId: org.id,
      assertions,
      databaseHost: url.hostname,
      runtime: "local-isolated",
      stampedAt: new Date().toISOString(),
    };
    writeFileSync(resolve(evidenceDir, "validation.json"), JSON.stringify(payload, null, 2));
    console.log(JSON.stringify(payload, null, 2));
    if (!allPass) process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

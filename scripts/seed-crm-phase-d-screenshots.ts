/**
 * Local-only screenshot fixtures for Phase D BD queue. Hard-refuses Production.
 */
import { resolve } from "node:path";
import { config as loadDotenv } from "dotenv";
import { PrismaClient } from "@prisma/client";

const PRODUCTION_HOST_FRAGMENT = "ep-snowy-star-awqzs6ol";
const PREFIX = "phase-d-shot";

async function main() {
  loadDotenv({ path: resolve(process.cwd(), process.env.CRM_PHASE_D_ENV_FILE || ".env.phase1a.local"), override: true });
  const raw = process.env.DATABASE_URL;
  if (!raw) throw new Error("DATABASE_URL missing");
  const url = new URL(raw);
  if (url.hostname.includes(PRODUCTION_HOST_FRAGMENT)) throw new Error("REFUSE Production");
  if (!["localhost", "127.0.0.1"].includes(url.hostname)) {
    throw new Error(`REFUSE non-local host for screenshots: ${url.hostname}`);
  }

  const prisma = new PrismaClient();
  const stamp = Date.now();
  const now = new Date();
  const yesterday = new Date(now.getTime() - 86400000);
  const tomorrow = new Date(now.getTime() + 86400000);
  const nextWeek = new Date(now.getTime() + 7 * 86400000);

  try {
    const oldOrgs = await prisma.organization.findMany({
      where: { key: { startsWith: PREFIX } },
      select: { id: true },
    });
    const orgIds = oldOrgs.map((o) => o.id);
    if (orgIds.length) {
      const rels = await prisma.relationship.findMany({
        where: { organizationId: { in: orgIds } },
        select: { id: true },
      });
      const rids = rels.map((r) => r.id);
      if (rids.length) {
        await prisma.relationshipActivity.deleteMany({ where: { relationshipId: { in: rids } } });
        await prisma.growthAction.deleteMany({ where: { relationshipId: { in: rids } } });
        await prisma.relationship.deleteMany({ where: { id: { in: rids } } });
      }
      await prisma.contact.deleteMany({ where: { organizationId: { in: orgIds } } });
      await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
    }

    const org = await prisma.organization.create({
      data: {
        key: `${PREFIX}:org:${stamp}`,
        name: `${PREFIX} ExactStat Operator`,
        type: "PARTNER",
        notes: PREFIX,
      },
    });
    const media = await prisma.organization.create({
      data: {
        key: `${PREFIX}:media:${stamp}`,
        name: `${PREFIX} VoteYourCast Studio`,
        type: "MEDIA",
        notes: PREFIX,
      },
    });
    const contact = await prisma.contact.create({
      data: {
        name: `${PREFIX} Decision Maker`,
        organizationId: org.id,
        employmentStatus: "CURRENT",
        informationSource: PREFIX,
        linkedInUrl: "https://www.linkedin.com/in/example",
      },
    });
    const mediaContact = await prisma.contact.create({
      data: {
        name: `${PREFIX} Producer`,
        organizationId: media.id,
        employmentStatus: "CURRENT",
        informationSource: PREFIX,
      },
    });

    await prisma.relationship.create({
      data: {
        name: `${PREFIX} overdue follow-up`,
        organizationId: org.id,
        contactId: contact.id,
        stage: "INTRODUCED",
        nextAction: "Send ExactStat follow-up",
        nextFollowUpAt: yesterday,
      },
    });
    await prisma.relationship.create({
      data: {
        name: `${PREFIX} today call`,
        organizationId: org.id,
        contactId: contact.id,
        stage: "INTERESTED",
        nextAction: "Call about ExactStat demo",
        nextFollowUpAt: now,
      },
    });
    await prisma.relationship.create({
      data: {
        name: `${PREFIX} upcoming intro`,
        organizationId: media.id,
        contactId: mediaContact.id,
        stage: "CONNECTED",
        nextAction: "VoteYourCast intro call",
        nextFollowUpAt: tomorrow,
      },
    });
    await prisma.relationship.create({
      data: {
        name: `${PREFIX} unscheduled research`,
        organizationId: media.id,
        stage: "IDENTIFIED",
        nextAction: "Identify entertainment decision-maker",
        nextFollowUpAt: null,
      },
    });
    const awaiting = await prisma.relationship.create({
      data: {
        name: `${PREFIX} awaiting response`,
        organizationId: org.id,
        contactId: contact.id,
        stage: "INTRODUCED",
        nextAction: null,
        nextFollowUpAt: null,
      },
    });
    await prisma.relationshipActivity.create({
      data: {
        relationshipId: awaiting.id,
        contactId: contact.id,
        type: "INTRODUCTION",
        direction: "OUTBOUND",
        summary: "Introduced ExactStat — awaiting reply",
      },
    });
    await prisma.relationship.create({
      data: {
        name: `${PREFIX} meeting`,
        organizationId: org.id,
        contactId: contact.id,
        stage: "MEETING_SCHEDULED",
        nextAction: "Prepare ExactStat demo agenda",
        nextFollowUpAt: nextWeek,
      },
    });

    console.log(JSON.stringify({ ok: true, org: org.id, media: media.id, prefix: PREFIX }));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

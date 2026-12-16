/**
 * Phase D Daily BD Queue local / isolated-rehearsal validation.
 * Refuses Production. Creates fictional fixtures; cleans them up.
 */
import { resolve } from "node:path";
import { config as loadDotenv } from "dotenv";
import { PrismaClient } from "@prisma/client";
import { loadBdQueue } from "../lib/crm/bd-queue";
import { parseBdQueueFilters } from "../lib/crm/bd-queue-filters";
import { classifyDueAt } from "../lib/crm/bd-queue-rules";
import { EXPECTED_PORTFOLIO_BRAND_COUNT, listCrmBrandOptions } from "../lib/command-center/crm-brands";
import { commercialLanes } from "../lib/crm/commercial-lanes";

const PRODUCTION_HOST_FRAGMENT = "ep-snowy-star-awqzs6ol";
const PREFIX = "phase-d-validation";

function assertSafe() {
  const raw = process.env.DATABASE_URL;
  if (!raw) throw new Error("DATABASE_URL missing");
  const url = new URL(raw);
  if (url.hostname.includes(PRODUCTION_HOST_FRAGMENT)) {
    throw new Error("REFUSE Production host");
  }
  return { host: url.hostname, db: url.pathname.replace(/^\//, "").split("?")[0] };
}

async function main() {
  loadDotenv({ path: resolve(process.cwd(), process.env.CRM_PHASE_D_ENV_FILE || ".env.phase1a.local"), override: true });
  const identity = assertSafe();
  const prisma = new PrismaClient();
  const stamp = Date.now();
  const failures: string[] = [];
  const pass = (name: string, ok: boolean, detail?: string) => {
    if (ok) console.log(`PASS ${name}${detail ? ` — ${detail}` : ""}`);
    else {
      failures.push(name);
      console.error(`FAIL ${name}${detail ? ` — ${detail}` : ""}`);
    }
  };

  const orgIds: string[] = [];
  const contactIds: string[] = [];
  const relationshipIds: string[] = [];
  const actionIds: string[] = [];

  try {
    console.log(JSON.stringify({ phase: "D", identity, lanes: commercialLanes.length }));
    const brands = await listCrmBrandOptions(prisma);
    pass("nine_brands", brands.length === EXPECTED_PORTFOLIO_BRAND_COUNT);

    const now = new Date();
    const yesterday = new Date(now.getTime() - 86400000);
    const tomorrow = new Date(now.getTime() + 86400000);

    const org = await prisma.organization.create({
      data: { key: `${PREFIX}:org:${stamp}`, name: `${PREFIX} Org ${stamp}`, type: "PARTNER", notes: PREFIX },
    });
    orgIds.push(org.id);

    const media = await prisma.organization.create({
      data: { key: `${PREFIX}:media:${stamp}`, name: `${PREFIX} Studio ${stamp}`, type: "MEDIA", notes: PREFIX },
    });
    orgIds.push(media.id);

    const contact = await prisma.contact.create({
      data: {
        name: `${PREFIX} Contact ${stamp}`,
        organizationId: org.id,
        employmentStatus: "CURRENT",
        informationSource: PREFIX,
      },
    });
    contactIds.push(contact.id);

    const dnc = await prisma.contact.create({
      data: {
        name: `${PREFIX} DNC ${stamp}`,
        organizationId: org.id,
        doNotContact: true,
        employmentStatus: "CURRENT",
        informationSource: PREFIX,
      },
    });
    contactIds.push(dnc.id);

    const overdueRel = await prisma.relationship.create({
      data: {
        name: `${PREFIX} overdue ${stamp}`,
        organizationId: org.id,
        contactId: contact.id,
        stage: "INTRODUCED",
        nextAction: "Send ExactStat follow-up",
        nextFollowUpAt: yesterday,
      },
    });
    relationshipIds.push(overdueRel.id);

    const todayRel = await prisma.relationship.create({
      data: {
        name: `${PREFIX} today ${stamp}`,
        organizationId: org.id,
        contactId: contact.id,
        stage: "INTERESTED",
        nextAction: "Call about demo",
        nextFollowUpAt: now,
      },
    });
    relationshipIds.push(todayRel.id);

    const upcomingRel = await prisma.relationship.create({
      data: {
        name: `${PREFIX} upcoming ${stamp}`,
        organizationId: media.id,
        stage: "CONNECTED",
        nextAction: "VoteYourCast intro",
        nextFollowUpAt: tomorrow,
      },
    });
    relationshipIds.push(upcomingRel.id);

    const unscheduledRel = await prisma.relationship.create({
      data: {
        name: `${PREFIX} unscheduled ${stamp}`,
        organizationId: media.id,
        stage: "IDENTIFIED",
        nextAction: "Research decision-maker",
        nextFollowUpAt: null,
      },
    });
    relationshipIds.push(unscheduledRel.id);

    await prisma.relationshipActivity.create({
      data: {
        relationshipId: overdueRel.id,
        contactId: contact.id,
        type: "INTRODUCTION",
        direction: "OUTBOUND",
        summary: "Introduced ExactStat",
        occurredAt: yesterday,
      },
    });

    const awaitingOnly = await prisma.relationship.create({
      data: {
        name: `${PREFIX} awaiting ${stamp}`,
        organizationId: org.id,
        contactId: contact.id,
        stage: "INTRODUCED",
        nextAction: null,
        nextFollowUpAt: null,
      },
    });
    relationshipIds.push(awaitingOnly.id);
    await prisma.relationshipActivity.create({
      data: {
        relationshipId: awaitingOnly.id,
        contactId: contact.id,
        type: "INTRODUCTION",
        direction: "OUTBOUND",
        summary: "Awaiting response path",
      },
    });

    const action = await prisma.growthAction.create({
      data: {
        title: "Send ExactStat follow-up",
        relationshipId: overdueRel.id,
        status: "OPEN",
        dueAt: yesterday,
        rationale: "Duplicate of relationship next action — should dedupe",
      },
    });
    actionIds.push(action.id);

    const distinctAction = await prisma.growthAction.create({
      data: {
        title: `${PREFIX} Prepare one-pager`,
        relationshipId: overdueRel.id,
        status: "OPEN",
        dueAt: tomorrow,
      },
    });
    actionIds.push(distinctAction.id);

    const dncRel = await prisma.relationship.create({
      data: {
        name: `${PREFIX} dnc conflict ${stamp}`,
        organizationId: org.id,
        contactId: dnc.id,
        stage: "INTRODUCED",
        nextAction: "Should surface as DNC conflict",
        nextFollowUpAt: yesterday,
      },
    });
    relationshipIds.push(dncRel.id);

    const queue = await loadBdQueue(
      prisma,
      parseBdQueueFilters({ q: PREFIX, section: "all_commitments", upcomingRange: "30" }),
      now,
    );

    pass("overdue_present", queue.summary.overdueCommitments >= 1);
    pass("today_present", queue.summary.dueToday >= 1);
    pass("upcoming_present", queue.summary.upcoming >= 1);
    pass("unscheduled_present", queue.summary.unscheduled >= 1);
    pass("awaiting_informational", queue.summary.awaitingResponses >= 1);
    pass(
      "dedupe_matching_growth_action",
      !queue.commitments.some((row) => row.sourceId === `GROWTH_ACTION:${action.id}`) &&
        queue.commitments.some((row) => row.sourceId === `GROWTH_ACTION:${distinctAction.id}`),
    );
    pass(
      "suggestion_vs_commitment_labeled",
      queue.awaiting.every((row) => !row.persisted) && queue.commitments.every((row) => row.persisted),
    );
    pass("non_sports_media_visible", queue.commitments.some((row) => row.organizationId === media.id));
    pass("later_today_not_overdue_rule", classifyDueAt(now, now) === "today");
    pass("six_lanes", commercialLanes.length === 6);
    pass(
      "dnc_commitment_surfaced_with_conflict",
      queue.commitments.some(
        (row) =>
          row.relationshipId === dncRel.id &&
          row.contactDoNotContact &&
          row.context.toLowerCase().includes("do-not-contact"),
      ),
    );
    pass(
      "dnc_not_in_suggestions",
      !queue.suggestions.some((row) => row.contactId === dnc.id) &&
        !queue.awaiting.some((row) => row.contactId === dnc.id),
    );

    // Complete distinct action and ensure completed section sees it
    await prisma.growthAction.update({
      data: { status: "DONE", completedAt: now },
      where: { id: distinctAction.id },
    });
    const completedQueue = await loadBdQueue(
      prisma,
      parseBdQueueFilters({ q: PREFIX, section: "completed", period: "today" }),
      now,
    );
    pass(
      "completion_updates_queue",
      completedQueue.completed.some((row) => row.sourceId.includes(distinctAction.id)),
    );
  } finally {
    if (actionIds.length) await prisma.growthAction.deleteMany({ where: { id: { in: actionIds } } });
    if (relationshipIds.length) {
      await prisma.relationshipActivity.deleteMany({ where: { relationshipId: { in: relationshipIds } } });
      await prisma.relationship.deleteMany({ where: { id: { in: relationshipIds } } });
    }
    if (contactIds.length) await prisma.contact.deleteMany({ where: { id: { in: contactIds } } });
    if (orgIds.length) await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
    await prisma.$disconnect();
  }

  if (failures.length) {
    console.error(JSON.stringify({ ok: false, failures }));
    process.exit(1);
  }
  console.log(JSON.stringify({ ok: true, failures: [] }));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

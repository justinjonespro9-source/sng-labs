/**
 * Corporate Compliance V1 validation on local / isolated rehearsal databases.
 * Refuses Production. Creates "compliance-validation:" fixtures and removes them afterwards.
 * Also runs the idempotent seed twice and checks the seeded SNG Labs LLC facts.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { config as loadDotenv } from "dotenv";
import { PrismaClient } from "@prisma/client";
import { getTodayReadModel } from "../lib/command-center/today";
import { getComplianceDashboard, getComplianceObligationDetail } from "../lib/compliance/queries";
import { centralDaysUntil } from "../lib/compliance/rules";
import { loadCorporateFacts, seedCorporateCompliance } from "../lib/compliance/seed";
import {
  addComplianceOccurrence,
  completeComplianceOccurrence,
  createComplianceObligation,
  markComplianceOccurrenceNotApplicable,
  updateComplianceObligation,
  verifyComplianceOccurrence,
} from "../lib/compliance/store";
import { addCentralDays, centralDayKey, centralWallTimeToDate, startOfCentralDay } from "../lib/growth/time";

const PRODUCTION_HOST_FRAGMENT = "ep-snowy-star-awqzs6ol";
const PREFIX = "compliance-validation";

const protectedCounts = async (prisma: PrismaClient) => ({
  brand: await prisma.brand.count(),
  organization: await prisma.organization.count(),
  contact: await prisma.contact.count(),
  relationship: await prisma.relationship.count(),
  relationshipActivity: await prisma.relationshipActivity.count(),
  growthAction: await prisma.growthAction.count(),
  campaign: await prisma.campaign.count(),
  socialAccount: await prisma.socialAccount.count(),
  contentDraft: await prisma.contentDraft.count(),
  publication: await prisma.publication.count(),
  growthEvent: await prisma.growthEvent.count(),
  sport: await prisma.sport.count(),
  league: await prisma.league.count(),
  team: await prisma.team.count(),
  user: await prisma.user.count(),
});

async function main() {
  loadDotenv({ path: resolve(process.cwd(), process.env.COMPLIANCE_ENV_FILE || ".env.phase1a.local"), override: true });
  const raw = process.env.DATABASE_URL;
  if (!raw) throw new Error("DATABASE_URL missing");
  const url = new URL(raw);
  if (url.hostname.includes(PRODUCTION_HOST_FRAGMENT)) throw new Error("REFUSE Production host");
  const prisma = new PrismaClient();
  const failures: string[] = [];
  const pass = (name: string, ok: boolean, detail?: string) => {
    if (ok) console.log(`PASS ${name}${detail ? ` — ${detail}` : ""}`);
    else {
      failures.push(name);
      console.error(`FAIL ${name}${detail ? ` — ${detail}` : ""}`);
    }
  };
  const fixtureKeys: string[] = [];
  const stamp = Date.now();
  const key = (name: string) => {
    const value = `${PREFIX}:${name}:${stamp}`;
    fixtureKeys.push(value);
    return value;
  };

  try {
    console.log(JSON.stringify({ host: url.hostname, db: url.pathname.slice(1) }));
    const before = await protectedCounts(prisma);
    const actor = await prisma.user.findFirst({ where: { role: { in: ["OWNER", "ADMIN"] } }, select: { id: true } });
    const actorId = actor?.id ?? (await prisma.user.findFirstOrThrow({ select: { id: true } })).id;
    const now = new Date();
    const base = { recurrence: "ANNUAL" as const, category: "OTHER" as const, documentReferences: [] };

    // Seed idempotency and seeded facts (expected values come from the private facts file, never from source)
    const facts = loadCorporateFacts();
    const firstSeed = await seedCorporateCompliance(prisma, facts);
    const secondSeed = await seedCorporateCompliance(prisma, facts);
    pass("seed_second_run_creates_nothing", secondSeed.created.length === 0, `first created ${firstSeed.created.length}, second skipped ${secondSeed.skipped.length}`);
    const mn = await prisma.complianceObligation.findUniqueOrThrow({ where: { key: "sng-labs-llc:mn-annual-renewal" }, include: { occurrences: true } });
    const renewal = facts.annualRenewal;
    const doneRow = mn.occurrences.find((row) => row.periodLabel === renewal.completedPeriod);
    const nextRow = mn.occurrences.find((row) => row.periodLabel === renewal.nextPeriod);
    pass("seed_mn_reference", mn.filingReference?.includes(facts.stateFileNumber) === true && mn.brandId === null);
    pass("seed_mn_completed", doneRow?.status === "COMPLETED" && centralDayKey(doneRow.completedAt!) === renewal.completedOn && doneRow.feePaidCents === renewal.feeCents);
    pass("seed_mn_next_due", nextRow?.status === "UPCOMING" && centralDayKey(nextRow.dueDate!) === renewal.nextDueDate && nextRow.generatedFromId === doneRow?.id && Boolean(nextRow.verificationSource));
    pass("seed_mn_single_series", mn.occurrences.filter((row) => row.periodLabel === renewal.nextPeriod).length === 1);
    const boi = await prisma.complianceObligation.findUniqueOrThrow({ where: { key: "sng-labs-llc:federal-boi-report" }, include: { occurrences: true } });
    pass("seed_boi_not_applicable", boi.occurrences.length === 1 && boi.occurrences[0].status === "NOT_APPLICABLE");
    const naics = await prisma.complianceObligation.findUniqueOrThrow({ where: { key: "sng-labs-llc:naics-confirmation" }, include: { occurrences: true } });
    pass("seed_naics_needs_verification", naics.occurrences.every((row) => row.status === "NEEDS_VERIFICATION" && row.verificationSource === null));
    const taxKeys = ["federal-income-tax-return", "minnesota-income-tax-return", "estimated-tax-payments", "contractor-information-returns", "mn-sales-and-use-tax", "payroll-tax-obligations"].map((name) => `sng-labs-llc:${name}`);
    const tax = await prisma.complianceOccurrence.findMany({ where: { obligation: { key: { in: taxKeys } } } });
    pass("seed_tax_conditional", tax.length === taxKeys.length * 2 && tax.every((row) => row.status === "NEEDS_VERIFICATION" && row.dueDate === null), `${tax.length} occurrences`);
    const portfolio = await prisma.complianceObligation.findMany({ where: { OR: [{ key: { startsWith: "domain:" } }, { key: { startsWith: "patent:" } }] }, include: { occurrences: true } });
    pass(
      "seed_portfolio_no_invented_facts",
      portfolio.every((row) => row.filingReference === null && row.filingFeeCents === null && row.occurrences.every((occ) => occ.dueDate === null && occ.status === "NEEDS_VERIFICATION")),
      `${portfolio.filter((row) => row.category === "DOMAIN").length} domains, ${portfolio.filter((row) => row.category === "PATENT").length} patents`,
    );
    const domainTitles = (await prisma.complianceObligation.findMany({ where: { category: "DOMAIN" }, select: { title: true } })).map((row) => row.title);
    pass("seed_owner_confirmed_domains", ["exact-stat.com", "snglabs.com"].every((host) => domainTitles.filter((title) => title.includes(host)).length === 1));

    // Owner edits survive a re-seed
    const ownerMarker = `owner-edit-${stamp}`;
    const originalNotes = naics.notes;
    await prisma.complianceObligation.update({ where: { id: naics.id }, data: { notes: ownerMarker } });
    const reseed = await seedCorporateCompliance(prisma, facts);
    const afterReseed = await prisma.complianceObligation.findUniqueOrThrow({ where: { id: naics.id }, include: { occurrences: true } });
    pass("seed_preserves_owner_edits", reseed.created.length === 0 && afterReseed.notes === ownerMarker && afterReseed.occurrences.length === naics.occurrences.length);
    await prisma.complianceObligation.update({ where: { id: naics.id }, data: { notes: originalNotes } });

    // Annual completion generates exactly one projected successor
    const annualDue = centralWallTimeToDate(2027, 12, 31);
    const annual = await createComplianceObligation(prisma, actorId, { ...base, title: `${PREFIX} annual` }, { periodLabel: "2027", dueDate: annualDue, verificationSource: "fixture" });
    await prisma.complianceObligation.update({ where: { id: annual.obligation.id }, data: { key: key("annual") } });
    pass("create_verified_is_upcoming", annual.occurrence.status === "UPCOMING");
    const completedAt = centralWallTimeToDate(2027, 12, 20);
    const [first, second] = await Promise.all([
      completeComplianceOccurrence(prisma, actorId, { occurrenceId: annual.occurrence.id, completedAt }),
      completeComplianceOccurrence(prisma, actorId, { occurrenceId: annual.occurrence.id, completedAt }),
    ]);
    const annualRows = await prisma.complianceOccurrence.findMany({ where: { obligationId: annual.obligation.id } });
    const successor = annualRows.find((row) => row.generatedFromId === annual.occurrence.id);
    pass("concurrent_completion_single_successor", annualRows.length === 2 && [first, second].filter((row) => row.alreadyCompleted).length === 1);
    pass("annual_successor_projected", successor?.status === "NEEDS_VERIFICATION" && centralDayKey(successor.dueDate!) === "2028-12-31" && successor.periodLabel === "2028");
    const original = annualRows.find((row) => row.id === annual.occurrence.id);
    pass("completed_history_preserved", original?.status === "COMPLETED" && centralDayKey(original.completedAt!) === "2027-12-20" && centralDayKey(original.dueDate!) === "2027-12-31");
    const repeat = await completeComplianceOccurrence(prisma, actorId, { occurrenceId: annual.occurrence.id, completedAt });
    pass("repeat_completion_noop", repeat.alreadyCompleted && (await prisma.complianceOccurrence.count({ where: { obligationId: annual.obligation.id } })) === 2);

    // Verify successor then complete with owner-entered next date
    await verifyComplianceOccurrence(prisma, actorId, { occurrenceId: successor!.id, dueDate: centralWallTimeToDate(2028, 12, 29), verificationSource: "fixture authority notice" });
    const verified = await prisma.complianceOccurrence.findUniqueOrThrow({ where: { id: successor!.id } });
    pass("verify_sets_upcoming_and_date", verified.status === "UPCOMING" && centralDayKey(verified.dueDate!) === "2028-12-29");
    let missingSource = false;
    try {
      await verifyComplianceOccurrence(prisma, actorId, { occurrenceId: successor!.id, dueDate: null, verificationSource: " " });
    } catch {
      missingSource = true;
    }
    pass("verify_requires_source", missingSource);
    const ownerNext = await completeComplianceOccurrence(prisma, actorId, { occurrenceId: successor!.id, completedAt: centralWallTimeToDate(2028, 12, 1), nextDueDate: centralWallTimeToDate(2029, 12, 31) });
    const ownerNextRow = await prisma.complianceOccurrence.findUniqueOrThrow({ where: { id: ownerNext.nextOccurrenceId! } });
    pass("owner_next_date_verified", ownerNextRow.status === "UPCOMING" && Boolean(ownerNextRow.verificationSource) && centralDayKey(ownerNextRow.dueDate!) === "2029-12-31");

    // Duplicate guards: open sibling and same-date collision
    const sibling = await createComplianceObligation(prisma, actorId, { ...base, title: `${PREFIX} sibling` }, { periodLabel: "2027", dueDate: centralWallTimeToDate(2027, 6, 30), verificationSource: "fixture" });
    await prisma.complianceObligation.update({ where: { id: sibling.obligation.id }, data: { key: key("sibling") } });
    await addComplianceOccurrence(prisma, actorId, sibling.obligation.id, { periodLabel: "2028", dueDate: centralWallTimeToDate(2028, 6, 30), verificationSource: "fixture" });
    const siblingResult = await completeComplianceOccurrence(prisma, actorId, { occurrenceId: sibling.occurrence.id, completedAt });
    pass("open_sibling_blocks_generation", siblingResult.nextOccurrenceId === null && siblingResult.nextSkippedReason === "an open occurrence already exists");
    let duplicateDate = false;
    try {
      await addComplianceOccurrence(prisma, actorId, sibling.obligation.id, { dueDate: centralWallTimeToDate(2028, 6, 30) });
    } catch {
      duplicateDate = true;
    }
    pass("duplicate_due_date_rejected", duplicateDate);

    // Monthly / quarterly / custom / one-time cadence
    const cadence = async (name: string, recurrence: "MONTHLY" | "QUARTERLY" | "CUSTOM" | "ONE_TIME", due: Date, interval?: number) => {
      const created = await createComplianceObligation(prisma, actorId, { ...base, recurrence, recurrenceIntervalMonths: interval ?? null, title: `${PREFIX} ${name}` }, { dueDate: due, verificationSource: "fixture" });
      await prisma.complianceObligation.update({ where: { id: created.obligation.id }, data: { key: key(name) } });
      const result = await completeComplianceOccurrence(prisma, actorId, { occurrenceId: created.occurrence.id, completedAt });
      return result.nextOccurrenceId ? prisma.complianceOccurrence.findUniqueOrThrow({ where: { id: result.nextOccurrenceId } }) : null;
    };
    pass("monthly_month_end", centralDayKey((await cadence("monthly", "MONTHLY", centralWallTimeToDate(2028, 1, 31)))!.dueDate!) === "2028-02-29");
    pass("quarterly_rollover", centralDayKey((await cadence("quarterly", "QUARTERLY", centralWallTimeToDate(2027, 11, 15)))!.dueDate!) === "2028-02-15");
    pass("custom_interval", centralDayKey((await cadence("custom", "CUSTOM", centralWallTimeToDate(2027, 9, 30), 6))!.dueDate!) === "2028-03-31");
    pass("one_time_no_successor", (await cadence("one-time", "ONE_TIME", centralWallTimeToDate(2027, 9, 30))) === null);
    let customInvalid = false;
    try {
      await createComplianceObligation(prisma, actorId, { ...base, recurrence: "CUSTOM", recurrenceIntervalMonths: null, title: `${PREFIX} bad custom` }, {});
    } catch {
      customInvalid = true;
    }
    pass("custom_requires_interval", customInvalid);

    // Not applicable + completion guard
    const na = await createComplianceObligation(prisma, actorId, { ...base, recurrence: "ONE_TIME", title: `${PREFIX} na` }, {});
    await prisma.complianceObligation.update({ where: { id: na.obligation.id }, data: { key: key("na") } });
    pass("undated_create_needs_verification", na.occurrence.status === "NEEDS_VERIFICATION");
    await markComplianceOccurrenceNotApplicable(prisma, actorId, { occurrenceId: na.occurrence.id, reason: "fixture exemption" });
    let naBlocked = false;
    try {
      await completeComplianceOccurrence(prisma, actorId, { occurrenceId: na.occurrence.id, completedAt });
    } catch {
      naBlocked = true;
    }
    pass("not_applicable_blocks_completion", naBlocked);

    // Update audit
    await updateComplianceObligation(prisma, actorId, na.obligation.id, { ...base, recurrence: "ONE_TIME", title: `${PREFIX} na renamed`, jurisdiction: "Minnesota" });

    // Audit history
    const detail = await getComplianceObligationDetail(prisma, annual.obligation.id);
    const actions = detail!.auditEvents.map((event) => event.action);
    pass("audit_annual_history", actions.filter((action) => action === "compliance.occurrence.completed").length === 2 && actions.includes("compliance.obligation.created") && actions.includes("compliance.occurrence.verified"), actions.join(","));
    const naAudit = await prisma.auditEvent.findMany({ where: { entityId: na.obligation.id }, select: { action: true, actorId: true } });
    pass("audit_na_and_update", naAudit.some((row) => row.action === "compliance.occurrence.not_applicable") && naAudit.some((row) => row.action === "compliance.obligation.updated") && naAudit.every((row) => row.actorId === actorId));

    // Today read model and dashboard: overdue fixture surfaces once, pinned to the window start
    const overdue = await createComplianceObligation(prisma, actorId, { ...base, recurrence: "ONE_TIME", title: `${PREFIX} overdue` }, { dueDate: startOfCentralDay(addCentralDays(now, -3)), verificationSource: "fixture" });
    await prisma.complianceObligation.update({ where: { id: overdue.obligation.id }, data: { key: key("overdue") } });
    const soon = await createComplianceObligation(prisma, actorId, { ...base, recurrence: "ONE_TIME", title: `${PREFIX} soon` }, { dueDate: startOfCentralDay(addCentralDays(now, 5)), verificationSource: "fixture" });
    await prisma.complianceObligation.update({ where: { id: soon.obligation.id }, data: { key: key("soon") } });
    const from = now;
    const to = addCentralDays(now, 14);
    const today = await getTodayReadModel(prisma, { from, to });
    const complianceItems = today.filter((item) => item.sourceType === "COMPLIANCE_OBLIGATION");
    const overdueItem = complianceItems.find((item) => item.sourceId === overdue.occurrence.id);
    const soonItem = complianceItems.find((item) => item.sourceId === soon.occurrence.id);
    pass("today_includes_overdue_pinned", overdueItem?.status === "OVERDUE" && overdueItem.startsAt === from.toISOString());
    pass("today_includes_due_soon", soonItem?.status === "DUE_SOON");
    pass("today_unique_ids", new Set(today.map((item) => item.id)).size === today.length);
    pass("today_excludes_completed", !complianceItems.some((item) => item.sourceId === annual.occurrence.id));
    const dashboard = await getComplianceDashboard(prisma, now);
    pass("dashboard_overdue_bucket", dashboard.buckets.overdue.some((row) => row.id === overdue.occurrence.id));
    pass("dashboard_due30_bucket", dashboard.buckets.dueWithin30.some((row) => row.id === soon.occurrence.id) && centralDaysUntil(soon.occurrence.dueDate!, now) === 5);
    pass("dashboard_mn_next_tracked", dashboard.rows.some((row) => row.id === nextRow?.id));

    // Authorization: every exported server action enforces the owner/admin check
    const actionsSource = readFileSync(resolve(process.cwd(), "lib/command-center/compliance-actions.ts"), "utf8");
    const exported = actionsSource.match(/export async function \w+/g) ?? [];
    const guarded = actionsSource.match(/await requireComplianceEditor\(\)/g) ?? [];
    pass("actions_all_guarded", exported.length > 0 && exported.length === guarded.length, `${exported.length} actions / ${guarded.length} guards`);

    const after = await protectedCounts(prisma);
    pass("protected_data_unchanged", JSON.stringify(before) === JSON.stringify(after), JSON.stringify(after));
  } finally {
    const fixtures = await prisma.complianceObligation.findMany({ where: { OR: [{ key: { startsWith: `${PREFIX}:` } }, { title: { startsWith: PREFIX } }] }, select: { id: true } });
    const ids = fixtures.map((row) => row.id);
    await prisma.auditEvent.deleteMany({ where: { entityType: "ComplianceObligation", entityId: { in: ids } } });
    await prisma.complianceObligation.deleteMany({ where: { id: { in: ids } } });
    console.log(JSON.stringify({ cleanedFixtures: ids.length }));
    await prisma.$disconnect();
  }
  if (failures.length) {
    console.error(`FAILURES: ${failures.join(", ")}`);
    process.exit(1);
  }
  console.log("ALL PASS");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

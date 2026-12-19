/**
 * Read-only post-cutover verification of Compliance V1 seeded state and read models.
 * Never mutates. Prints statuses, dates and counts only — no filing references or private facts.
 */
import { resolve } from "node:path";
import { config as loadDotenv } from "dotenv";
import { PrismaClient } from "@prisma/client";
import { getComplianceDashboard } from "../lib/compliance/queries";
import { centralDayKey } from "../lib/growth/time";
import { getTodayReadModel } from "../lib/command-center/today";

const PRODUCTION_HOST_FRAGMENT = "ep-snowy-star-awqzs6ol";

async function main() {
  const envFile = process.env.COMPLIANCE_ENV_FILE || ".env.production.check";
  const hostFragment = process.env.COMPLIANCE_COUNT_HOST_FRAGMENT || PRODUCTION_HOST_FRAGMENT;
  loadDotenv({ path: resolve(process.cwd(), envFile), override: true });
  const raw = process.env.DATABASE_URL_UNPOOLED || process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!raw) throw new Error("DATABASE_URL missing");
  const url = new URL(raw);
  if (!url.hostname.includes(hostFragment)) throw new Error(`ABORT unexpected host: ${url.hostname}`);

  const prisma = new PrismaClient({ datasources: { db: { url: raw } } });
  const failures: string[] = [];
  const pass = (name: string, ok: boolean, detail?: string) => {
    if (!ok) failures.push(name);
    console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
  };
  try {
    console.log(JSON.stringify({ endpoint: (url.hostname.match(/ep-[a-z0-9-]+/i) || [])[0] }));
    const byKey = async (key: string) =>
      prisma.complianceObligation.findUniqueOrThrow({ where: { key }, include: { occurrences: { orderBy: { createdAt: "asc" } }, brand: { select: { key: true } } } });

    const mn = await byKey("sng-labs-llc:mn-annual-renewal");
    const mn2026 = mn.occurrences.find((row) => row.periodLabel === "2026");
    const mn2027 = mn.occurrences.filter((row) => row.periodLabel === "2027");
    pass("mn_2026_completed", mn2026?.status === "COMPLETED" && Boolean(mn2026.completedAt), mn2026?.completedAt ? `completed ${centralDayKey(mn2026.completedAt)}` : undefined);
    pass(
      "mn_2027_due_2027_12_31",
      mn2027.length === 1 && mn2027[0].status === "UPCOMING" && centralDayKey(mn2027[0].dueDate!) === "2027-12-31" && Boolean(mn2027[0].verificationSource),
      mn2027[0]?.dueDate ? `due ${centralDayKey(mn2027[0].dueDate)}` : undefined,
    );

    const boi = await byKey("sng-labs-llc:federal-boi-report");
    pass("boi_not_applicable", boi.occurrences.length === 1 && boi.occurrences[0].status === "NOT_APPLICABLE");

    const naics = await byKey("sng-labs-llc:naics-confirmation");
    pass("naics_unverified", naics.occurrences.length > 0 && naics.occurrences.every((row) => row.status === "NEEDS_VERIFICATION" && row.verificationSource === null));

    const taxKeys = ["federal-income-tax-return", "minnesota-income-tax-return", "estimated-tax-payments", "contractor-information-returns", "mn-sales-and-use-tax", "payroll-tax-obligations"].map((name) => `sng-labs-llc:${name}`);
    const tax = await prisma.complianceOccurrence.findMany({ where: { obligation: { key: { in: taxKeys } } }, select: { status: true, dueDate: true, periodLabel: true } });
    pass("tax_verification_tasks", tax.length === 12 && tax.every((row) => row.status === "NEEDS_VERIFICATION" && row.dueDate === null), `${tax.length} occurrences across ${taxKeys.length} obligations`);

    const domains = await prisma.complianceObligation.findMany({ where: { category: "DOMAIN" }, include: { occurrences: true, brand: { select: { key: true } } } });
    const domainHosts = domains.map((row) => (row.key ?? row.title).replace(/^domain:/, ""));
    pass("domain_exact_stat", domains.filter((row) => row.key === "domain:exact-stat.com").length === 1 && domains.find((row) => row.key === "domain:exact-stat.com")?.brand?.key === "exactstat");
    pass("domain_snglabs_corporate", domains.filter((row) => row.key === "domain:snglabs.com").length === 1 && domains.find((row) => row.key === "domain:snglabs.com")?.brandId === null);
    pass("domain_no_invented_expiration", domains.every((row) => row.occurrences.every((occ) => occ.dueDate === null && occ.status === "NEEDS_VERIFICATION")), domainHosts.join(", "));

    const patents = await prisma.complianceObligation.findMany({ where: { category: "PATENT" }, include: { occurrences: true, brand: { select: { key: true } } } });
    pass(
      "patent_placeholders_unverified",
      patents.length >= 1 && patents.every((row) => row.filingReference === null && row.occurrences.every((occ) => occ.dueDate === null && occ.status === "NEEDS_VERIFICATION")),
      patents.map((row) => row.brand?.key).join(", "),
    );
    pass("no_trademarks_seeded", (await prisma.complianceObligation.count({ where: { category: "TRADEMARK" } })) === 0);

    const now = new Date();
    const dashboard = await getComplianceDashboard(prisma, now);
    const b = dashboard.buckets;
    console.log(`INFO dashboard overdue=${b.overdue.length} due30=${b.dueWithin30.length} due90=${b.dueWithin90.length} completedThisYear=${b.completedThisYear.length} unverified=${b.unverified.length}`);
    pass("dashboard_read_model", b.unverified.length > 0 && b.completedThisYear.some((row) => row.obligation.key === "sng-labs-llc:mn-annual-renewal"));

    const windowEnd = new Date(now.getTime() + 14 * 86_400_000);
    const todayNow = (await getTodayReadModel(prisma, { from: now, to: windowEnd })).filter((item) => item.sourceType === "COMPLIANCE_OBLIGATION");
    console.log(`INFO today_current_window compliance_items=${todayNow.length}`);
    const farWindow = await getTodayReadModel(prisma, { from: new Date("2027-12-30T06:00:00Z"), to: new Date("2028-01-02T06:00:00Z") });
    pass("today_surfaces_mn_2027", farWindow.some((item) => item.sourceType === "COMPLIANCE_OBLIGATION" && item.href === `/command-center/compliance/${mn.id}`));

    const seedAudits = await prisma.auditEvent.count({ where: { entityType: "ComplianceObligation" } });
    console.log(`INFO compliance_audit_events=${seedAudits}`);
    console.log(failures.length ? `FAILED ${failures.join(", ")}` : "ALL PASS");
    if (failures.length) process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});

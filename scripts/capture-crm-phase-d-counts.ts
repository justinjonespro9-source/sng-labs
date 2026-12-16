/**
 * Capture fresh Production CRM / foundation counts for Phase D cutover.
 * Hard-requires Production Neon host. Read-only. Never seeds or mutates.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { config as loadDotenv } from "dotenv";
import { PrismaClient } from "@prisma/client";
import { EXPECTED_PORTFOLIO_BRAND_COUNT, listCrmBrandOptions } from "../lib/command-center/crm-brands";

const PRODUCTION_HOST_FRAGMENT = "ep-snowy-star-awqzs6ol";

async function main() {
  const envFile = process.env.CRM_PHASE_D_ENV_FILE || ".env.production.check";
  const label = process.env.CRM_PHASE_D_COUNT_LABEL || "before";
  const outDir =
    process.env.CRM_PHASE_D_EVIDENCE_DIR ||
    "docs/audits/release/evidence/crm-phase-d-production-2026-12-15";

  loadDotenv({ path: resolve(process.cwd(), envFile), override: true });
  const raw = process.env.DATABASE_URL_UNPOOLED || process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!raw) throw new Error("DATABASE_URL missing");
  const url = new URL(raw);
  if (!url.hostname.includes(PRODUCTION_HOST_FRAGMENT)) {
    throw new Error(`ABORT non-production host: ${url.hostname}`);
  }

  const prisma = new PrismaClient({ datasources: { db: { url: raw } } });
  try {
    const brands = await listCrmBrandOptions(prisma);
    const counts = {
      label,
      capturedAt: new Date().toISOString(),
      endpointId: (url.hostname.match(/ep-[a-z0-9-]+/i) || [])[0],
      pooled: url.hostname.includes("-pooler"),
      database: url.pathname.replace(/^\//, "").split("?")[0],
      brands: brands.length,
      expectedBrands: EXPECTED_PORTFOLIO_BRAND_COUNT,
      brandKeys: brands.map((b) => b.key).sort(),
      organizations: await prisma.organization.count(),
      teamOrgs: await prisma.organization.count({ where: { type: "TEAM" } }),
      leagueOrgs: await prisma.organization.count({ where: { type: "LEAGUE" } }),
      activeTeams: await prisma.organization.count({
        where: { type: "TEAM", franchiseLifecycle: "ACTIVE" },
      }),
      futureExpansionTeams: await prisma.organization.count({
        where: { type: "TEAM", franchiseLifecycle: "FUTURE_EXPANSION" },
      }),
      markets: await prisma.market.count(),
      contacts: await prisma.contact.count(),
      relationships: await prisma.relationship.count(),
      relationshipActivities: await prisma.relationshipActivity.count(),
      contactProductInterests: await prisma.contactProductInterest.count(),
      contactEmployments: await prisma.contactEmployment.count(),
      campaigns: await prisma.campaign.count(),
      activations: await prisma.campaignActivation.count(),
      growthPrograms: await prisma.growthProgram.count(),
      growthActions: await prisma.growthAction.count(),
      opportunities: await prisma.opportunity.count(),
      scorecardDefinitions: await prisma.growthMetricDefinition.count(),
      growthMeasurements: await prisma.growthMeasurement.count(),
      publishingEnabledSocial: await prisma.socialAccount.count({ where: { publishingEnabled: true } }),
      note: "Fresh Production counts — not historical baselines. Owner may have added commercial records since Phase C.",
    };

    mkdirSync(resolve(process.cwd(), outDir), { recursive: true });
    writeFileSync(resolve(process.cwd(), outDir, `${label}-counts.json`), JSON.stringify(counts, null, 2));
    console.log(JSON.stringify(counts, null, 2));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

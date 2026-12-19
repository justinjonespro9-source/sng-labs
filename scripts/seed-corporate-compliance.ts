/**
 * Idempotent Corporate Compliance seed (company records + evidence-based portfolio placeholders).
 * Create-if-missing; never updates or deletes existing records. Corporate facts come from a gitignored file.
 * Prints counts and seed keys only — never record contents or credentials.
 *
 * Local / rehearsal:
 *   COMPLIANCE_ENV_FILE=.env.phase1a.local npx tsx scripts/seed-corporate-compliance.ts
 * Production (owner GO only):
 *   COMPLIANCE_ENV_FILE=.env.production.check COMPLIANCE_PRODUCTION_GO=owner-go COMPLIANCE_RECOVERY_BRANCH=<branch> \
 *     npx tsx scripts/seed-corporate-compliance.ts --production
 */
import { resolve } from "node:path";
import { config as loadDotenv } from "dotenv";
import { PrismaClient } from "@prisma/client";
import { loadCorporateFacts, seedCorporateCompliance } from "../lib/compliance/seed";

const PRODUCTION_HOST_FRAGMENT = "ep-snowy-star-awqzs6ol";

async function main() {
  const production = process.argv.includes("--production");
  loadDotenv({ path: resolve(process.cwd(), process.env.COMPLIANCE_ENV_FILE || ".env.phase1a.local"), override: true });
  const raw = process.env.DATABASE_URL_UNPOOLED || process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!raw) throw new Error("DATABASE_URL missing");
  const url = new URL(raw);
  const isProductionHost = url.hostname.includes(PRODUCTION_HOST_FRAGMENT);
  if (isProductionHost && !production) throw new Error("REFUSE Production host without --production");
  if (production) {
    if (!isProductionHost) throw new Error("ABORT --production set but host is not Production");
    if (process.env.COMPLIANCE_PRODUCTION_GO !== "owner-go") throw new Error("ABORT: COMPLIANCE_PRODUCTION_GO=owner-go is required");
    if (!process.env.COMPLIANCE_RECOVERY_BRANCH) throw new Error("ABORT: COMPLIANCE_RECOVERY_BRANCH (recovery checkpoint) is required");
  }
  const facts = loadCorporateFacts();
  const prisma = new PrismaClient({ datasources: { db: { url: raw } } });
  try {
    const before = { obligations: await prisma.complianceObligation.count(), occurrences: await prisma.complianceOccurrence.count() };
    const result = await seedCorporateCompliance(prisma, facts);
    const after = { obligations: await prisma.complianceObligation.count(), occurrences: await prisma.complianceOccurrence.count() };
    console.log(
      JSON.stringify(
        {
          endpoint: (url.hostname.match(/ep-[a-z0-9-]+/i) || [])[0],
          production,
          recoveryBranch: process.env.COMPLIANCE_RECOVERY_BRANCH ?? null,
          before,
          after,
          obligationsCreated: result.created.length,
          occurrencesCreated: result.occurrencesCreated,
          skipped: result.skipped.length,
          createdKeys: result.created,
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
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});

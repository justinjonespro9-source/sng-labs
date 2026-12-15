/**
 * Idempotent: create any missing canonical portfolio Brand rows from brandDefinitions.
 * Never overwrites existing brands or associations.
 *
 * Usage:
 *   CRM_BRAND_ENV_FILE=.env.phase1a.local npx tsx scripts/ensure-canonical-portfolio-brands.ts
 * Production apply (authorized hotfix only):
 *   CRM_BRAND_ENV_FILE=.env.production.check ALLOW_PRODUCTION_BRAND_ENSURE=yes npx tsx scripts/ensure-canonical-portfolio-brands.ts
 */
import { resolve } from "node:path";
import { config as loadDotenv } from "dotenv";
import { PrismaClient } from "@prisma/client";
import { ensureCanonicalPortfolioBrands, EXPECTED_PORTFOLIO_BRAND_COUNT } from "../lib/command-center/crm-brands";

const PRODUCTION_HOST_FRAGMENT = "ep-snowy-star-awqzs6ol";

async function main() {
  const envFile = process.env.CRM_BRAND_ENV_FILE || ".env.phase1a.local";
  loadDotenv({ path: resolve(process.cwd(), envFile), override: true });
  const raw = process.env.DATABASE_URL_UNPOOLED || process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!raw) throw new Error("DATABASE_URL missing");
  const url = new URL(raw);
  const isProduction = url.hostname.includes(PRODUCTION_HOST_FRAGMENT);
  if (isProduction && process.env.ALLOW_PRODUCTION_BRAND_ENSURE !== "yes") {
    throw new Error("REFUSE Production without ALLOW_PRODUCTION_BRAND_ENSURE=yes");
  }

  const prisma = new PrismaClient({ datasources: { db: { url: raw } } });
  try {
    const before = await prisma.brand.count();
    const result = await ensureCanonicalPortfolioBrands(prisma);
    const after = await prisma.brand.count();
    const payload = {
      ok: result.portfolioCount === EXPECTED_PORTFOLIO_BRAND_COUNT && result.missingKeys.length === 0,
      hostClass: isProduction ? "neon-production" : url.hostname.includes("neon.tech") ? "neon-other" : "local",
      endpointId: (url.hostname.match(/ep-[a-z0-9-]+/i) || [])[0] || null,
      beforeBrandCount: before,
      afterBrandCount: after,
      ...result,
    };
    console.log(JSON.stringify(payload, null, 2));
    if (!payload.ok) process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

import { resolve } from "node:path";
import { writeFileSync, mkdirSync } from "node:fs";
import { config as loadDotenv } from "dotenv";
import { PrismaClient } from "@prisma/client";
import { canonicalPortfolioBrandKeys, listCrmBrandOptions } from "../lib/command-center/crm-brands";

const PRODUCTION_HOST_FRAGMENT = "ep-snowy-star-awqzs6ol";

async function main() {
  const envFile = process.env.CRM_BRAND_ENV_FILE || ".env.production.check";
  const label = process.env.CRM_BRAND_COUNT_LABEL || "after";
  loadDotenv({ path: resolve(process.cwd(), envFile), override: true });
  const raw = process.env.DATABASE_URL_UNPOOLED || process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!raw) throw new Error("DATABASE_URL missing");
  const url = new URL(raw);
  if (!url.hostname.includes(PRODUCTION_HOST_FRAGMENT)) throw new Error(`ABORT non-production host: ${url.hostname}`);

  const prisma = new PrismaClient({ datasources: { db: { url: raw } } });
  try {
    const brands = await prisma.brand.findMany({
      orderBy: { key: "asc" },
      select: { id: true, key: true, name: true, active: true, socialDeskPriority: true, updatedAt: true },
    });
    const options = await listCrmBrandOptions(prisma);
    const counts = {
      label,
      capturedAt: new Date().toISOString(),
      endpointId: (url.hostname.match(/ep-[a-z0-9-]+/i) || [])[0],
      pooled: url.hostname.includes("-pooler"),
      database: url.pathname.replace(/^\//, "").split("?")[0],
      brands: brands.length,
      brandKeys: brands.map((b) => b.key),
      brandSnapshot: brands,
      missingCanonical: canonicalPortfolioBrandKeys.filter((k) => !brands.some((b) => b.key === k)),
      crmSelectorCount: options.length,
      crmSelectorNames: options.map((o) => o.name),
      campaigns: await prisma.campaign.count(),
      organizations: await prisma.organization.count(),
      contacts: await prisma.contact.count(),
      relationships: await prisma.relationship.count(),
      relationshipActivities: await prisma.relationshipActivity.count(),
      contactProductInterests: await prisma.contactProductInterest.count(),
      opportunities: await prisma.opportunity.count(),
      publishingEnabledSocial: await prisma.socialAccount.count({ where: { publishingEnabled: true } }),
      exactstat: brands.find((b) => b.key === "exactstat") || null,
      voteyourcast: brands.find((b) => b.key === "vote-your-cast") || null,
    };
    const dir = resolve(process.cwd(), "docs/audits/release/evidence/crm-portfolio-brand-hotfix-2026-12-15");
    mkdirSync(dir, { recursive: true });
    writeFileSync(resolve(dir, `${label}-counts.json`), JSON.stringify(counts, null, 2));
    console.log(JSON.stringify(counts, null, 2));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

/**
 * Export approved Command Center business intelligence from isolated local DB.
 * Never prints connection strings. Writes JSON under .release-artifacts/exports/ (gitignored).
 */
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PrismaClient } from "@prisma/client";

const PRIORITY_BRAND_KEYS = [
  "sng-labs",
  "exactstat",
  "rank-eye-q",
  "handicap-hero",
  "team-m8tes",
  "stadium-slop",
  "vote-your-cast",
] as const;

function assertIsolatedDatabase() {
  const raw = process.env.DATABASE_URL ?? "";
  const url = new URL(raw);
  if (!["localhost", "127.0.0.1"].includes(url.hostname)) throw new Error(`REFUSE non-local host: ${url.hostname}`);
  if (url.pathname.replace(/^\//, "") !== "sng_growth_os_dev") throw new Error(`REFUSE unexpected database: ${url.pathname}`);
  return { host: url.hostname, db: url.pathname.replace(/^\//, "") };
}

async function main() {
  const target = assertIsolatedDatabase();
  const prisma = new PrismaClient();
  try {
    const socialAccounts = await prisma.socialAccount.findMany({ orderBy: [{ brandId: "asc" }, { inventorySlotKey: "asc" }] });
    const brandIdsFromRegistry = [...new Set(socialAccounts.map((row) => row.brandId))];
    const brands = await prisma.brand.findMany({
      where: {
        OR: [{ key: { in: [...PRIORITY_BRAND_KEYS] } }, { id: { in: brandIdsFromRegistry } }],
      },
      orderBy: { key: "asc" },
    });
    const priorityFound = PRIORITY_BRAND_KEYS.filter((key) => brands.some((brand) => brand.key === key));
    if (priorityFound.length !== PRIORITY_BRAND_KEYS.length) {
      throw new Error(`Expected ${PRIORITY_BRAND_KEYS.length} priority brands, found ${priorityFound.length}`);
    }

    const brandIds = brands.map((brand) => brand.id);
    const exactstat = brands.find((brand) => brand.key === "exactstat");
    if (!exactstat) throw new Error("ExactStat brand missing");

    const [reviews, realities, briefs] = await Promise.all([
      prisma.brandBrainFieldReview.findMany({ where: { brandId: exactstat.id }, orderBy: { fieldKey: "asc" } }),
      prisma.brandProductReality.findMany({ where: { brandId: exactstat.id }, orderBy: { revision: "asc" } }),
      prisma.brandGrowthBrief.findMany({ where: { brandId: exactstat.id }, orderBy: { revision: "asc" } }),
    ]);
    const auditEvents = await prisma.auditEvent.findMany({
      where: {
        OR: [
          { action: { in: ["brand_brain.apply", "product_reality.approve", "growth_brief.approve", "brand_brain_review.decision", "brand_brain_review.baseline_repair", "brand_brain_review.editorial_update"] } },
          { entityType: "Brand", entityId: { in: brandIds } },
          { entityType: "BrandBrainFieldReview" },
          { entityType: "BrandProductReality" },
          { entityType: "BrandGrowthBrief", entityId: { in: briefs.map((row) => row.id) } },
        ],
      },
      orderBy: { createdAt: "asc" },
    });

    const applied = reviews.filter((row) => row.decision === "APPLIED");
    if (applied.length !== 21) throw new Error(`Expected 21 APPLIED ExactStat reviews, found ${applied.length}`);
    const currentReality = realities.find((row) => row.status === "CURRENT");
    if (!currentReality) throw new Error("ExactStat CURRENT Product Reality missing");
    const currentBrief = briefs.find((row) => row.status === "CURRENT");
    if (!currentBrief) throw new Error("ExactStat CURRENT Growth Brief missing");
    if (socialAccounts.length !== 35) throw new Error(`Expected 35 social accounts, found ${socialAccounts.length}`);
    if (socialAccounts.some((row) => !row.inventorySlotKey)) throw new Error("Social registry contains rows without inventorySlotKey");

    const payload = {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      source: { hostClass: "local", database: target.db },
      priorityBrandKeys: [...PRIORITY_BRAND_KEYS],
      brands,
      exactstat: {
        brandKey: "exactstat",
        localBrandId: exactstat.id,
        brandBrainVersion: exactstat.brandBrainVersion,
        corePromise: exactstat.corePromise,
        reviews,
        productRealities: realities,
        growthBriefs: briefs,
      },
      socialAccounts,
      auditEvents,
      counts: {
        brands: brands.length,
        exactstatReviews: reviews.length,
        exactstatApplied: applied.length,
        productRealities: realities.length,
        growthBriefs: briefs.length,
        socialAccounts: socialAccounts.length,
        auditEvents: auditEvents.length,
      },
    };

    const json = `${JSON.stringify(payload, null, 2)}\n`;
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const dir = join(process.cwd(), ".release-artifacts", "exports");
    mkdirSync(dir, { recursive: true });
    const file = join(dir, `command-center-intelligence-${stamp}.json`);
    writeFileSync(file, json, "utf8");
    const sha256 = createHash("sha256").update(json).digest("hex");
    writeFileSync(
      join(dir, `command-center-intelligence-${stamp}.sha256.json`),
      `${JSON.stringify({ file, bytes: Buffer.byteLength(json), sha256, counts: payload.counts }, null, 2)}\n`,
    );
    writeFileSync(join(dir, "LATEST.txt"), `${file}\n`);
    console.log(
      JSON.stringify(
        {
          ok: true,
          file,
          bytes: Buffer.byteLength(json),
          sha256,
          counts: payload.counts,
          exactstat: {
            brandBrainVersion: exactstat.brandBrainVersion,
            corePromise: exactstat.corePromise,
            appliedReviews: applied.length,
            productRealityStatus: currentReality.status,
            growthBriefStatus: currentBrief.status,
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

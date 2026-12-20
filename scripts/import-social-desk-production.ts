/**
 * Explicitly authorized, idempotent Social Desk inventory + ExactStat intelligence import.
 *
 * Default is dry-run. Writes require --apply.
 * Production writes additionally require:
 *   --production
 *   SOCIAL_DESK_PRODUCTION_GO=owner-go
 *   SOCIAL_DESK_RECOVERY_BRANCH=<recovery branch name>
 *   SOCIAL_DESK_EXPORT_SHA256=<sha256 of the export file>
 *
 * Refuses VERCEL_ENV=production. Never enables publishing, never maps Buffer channels,
 * and never changes brand priority on an existing Production brand.
 *
 *   SOCIAL_DESK_ENV_FILE=.env.phase1a.local npx tsx scripts/import-social-desk-production.ts --file <export.json>
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { config as loadDotenv } from "dotenv";
import { PrismaClient } from "@prisma/client";
import { planAndApplyIntelligenceTransfer, type IntelligenceExport } from "../lib/command-center/intelligence-transfer";
import { seedSocialDeskInventory } from "../lib/social-desk/inventory-seed";

const PRODUCTION_HOST_FRAGMENT = "ep-snowy-star-awqzs6ol";

const PRESERVED_TABLES = [
  "Relationship",
  "Organization",
  "Contact",
  "ContactEmployment",
  "Campaign",
  "CampaignActivation",
  "CampaignTarget",
  "CampaignReview",
  "RelationshipCampaign",
  "RelationshipActivity",
  "CampaignAttribution",
  "CampaignOpportunity",
  "Sport",
  "Team",
  "SportsSeason",
  "SportsParticipant",
  "ComplianceObligation",
  "ComplianceOccurrence",
  "Opportunity",
  "ContentDraft",
  "GrowthEvent",
  "User",
  "Brand",
] as const;

function arg(name: string) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] ?? null : null;
}

async function tableCounts(prisma: PrismaClient) {
  const counts: Record<string, number> = {};
  for (const table of PRESERVED_TABLES) {
    const rows = await prisma.$queryRawUnsafe<Array<{ n: bigint }>>(`SELECT count(*)::bigint AS n FROM "public"."${table}"`);
    counts[table] = Number(rows[0]?.n ?? 0);
  }
  return counts;
}

async function main() {
  if (process.env.VERCEL_ENV === "production") throw new Error("REFUSE: do not run this import while VERCEL_ENV=production");
  const file = arg("--file");
  if (!file) throw new Error("Required: --file <export.json>");
  const apply = process.argv.includes("--apply");
  const production = process.argv.includes("--production");

  loadDotenv({ path: resolve(process.cwd(), process.env.SOCIAL_DESK_ENV_FILE || ".env.phase1a.local"), override: true });
  const raw = process.env.DATABASE_URL_UNPOOLED || process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!raw) throw new Error("DATABASE_URL missing");
  const url = new URL(raw);
  const endpoint = (url.hostname.match(/ep-[a-z0-9-]+/i) || [])[0] ?? url.hostname;
  const isProductionHost = url.hostname.includes(PRODUCTION_HOST_FRAGMENT);
  if (isProductionHost && !production) throw new Error("REFUSE Production host without --production");
  if (production && !isProductionHost) throw new Error("ABORT --production set but host is not Production");
  if (!isProductionHost && url.hostname.includes("neon.tech")) {
    const expected = process.env.REHEARSAL_NEON_ENDPOINT_ID?.trim();
    if (!expected || (endpoint !== expected && !url.hostname.startsWith(expected))) {
      throw new Error("REFUSE rehearsal host unless REHEARSAL_NEON_ENDPOINT_ID matches DATABASE_URL");
    }
  }

  const bytes = readFileSync(file);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const expectedSha = process.env.SOCIAL_DESK_EXPORT_SHA256?.trim();
  if (expectedSha && expectedSha !== sha256) throw new Error("ABORT export SHA-256 does not match SOCIAL_DESK_EXPORT_SHA256");
  if (apply && production) {
    if (process.env.SOCIAL_DESK_PRODUCTION_GO !== "owner-go") throw new Error("ABORT: SOCIAL_DESK_PRODUCTION_GO=owner-go is required");
    if (!process.env.SOCIAL_DESK_RECOVERY_BRANCH) throw new Error("ABORT: SOCIAL_DESK_RECOVERY_BRANCH is required");
    if (!expectedSha) throw new Error("ABORT: SOCIAL_DESK_EXPORT_SHA256 is required for a Production apply");
  }

  const payload = JSON.parse(bytes.toString("utf8")) as IntelligenceExport;
  if (payload.exactstat.brandBrainVersion !== 2) throw new Error(`ABORT export ExactStat brandBrainVersion is ${payload.exactstat.brandBrainVersion}, expected 2`);
  if (payload.exactstat.reviews.filter((review) => review.decision === "APPLIED").length !== 21) throw new Error("ABORT export does not contain 21 APPLIED ExactStat reviews");
  if (!payload.exactstat.productRealities.some((row) => row.status === "CURRENT")) throw new Error("ABORT export has no CURRENT ExactStat Product Reality");
  if (!payload.exactstat.growthBriefs.some((row) => row.status === "CURRENT")) throw new Error("ABORT export has no CURRENT ExactStat Growth Brief");

  const prisma = new PrismaClient({ datasources: { db: { url: raw } } });
  try {
    const before = await tableCounts(prisma);
    const priorityBefore = await prisma.brand.findMany({ select: { key: true, socialDeskPriority: true }, orderBy: { key: "asc" } });
    const plan = await planAndApplyIntelligenceTransfer(prisma, payload, {
      dryRun: !apply,
      syncBrandKeys: ["exactstat"],
      importBatchId: `social-desk-production:${sha256.slice(0, 16)}`,
    });
    const seed = apply
      ? await seedSocialDeskInventory(prisma, undefined, { updateBrandPriority: false })
      : { created: 0, linked: 0, unchanged: 0, brandsUpdated: 0, conflicts: [], brandsMissing: [], summary: { totalDestinations: 35 } };
    const second = apply
      ? await planAndApplyIntelligenceTransfer(prisma, payload, { dryRun: false, syncBrandKeys: ["exactstat"], importBatchId: `social-desk-production:${sha256.slice(0, 16)}` })
      : null;
    const seedAgain = apply ? await seedSocialDeskInventory(prisma, undefined, { updateBrandPriority: false }) : null;
    const after = apply ? await tableCounts(prisma) : before;
    const priorityAfter = await prisma.brand.findMany({ select: { key: true, socialDeskPriority: true }, orderBy: { key: "asc" } });

    const preserved = PRESERVED_TABLES.every((table) => before[table] === after[table]);
    const priorityPreserved = JSON.stringify(priorityBefore) === JSON.stringify(priorityAfter);
    const exactstat = await prisma.brand.findUnique({ where: { key: "exactstat" }, select: { id: true, brandBrainVersion: true, brandBrainConfiguredAt: true } });
    const applied = exactstat ? await prisma.brandBrainFieldReview.count({ where: { brandId: exactstat.id, decision: "APPLIED" } }) : 0;
    const reality = exactstat ? await prisma.brandProductReality.count({ where: { brandId: exactstat.id, status: "CURRENT" } }) : 0;
    const brief = exactstat ? await prisma.brandGrowthBrief.count({ where: { brandId: exactstat.id, status: "CURRENT" } }) : 0;
    const accounts = await prisma.socialAccount.count();
    const publishingOn = await prisma.socialAccount.count({ where: { publishingEnabled: true } });
    const mapped = await prisma.socialAccount.count({ where: { publisherVerifiedAt: { not: null } } });

    const report = {
      endpoint,
      database: url.pathname.replace(/^\//, "").split("?")[0],
      production,
      apply,
      exportSha256: sha256,
      recoveryBranch: process.env.SOCIAL_DESK_RECOVERY_BRANCH ?? null,
      transfer: { creates: plan.creates, updates: plan.updates, skips: plan.skips, conflicts: plan.conflicts },
      idempotentTransfer: second ? { creates: second.creates, updates: second.updates, conflicts: second.conflicts } : null,
      seed: apply ? { created: seed.created, linked: seed.linked, conflicts: seed.conflicts.length, brandsUpdated: seed.brandsUpdated } : "dry-run",
      idempotentSeed: seedAgain ? { created: seedAgain.created, linked: seedAgain.linked, brandsUpdated: seedAgain.brandsUpdated } : null,
      preservedCounts: preserved,
      brandPriorityPreserved: priorityPreserved,
      exactstat: apply ? { brandBrainVersion: exactstat?.brandBrainVersion ?? null, configured: Boolean(exactstat?.brandBrainConfiguredAt), appliedReviews: applied, currentReality: reality, currentBrief: brief } : "dry-run",
      socialAccounts: apply ? accounts : "dry-run",
      publishingEnabled: apply ? publishingOn : "dry-run",
      bufferMapped: apply ? mapped : "dry-run",
      before,
      after: apply ? after : undefined,
    };
    console.log(JSON.stringify(report, null, 2));

    if (plan.conflicts > 0) process.exitCode = 2;
    if (apply && (!preserved || !priorityPreserved || seed.conflicts.length || (seedAgain && (seedAgain.created || seedAgain.linked || seedAgain.brandsUpdated)) || (second && (second.creates || second.updates || second.conflicts)))) {
      throw new Error("ABORT post-import validation failed");
    }
    if (apply && (exactstat?.brandBrainVersion !== 2 || applied !== 21 || reality !== 1 || brief !== 1 || accounts !== 35 || publishingOn !== 0 || mapped !== 0)) {
      throw new Error("ABORT ExactStat or inventory verification failed");
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});

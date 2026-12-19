/**
 * Capture row counts for every public table (read-only) for Compliance V1 cutover.
 * Defaults to the Production env file and hard-requires the expected host fragment.
 * Writes evidence to the gitignored .release-artifacts directory.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { config as loadDotenv } from "dotenv";
import { PrismaClient } from "@prisma/client";

const PRODUCTION_HOST_FRAGMENT = "ep-snowy-star-awqzs6ol";

async function main() {
  const envFile = process.env.COMPLIANCE_COUNT_ENV_FILE || ".env.production.check";
  const label = process.env.COMPLIANCE_COUNT_LABEL || "before";
  const hostFragment = process.env.COMPLIANCE_COUNT_HOST_FRAGMENT || PRODUCTION_HOST_FRAGMENT;
  const outDir = process.env.COMPLIANCE_COUNT_OUT_DIR || ".release-artifacts/compliance-v1-production";

  loadDotenv({ path: resolve(process.cwd(), envFile), override: true });
  const raw = process.env.DATABASE_URL_UNPOOLED || process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!raw) throw new Error("DATABASE_URL missing");
  const url = new URL(raw);
  if (!url.hostname.includes(hostFragment)) {
    throw new Error(`ABORT unexpected host: ${url.hostname}`);
  }

  const prisma = new PrismaClient({ datasources: { db: { url: raw } } });
  try {
    const tables = await prisma.$queryRaw<{ table_name: string }[]>`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
      ORDER BY table_name`;
    const tableCounts: Record<string, number> = {};
    for (const { table_name } of tables) {
      const rows = await prisma.$queryRawUnsafe<{ n: bigint }[]>(
        `SELECT count(*)::bigint AS n FROM "public"."${table_name.replace(/"/g, '""')}"`,
      );
      tableCounts[table_name] = Number(rows[0]?.n ?? 0);
    }
    const brandKeys = (
      await prisma.$queryRaw<{ key: string }[]>`SELECT "key" FROM "Brand" ORDER BY "key"`
    ).map((b) => b.key);
    const migrations = await prisma.$queryRaw<{ migration_name: string; finished_at: Date | null }[]>`
      SELECT migration_name, finished_at FROM "_prisma_migrations"
      WHERE rolled_back_at IS NULL ORDER BY started_at DESC LIMIT 3`;

    const counts = {
      label,
      capturedAt: new Date().toISOString(),
      endpointId: (url.hostname.match(/ep-[a-z0-9-]+/i) || [])[0],
      database: url.pathname.replace(/^\//, "").split("?")[0],
      tableCount: tables.length,
      brandKeys,
      latestMigrations: migrations.map((m) => ({
        name: m.migration_name,
        finished: Boolean(m.finished_at),
      })),
      tableCounts,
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

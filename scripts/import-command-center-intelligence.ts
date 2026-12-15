/**
 * Selective Command Center intelligence import with dry-run support.
 * Usage:
 *   DATABASE_URL=... npx tsx scripts/import-command-center-intelligence.ts --file <export.json> [--dry-run] [--force-supersede-current]
 */
import { readFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { planAndApplyIntelligenceTransfer, type IntelligenceExport } from "../lib/command-center/intelligence-transfer";

function parseArgs(argv: string[]) {
  const fileIdx = argv.indexOf("--file");
  const file = fileIdx >= 0 ? argv[fileIdx + 1] : null;
  return {
    file,
    dryRun: argv.includes("--dry-run"),
    forceSupersedeCurrent: argv.includes("--force-supersede-current"),
  };
}

function redactDb(raw: string) {
  const url = new URL(raw);
  return { host: url.hostname, db: url.pathname.replace(/^\//, ""), local: ["localhost", "127.0.0.1"].includes(url.hostname) };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.file) throw new Error("Required: --file <export.json>");
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL is required");
  const target = redactDb(databaseUrl);
  if (!target.local && process.env.ALLOW_REMOTE_INTELLIGENCE_IMPORT !== "true") {
    throw new Error("REFUSE remote import without ALLOW_REMOTE_INTELLIGENCE_IMPORT=true");
  }

  const payload = JSON.parse(readFileSync(args.file, "utf8")) as IntelligenceExport;
  const prisma = new PrismaClient();
  try {
    const plan = await planAndApplyIntelligenceTransfer(prisma, payload, {
      dryRun: args.dryRun,
      forceSupersedeCurrent: args.forceSupersedeCurrent,
    });
    console.log(
      JSON.stringify(
        {
          target,
          dryRun: args.dryRun,
          forceSupersedeCurrent: args.forceSupersedeCurrent,
          summary: {
            creates: plan.creates,
            updates: plan.updates,
            skips: plan.skips,
            conflicts: plan.conflicts,
          },
          brandKeyToTargetId: Object.fromEntries(
            Object.entries(plan.brandKeyToTargetId).map(([key, id]) => [key, id.startsWith("dry-run:") || id.startsWith("cuid") ? id : `${id.slice(0, 8)}…`]),
          ),
          actions: plan.actions,
        },
        null,
        2,
      ),
    );
    if (plan.conflicts > 0) process.exitCode = 2;
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

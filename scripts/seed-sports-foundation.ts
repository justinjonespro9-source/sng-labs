/**
 * Phase A master sports foundation seeder.
 * Default: dry-run against local sng_growth_os_dev only.
 *
 * Remote rehearsal: ALLOW_REMOTE_SPORTS_FOUNDATION_SEED=true + REHEARSAL_NEON_ENDPOINT_ID
 * Production (owner-authorized only):
 *   ALLOW_PRODUCTION_SPORTS_FOUNDATION_SEED=true
 *   CONFIRM_PRODUCTION_NEON_ENDPOINT=ep-snowy-star-awqzs6ol
 *   (endpoint in DATABASE_URL must match)
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { PrismaClient } from "@prisma/client";
import { config as loadDotenv } from "dotenv";
import { regressionUnchanged, seedSportsFoundation } from "../lib/sports-foundation";

const PRODUCTION_HOST_FRAGMENT = "ep-snowy-star-awqzs6ol";

function assertDatabaseTarget() {
  const raw = process.env.DATABASE_URL;
  if (!raw) {
    console.error("REFUSE: DATABASE_URL is not set");
    process.exit(1);
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    console.error("REFUSE: DATABASE_URL is not a valid URL");
    process.exit(1);
  }
  const host = url.hostname;
  const db = url.pathname.replace(/^\//, "").split("?")[0] ?? "";
  const endpointId = (host.match(/ep-[a-z0-9-]+/i) || [])[0] || null;
  const local = host === "localhost" || host === "127.0.0.1";
  const isProductionHost = Boolean(
    host.includes(PRODUCTION_HOST_FRAGMENT) || endpointId?.includes(PRODUCTION_HOST_FRAGMENT),
  );
  const allowProduction =
    process.env.ALLOW_PRODUCTION_SPORTS_FOUNDATION_SEED === "true" &&
    process.env.CONFIRM_PRODUCTION_NEON_ENDPOINT?.trim() === PRODUCTION_HOST_FRAGMENT;
  const allowRemote = process.env.ALLOW_REMOTE_SPORTS_FOUNDATION_SEED === "true";
  const rehearsalEndpoint = process.env.REHEARSAL_NEON_ENDPOINT_ID?.trim() || "";

  if (isProductionHost) {
    if (!allowProduction) {
      console.error(
        "REFUSE Production Neon host — requires ALLOW_PRODUCTION_SPORTS_FOUNDATION_SEED=true and CONFIRM_PRODUCTION_NEON_ENDPOINT=ep-snowy-star-awqzs6ol",
      );
      process.exit(1);
    }
    if (!endpointId || !endpointId.includes(PRODUCTION_HOST_FRAGMENT)) {
      console.error("REFUSE Production authorization endpoint mismatch");
      process.exit(1);
    }
    if (db !== "neondb") {
      console.error(`REFUSE unexpected Production database name: ${db}`);
      process.exit(1);
    }
    console.error(
      JSON.stringify({
        ok: true,
        hostClass: "neon-production",
        endpointId,
        database: db,
        productionAuthorized: true,
      }),
    );
    return;
  }

  if (!local && !allowRemote) {
    console.error(`REFUSE non-local database host class (${host.includes("neon.tech") ? "neon" : host})`);
    process.exit(1);
  }
  if (local && db !== "sng_growth_os_dev") {
    console.error(`REFUSE unexpected local database name: ${db}`);
    process.exit(1);
  }
  if (!local) {
    if (!rehearsalEndpoint) {
      console.error("REFUSE remote seed without REHEARSAL_NEON_ENDPOINT_ID (explicit isolated branch)");
      process.exit(1);
    }
    if (!endpointId || (endpointId !== rehearsalEndpoint && !host.startsWith(rehearsalEndpoint))) {
      console.error(
        `REFUSE remote endpoint mismatch: got ${endpointId} expected REHEARSAL_NEON_ENDPOINT_ID=${rehearsalEndpoint}`,
      );
      process.exit(1);
    }
  }
  console.error(
    JSON.stringify({
      ok: true,
      hostClass: local ? "local" : "neon-rehearsal",
      endpointId: local ? null : endpointId,
      database: db,
      productionAuthorized: false,
    }),
  );
}

async function main() {
  const envFile = process.env.SPORTS_FOUNDATION_ENV_FILE || ".env.phase1a.local";
  loadDotenv({ path: resolve(process.cwd(), envFile), override: true });
  assertDatabaseTarget();

  const apply = process.argv.includes("--apply");
  const prisma = new PrismaClient();
  try {
    const before = await seedSportsFoundation(prisma, { dryRun: true });
    if (!apply) {
      const outDir = resolve(process.cwd(), ".release-artifacts/sports-foundation");
      mkdirSync(outDir, { recursive: true });
      const outPath = resolve(outDir, `dry-run-${Date.now()}.json`);
      writeFileSync(outPath, JSON.stringify(before, null, 2));
      console.log(
        JSON.stringify(
          {
            mode: "dry-run",
            reportPath: outPath,
            conflicts: before.conflicts.length,
            counts: before.counts,
            byLeague: before.byLeague,
            catalogActiveTeams: before.catalogActiveTeams,
            catalogFutureExpansionTeams: before.catalogFutureExpansionTeams,
            regression: before.regression,
          },
          null,
          2,
        ),
      );
      if (before.conflicts.length) process.exitCode = 2;
      return;
    }

    const applied = await seedSportsFoundation(prisma, { dryRun: false });
    const idempotent = await seedSportsFoundation(prisma, { dryRun: false });
    const outDir = resolve(process.cwd(), ".release-artifacts/sports-foundation");
    mkdirSync(outDir, { recursive: true });
    const outPath = resolve(outDir, `apply-${Date.now()}.json`);
    writeFileSync(
      outPath,
      JSON.stringify(
        {
          applied,
          idempotent,
          regressionPreserved: regressionUnchanged(before.regression, applied.regression),
          idempotentCreates: idempotent.counts,
        },
        null,
        2,
      ),
    );
    console.log(
      JSON.stringify(
        {
          mode: "apply",
          reportPath: outPath,
          conflicts: applied.conflicts.length,
          appliedCounts: applied.counts,
          idempotentCreates: {
            teams: idempotent.counts.teams.create,
            organizations: idempotent.counts.organizations.create,
            markets: idempotent.counts.markets.create,
          },
          regressionPreserved: regressionUnchanged(before.regression, applied.regression),
          regression: applied.regression,
        },
        null,
        2,
      ),
    );
    if (applied.conflicts.length || !regressionUnchanged(before.regression, applied.regression)) {
      process.exitCode = 2;
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

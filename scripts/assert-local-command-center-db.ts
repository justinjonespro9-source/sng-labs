/**
 * Fail closed unless DATABASE_URL targets isolated local sng_growth_os_dev.
 * Loads .env.phase1a.local by default (override) so Next does not inherit Neon from .env.local.
 * Prints only redacted host/db identity — never credentials.
 *
 * Usage:
 *   tsx scripts/assert-local-command-center-db.ts
 *   tsx scripts/assert-local-command-center-db.ts --env-file .env.phase1a.local
 *   tsx scripts/assert-local-command-center-db.ts --exec npx -- next dev -p 3001
 */
import { config as loadDotenv } from "dotenv";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

function parseArgs(argv: string[]) {
  let envFile = ".env.phase1a.local";
  let exec: string[] | null = null;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--env-file") {
      envFile = argv[i + 1] ?? envFile;
      i += 1;
      continue;
    }
    if (arg === "--exec") {
      exec = argv.slice(i + 1);
      break;
    }
  }
  return { envFile, exec };
}

function assertLocalDatabase() {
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
  const local = host === "localhost" || host === "127.0.0.1";
  const neon = host.includes("neon.tech");
  if (!local) {
    console.error(`REFUSE non-local database host class (${neon ? "neon" : host})`);
    process.exit(1);
  }
  if (db !== "sng_growth_os_dev") {
    console.error(`REFUSE unexpected local database name: ${db}`);
    process.exit(1);
  }
  console.log(JSON.stringify({ ok: true, hostClass: "local", host, db, neon: false }));
}

function main() {
  const { envFile, exec } = parseArgs(process.argv.slice(2));
  const loaded = loadDotenv({ path: resolve(process.cwd(), envFile), override: true });
  if (loaded.error) {
    console.error(`REFUSE: could not load env file ${envFile}: ${loaded.error.message}`);
    process.exit(1);
  }
  assertLocalDatabase();
  if (!exec || exec.length === 0) {
    return;
  }
  const [command, ...args] = exec;
  const result = spawnSync(command, args, {
    stdio: "inherit",
    env: process.env,
    shell: false,
  });
  if (result.error) {
    console.error(result.error.message);
    process.exit(1);
  }
  process.exit(result.status ?? 1);
}

main();

/**
 * Create an isolated Neon branch from the Production parent for Phase A rehearsal.
 * Never prints connection strings or credentials.
 *
 * Requires:
 *   NEON_API_KEY
 *   NEON_PROJECT_ID (or readable from .env.production.check)
 *
 * Hard-refuses operating against Production endpoint for writes after creation.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const PRODUCTION_HOST_FRAGMENT = "ep-snowy-star-awqzs6ol";

function readEnvFile(path: string) {
  if (!existsSync(path)) return {} as Record<string, string>;
  const out: Record<string, string> = {};
  for (const line of readFileSync(path, "utf8").split(/\n/)) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (!match) continue;
    let value = match[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    out[match[1]] = value;
  }
  return out;
}

function redactUri(raw: string) {
  const url = new URL(raw);
  const endpointId = (url.hostname.match(/ep-[a-z0-9-]+/i) || [])[0] || null;
  return {
    hostClass: url.hostname.includes("neon.tech") ? "neon" : "other",
    endpointId,
    pooled: url.hostname.includes("-pooler"),
    database: url.pathname.replace(/^\//, "").split("?")[0] || null,
    isProductionHost: Boolean(endpointId && endpointId.includes(PRODUCTION_HOST_FRAGMENT)),
  };
}

function main() {
  const fileEnv = readEnvFile(resolve(process.cwd(), ".env.production.check"));
  const projectId = process.env.NEON_PROJECT_ID || fileEnv.NEON_PROJECT_ID;
  const apiKey = process.env.NEON_API_KEY || process.env.NEON_API_TOKEN;
  if (!projectId || /SENSITIVE|PLACEHOLDER|REDACTED/i.test(projectId)) {
    console.error("REFUSE: NEON_PROJECT_ID missing or placeholder");
    process.exit(1);
  }
  if (!apiKey) {
    console.error(
      JSON.stringify({
        ok: false,
        error: "NEON_API_KEY missing",
        next: "Export a Neon API key with permission to create branches, then re-run.",
      }),
    );
    process.exit(1);
  }

  const branchName = process.env.REHEARSAL_BRANCH_NAME || `phase-a-sports-foundation-${new Date().toISOString().slice(0, 10)}`;
  const parent = process.env.REHEARSAL_PARENT_BRANCH || "main";

  const env = {
    ...process.env,
    NEON_API_KEY: apiKey,
    NEON_PROJECT_ID: projectId,
  };

  const create = spawnSync(
    "npx",
    [
      "--yes",
      "neonctl@latest",
      "branches",
      "create",
      "--project-id",
      projectId,
      "--name",
      branchName,
      "--parent",
      parent,
      "--output",
      "json",
      "--suspend-timeout",
      "0",
    ],
    { encoding: "utf8", env },
  );

  if (create.status !== 0) {
    console.error(
      JSON.stringify({
        ok: false,
        step: "branches.create",
        status: create.status,
        stderr: (create.stderr || "").slice(0, 500),
        stdout: (create.stdout || "").slice(0, 500),
      }),
    );
    process.exit(create.status ?? 1);
  }

  let created: Record<string, unknown> = {};
  try {
    created = JSON.parse(create.stdout || "{}") as Record<string, unknown>;
  } catch {
    created = { raw: (create.stdout || "").slice(0, 200) };
  }

  const connectionUri = spawnSync(
    "npx",
    [
      "--yes",
      "neonctl@latest",
      "connection-string",
      branchName,
      "--project-id",
      projectId,
      "--prisma",
      "--role-name",
      "neondb_owner",
      "--database-name",
      "neondb",
    ],
    { encoding: "utf8", env },
  );

  if (connectionUri.status !== 0) {
    console.error(
      JSON.stringify({
        ok: false,
        step: "connection-string",
        status: connectionUri.status,
        stderr: (connectionUri.stderr || "").slice(0, 500),
      }),
    );
    process.exit(connectionUri.status ?? 1);
  }

  const uri = (connectionUri.stdout || "").trim().split(/\n/).filter(Boolean).at(-1) || "";
  const identity = redactUri(uri);
  if (identity.isProductionHost) {
    console.error("REFUSE: connection string resolved to Production host");
    process.exit(1);
  }

  const outDir = resolve(process.cwd(), ".release-artifacts/sports-foundation-rehearsal");
  mkdirSync(outDir, { recursive: true });
  const envPath = resolve(outDir, ".env.rehearsal.local");
  // Written gitignored via .release-artifacts/; never commit.
  writeFileSync(
    envPath,
    [
      `# Isolated Neon rehearsal branch — DO NOT use for Production`,
      `REHEARSAL_NEON_BRANCH_NAME=${branchName}`,
      `REHEARSAL_NEON_ENDPOINT_ID=${identity.endpointId}`,
      `DATABASE_URL=${uri}`,
      `ALLOW_REMOTE_SPORTS_FOUNDATION_SEED=true`,
      "",
    ].join("\n"),
    { mode: 0o600 },
  );

  const createdBranch =
    created.branch && typeof created.branch === "object"
      ? (created.branch as Record<string, unknown>)
      : created;
  writeFileSync(
    resolve(outDir, "branch-identity.json"),
    JSON.stringify(
      {
        createdAt: new Date().toISOString(),
        branchName,
        parent,
        projectIdPresent: true,
        identity,
        envFile: envPath,
        productionHostRefused: PRODUCTION_HOST_FRAGMENT,
        createSummary: {
          id: typeof createdBranch.id === "string" ? createdBranch.id : null,
          name: typeof createdBranch.name === "string" ? createdBranch.name : branchName,
        },
      },
      null,
      2,
    ),
  );

  console.log(
    JSON.stringify(
      {
        ok: true,
        branchName,
        parent,
        identity,
        envFile: envPath,
        note: "Credentials written only under gitignored .release-artifacts/; not printed here.",
      },
      null,
      2,
    ),
  );
}

main();

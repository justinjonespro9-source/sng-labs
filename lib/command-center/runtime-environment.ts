/**
 * Resolves Command Center runtime environment for the unmistakable header indicator.
 * Never returns connection strings or credentials.
 *
 * Precedence:
 * 1. Explicit COMMAND_CENTER_RUNTIME_ENV (local|preview|production)
 * 2. Database host class (Production Neon endpoint → PRODUCTION; other Neon → PREVIEW; localhost → LOCAL)
 * 3. VERCEL_ENV fallback
 */
export type CommandCenterRuntimeLabel = "LOCAL" | "PREVIEW" | "PRODUCTION";

export type CommandCenterRuntimeEnvironment = {
  label: CommandCenterRuntimeLabel;
  source: "explicit" | "database-host" | "vercel-env" | "fallback";
  /** Short non-secret host class for operator context. */
  hostClass: "local" | "neon-production" | "neon-other" | "unknown";
  /** True when explicit label disagrees with Production DB host. */
  mismatchWarning: boolean;
};

const PRODUCTION_HOST_FRAGMENT = "ep-snowy-star-awqzs6ol";

function parseHostClass(databaseUrl: string | undefined | null): CommandCenterRuntimeEnvironment["hostClass"] {
  if (!databaseUrl) return "unknown";
  try {
    const url = new URL(databaseUrl);
    const host = url.hostname;
    if (host === "localhost" || host === "127.0.0.1") return "local";
    if (host.includes(PRODUCTION_HOST_FRAGMENT)) return "neon-production";
    if (host.includes("neon.tech")) return "neon-other";
    return "unknown";
  } catch {
    return "unknown";
  }
}

function normalizeExplicit(raw: string | undefined | null): CommandCenterRuntimeLabel | null {
  if (!raw) return null;
  const value = raw.trim().toLowerCase();
  if (value === "local" || value === "development" || value === "dev") return "LOCAL";
  if (value === "preview" || value === "staging" || value === "rehearsal") return "PREVIEW";
  if (value === "production" || value === "prod") return "PRODUCTION";
  return null;
}

export function resolveCommandCenterRuntimeEnvironment(env: NodeJS.ProcessEnv = process.env): CommandCenterRuntimeEnvironment {
  const hostClass = parseHostClass(env.DATABASE_URL);
  const explicit = normalizeExplicit(env.COMMAND_CENTER_RUNTIME_ENV);
  const vercel = env.VERCEL_ENV?.trim().toLowerCase();

  let label: CommandCenterRuntimeLabel;
  let source: CommandCenterRuntimeEnvironment["source"];

  if (explicit) {
    label = explicit;
    source = "explicit";
  } else if (hostClass === "neon-production") {
    label = "PRODUCTION";
    source = "database-host";
  } else if (hostClass === "neon-other") {
    label = "PREVIEW";
    source = "database-host";
  } else if (hostClass === "local") {
    label = "LOCAL";
    source = "database-host";
  } else if (vercel === "production") {
    label = "PRODUCTION";
    source = "vercel-env";
  } else if (vercel === "preview") {
    label = "PREVIEW";
    source = "vercel-env";
  } else {
    label = "LOCAL";
    source = "fallback";
  }

  const mismatchWarning = hostClass === "neon-production" && label !== "PRODUCTION";

  return { label, source, hostClass, mismatchWarning };
}

export function runtimeEnvironmentBadgeClasses(label: CommandCenterRuntimeLabel): string {
  if (label === "PRODUCTION") return "border-[#ec7f72]/50 bg-[#ec7f72]/15 text-[#f0a39a]";
  if (label === "PREVIEW") return "border-[#f0bd65]/45 bg-[#f0bd65]/12 text-[#e2c58f]";
  return "border-[#7eb8ff]/40 bg-[#7eb8ff]/12 text-[#a9ccf5]";
}

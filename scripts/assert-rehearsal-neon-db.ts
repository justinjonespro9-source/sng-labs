/**
 * Fail closed unless DATABASE_URL targets an isolated Neon rehearsal branch.
 * Hard-refuses Production host fragment ep-snowy-star-awqzs6ol.
 * Prints only redacted host/db identity — never credentials.
 *
 * Required:
 *   REHEARSAL_NEON_ENDPOINT_ID=ep-…   (must match DATABASE_URL host)
 * Optional:
 *   REHEARSAL_NEON_BRANCH_NAME=…
 */
function main() {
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
  const neon = host.includes("neon.tech");
  const productionFragment = "ep-snowy-star-awqzs6ol";
  const expectedEndpoint = process.env.REHEARSAL_NEON_ENDPOINT_ID?.trim() || "";
  const branchName = process.env.REHEARSAL_NEON_BRANCH_NAME?.trim() || null;

  if (!neon) {
    console.error(`REFUSE non-neon host class (${host})`);
    process.exit(1);
  }
  if (!endpointId || host.includes(productionFragment) || endpointId.includes(productionFragment)) {
    console.error("REFUSE Production Neon host — rehearsal must use an isolated branch endpoint");
    process.exit(1);
  }
  if (!expectedEndpoint) {
    console.error("REFUSE: REHEARSAL_NEON_ENDPOINT_ID is required so the target branch is explicit");
    process.exit(1);
  }
  if (endpointId !== expectedEndpoint && !host.startsWith(expectedEndpoint)) {
    console.error(
      `REFUSE endpoint mismatch: DATABASE_URL endpoint ${endpointId} != REHEARSAL_NEON_ENDPOINT_ID ${expectedEndpoint}`,
    );
    process.exit(1);
  }

  console.log(
    JSON.stringify({
      ok: true,
      hostClass: "neon-rehearsal",
      endpointId,
      database: db,
      pooled: host.includes("-pooler"),
      branchName,
      productionRefused: true,
    }),
  );
}

main();

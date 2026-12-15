import { foundationTeams } from "./catalog";
import { SPORTS_FOUNDATION_EXPECTED_ACTIVE_TEAMS } from "./version";
import type { FoundationSeedReport } from "./types";

export function summarizeCatalog(): Pick<
  FoundationSeedReport,
  "expectedActiveTeams" | "catalogActiveTeams" | "catalogFutureExpansionTeams" | "byLeague"
> {
  const byLeague: FoundationSeedReport["byLeague"] = {};
  let catalogActiveTeams = 0;
  let catalogFutureExpansionTeams = 0;
  for (const team of foundationTeams) {
    const bucket = byLeague[team.leagueCode] ?? { active: 0, futureExpansion: 0 };
    if (team.lifecycleStatus === "ACTIVE") {
      bucket.active += 1;
      catalogActiveTeams += 1;
    } else if (team.lifecycleStatus === "FUTURE_EXPANSION") {
      bucket.futureExpansion += 1;
      catalogFutureExpansionTeams += 1;
    }
    byLeague[team.leagueCode] = bucket;
  }
  return {
    expectedActiveTeams: SPORTS_FOUNDATION_EXPECTED_ACTIVE_TEAMS,
    catalogActiveTeams,
    catalogFutureExpansionTeams,
    byLeague,
  };
}

export function assertCatalogBaseline() {
  const summary = summarizeCatalog();
  if (summary.catalogActiveTeams !== summary.expectedActiveTeams) {
    throw new Error(
      `Foundation catalog active teams ${summary.catalogActiveTeams} !== expected ${summary.expectedActiveTeams}`,
    );
  }
  return summary;
}

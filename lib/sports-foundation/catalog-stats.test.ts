import { describe, expect, it } from "vitest";
import { assertCatalogBaseline, summarizeCatalog } from "./catalog-stats";
import { foundationTeams } from "./catalog";
import { foundationLeagues, SPORTS_FOUNDATION_EXPECTED_LEAGUES } from "./version";

describe("sports foundation catalog", () => {
  it("matches the approved 185 active professional baseline", () => {
    const summary = assertCatalogBaseline();
    expect(summary.catalogActiveTeams).toBe(185);
    expect(summary.byLeague.MLB.active).toBe(30);
    expect(summary.byLeague.MLS.active).toBe(30);
    expect(summary.byLeague.NFL.active).toBe(32);
    expect(summary.byLeague.NHL.active).toBe(32);
    expect(summary.byLeague.NBA.active).toBe(30);
    expect(summary.byLeague.WNBA.active).toBe(15);
    expect(summary.byLeague.NWSL.active).toBe(16);
  });

  it("records officially announced future expansion separately", () => {
    const summary = summarizeCatalog();
    expect(summary.catalogFutureExpansionTeams).toBeGreaterThanOrEqual(5);
    expect(summary.byLeague.NWSL.futureExpansion).toBe(2);
    expect(summary.byLeague.WNBA.futureExpansion).toBe(3);
  });

  it("includes seven league definitions and stable team keys for MN/PHI", () => {
    expect(foundationLeagues).toHaveLength(SPORTS_FOUNDATION_EXPECTED_LEAGUES);
    const keys = new Set(foundationTeams.map((team) => team.key));
    expect(keys.has("minnesota-vikings")).toBe(true);
    expect(keys.has("minnesota-twins")).toBe(true);
    expect(keys.has("minnesota-united")).toBe(true);
    expect(keys.has("minnesota-lynx")).toBe(true);
    expect(keys.has("philadelphia-eagles")).toBe(true);
    expect(keys.has("philadelphia-union")).toBe(true);
    expect(keys.has("minnesota-gophers")).toBe(false);
  });

  it("keeps franchise keys stable and unique per league code", () => {
    const seen = new Set<string>();
    for (const team of foundationTeams) {
      const token = `${team.leagueCode}:${team.franchiseKey}`;
      expect(seen.has(token)).toBe(false);
      seen.add(token);
    }
  });
});

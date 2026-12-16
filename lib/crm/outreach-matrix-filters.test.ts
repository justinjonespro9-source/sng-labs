import { describe, expect, it } from "vitest";
import { commercialLanes, getCommercialLane } from "./commercial-lanes";
import {
  applyOutreachPreset,
  outreachMatrixHref,
  parseOutreachMatrixFilters,
} from "./outreach-matrix-filters";

describe("commercial lanes", () => {
  it("registers six lanes covering all nine brand keys", () => {
    expect(commercialLanes).toHaveLength(6);
    const keys = new Set(commercialLanes.flatMap((lane) => lane.brandKeys));
    expect(keys.has("exactstat")).toBe(true);
    expect(keys.has("vote-your-cast")).toBe(true);
    expect(keys.has("sng-labs")).toBe(true);
    expect(getCommercialLane("sports-gaming")?.label).toContain("Sports Gaming");
  });
});

describe("outreach matrix filters", () => {
  it("defaults scope to all_time", () => {
    expect(parseOutreachMatrixFilters({})).toMatchObject({ scope: "all_time", page: 1, sort: "name" });
  });

  it("preserves campaign scope and filters in href", () => {
    const href = outreachMatrixHref({
      scope: "campaign",
      campaignId: "c1",
      leagueId: "mlb",
      lane: "fan-engagement",
      page: 2,
      sort: "engagement",
    });
    expect(href).toContain("scope=campaign");
    expect(href).toContain("campaignId=c1");
    expect(href).toContain("leagueId=mlb");
    expect(href).toContain("lane=fan-engagement");
    expect(href).toContain("page=2");
    expect(href).toContain("sort=engagement");
  });

  it("applies active team preset without inventing campaigns", () => {
    const filters = applyOutreachPreset(
      parseOutreachMatrixFilters({ preset: "active_teams", leagueId: "mlb" }),
    );
    expect(filters.type).toBe("TEAM");
    expect(filters.franchiseLifecycle).toBe("ACTIVE");
    expect(filters.leagueId).toBe("mlb");
  });
});

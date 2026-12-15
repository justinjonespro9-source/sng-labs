export type FranchiseLifecycle = "ACTIVE" | "FUTURE_EXPANSION" | "INACTIVE" | "HISTORICAL";

export type FoundationTeamDefinition = {
  key: string;
  franchiseKey: string;
  name: string;
  abbreviation: string | null;
  leagueCode: string;
  sportCode: string;
  sportName: string;
  leagueName: string;
  marketKey: string;
  marketName: string;
  region: string;
  country: string;
  venueKey: string;
  venueName: string;
  venueCity: string;
  venueState: string | null;
  venueCountry: string;
  venueTimeZone: string;
  websiteUrl: string | null;
  lifecycleStatus: FranchiseLifecycle;
};

export type FoundationLeagueDefinition = {
  key: string;
  code: string;
  name: string;
  sportKey: string;
  sportCode: string;
  sportName: string;
  websiteUrl: string;
};

export type SeedActionOp = "create" | "update" | "reuse" | "skip" | "conflict";

export type SeedAction = {
  entity: "Sport" | "League" | "Market" | "Venue" | "Team" | "Organization";
  key: string;
  op: SeedActionOp;
  reason: string;
};

export type FoundationSeedReport = {
  foundationVersion: string;
  foundationSource: string;
  verifiedAt: string;
  dryRun: boolean;
  expectedActiveTeams: number;
  catalogActiveTeams: number;
  catalogFutureExpansionTeams: number;
  byLeague: Record<string, { active: number; futureExpansion: number }>;
  actions: SeedAction[];
  counts: {
    sports: { create: number; reuse: number; update: number; conflict: number };
    leagues: { create: number; reuse: number; update: number; conflict: number };
    markets: { create: number; reuse: number; update: number; conflict: number };
    venues: { create: number; reuse: number; update: number; conflict: number };
    teams: { create: number; reuse: number; update: number; conflict: number };
    organizations: { create: number; reuse: number; update: number; conflict: number };
  };
  conflicts: SeedAction[];
  reconciliations: string[];
  regression: {
    campaignName: string | null;
    campaignStatus: string | null;
    campaignBrandKeys: string[];
    meetingsScheduledTargetId: string | null;
    meetingsScheduledTargetValue: number | null;
    contactCount: number;
    relationshipCount: number;
    activityCount: number;
    gophersTeamKeyPresent: boolean;
  };
};

export const SPORTS_FOUNDATION_VERSION = "sports-foundation-phase-a-v1";
export const SPORTS_FOUNDATION_SOURCE = "SNG_SPORTS_FOUNDATION_PHASE_A";
/** ISO date of membership verification against league/official sources. */
export const SPORTS_FOUNDATION_VERIFIED_AT = "2026-12-15";
/** Baseline active professional franchise count across MLB/MLS/NFL/NHL/NBA/WNBA/NWSL. */
export const SPORTS_FOUNDATION_EXPECTED_ACTIVE_TEAMS = 185;
export const SPORTS_FOUNDATION_EXPECTED_LEAGUES = 7;

export const foundationLeagues = [
  {
    key: "mlb",
    code: "MLB",
    name: "Major League Baseball",
    sportKey: "baseball",
    sportCode: "BASEBALL",
    sportName: "Baseball",
    websiteUrl: "https://www.mlb.com",
  },
  {
    key: "mls",
    code: "MLS",
    name: "Major League Soccer",
    sportKey: "soccer",
    sportCode: "SOCCER",
    sportName: "Soccer",
    websiteUrl: "https://www.mlssoccer.com",
  },
  {
    key: "nfl",
    code: "NFL",
    name: "National Football League",
    sportKey: "football",
    sportCode: "FOOTBALL",
    sportName: "Football",
    websiteUrl: "https://www.nfl.com",
  },
  {
    key: "nhl",
    code: "NHL",
    name: "National Hockey League",
    sportKey: "hockey",
    sportCode: "HOCKEY",
    sportName: "Hockey",
    websiteUrl: "https://www.nhl.com",
  },
  {
    key: "nba",
    code: "NBA",
    name: "National Basketball Association",
    sportKey: "basketball",
    sportCode: "BASKETBALL",
    sportName: "Basketball",
    websiteUrl: "https://www.nba.com",
  },
  {
    key: "wnba",
    code: "WNBA",
    name: "Women's National Basketball Association",
    sportKey: "basketball",
    sportCode: "BASKETBALL",
    sportName: "Basketball",
    websiteUrl: "https://www.wnba.com",
  },
  {
    key: "nwsl",
    code: "NWSL",
    name: "National Women's Soccer League",
    sportKey: "soccer",
    sportCode: "SOCCER",
    sportName: "Soccer",
    websiteUrl: "https://www.nwslsoccer.com",
  },
] as const;

export function organizationKeyForTeam(teamKey: string) {
  return `org:team:${teamKey}`;
}

export function organizationKeyForLeague(leagueKey: string) {
  return `org:league:${leagueKey}`;
}

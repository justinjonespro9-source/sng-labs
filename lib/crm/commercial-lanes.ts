import type { OrganizationType } from "@prisma/client";

/**
 * Code-defined commercial development lanes for Command Center filtering.
 * Not a Prisma entity — convenience presets over OrganizationType + portfolio brand keys.
 * One organization, contact, or relationship may participate in multiple lanes.
 */
export type CommercialLaneDefinition = {
  key: string;
  label: string;
  description: string;
  organizationTypes: OrganizationType[];
  brandKeys: string[];
};

export const commercialLanes: CommercialLaneDefinition[] = [
  {
    key: "fan-engagement",
    label: "Fan Engagement & Loyalty",
    description: "Professional teams, leagues, venues, sponsors, and fan-experience partners.",
    organizationTypes: ["TEAM", "LEAGUE", "VENUE", "PARTNER", "AGENCY", "OTHER"],
    brandKeys: ["stadium-slop", "exactstat", "eyez-on-the-prize"],
  },
  {
    key: "sports-gaming",
    label: "Sports Gaming & Prediction Markets",
    description: "Sports operators, prediction markets, fantasy platforms, and distribution partners.",
    organizationTypes: ["PARTNER", "AGENCY", "MEDIA", "OTHER"],
    brandKeys: ["exactstat", "handicap-hero", "fantasytrack", "rank-eye-q"],
  },
  {
    key: "entertainment-media",
    label: "Entertainment & Media",
    description: "Studios, streaming, production, publishers, talent agencies, and media organizations.",
    organizationTypes: ["MEDIA", "CREATOR_NETWORK", "CREATOR", "PODCAST", "PARTNER", "AGENCY", "OTHER"],
    brandKeys: ["vote-your-cast"],
  },
  {
    key: "advertising-attention",
    label: "Advertising & Verified Attention",
    description: "Advertisers, agencies, sponsorship shops, brands, networks, and ad-tech.",
    organizationTypes: ["AGENCY", "MEDIA", "PARTNER", "OTHER"],
    brandKeys: ["eyez-on-the-prize"],
  },
  {
    key: "social-consumer",
    label: "Social & Consumer Partnerships",
    description: "Social platforms, consumer brands, lifestyle companies, and community partners.",
    organizationTypes: ["PARTNER", "AGENCY", "CREATOR_NETWORK", "MEDIA", "OTHER"],
    brandKeys: ["team-m8tes"],
  },
  {
    key: "corporate-development",
    label: "Corporate Development",
    description: "Investors, advisors, accelerators, associations, and strategic licensing partners.",
    organizationTypes: ["INVESTOR", "PARTNER", "AGENCY", "OTHER"],
    brandKeys: ["sng-labs", "stadium-slop", "exactstat", "eyez-on-the-prize", "fantasytrack", "handicap-hero", "rank-eye-q", "team-m8tes", "vote-your-cast"],
  },
];

export type CommercialLaneKey = (typeof commercialLanes)[number]["key"];

export function getCommercialLane(key: string | null | undefined): CommercialLaneDefinition | null {
  if (!key) return null;
  return commercialLanes.find((lane) => lane.key === key) ?? null;
}

export function commercialLaneOptions() {
  return commercialLanes.map((lane) => ({ value: lane.key, label: lane.label }));
}

import type { IntendedPublishingMethod, PublishingProviderTarget, SocialAccountExistenceStatus, SocialDeskPriority, SocialPlatform } from "@prisma/client";

export type InventoryMarker = "E" | "N";

export type SocialInventoryDestination = {
  brandKey: string;
  platform: SocialPlatform;
  marker: InventoryMarker;
};

export type SocialInventoryBrand = {
  brandKey: string;
  priority: SocialDeskPriority;
};

/** Owner-supplied Social Desk inventory baseline (Phase 1). Blank matrix cells are omitted — do not invent destinations. */
export const socialDeskInventoryBrands: readonly SocialInventoryBrand[] = [
  { brandKey: "sng-labs", priority: "PRIORITY" },
  { brandKey: "team-m8tes", priority: "PRIORITY" },
  { brandKey: "stadium-slop", priority: "PRIORITY" },
  { brandKey: "exactstat", priority: "PRIORITY" },
  { brandKey: "rank-eye-q", priority: "PRIORITY" },
  { brandKey: "handicap-hero", priority: "PRIORITY" },
  { brandKey: "vote-your-cast", priority: "PRIORITY" },
  { brandKey: "fantasytrack", priority: "DEFERRED" },
  { brandKey: "eyez-on-the-prize", priority: "DEFERRED" },
] as const;

/**
 * Matrix cells that are planned destinations only (E or N).
 * Platforms: X, Instagram, TikTok, YouTube, Discord, Facebook, LinkedIn.
 */
export const socialDeskInventoryDestinations: readonly SocialInventoryDestination[] = [
  // SNG LABS
  { brandKey: "sng-labs", platform: "X", marker: "E" },
  { brandKey: "sng-labs", platform: "LINKEDIN", marker: "E" },
  // Team-M8tes
  { brandKey: "team-m8tes", platform: "X", marker: "E" },
  { brandKey: "team-m8tes", platform: "INSTAGRAM", marker: "E" },
  { brandKey: "team-m8tes", platform: "TIKTOK", marker: "E" },
  { brandKey: "team-m8tes", platform: "YOUTUBE", marker: "E" },
  { brandKey: "team-m8tes", platform: "FACEBOOK", marker: "N" },
  // Stadium Slop
  { brandKey: "stadium-slop", platform: "X", marker: "E" },
  { brandKey: "stadium-slop", platform: "INSTAGRAM", marker: "E" },
  { brandKey: "stadium-slop", platform: "TIKTOK", marker: "E" },
  { brandKey: "stadium-slop", platform: "YOUTUBE", marker: "E" },
  { brandKey: "stadium-slop", platform: "FACEBOOK", marker: "N" },
  // ExactStat
  { brandKey: "exactstat", platform: "X", marker: "E" },
  { brandKey: "exactstat", platform: "INSTAGRAM", marker: "E" },
  { brandKey: "exactstat", platform: "TIKTOK", marker: "N" },
  { brandKey: "exactstat", platform: "DISCORD", marker: "E" },
  // RankEyeQ
  { brandKey: "rank-eye-q", platform: "X", marker: "E" },
  { brandKey: "rank-eye-q", platform: "INSTAGRAM", marker: "N" },
  { brandKey: "rank-eye-q", platform: "TIKTOK", marker: "N" },
  { brandKey: "rank-eye-q", platform: "DISCORD", marker: "E" },
  // Handicap Hero
  { brandKey: "handicap-hero", platform: "X", marker: "E" },
  { brandKey: "handicap-hero", platform: "INSTAGRAM", marker: "N" },
  { brandKey: "handicap-hero", platform: "TIKTOK", marker: "E" },
  { brandKey: "handicap-hero", platform: "DISCORD", marker: "E" },
  // Vote Your Cast
  { brandKey: "vote-your-cast", platform: "X", marker: "N" },
  { brandKey: "vote-your-cast", platform: "INSTAGRAM", marker: "N" },
  { brandKey: "vote-your-cast", platform: "TIKTOK", marker: "N" },
  { brandKey: "vote-your-cast", platform: "FACEBOOK", marker: "N" },
  // FantasyTrack (deferred)
  { brandKey: "fantasytrack", platform: "X", marker: "E" },
  { brandKey: "fantasytrack", platform: "INSTAGRAM", marker: "E" },
  { brandKey: "fantasytrack", platform: "TIKTOK", marker: "E" },
  { brandKey: "fantasytrack", platform: "DISCORD", marker: "E" },
  // Eyez on the Prize (deferred)
  { brandKey: "eyez-on-the-prize", platform: "X", marker: "N" },
  { brandKey: "eyez-on-the-prize", platform: "INSTAGRAM", marker: "N" },
  { brandKey: "eyez-on-the-prize", platform: "TIKTOK", marker: "N" },
] as const;

export const socialDeskMatrixPlatforms = ["X", "INSTAGRAM", "TIKTOK", "YOUTUBE", "DISCORD", "FACEBOOK", "LINKEDIN"] as const satisfies readonly SocialPlatform[];

export function inventorySlotKey(brandKey: string, platform: SocialPlatform) {
  return `${brandKey}:${platform}`;
}

export function markerToExistence(marker: InventoryMarker): SocialAccountExistenceStatus {
  return marker === "E" ? "EXISTING" : "NEEDS_CREATION";
}

export function intendedPublishingForPlatform(platform: SocialPlatform): {
  intendedPublishingMethod: IntendedPublishingMethod;
  publisherProvider: PublishingProviderTarget;
  accountType: "UNKNOWN" | "WEBHOOK_DESTINATION";
} {
  if (platform === "DISCORD") {
    return {
      intendedPublishingMethod: "DISCORD_WEBHOOK",
      publisherProvider: "DISCORD_WEBHOOK",
      accountType: "WEBHOOK_DESTINATION",
    };
  }
  return {
    intendedPublishingMethod: "EXTERNAL_PROVIDER",
    publisherProvider: "BUFFER",
    accountType: "UNKNOWN",
  };
}

export function isPriorityBrandKey(brandKey: string) {
  return socialDeskInventoryBrands.some((brand) => brand.brandKey === brandKey && brand.priority === "PRIORITY");
}

export function summarizeInventory(destinations: readonly SocialInventoryDestination[] = socialDeskInventoryDestinations) {
  const priorityKeys = new Set(socialDeskInventoryBrands.filter((b) => b.priority === "PRIORITY").map((b) => b.brandKey));
  const deferredKeys = new Set(socialDeskInventoryBrands.filter((b) => b.priority === "DEFERRED").map((b) => b.brandKey));
  const priority = destinations.filter((d) => priorityKeys.has(d.brandKey));
  const deferred = destinations.filter((d) => deferredKeys.has(d.brandKey));
  const conventional = (list: readonly SocialInventoryDestination[]) => list.filter((d) => d.platform !== "DISCORD");
  const discord = (list: readonly SocialInventoryDestination[]) => list.filter((d) => d.platform === "DISCORD");
  return {
    brands: socialDeskInventoryBrands.length,
    totalDestinations: destinations.length,
    priorityDestinations: priority.length,
    priorityExisting: priority.filter((d) => d.marker === "E").length,
    priorityNeedsCreation: priority.filter((d) => d.marker === "N").length,
    priorityConventional: conventional(priority).length,
    priorityDiscord: discord(priority).length,
    deferredDestinations: deferred.length,
    portfolioConventional: conventional(destinations).length,
    portfolioDiscord: discord(destinations).length,
  };
}

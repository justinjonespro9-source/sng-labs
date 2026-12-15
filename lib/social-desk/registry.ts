import type { ConnectionStatus, SocialAccountExistenceStatus, SocialDeskPriority, SocialPlatform } from "@prisma/client";
import { socialDeskInventoryBrands, socialDeskInventoryDestinations, socialDeskMatrixPlatforms, summarizeInventory } from "./inventory-definitions";

const brandDisplayNames: Record<string, string> = {
  "sng-labs": "SNG LABS",
  "team-m8tes": "Team-M8tes",
  "stadium-slop": "Stadium Slop",
  exactstat: "ExactStat",
  "rank-eye-q": "RankEyeQ",
  "handicap-hero": "Handicap Hero",
  "vote-your-cast": "VoteYourCast",
  fantasytrack: "FantasyTrack",
  "eyez-on-the-prize": "Eyez on the Prize",
};

export type RegistryAccountRow = {
  id: string;
  platform: SocialPlatform;
  existenceStatus: SocialAccountExistenceStatus;
  connectionStatus: ConnectionStatus;
  publishingEnabled: boolean;
  handle: string | null;
  displayName: string | null;
  profileUrl: string | null;
  inventorySlotKey: string | null;
  intendedPublishingMethod: string;
  publisherProvider: string;
  brand: { id: string; key: string; name: string; socialDeskPriority: SocialDeskPriority };
};

export type MatrixCell =
  | { kind: "empty" }
  | {
      kind: "account";
      accountId: string;
      existenceStatus: SocialAccountExistenceStatus;
      connectionStatus: ConnectionStatus;
      publishingEnabled: boolean;
      handle: string | null;
    };

export function buildPortfolioMatrix(accounts: RegistryAccountRow[]) {
  const byBrandPlatform = new Map<string, RegistryAccountRow>();
  for (const account of accounts) {
    if (!account.inventorySlotKey) continue;
    byBrandPlatform.set(account.inventorySlotKey, account);
  }

  const rows = socialDeskInventoryBrands.map((brand) => {
    const cells = Object.fromEntries(
      socialDeskMatrixPlatforms.map((platform) => {
        const key = `${brand.brandKey}:${platform}`;
        const account = byBrandPlatform.get(key);
        const cell: MatrixCell = account
          ? {
              kind: "account",
              accountId: account.id,
              existenceStatus: account.existenceStatus,
              connectionStatus: account.connectionStatus,
              publishingEnabled: account.publishingEnabled,
              handle: account.handle,
            }
          : { kind: "empty" };
        return [platform, cell];
      }),
    ) as Record<(typeof socialDeskMatrixPlatforms)[number], MatrixCell>;
    const brandAccounts = accounts.filter((account) => account.brand.key === brand.brandKey);
    return {
      brandKey: brand.brandKey,
      brandName: brandAccounts[0]?.brand.name ?? brandDisplayNames[brand.brandKey] ?? brand.brandKey,
      brandId: brandAccounts[0]?.brand.id ?? null,
      priority: brand.priority,
      cells,
    };
  });

  return { platforms: socialDeskMatrixPlatforms, rows, expected: summarizeInventory() };
}

export function countRegistry(accounts: RegistryAccountRow[]) {
  const expected = summarizeInventory();
  const priorityBrandKeys = new Set(socialDeskInventoryBrands.filter((b) => b.priority === "PRIORITY").map((b) => b.brandKey));
  const deferredBrandKeys = new Set(socialDeskInventoryBrands.filter((b) => b.priority === "DEFERRED").map((b) => b.brandKey));
  const slotted = accounts.filter((account) => account.inventorySlotKey && account.existenceStatus !== "ARCHIVED");
  const prioritySlotted = slotted.filter((account) => priorityBrandKeys.has(account.brand.key));
  const deferredSlotted = slotted.filter((account) => deferredBrandKeys.has(account.brand.key));
  const verifiedPublisherConnections = slotted.filter(
    (account) => account.connectionStatus === "CONNECTED" && account.publisherProvider !== "NONE" && account.publisherProvider !== "DISCORD_WEBHOOK",
  ).length;
  const verifiedDiscordConnections = slotted.filter(
    (account) => account.platform === "DISCORD" && (account.connectionStatus === "CONNECTED" || Boolean(account.profileUrl || account.handle)),
  ).length;
  return {
    expected,
    observed: {
      slottedDestinations: slotted.length,
      prioritySlotted: prioritySlotted.length,
      priorityExisting: prioritySlotted.filter((a) => a.existenceStatus === "EXISTING").length,
      priorityNeedsCreation: prioritySlotted.filter((a) => a.existenceStatus === "NEEDS_CREATION").length,
      deferredSlotted: deferredSlotted.length,
      deferredNeedsCreation: deferredSlotted.filter((a) => a.existenceStatus === "NEEDS_CREATION").length,
      existing: slotted.filter((a) => a.existenceStatus === "EXISTING").length,
      needsCreation: slotted.filter((a) => a.existenceStatus === "NEEDS_CREATION").length,
      connected: slotted.filter((a) => a.connectionStatus === "CONNECTED").length,
      verifiedPublisherConnections,
      verifiedDiscordConnections,
      publishingEnabled: slotted.filter((a) => a.publishingEnabled).length,
      discord: slotted.filter((a) => a.platform === "DISCORD").length,
    },
  };
}

export function platformGlyph(platform: SocialPlatform | string) {
  switch (platform) {
    case "X":
      return "𝕏";
    case "INSTAGRAM":
      return "IG";
    case "TIKTOK":
      return "TT";
    case "YOUTUBE":
      return "YT";
    case "DISCORD":
      return "DC";
    case "FACEBOOK":
      return "FB";
    case "LINKEDIN":
      return "in";
    default:
      return platform.slice(0, 2);
  }
}

export function connectionLabel(status: ConnectionStatus) {
  switch (status) {
    case "CONNECTED":
      return "Connected";
    case "REAUTHORIZATION_REQUIRED":
      return "Reauthorization required";
    case "CONNECTION_ERROR":
      return "Connection error";
    case "NEEDS_ATTENTION":
      return "Needs attention";
    case "DISABLED":
      return "Disabled";
    default:
      return "Not connected";
  }
}

export function existenceLabel(status: SocialAccountExistenceStatus) {
  switch (status) {
    case "NEEDS_CREATION":
      return "Needs creation";
    case "ARCHIVED":
      return "Archived";
    default:
      return "Existing";
  }
}

export { socialDeskInventoryDestinations, socialDeskMatrixPlatforms };

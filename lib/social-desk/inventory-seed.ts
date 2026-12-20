import type { PrismaClient, SocialPlatform } from "@prisma/client";
import {
  inventorySlotKey,
  intendedPublishingForPlatform,
  markerToExistence,
  socialDeskInventoryBrands,
  socialDeskInventoryDestinations,
  type SocialInventoryDestination,
} from "./inventory-definitions";

export type InventoryConflict = {
  code: string;
  brandKey: string;
  platform: SocialPlatform;
  message: string;
  accountIds?: string[];
};

export type InventorySeedReport = {
  brandsUpdated: number;
  brandsMissing: string[];
  created: number;
  linked: number;
  unchanged: number;
  conflicts: InventoryConflict[];
  summary: ReturnType<typeof import("./inventory-definitions").summarizeInventory>;
};

type SeedableAccount = {
  id: string;
  brandId: string;
  platform: SocialPlatform;
  inventorySlotKey: string | null;
  handle: string | null;
  displayName: string | null;
  profileUrl: string | null;
  ownershipEmailRef: string | null;
  ownershipNotes: string | null;
  inventoryNotes: string | null;
  existenceStatus: string;
  publisherExternalId: string | null;
  publishingEnabled: boolean;
  connectionStatus: string;
};

function ownerEnteredMetadataPresent(account: SeedableAccount) {
  return Boolean(
    account.handle?.trim() ||
      account.displayName?.trim() ||
      account.profileUrl?.trim() ||
      account.ownershipEmailRef?.trim() ||
      account.ownershipNotes?.trim() ||
      account.inventoryNotes?.trim() ||
      account.publisherExternalId?.trim(),
  );
}

/** Idempotent inventory upsert. Never invents handles/URLs. Never overwrites owner-entered metadata. Never enables publishing or simulates connections. */
export async function seedSocialDeskInventory(
  db: PrismaClient,
  destinations: readonly SocialInventoryDestination[] = socialDeskInventoryDestinations,
  options: { updateBrandPriority?: boolean } = {},
): Promise<InventorySeedReport> {
  const updateBrandPriority = options.updateBrandPriority !== false;
  const { summarizeInventory } = await import("./inventory-definitions");
  const report: InventorySeedReport = {
    brandsUpdated: 0,
    brandsMissing: [],
    created: 0,
    linked: 0,
    unchanged: 0,
    conflicts: [],
    summary: summarizeInventory(destinations),
  };

  const brands = await db.brand.findMany({
    where: { key: { in: socialDeskInventoryBrands.map((b) => b.brandKey) } },
    select: { id: true, key: true, socialDeskPriority: true },
  });
  const brandByKey = new Map(brands.map((brand) => [brand.key, brand]));

  for (const item of socialDeskInventoryBrands) {
    const brand = brandByKey.get(item.brandKey);
    if (!brand) {
      report.brandsMissing.push(item.brandKey);
      continue;
    }
    if (updateBrandPriority && brand.socialDeskPriority !== item.priority) {
      await db.brand.update({ where: { id: brand.id }, data: { socialDeskPriority: item.priority } });
      report.brandsUpdated += 1;
    }
  }

  for (const destination of destinations) {
    const brand = brandByKey.get(destination.brandKey);
    if (!brand) {
      report.conflicts.push({
        code: "MISSING_BRAND",
        brandKey: destination.brandKey,
        platform: destination.platform,
        message: `Brand key ${destination.brandKey} is not present; destination ${destination.platform} was skipped.`,
      });
      continue;
    }

    const slot = inventorySlotKey(destination.brandKey, destination.platform);
    const publishing = intendedPublishingForPlatform(destination.platform);
    const existenceStatus = markerToExistence(destination.marker);

    const bySlot = await db.socialAccount.findUnique({ where: { inventorySlotKey: slot } });
    if (bySlot) {
      if (bySlot.brandId !== brand.id || bySlot.platform !== destination.platform) {
        report.conflicts.push({
          code: "SLOT_MISMATCH",
          brandKey: destination.brandKey,
          platform: destination.platform,
          message: `inventorySlotKey ${slot} points at a different brand/platform.`,
          accountIds: [bySlot.id],
        });
        continue;
      }
      const data: Record<string, unknown> = {};
      if (bySlot.existenceStatus !== existenceStatus && !ownerEnteredMetadataPresent(bySlot as SeedableAccount)) {
        data.existenceStatus = existenceStatus;
      } else if (bySlot.existenceStatus !== existenceStatus && ownerEnteredMetadataPresent(bySlot as SeedableAccount)) {
        // Keep operator existence if they already edited metadata; still report divergence for E/N baseline.
        if ((destination.marker === "E" && bySlot.existenceStatus === "NEEDS_CREATION") || (destination.marker === "N" && bySlot.existenceStatus === "EXISTING")) {
          report.conflicts.push({
            code: "EXISTENCE_DIVERGENCE",
            brandKey: destination.brandKey,
            platform: destination.platform,
            message: `Inventory baseline is ${existenceStatus} but linked account is ${bySlot.existenceStatus}; left unchanged.`,
            accountIds: [bySlot.id],
          });
        }
      }
      if (bySlot.intendedPublishingMethod !== publishing.intendedPublishingMethod) data.intendedPublishingMethod = publishing.intendedPublishingMethod;
      if (bySlot.publisherProvider === "NONE") data.publisherProvider = publishing.publisherProvider;
      if (bySlot.accountType === "UNKNOWN" && publishing.accountType !== "UNKNOWN") data.accountType = publishing.accountType;
      // Never flip publishingEnabled or connectionStatus to connected.
      if (Object.keys(data).length) {
        await db.socialAccount.update({ where: { id: bySlot.id }, data });
      } else {
        report.unchanged += 1;
      }
      continue;
    }

    const sameBrandPlatform = await db.socialAccount.findMany({
      where: { brandId: brand.id, platform: destination.platform, existenceStatus: { not: "ARCHIVED" } },
      select: {
        id: true,
        brandId: true,
        platform: true,
        inventorySlotKey: true,
        accountType: true,
        handle: true,
        displayName: true,
        profileUrl: true,
        ownershipEmailRef: true,
        ownershipNotes: true,
        inventoryNotes: true,
        existenceStatus: true,
        publisherExternalId: true,
        publishingEnabled: true,
        connectionStatus: true,
      },
    });

    const unlinked = sameBrandPlatform.filter((account) => !account.inventorySlotKey);
    if (sameBrandPlatform.some((account) => account.inventorySlotKey && account.inventorySlotKey !== slot)) {
      report.conflicts.push({
        code: "UNEXPECTED_SLOT",
        brandKey: destination.brandKey,
        platform: destination.platform,
        message: "Found accounts for this brand/platform with a different inventorySlotKey.",
        accountIds: sameBrandPlatform.map((account) => account.id),
      });
      continue;
    }

    if (unlinked.length > 1) {
      report.conflicts.push({
        code: "AMBIGUOUS_MATCH",
        brandKey: destination.brandKey,
        platform: destination.platform,
        message: `Multiple unlinked accounts exist for ${destination.brandKey}/${destination.platform}; refuse to auto-link.`,
        accountIds: unlinked.map((account) => account.id),
      });
      continue;
    }

    if (unlinked.length === 1) {
      const account = unlinked[0];
      await db.socialAccount.update({
        where: { id: account.id },
        data: {
          inventorySlotKey: slot,
          existenceStatus: ownerEnteredMetadataPresent(account) ? undefined : existenceStatus,
          intendedPublishingMethod: publishing.intendedPublishingMethod,
          ...(account.publisherExternalId ? {} : { publisherProvider: publishing.publisherProvider }),
          ...(account.accountType === "UNKNOWN" ? { accountType: publishing.accountType } : {}),
          // Preserve connectionStatus, publishingEnabled, handles, URLs, notes.
        },
      });
      report.linked += 1;
      continue;
    }

    await db.socialAccount.create({
      data: {
        brandId: brand.id,
        platform: destination.platform,
        inventorySlotKey: slot,
        existenceStatus,
        accountType: publishing.accountType,
        lifecycleStatus: "KNOWN",
        connectionStatus: "NOT_CONNECTED",
        publishingMode: "MANUAL",
        intendedPublishingMethod: publishing.intendedPublishingMethod,
        publisherProvider: publishing.publisherProvider,
        publishingEnabled: false,
        analyticsEnabled: false,
        communityEnabled: false,
        autopilotAllowed: false,
        handle: null,
        displayName: null,
        profileUrl: null,
        externalAccountId: null,
        publisherExternalId: null,
      },
    });
    report.created += 1;
  }

  return report;
}

export function formatInventorySeedReport(report: InventorySeedReport) {
  const lines = [
    `Social Desk inventory seed`,
    `brandsUpdated=${report.brandsUpdated} created=${report.created} linked=${report.linked} unchanged=${report.unchanged}`,
    `missingBrands=${report.brandsMissing.join(",") || "none"}`,
    `conflicts=${report.conflicts.length}`,
    `totals destinations=${report.summary.totalDestinations} priority=${report.summary.priorityDestinations} deferred=${report.summary.deferredDestinations}`,
  ];
  for (const conflict of report.conflicts) {
    lines.push(`CONFLICT ${conflict.code} ${conflict.brandKey}/${conflict.platform}: ${conflict.message}`);
  }
  return lines.join("\n");
}

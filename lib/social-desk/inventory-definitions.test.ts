import { describe, expect, it } from "vitest";
import {
  inventorySlotKey,
  intendedPublishingForPlatform,
  markerToExistence,
  socialDeskInventoryBrands,
  socialDeskInventoryDestinations,
  summarizeInventory,
} from "./inventory-definitions";
import { buildPortfolioMatrix, countRegistry } from "./registry";

describe("social desk inventory definitions", () => {
  it("matches owner-supplied portfolio totals", () => {
    const summary = summarizeInventory();
    expect(socialDeskInventoryBrands).toHaveLength(9);
    expect(summary.totalDestinations).toBe(35);
    expect(summary.priorityDestinations).toBe(28);
    expect(summary.priorityExisting).toBe(18);
    expect(summary.priorityNeedsCreation).toBe(10);
    expect(summary.priorityConventional).toBe(25);
    expect(summary.priorityDiscord).toBe(3);
    expect(summary.deferredDestinations).toBe(7);
    expect(summary.portfolioConventional).toBe(31);
    expect(summary.portfolioDiscord).toBe(4);
  });

  it("uses stable slot keys and platform publishing intents", () => {
    expect(inventorySlotKey("sng-labs", "X")).toBe("sng-labs:X");
    expect(markerToExistence("E")).toBe("EXISTING");
    expect(markerToExistence("N")).toBe("NEEDS_CREATION");
    expect(intendedPublishingForPlatform("DISCORD")).toEqual({
      intendedPublishingMethod: "DISCORD_WEBHOOK",
      publisherProvider: "DISCORD_WEBHOOK",
      accountType: "WEBHOOK_DESTINATION",
    });
    expect(intendedPublishingForPlatform("X").publisherProvider).toBe("BUFFER");
  });

  it("leaves blank matrix cells empty instead of fabricating accounts", () => {
    const matrix = buildPortfolioMatrix([]);
    const sng = matrix.rows.find((row) => row.brandKey === "sng-labs");
    expect(sng?.cells.INSTAGRAM).toEqual({ kind: "empty" });
    expect(sng?.cells.X).toEqual({ kind: "empty" });
    expect(sng?.priority).toBe("PRIORITY");
    expect(matrix.rows.find((row) => row.brandKey === "fantasytrack")?.priority).toBe("DEFERRED");
  });

  it("counts slotted accounts without inventing connections", () => {
    const counts = countRegistry([
      {
        id: "1",
        platform: "X",
        existenceStatus: "EXISTING",
        connectionStatus: "NOT_CONNECTED",
        publishingEnabled: false,
        handle: null,
        displayName: null,
        profileUrl: null,
        inventorySlotKey: "sng-labs:X",
        intendedPublishingMethod: "EXTERNAL_PROVIDER",
        publisherProvider: "BUFFER",
        brand: { id: "b1", key: "sng-labs", name: "SNG LABS", socialDeskPriority: "PRIORITY" },
      },
    ]);
    expect(counts.observed.slottedDestinations).toBe(1);
    expect(counts.observed.prioritySlotted).toBe(1);
    expect(counts.observed.priorityExisting).toBe(1);
    expect(counts.observed.priorityNeedsCreation).toBe(0);
    expect(counts.observed.verifiedPublisherConnections).toBe(0);
    expect(counts.observed.verifiedDiscordConnections).toBe(0);
    expect(counts.observed.connected).toBe(0);
    expect(counts.observed.publishingEnabled).toBe(0);
    expect(counts.expected.priorityDestinations).toBe(28);
  });

  it("does not duplicate destination slots in the baseline", () => {
    const keys = socialDeskInventoryDestinations.map((d) => inventorySlotKey(d.brandKey, d.platform));
    expect(new Set(keys).size).toBe(keys.length);
  });
});

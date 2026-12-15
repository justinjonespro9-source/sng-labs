import { describe, expect, it, vi } from "vitest";
import { seedSocialDeskInventory } from "./inventory-seed";
import { socialDeskInventoryDestinations } from "./inventory-definitions";

function createMockDb(options?: { brandKeys?: string[]; existingAccounts?: Array<Record<string, unknown>> }) {
  const brandKeys = options?.brandKeys ?? ["sng-labs", "team-m8tes", "stadium-slop", "exactstat", "rank-eye-q", "handicap-hero", "vote-your-cast", "fantasytrack", "eyez-on-the-prize"];
  const brands = brandKeys.map((key, index) => ({ id: `brand_${index}`, key, socialDeskPriority: key === "fantasytrack" || key === "eyez-on-the-prize" ? "DEFERRED" : "PRIORITY" }));
  const accounts = [...(options?.existingAccounts ?? [])] as Array<Record<string, unknown>>;

  const db = {
    brand: {
      findMany: vi.fn(async () => brands),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: { socialDeskPriority: string } }) => {
        const brand = brands.find((item) => item.id === where.id);
        if (brand) brand.socialDeskPriority = data.socialDeskPriority;
        return brand;
      }),
    },
    socialAccount: {
      findUnique: vi.fn(async ({ where }: { where: { inventorySlotKey: string } }) => accounts.find((account) => account.inventorySlotKey === where.inventorySlotKey) ?? null),
      findMany: vi.fn(async ({ where }: { where: { brandId: string; platform: string } }) =>
        accounts.filter((account) => account.brandId === where.brandId && account.platform === where.platform && account.existenceStatus !== "ARCHIVED"),
      ),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: `acct_${accounts.length + 1}`, ...data };
        accounts.push(row);
        return row;
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const row = accounts.find((account) => account.id === where.id);
        if (row) Object.assign(row, data);
        return row;
      }),
    },
  };

  return { db: db as never, accounts, brands };
}

describe("seedSocialDeskInventory", () => {
  it("creates all baseline destinations with publishing disabled and not connected", async () => {
    const { db, accounts } = createMockDb();
    const report = await seedSocialDeskInventory(db);
    expect(report.created).toBe(socialDeskInventoryDestinations.length);
    expect(report.conflicts).toEqual([]);
    expect(accounts).toHaveLength(socialDeskInventoryDestinations.length);
    expect(accounts.every((account) => account.publishingEnabled === false)).toBe(true);
    expect(accounts.every((account) => account.connectionStatus === "NOT_CONNECTED")).toBe(true);
    expect(accounts.every((account) => account.handle == null && account.profileUrl == null)).toBe(true);
  });

  it("is idempotent on a second run", async () => {
    const { db } = createMockDb();
    const first = await seedSocialDeskInventory(db);
    const second = await seedSocialDeskInventory(db);
    expect(first.created).toBe(socialDeskInventoryDestinations.length);
    expect(second.created).toBe(0);
    expect(second.linked).toBe(0);
  });

  it("reports ambiguous matches instead of overwriting", async () => {
    const { db } = createMockDb({
      existingAccounts: [
        { id: "a1", brandId: "brand_0", platform: "X", inventorySlotKey: null, existenceStatus: "EXISTING", accountType: "UNKNOWN", handle: null, displayName: null, profileUrl: null, ownershipEmailRef: null, ownershipNotes: null, inventoryNotes: null, publisherExternalId: null, publishingEnabled: false, connectionStatus: "NOT_CONNECTED" },
        { id: "a2", brandId: "brand_0", platform: "X", inventorySlotKey: null, existenceStatus: "EXISTING", accountType: "UNKNOWN", handle: null, displayName: null, profileUrl: null, ownershipEmailRef: null, ownershipNotes: null, inventoryNotes: null, publisherExternalId: null, publishingEnabled: false, connectionStatus: "NOT_CONNECTED" },
      ],
    });
    const report = await seedSocialDeskInventory(db, [{ brandKey: "sng-labs", platform: "X", marker: "E" }]);
    expect(report.conflicts.some((conflict) => conflict.code === "AMBIGUOUS_MATCH")).toBe(true);
    expect(report.created).toBe(0);
  });

  it("preserves owner-entered handle when linking a single unlinked account", async () => {
    const { db, accounts } = createMockDb({
      existingAccounts: [
        { id: "a1", brandId: "brand_0", platform: "X", inventorySlotKey: null, existenceStatus: "EXISTING", accountType: "UNKNOWN", handle: "@kept", displayName: null, profileUrl: null, ownershipEmailRef: null, ownershipNotes: null, inventoryNotes: null, publisherExternalId: null, publishingEnabled: false, connectionStatus: "NOT_CONNECTED" },
      ],
    });
    const report = await seedSocialDeskInventory(db, [{ brandKey: "sng-labs", platform: "X", marker: "E" }]);
    expect(report.linked).toBe(1);
    expect(accounts[0].handle).toBe("@kept");
    expect(accounts[0].inventorySlotKey).toBe("sng-labs:X");
  });
});

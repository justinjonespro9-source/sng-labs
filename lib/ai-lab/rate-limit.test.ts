import { afterEach, describe, expect, it, vi } from "vitest";
import { assertWithinHourlyLimit } from "./rate-limit";

afterEach(() => {
  delete process.env.AI_MAX_REQUESTS_PER_HOUR;
});

describe("hourly generation limit", () => {
  it("allows requests under the limit and counts only the last hour of non-mock runs", async () => {
    process.env.AI_MAX_REQUESTS_PER_HOUR = "3";
    const count = vi.fn(async () => 2);
    const now = new Date("2026-12-19T12:00:00Z");
    await expect(assertWithinHourlyLimit({ generationRun: { count } } as never, now)).resolves.toEqual({ recent: 2, limit: 3 });
    expect(count).toHaveBeenCalledWith({ where: { createdAt: { gte: new Date("2026-12-19T11:00:00Z") }, OR: [{ usageSource: null }, { usageSource: { not: "MOCK" } }] } });
  });

  it("blocks once the limit is reached", async () => {
    process.env.AI_MAX_REQUESTS_PER_HOUR = "3";
    await expect(assertWithinHourlyLimit({ generationRun: { count: async () => 3 } } as never)).rejects.toThrow(/Hourly generation limit reached \(3\/hour/);
  });

  it("defaults to 20 per hour", async () => {
    await expect(assertWithinHourlyLimit({ generationRun: { count: async () => 20 } } as never)).rejects.toThrow(/20\/hour/);
  });
});

import { afterEach, describe, expect, it } from "vitest";
import { estimateCostUsd, getGenerationLimits, isGenerationExplicitlyEnabled, mockUsage } from "./usage";

afterEach(() => {
  delete process.env.AI_GENERATION_ENABLED;
  delete process.env.AI_PRICE_INPUT_PER_1M_USD;
  delete process.env.AI_PRICE_OUTPUT_PER_1M_USD;
  delete process.env.AI_MAX_OUTPUT_TOKENS;
});

describe("AI usage safeguards", () => {
  it("estimates cost only when pricing env is configured", () => {
    expect(estimateCostUsd(1_000_000, 1_000_000)).toBeNull();
    process.env.AI_PRICE_INPUT_PER_1M_USD = "1";
    process.env.AI_PRICE_OUTPUT_PER_1M_USD = "2";
    expect(estimateCostUsd(1_000_000, 500_000)).toBe(2);
  });

  it("keeps generation disabled unless AI_GENERATION_ENABLED is exactly true", () => {
    expect(isGenerationExplicitlyEnabled()).toBe(false);
    for (const value of ["false", "0", "off", "", "yes", "1", "enabled"]) {
      process.env.AI_GENERATION_ENABLED = value;
      expect(isGenerationExplicitlyEnabled()).toBe(false);
    }
    process.env.AI_GENERATION_ENABLED = " TRUE ";
    expect(isGenerationExplicitlyEnabled()).toBe(true);
  });

  it("exposes configurable limits", () => {
    process.env.AI_MAX_OUTPUT_TOKENS = "1500";
    expect(getGenerationLimits().maxOutputTokens).toBe(1500);
  });

  it("labels mock usage distinctly from billed charges", () => {
    const usage = mockUsage(100, 50);
    expect(usage.usageSource).toBe("MOCK");
  });
});

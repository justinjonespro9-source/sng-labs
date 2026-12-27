import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { generateMarketingExecution, getAiProviderAvailability, type MarketingExecutionProvider } from "./provider";

const originalKey = process.env.OPENAI_API_KEY;
const originalModel = process.env.AI_MODEL;
afterEach(() => {
  if (originalKey === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = originalKey;
  if (originalModel === undefined) delete process.env.AI_MODEL; else process.env.AI_MODEL = originalModel;
});

describe("AI Lab provider boundary", () => {
  it("reports missing server configuration without making a provider call", () => {
    delete process.env.OPENAI_API_KEY;
    delete process.env.AI_MODEL;
    const availability = getAiProviderAvailability();
    expect(availability.configured).toBe(false);
    expect(availability.provider).toBe("openai");
    expect(availability.model).toBeNull();
  });

  it("validates mocked provider output without consuming credits", async () => {
    const provider: MarketingExecutionProvider = { provider: "mock", model: "mock-model", generate: async () => ({ recommendation: "DO_NOT_POST", reason: "No meaningful reason to speak", whyNow: "", editorialAngle: "", draftCopy: "", visualBrief: "", cta: "", recommendedChannel: "X", timing: "Do not publish", evidenceUsed: ["Hypothetical context"], assumptions: [], warnings: [] }) };
    const result = await generateMarketingExecution({} as never, provider);
    expect(result.output.recommendation).toBe("DO_NOT_POST");
    expect(result.provider).toBe("mock");
  });

  it("rejects malformed provider output", async () => {
    const provider: MarketingExecutionProvider = { provider: "mock", model: "mock-model", generate: async () => ({ recommendation: "CREATE" }) };
    await expect(generateMarketingExecution({} as never, provider)).rejects.toThrow();
  });

  it("accepts a complete Team-M8tes event execution from a mock provider", async () => {
    const provider: MarketingExecutionProvider = { provider: "mock", model: "mock-model", generate: async () => ({ recommendation: "NEEDS_MORE_CONTEXT", reason: "Team-M8tes has no approved Growth Brief or offer", whyNow: "", editorialAngle: "", draftCopy: "", visualBrief: "", cta: "", recommendedChannel: "X", timing: "Do not publish until strategy is approved", evidenceUsed: ["San Francisco 49ers at Kansas City Chiefs", ""], assumptions: [], warnings: ["No CURRENT Product Reality"] }) };
    const result = await generateMarketingExecution({} as never, provider);
    expect(result.output.recommendation).toBe("NEEDS_MORE_CONTEXT");
    expect(result.output.evidenceUsed).toEqual(["San Francisco 49ers at Kansas City Chiefs"]);
  });

  it("rejects generated output whose required timing is empty", async () => {
    const provider: MarketingExecutionProvider = { provider: "mock", model: "mock-model", generate: async () => ({ recommendation: "NEEDS_MORE_CONTEXT", reason: "Need more context", whyNow: "", editorialAngle: "", draftCopy: "", visualBrief: "", cta: "", recommendedChannel: "X", timing: "", evidenceUsed: [], assumptions: [], warnings: [] }) };
    await expect(generateMarketingExecution({} as never, provider)).rejects.toThrow();
  });
});

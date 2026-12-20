import "server-only";

import { AI_LAB_SYSTEM_RULES, buildGenerationInput } from "./prompt";
import { generatedExecutionJsonSchema } from "./schema";
import type { MarketingExecutionProvider } from "./provider";
import { getGenerationLimits, usageFromProviderPayload, type TokenUsage } from "./usage";
import { redactSecretText } from "../social-accounts/redaction";

type OpenAiResponse = {
  output_text?: string;
  output?: Array<{ content?: Array<{ type?: string; text?: string }> }>;
  usage?: { input_tokens?: number; output_tokens?: number; total_tokens?: number };
  error?: { message?: string };
};

export type ProviderGenerateResult = {
  output: unknown;
  usage: TokenUsage;
};

function responseText(payload: OpenAiResponse) {
  if (payload.output_text) return payload.output_text;
  return payload.output?.flatMap((item) => item.content ?? []).find((item) => item.type === "output_text")?.text;
}

export function createOpenAiProvider(config: { apiKey: string; model: string }): MarketingExecutionProvider & {
  generateWithUsage(context: Parameters<MarketingExecutionProvider["generate"]>[0]): Promise<ProviderGenerateResult>;
} {
  const limits = getGenerationLimits();
  async function generateWithUsage(context: Parameters<MarketingExecutionProvider["generate"]>[0]): Promise<ProviderGenerateResult> {
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { Authorization: `Bearer ${config.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: config.model,
        instructions: AI_LAB_SYSTEM_RULES,
        input: buildGenerationInput(context),
        max_output_tokens: limits.maxOutputTokens,
        text: { format: { type: "json_schema", name: "marketing_execution", strict: true, schema: generatedExecutionJsonSchema } },
      }),
      signal: AbortSignal.timeout(limits.requestTimeoutMs),
    });
    const payload = await response.json() as OpenAiResponse;
    if (!response.ok) throw new Error(redactSecretText(payload.error?.message || `Model provider returned ${response.status}`));
    const text = responseText(payload);
    if (!text) throw new Error("Model provider returned no structured output");
    try {
      return { output: JSON.parse(text) as unknown, usage: usageFromProviderPayload(payload) };
    } catch {
      throw new Error("Model provider returned malformed structured output");
    }
  }

  return {
    provider: "openai",
    model: config.model,
    async generate(context) {
      const result = await generateWithUsage(context);
      return result.output;
    },
    generateWithUsage,
  };
}

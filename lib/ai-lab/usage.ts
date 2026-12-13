import type { GenerationUsageSource } from "@prisma/client";

export type TokenUsage = {
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
  estimatedCostUsd: number | null;
  usageSource: GenerationUsageSource;
};

/** Optional owner-configured USD prices per 1M tokens. Estimates are never claimed as billed charges. */
export function getModelPricing() {
  const inputRaw = process.env.AI_PRICE_INPUT_PER_1M_USD?.trim();
  const outputRaw = process.env.AI_PRICE_OUTPUT_PER_1M_USD?.trim();
  const input = inputRaw ? Number(inputRaw) : NaN;
  const output = outputRaw ? Number(outputRaw) : NaN;
  return {
    inputPer1M: Number.isFinite(input) && input >= 0 ? input : null,
    outputPer1M: Number.isFinite(output) && output >= 0 ? output : null,
  };
}

export function estimateCostUsd(inputTokens: number | null, outputTokens: number | null) {
  const pricing = getModelPricing();
  if (pricing.inputPer1M === null || pricing.outputPer1M === null) return null;
  const input = inputTokens ?? 0;
  const output = outputTokens ?? 0;
  return Number(((input / 1_000_000) * pricing.inputPer1M + (output / 1_000_000) * pricing.outputPer1M).toFixed(6));
}

export function getGenerationLimits() {
  const maxOutputTokens = Number(process.env.AI_MAX_OUTPUT_TOKENS || "2000");
  const maxRequestsPerHour = Number(process.env.AI_MAX_REQUESTS_PER_HOUR || "20");
  const requestTimeoutMs = Number(process.env.AI_REQUEST_TIMEOUT_MS || "45000");
  return {
    maxOutputTokens: Number.isFinite(maxOutputTokens) && maxOutputTokens > 0 ? Math.floor(maxOutputTokens) : 2000,
    maxRequestsPerHour: Number.isFinite(maxRequestsPerHour) && maxRequestsPerHour > 0 ? Math.floor(maxRequestsPerHour) : 20,
    requestTimeoutMs: Number.isFinite(requestTimeoutMs) && requestTimeoutMs >= 5000 ? Math.floor(requestTimeoutMs) : 45_000,
  };
}

export function isGenerationExplicitlyEnabled() {
  const flag = process.env.AI_GENERATION_ENABLED?.trim().toLowerCase();
  if (flag === "false" || flag === "0" || flag === "off") return false;
  // Default: enabled only when key+model present; explicit false disables even if keys exist.
  return true;
}

export function usageFromProviderPayload(payload: { usage?: { input_tokens?: number; output_tokens?: number; total_tokens?: number } } | null): TokenUsage {
  const inputTokens = payload?.usage?.input_tokens ?? null;
  const outputTokens = payload?.usage?.output_tokens ?? null;
  const totalTokens = payload?.usage?.total_tokens ?? ((inputTokens ?? 0) + (outputTokens ?? 0) || null);
  const hasProviderUsage = inputTokens !== null || outputTokens !== null;
  return {
    inputTokens,
    outputTokens,
    totalTokens,
    estimatedCostUsd: estimateCostUsd(inputTokens, outputTokens),
    usageSource: hasProviderUsage ? "PROVIDER" : "UNKNOWN",
  };
}

export function mockUsage(inputTokens = 1200, outputTokens = 400): TokenUsage {
  return {
    inputTokens,
    outputTokens,
    totalTokens: inputTokens + outputTokens,
    estimatedCostUsd: estimateCostUsd(inputTokens, outputTokens),
    usageSource: "MOCK",
  };
}

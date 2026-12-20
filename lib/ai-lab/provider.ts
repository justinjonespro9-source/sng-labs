import "server-only";

import type { ResolvedGenerationContext } from "./context";
import { generatedExecutionSchema, type GeneratedExecution } from "./schema";
import { createOpenAiProvider } from "./openai-provider";
import { getGenerationLimits, isGenerationExplicitlyEnabled } from "./usage";

export class AiProviderConfigurationError extends Error {}

export type MarketingExecutionProvider = {
  provider: string;
  model: string;
  generate(context: ResolvedGenerationContext): Promise<unknown>;
};

export function getAiProviderAvailability() {
  const model = process.env.AI_MODEL?.trim() || null;
  const hasKey = Boolean(process.env.OPENAI_API_KEY?.trim());
  const enabled = isGenerationExplicitlyEnabled();
  const configured = Boolean(hasKey && model && enabled);
  const limits = getGenerationLimits();
  return {
    configured,
    provider: "openai",
    model,
    enabled,
    hasKey,
    limits,
    disabledReason: !enabled
      ? "AI generation is off (set AI_GENERATION_ENABLED=true to enable)"
      : !hasKey || !model
        ? "OPENAI_API_KEY and AI_MODEL are required"
        : null,
  };
}

export function getConfiguredProvider(): MarketingExecutionProvider {
  const availability = getAiProviderAvailability();
  if (!availability.configured || !availability.model) {
    throw new AiProviderConfigurationError(
      availability.disabledReason
        ? `Generation is unavailable. ${availability.disabledReason}.`
        : "Generation is unavailable. Configure OPENAI_API_KEY and AI_MODEL on the server.",
    );
  }
  return createOpenAiProvider({ apiKey: process.env.OPENAI_API_KEY!, model: availability.model });
}

export async function generateMarketingExecution(
  context: ResolvedGenerationContext,
  provider: MarketingExecutionProvider = getConfiguredProvider(),
): Promise<{ output: GeneratedExecution; provider: string; model: string }> {
  const raw = await provider.generate(context);
  return { output: generatedExecutionSchema.parse(raw), provider: provider.provider, model: provider.model };
}

"use server";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ZodError } from "zod";
import { requireCommandCenterUser } from "@/lib/auth/session";
import { resolveGenerationContext } from "@/lib/ai-lab/context";
import { createDraftFromGenerationRun } from "@/lib/ai-lab/draft";
import { createOpenAiProvider } from "@/lib/ai-lab/openai-provider";
import { getAiProviderAvailability, generateMarketingExecution } from "@/lib/ai-lab/provider";
import { AI_LAB_GENERATION_VERSION, generationInputSchema, type AiLabActionState } from "@/lib/ai-lab/schema";
import { applyStrategyGate } from "@/lib/ai-lab/strategy";
import { mockUsage } from "@/lib/ai-lab/usage";
import { prisma } from "@/lib/prisma";

async function requireEditor() {
  const user = await requireCommandCenterUser();
  if (!new Set(["OWNER", "ADMIN", "EDITOR"]).has(user.role)) throw new Error("Forbidden");
  return user;
}

function optional(value: FormDataEntryValue | null) {
  return String(value ?? "").trim();
}

function publicError(error: unknown) {
  if (error instanceof ZodError) return error.issues[0]?.message || "Invalid generation input";
  if (error instanceof Error) return error.message;
  return "Generation failed";
}

export async function generateExecutionAction(_previous: AiLabActionState, formData: FormData): Promise<AiLabActionState> {
  const user = await requireEditor();
  let runId: string | undefined;
  try {
    const input = generationInputSchema.parse({
      brandId: formData.get("brandId"),
      channel: formData.get("channel"),
      growthProgramId: optional(formData.get("growthProgramId")),
      campaignId: optional(formData.get("campaignId")),
      activationId: optional(formData.get("activationId")),
      eventId: optional(formData.get("eventId")),
      opportunityId: optional(formData.get("opportunityId")),
      relationshipId: optional(formData.get("relationshipId")),
      audienceSegment: optional(formData.get("audienceSegment")),
      operatorContext: optional(formData.get("operatorContext")),
      operatorContextTrust: optional(formData.get("operatorContextTrust")) || undefined,
    });
    const context = await resolveGenerationContext(input);
    const run = await prisma.generationRun.create({ data: {
      createdById: user.id,
      brandId: input.brandId,
      campaignId: context.campaign?.id || null,
      activationId: context.activation?.id || null,
      eventId: context.event?.id || null,
      opportunityId: input.opportunityId || null,
      relationshipId: input.relationshipId || null,
      channel: input.channel,
      audienceSegment: input.audienceSegment,
      operatorContext: input.operatorContext,
      operatorContextTrust: input.operatorContextTrust,
      resolvedContext: context as unknown as Prisma.InputJsonValue,
      generationVersion: AI_LAB_GENERATION_VERSION,
      status: "PENDING",
    } });
    runId = run.id;

    const availability = getAiProviderAvailability();
    if (!availability.configured || !availability.model) {
      throw new Error(availability.disabledReason || "Generation is unavailable. Configure OPENAI_API_KEY and AI_MODEL.");
    }

    // Live path captures provider usage when present. Estimates are labeled and never claimed as billed charges.
    const openAi = createOpenAiProvider({ apiKey: process.env.OPENAI_API_KEY!, model: availability.model });
    const { output: raw, usage } = await openAi.generateWithUsage(context);
    const generated = await generateMarketingExecution(context, {
      provider: openAi.provider,
      model: openAi.model,
      generate: async () => raw,
    });
    const output = applyStrategyGate(generated.output, context.strategy, input.channel);
    await prisma.generationRun.update({ where: { id: run.id }, data: {
      provider: generated.provider,
      model: generated.model,
      recommendation: output.recommendation,
      structuredOutput: output as Prisma.InputJsonValue,
      status: "SUCCEEDED",
      errorMessage: null,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      totalTokens: usage.totalTokens,
      estimatedCostUsd: usage.estimatedCostUsd === null ? null : usage.estimatedCostUsd,
      usageSource: usage.usageSource,
    } });
    await prisma.auditEvent.create({ data: { actorId: user.id, action: "ai_lab.generate", entityType: "GenerationRun", entityId: run.id, metadata: { recommendation: output.recommendation, modelRecommendation: generated.output.recommendation, generationVersion: AI_LAB_GENERATION_VERSION, briefId: context.strategy.growthBrief?.id ?? null, briefRevision: context.strategy.growthBrief?.revision ?? null, blockingGaps: context.strategy.blockingGaps, usageSource: usage.usageSource, estimatedCostUsd: usage.estimatedCostUsd, note: "estimatedCostUsd is configuration-based estimate, not a provider invoice" } } });
  } catch (error) {
    if (runId) await prisma.generationRun.update({ where: { id: runId }, data: { status: "FAILED", errorMessage: publicError(error).slice(0, 10000) } });
    return { runId, error: publicError(error) };
  }
  redirect(`/command-center/ai-lab?run=${runId}`);
}

/** Non-billable mocked generation path for tests and local validation. */
export async function generateMockExecutionForTests(input: {
  brandId: string;
  channel: string;
  opportunityId?: string;
}) {
  const context = await resolveGenerationContext(generationInputSchema.parse(input));
  const usage = mockUsage();
  const generated = await generateMarketingExecution(context, {
    provider: "mock",
    model: "mock-model",
    generate: async () => ({
      recommendation: "NEEDS_MORE_CONTEXT",
      reason: "Mocked provider response for non-billable validation",
      whyNow: "",
      editorialAngle: "",
      draftCopy: "",
      visualBrief: "",
      cta: "",
      recommendedChannel: input.channel,
      timing: "Do not publish",
      evidenceUsed: ["Mocked generation path"],
      assumptions: ["No provider network call was made"],
      warnings: context.productReality.verified ? [] : ["No CURRENT Product Reality; public CTAs unavailable"],
    }),
  });
  return { context, generated, usage };
}

export async function createDraftFromExecutionAction(runId: string) {
  const user = await requireEditor();
  const draftId = await prisma.$transaction((tx) => createDraftFromGenerationRun(tx, runId, user.id), { isolationLevel: "Serializable" });
  revalidatePath("/command-center/ai-lab");
  revalidatePath("/command-center/queue");
  redirect(`/command-center/queue?created=${draftId}`);
}

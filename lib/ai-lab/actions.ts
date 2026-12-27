"use server";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ZodError } from "zod";
import { requireCommandCenterUser } from "@/lib/auth/session";
import { resolveGenerationContext, type ResolvedGenerationContext } from "@/lib/ai-lab/context";
import { createDraftFromGenerationRun } from "@/lib/ai-lab/draft";
import { createOpenAiProvider } from "@/lib/ai-lab/openai-provider";
import { getAiProviderAvailability, generateMarketingExecution } from "@/lib/ai-lab/provider";
import { AI_LAB_GENERATION_VERSION, formatAiLabValidationError, generationInputSchema, submittedAiLabValues, type AiLabActionState, type GeneratedExecution, type GenerationInput } from "@/lib/ai-lab/schema";
import { applyStrategyGate } from "@/lib/ai-lab/strategy";
import { assertWithinHourlyLimit } from "@/lib/ai-lab/rate-limit";
import { mockUsage, type TokenUsage } from "@/lib/ai-lab/usage";
import { isPublishPlatform } from "@/lib/publishing/platform-rules";
import { evaluateSafeguards } from "@/lib/publishing/safeguards";
import { prisma } from "@/lib/prisma";

async function requireEditor() {
  const user = await requireCommandCenterUser();
  if (!new Set(["OWNER", "ADMIN", "EDITOR"]).has(user.role)) throw new Error("Forbidden");
  return user;
}

function optional(value: FormDataEntryValue | null) {
  return String(value ?? "").trim();
}

function publicError(error: unknown, kind: "input" | "output" = "output") {
  if (error instanceof ZodError) return formatAiLabValidationError(error, kind);
  if (error instanceof Error) return error.message;
  return "Generation failed";
}

function failedState(previous: AiLabActionState, formData: FormData, error: string, runId?: string): AiLabActionState {
  return { runId, error, values: submittedAiLabValues(formData), attempt: (previous.attempt ?? 0) + 1 };
}

export async function generateExecutionAction(previous: AiLabActionState, formData: FormData): Promise<AiLabActionState> {
  const user = await requireEditor();
  let input: GenerationInput;
  try {
    input = generationInputSchema.parse({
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
  } catch (error) {
    return failedState(previous, formData, publicError(error, "input"));
  }
  const result = await runGeneration(user.id, input);
  if (result.error) return failedState(previous, formData, result.error, result.runId);
  redirect(`/command-center/ai-lab?run=${result.runId}`);
}

/** Re-runs generation with the exact inputs of a previous run (a new billable run when live). */
export async function regenerateExecutionAction(previousRunId: string): Promise<void> {
  const user = await requireEditor();
  const previous = await prisma.generationRun.findUnique({ where: { id: previousRunId } });
  if (!previous) throw new Error("Generation run not found");
  const input = generationInputSchema.parse({
    brandId: previous.brandId,
    channel: previous.channel,
    campaignId: previous.campaignId ?? "",
    activationId: previous.activationId ?? "",
    eventId: previous.eventId ?? "",
    opportunityId: previous.opportunityId ?? "",
    relationshipId: previous.relationshipId ?? "",
    audienceSegment: previous.audienceSegment ?? "",
    operatorContext: previous.operatorContext ?? "",
    operatorContextTrust: previous.operatorContextTrust ?? undefined,
  });
  const result = await runGeneration(user.id, input, previous.id);
  redirect(`/command-center/ai-lab?run=${result.runId ?? previous.id}${result.error ? `&error=${encodeURIComponent(result.error)}` : ""}`);
}

function withPublishingSafeguards(output: GeneratedExecution, context: ResolvedGenerationContext): GeneratedExecution {
  if (output.recommendation !== "CREATE" || !isPublishPlatform(context.channel)) return output;
  const snapshot = context.productReality;
  const result = evaluateSafeguards({
    brandKey: context.brand.key,
    platform: context.channel,
    text: output.draftCopy,
    productReality: snapshot.verified ? { status: "CURRENT", readiness: snapshot.readiness, publicParticipationAvailable: snapshot.publicParticipationAvailable, verifiedDestinationUrls: context.publicCtaPolicy.verifiedDestinationUrls } : null,
  });
  if (!result.blocks.length && !result.warnings.length) return output;
  return { ...output, warnings: [...output.warnings, ...result.blocks.map((item) => `Publishing safeguard (blocks publication until edited): ${item}`), ...result.warnings.map((item) => `Publishing safeguard: ${item}`)] };
}

async function runGeneration(userId: string, input: GenerationInput, regeneratedFromRunId?: string): Promise<AiLabActionState> {
  let runId: string | undefined;
  let capturedUsage: TokenUsage | undefined;
  let capturedProvider: string | undefined;
  let capturedModel: string | undefined;
  let capturedRaw: unknown;
  try {
    const availability = getAiProviderAvailability();
    if (!availability.configured || !availability.model) {
      throw new Error(availability.disabledReason || "Generation is unavailable. Configure OPENAI_API_KEY and AI_MODEL.");
    }
    await assertWithinHourlyLimit(prisma);
    const context = await resolveGenerationContext(input);
    const run = await prisma.generationRun.create({ data: {
      createdById: userId,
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

    // Live path captures provider usage when present. Estimates are labeled and never claimed as billed charges.
    const openAi = createOpenAiProvider({ apiKey: process.env.OPENAI_API_KEY!, model: availability.model });
    const { output: raw, usage } = await openAi.generateWithUsage(context);
    capturedRaw = raw;
    capturedUsage = usage;
    capturedProvider = openAi.provider;
    capturedModel = openAi.model;
    const generated = await generateMarketingExecution(context, {
      provider: openAi.provider,
      model: openAi.model,
      generate: async () => raw,
    });
    const output = withPublishingSafeguards(applyStrategyGate(generated.output, context.strategy, input.channel), context);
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
    await prisma.auditEvent.create({ data: { actorId: userId, action: "ai_lab.generate", entityType: "GenerationRun", entityId: run.id, metadata: { regeneratedFromRunId: regeneratedFromRunId ?? null, recommendation: output.recommendation, modelRecommendation: generated.output.recommendation, generationVersion: AI_LAB_GENERATION_VERSION, briefId: context.strategy.growthBrief?.id ?? null, briefRevision: context.strategy.growthBrief?.revision ?? null, blockingGaps: context.strategy.blockingGaps, usageSource: usage.usageSource, estimatedCostUsd: usage.estimatedCostUsd, note: "estimatedCostUsd is configuration-based estimate, not a provider invoice" } } });
  } catch (error) {
    if (runId) await prisma.generationRun.update({ where: { id: runId }, data: {
      status: "FAILED",
      errorMessage: publicError(error).slice(0, 10000),
      provider: capturedProvider,
      model: capturedModel,
      structuredOutput: capturedRaw === undefined ? undefined : capturedRaw as Prisma.InputJsonValue,
      inputTokens: capturedUsage?.inputTokens,
      outputTokens: capturedUsage?.outputTokens,
      totalTokens: capturedUsage?.totalTokens,
      estimatedCostUsd: capturedUsage?.estimatedCostUsd === null || capturedUsage?.estimatedCostUsd === undefined ? undefined : capturedUsage.estimatedCostUsd,
      usageSource: capturedUsage?.usageSource,
    } });
    return { runId, error: publicError(error) };
  }
  return { runId };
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

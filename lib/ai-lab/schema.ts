import { z } from "zod";

export const AI_LAB_GENERATION_VERSION = "ai-lab-v2";
/** Historical runs keep their version; every listed version shares generatedExecutionSchema. */
export const AI_LAB_SUPPORTED_GENERATION_VERSIONS = ["ai-lab-v1", "ai-lab-v2"] as const;

export const aiLabChannels = [
  "X",
  "LINKEDIN",
  "INSTAGRAM",
  "TIKTOK",
  "FACEBOOK",
  "EMAIL_OUTREACH",
  "MEDIA_PITCH",
  "INTERNAL_STRATEGY",
] as const;

export const aiLabChannelSchema = z.enum(aiLabChannels);
export const operatorContextTrustSchema = z.enum(["OPERATOR_SUPPLIED", "HYPOTHETICAL"]);
export const generationRecommendationSchema = z.enum(["CREATE", "DO_NOT_POST", "NEEDS_MORE_CONTEXT"]);

const optionalId = z.string().trim().min(1).optional().or(z.literal("")).transform((value) => value || undefined);

export const generationInputSchema = z.object({
  brandId: z.string().trim().min(1),
  channel: aiLabChannelSchema,
  growthProgramId: optionalId,
  campaignId: optionalId,
  activationId: optionalId,
  eventId: optionalId,
  opportunityId: optionalId,
  relationshipId: optionalId,
  audienceSegment: z.string().trim().max(1000).optional().transform((value) => value || undefined),
  operatorContext: z.string().trim().max(10000).optional().transform((value) => value || undefined),
  operatorContextTrust: operatorContextTrustSchema.optional(),
}).superRefine((value, ctx) => {
  if (value.operatorContext && !value.operatorContextTrust) {
    ctx.addIssue({ code: "custom", path: ["operatorContextTrust"], message: "Choose whether additional context is operator-supplied or hypothetical" });
  }
});

export type GenerationInput = z.infer<typeof generationInputSchema>;

export const generatedExecutionSchema = z.object({
  recommendation: generationRecommendationSchema,
  reason: z.string().trim().min(1).max(5000),
  whyNow: z.string().trim().max(5000),
  editorialAngle: z.string().trim().max(5000),
  draftCopy: z.string().trim().max(20000),
  visualBrief: z.string().trim().max(10000),
  cta: z.string().trim().max(2000),
  recommendedChannel: aiLabChannelSchema,
  timing: z.string().trim().min(1).max(2000),
  evidenceUsed: z.array(z.string().trim().min(1).max(2000)).max(50),
  assumptions: z.array(z.string().trim().min(1).max(2000)).max(50),
  warnings: z.array(z.string().trim().min(1).max(2000)).max(50),
}).superRefine((value, ctx) => {
  if (value.recommendation === "CREATE") {
    for (const key of ["whyNow", "editorialAngle", "draftCopy"] as const) {
      if (!value[key]) ctx.addIssue({ code: "custom", path: [key], message: `${key} is required for CREATE` });
    }
  }
});

export type GeneratedExecution = z.infer<typeof generatedExecutionSchema>;

const generatedListKeys = ["evidenceUsed", "assumptions", "warnings"] as const;

/** Drop blank list items the model sometimes emits. Empty strings are not evidence, assumptions, or warnings. */
export function normalizeGeneratedExecution(raw: unknown) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
  const value = { ...(raw as Record<string, unknown>) };
  for (const key of generatedListKeys) {
    if (!Array.isArray(value[key])) continue;
    value[key] = value[key].filter((item) => typeof item !== "string" || item.trim().length > 0);
  }
  return value;
}

export function parseGeneratedExecution(raw: unknown): GeneratedExecution {
  return generatedExecutionSchema.parse(normalizeGeneratedExecution(raw));
}

export const generatedExecutionJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["recommendation", "reason", "whyNow", "editorialAngle", "draftCopy", "visualBrief", "cta", "recommendedChannel", "timing", "evidenceUsed", "assumptions", "warnings"],
  properties: {
    recommendation: { type: "string", enum: ["CREATE", "DO_NOT_POST", "NEEDS_MORE_CONTEXT"] },
    reason: { type: "string", minLength: 1 },
    whyNow: { type: "string" },
    editorialAngle: { type: "string" },
    draftCopy: { type: "string" },
    visualBrief: { type: "string" },
    cta: { type: "string" },
    recommendedChannel: { type: "string", enum: [...aiLabChannels] },
    timing: { type: "string", minLength: 1 },
    evidenceUsed: { type: "array", items: { type: "string", minLength: 1 } },
    assumptions: { type: "array", items: { type: "string", minLength: 1 } },
    warnings: { type: "array", items: { type: "string", minLength: 1 } },
  },
} as const;

export type AiLabFormValues = Record<string, string>;

export type AiLabActionState = {
  runId?: string;
  error?: string;
  values?: AiLabFormValues;
  attempt?: number;
};

const inputFieldLabels: Record<string, string> = {
  brandId: "Brand",
  channel: "Channel",
  growthProgramId: "Growth Program",
  campaignId: "Campaign",
  activationId: "Activation",
  eventId: "Event",
  opportunityId: "Opportunity",
  relationshipId: "Relationship",
  audienceSegment: "Audience segment",
  operatorContext: "Additional context",
  operatorContextTrust: "Additional context trust",
};

const outputFieldLabels: Record<string, string> = {
  recommendation: "Generated recommendation",
  reason: "Generated reason",
  whyNow: "Generated why-now",
  editorialAngle: "Generated editorial angle",
  draftCopy: "Generated draft copy",
  visualBrief: "Generated visual brief",
  cta: "Generated CTA",
  recommendedChannel: "Generated channel",
  timing: "Generated timing",
  evidenceUsed: "Generated evidence",
  assumptions: "Generated assumptions",
  warnings: "Generated warnings",
};

function fieldLabel(path: PropertyKey[], labels: Record<string, string>) {
  const key = String(path[0] ?? "");
  const label = labels[key] || "Generation";
  return path.length > 1 && typeof path[1] === "number" ? `${label} item ${path[1] + 1}` : label;
}

export function formatAiLabValidationError(error: z.ZodError, kind: "input" | "output") {
  const issue = error.issues[0];
  if (!issue) return kind === "input" ? "The generation form is incomplete." : "The model returned an incomplete execution.";
  const labels = kind === "input" ? inputFieldLabels : outputFieldLabels;
  const label = fieldLabel(issue.path, labels);
  if (issue.code === "too_small") {
    return kind === "input"
      ? `${label} is required.`
      : `${label} was empty. The model must return a complete structured execution.`;
  }
  if (issue.code === "too_big") return `${label} is too long.`;
  if (issue.code === "invalid_value" || issue.code === "invalid_type") {
    return kind === "input" ? `${label} is invalid.` : `${label} was invalid.`;
  }
  if (issue.code === "custom" && issue.message) return issue.message;
  return kind === "input" ? `${label} is invalid.` : `${label} was invalid.`;
}

export function submittedAiLabValues(formData: FormData): AiLabFormValues {
  const values: AiLabFormValues = {};
  for (const [key, value] of formData.entries()) {
    if (key.startsWith("$") || typeof value !== "string") continue;
    values[key] = value;
  }
  return values;
}

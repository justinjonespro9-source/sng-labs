import { describe, expect, it } from "vitest";
import { AI_LAB_GENERATION_VERSION, AI_LAB_SUPPORTED_GENERATION_VERSIONS, formatAiLabValidationError, generatedExecutionJsonSchema, generatedExecutionSchema, generationInputSchema, parseGeneratedExecution, submittedAiLabValues } from "./schema";
import { ZodError } from "zod";

const base = { reason: "A decision", whyNow: "", editorialAngle: "", draftCopy: "", visualBrief: "", cta: "", recommendedChannel: "X", timing: "Do not publish", evidenceUsed: [], assumptions: [], warnings: [] };

describe("AI Lab contracts", () => {
  it("uses one explicit server generation version", () => expect(AI_LAB_GENERATION_VERSION).toBe("ai-lab-v2"));

  it("still parses historical ai-lab-v1 structured output", () => {
    const v1Output = { recommendation: "CREATE", reason: "Week 1 matters", whyNow: "Kickoff", editorialAngle: "Exact angle", draftCopy: "Copy", visualBrief: "", cta: "Play", recommendedChannel: "X", timing: "Sunday", evidenceUsed: ["event"], assumptions: [], warnings: [] };
    expect(AI_LAB_SUPPORTED_GENERATION_VERSIONS).toContain("ai-lab-v1");
    expect(generatedExecutionSchema.parse(v1Output).recommendation).toBe("CREATE");
  });

  it("treats DO_NOT_POST and NEEDS_MORE_CONTEXT as valid without filler copy", () => {
    expect(generatedExecutionSchema.parse({ ...base, recommendation: "DO_NOT_POST" }).draftCopy).toBe("");
    expect(generatedExecutionSchema.parse({ ...base, recommendation: "NEEDS_MORE_CONTEXT" }).draftCopy).toBe("");
  });

  it("requires meaningful draft fields for CREATE", () => {
    expect(() => generatedExecutionSchema.parse({ ...base, recommendation: "CREATE" })).toThrow();
  });

  it("requires a trust label whenever operator context is supplied", () => {
    expect(() => generationInputSchema.parse({ brandId: "brand", channel: "X", operatorContext: "NFL Sunday" })).toThrow();
    expect(generationInputSchema.parse({ brandId: "brand", channel: "X", operatorContext: "NFL Sunday", operatorContextTrust: "HYPOTHETICAL" }).operatorContextTrust).toBe("HYPOTHETICAL");
  });

  it("accepts a valid Team-M8tes event-based generation request with optional records left empty", () => {
    const parsed = generationInputSchema.parse({
      brandId: "cmu1a0a920005kuqksw4c9c6k",
      channel: "X",
      growthProgramId: "",
      campaignId: "",
      activationId: "",
      eventId: "event-sf-kc-2026-12-27",
      opportunityId: "",
      relationshipId: "",
      audienceSegment: "NFL fans who enjoy meeting and connecting with fellow fans",
      operatorContext: "Valid populated instructions for a Team-M8tes NFL Sunday post",
      operatorContextTrust: "OPERATOR_SUPPLIED",
    });
    expect(parsed).toMatchObject({
      brandId: "cmu1a0a920005kuqksw4c9c6k",
      channel: "X",
      eventId: "event-sf-kc-2026-12-27",
      operatorContextTrust: "OPERATOR_SUPPLIED",
    });
    expect(parsed.growthProgramId).toBeUndefined();
    expect(parsed.opportunityId).toBeUndefined();
  });

  it("maps the Production Zod min-length failure to a field-specific generated-output error", () => {
    try {
      generatedExecutionSchema.parse({ ...base, recommendation: "NEEDS_MORE_CONTEXT", timing: "" });
      throw new Error("expected validation to fail");
    } catch (error) {
      expect(error).toBeInstanceOf(ZodError);
      expect((error as ZodError).issues[0]?.message).toBe("Too small: expected string to have >=1 characters");
      expect(formatAiLabValidationError(error as ZodError, "output")).toBe("Generated timing was empty. The model must return a complete structured execution.");
    }
  });

  it("drops blank evidence items without relaxing CREATE copy requirements", () => {
    const parsed = parseGeneratedExecution({
      recommendation: "CREATE",
      reason: "Sunday meetup window",
      whyNow: "Kickoff today",
      editorialAngle: "Find fellow fans",
      draftCopy: "Chiefs Sunday. Meet other fans.",
      visualBrief: "",
      cta: "",
      recommendedChannel: "X",
      timing: "Before kickoff",
      evidenceUsed: ["Operator-supplied NFL Sunday context", ""],
      assumptions: ["  "],
      warnings: [],
    });
    expect(parsed.evidenceUsed).toEqual(["Operator-supplied NFL Sunday context"]);
    expect(parsed.assumptions).toEqual([]);
    expect(() => parseGeneratedExecution({ ...parsed, draftCopy: "" })).toThrow();
  });

  it("accepts a fact-safe Team-M8tes NEEDS_MORE_CONTEXT execution when strategy is incomplete", () => {
    expect(parseGeneratedExecution({
      recommendation: "NEEDS_MORE_CONTEXT",
      reason: "No approved Growth Brief or offer is available for Team-M8tes.",
      whyNow: "",
      editorialAngle: "",
      draftCopy: "",
      visualBrief: "",
      cta: "",
      recommendedChannel: "X",
      timing: "Do not publish until an approved Growth Brief and offer exist.",
      evidenceUsed: ["San Francisco 49ers at Kansas City Chiefs is a trusted event record"],
      assumptions: ["Operator-supplied context is not independently verified"],
      warnings: ["No CURRENT Product Reality"],
    }).recommendation).toBe("NEEDS_MORE_CONTEXT");
  });

  it("requires non-empty reason and timing in the provider JSON schema", () => {
    expect(generatedExecutionJsonSchema.properties.reason.minLength).toBe(1);
    expect(generatedExecutionJsonSchema.properties.timing.minLength).toBe(1);
    expect(generatedExecutionJsonSchema.properties.evidenceUsed.items.minLength).toBe(1);
  });

  it("preserves submitted AI Lab form values after a failed action", () => {
    const formData = new FormData();
    formData.set("brandId", "cmu1a0a920005kuqksw4c9c6k");
    formData.set("channel", "X");
    formData.set("eventId", "event-sf-kc-2026-12-27");
    formData.set("audienceSegment", "NFL fans who enjoy meeting and connecting with fellow fans");
    formData.set("operatorContext", "Valid populated instructions for a Team-M8tes NFL Sunday post");
    formData.set("operatorContextTrust", "OPERATOR_SUPPLIED");
    formData.set("$ACTION_ID", "ignore");
    expect(submittedAiLabValues(formData)).toEqual({
      brandId: "cmu1a0a920005kuqksw4c9c6k",
      channel: "X",
      eventId: "event-sf-kc-2026-12-27",
      audienceSegment: "NFL fans who enjoy meeting and connecting with fellow fans",
      operatorContext: "Valid populated instructions for a Team-M8tes NFL Sunday post",
      operatorContextTrust: "OPERATOR_SUPPLIED",
    });
  });
});

import { describe, expect, it } from "vitest";
import {
  brandBrainFieldValuesEqual,
  buildBrandBrainApplyPreview,
  captureBrandBrainFieldBaseline,
  comparableBrandBrainValue,
  isEmptyBaselineSentinel,
  parseProposedBrandBrainValue,
  serializeBrandBrainField,
} from "./brand-brain-apply";

function brand(overrides: Record<string, unknown> = {}) {
  return {
    id: "brand1",
    key: "fixture",
    name: "Fixture",
    description: "Old description",
    purpose: "Old purpose",
    corePromise: "Old promise",
    coreProposition: "Old positioning",
    audience: "Old audience",
    secondaryAudiences: ["A"],
    distributionAudiences: ["B"],
    jobsToBeDone: ["Job"],
    contentPillars: ["Pillar"],
    contentModes: [{ name: "Explain", goal: "Explain something" }],
    communicationPatterns: ["Pattern"],
    objectives: ["Objective"],
    terminology: null,
    factualRequirements: ["Fact"],
    aiOperatingInstructions: ["AI"],
    callToActionRules: "Old CTA rules",
    defaultCadenceNotes: "Old cadence",
    preferredContent: ["Preferred"],
    prohibitedContent: ["Prohibited"],
    relevantUrls: [],
    voice: "Old voice",
    primaryCtas: [],
    brandBrainVersion: 1,
    brandBrainConfiguredAt: new Date("2026-10-01T00:00:00.000Z"),
    ...overrides,
  } as never;
}

function review(overrides: Record<string, unknown> = {}) {
  return {
    id: "rev1",
    brandId: "brand1",
    fieldKey: "corePromise",
    existingValue: "Old promise",
    proposedValue: "Predict the exact number.",
    reason: "Owner wording",
    verificationDependency: null,
    decision: "APPROVED_FOR_WRITE",
    appliedAt: null,
    appliedById: null,
    appliedBrandVersion: null,
    updatedById: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  } as never;
}

describe("Brand Brain apply", () => {
  it("parses string, array, content mode, and URL field kinds", () => {
    expect(parseProposedBrandBrainValue("string", "Predict the exact number.")).toBe("Predict the exact number.");
    expect(parseProposedBrandBrainValue("stringArray", "One; Two\nThree")).toEqual(["One", "Two", "Three"]);
    expect(parseProposedBrandBrainValue("contentModes", "Prediction Challenge | Invite a pick\nDo Not Post | Skip weak context")).toEqual([
      { name: "Prediction Challenge", goal: "Invite a pick" },
      { name: "Do Not Post", goal: "Skip weak context" },
    ]);
    expect(parseProposedBrandBrainValue("urlArray", "See https://exact-stat.com and https://exact-stat.com/markets")).toEqual([
      "https://exact-stat.com",
      "https://exact-stat.com/markets",
    ]);
  });

  it("only marks APPROVED_FOR_WRITE non-stale mapped rows as applyable", () => {
    const preview = buildBrandBrainApplyPreview({
      brand: brand(),
      reviews: [
        review(),
        review({ id: "rev2", fieldKey: "purpose", existingValue: "Old purpose", proposedValue: "New purpose", decision: "PENDING" }),
        review({ id: "rev3", fieldKey: "voice", existingValue: "Old voice", proposedValue: "New voice", decision: "REJECTED" }),
        review({
          id: "rev4",
          fieldKey: "audience",
          existingValue: "Baseline audience",
          proposedValue: "New audience",
          decision: "APPROVED_FOR_WRITE",
        }),
        review({
          id: "rev5",
          fieldKey: "coreProposition",
          existingValue: "Old positioning",
          proposedValue: "Beyond Binary.",
          decision: "APPLIED",
          appliedAt: new Date(),
          appliedBrandVersion: 1,
        }),
      ],
    });

    const byKey = Object.fromEntries(preview.rows.map((row) => [row.fieldKey, row]));
    expect(byKey.corePromise.applyable).toBe(true);
    expect(byKey.purpose.applyable).toBe(false);
    expect(byKey.voice.applyable).toBe(false);
    expect(byKey.audience.applyable).toBe(false);
    expect(byKey.audience.stale).toBe(true);
    expect(byKey.coreProposition.applyable).toBe(false);
    expect(byKey.coreProposition.blockReason).toMatch(/Already applied/i);
    expect(preview.applyableCount).toBe(1);
  });

  it("detects stale baselines when Brand values changed after review capture", () => {
    const preview = buildBrandBrainApplyPreview({
      brand: brand({ corePromise: "Changed by operator" }),
      reviews: [review({ existingValue: "Old promise", proposedValue: "Predict the exact number." })],
    });
    expect(preview.rows[0]?.stale).toBe(true);
    expect(preview.rows[0]?.applyable).toBe(false);
  });

  it("serializes content modes for before/after preview", () => {
    expect(serializeBrandBrainField("contentModes", [{ name: "Reveal", goal: "Show the final" }])).toBe("Reveal | Show the final");
  });

  it("treats formatting-only array separators as equal without disabling stale detection", () => {
    expect(brandBrainFieldValuesEqual("stringArray", "One; Two; Three", "One\nTwo\nThree")).toBe(true);
    expect(brandBrainFieldValuesEqual("stringArray", "One; Two", "One\nTwo\nThree")).toBe(false);
    expect(brandBrainFieldValuesEqual("urlArray", "(empty)", "")).toBe(true);
    expect(isEmptyBaselineSentinel("(none stored)")).toBe(true);
    expect(brandBrainFieldValuesEqual("jsonText", "(none stored)", "")).toBe(true);
  });

  it("does not treat abbreviated content-mode names as equal to structured Brand modes", () => {
    const structured = captureBrandBrainFieldBaseline("contentModes", [
      { name: "Concept Explainer", goal: "Make the mechanic understandable" },
      { name: "Do Not Post", goal: "Skip weak context" },
    ]);
    expect(brandBrainFieldValuesEqual("contentModes", "Concept Explainer; Do Not Post", structured)).toBe(false);
    expect(brandBrainFieldValuesEqual("contentModes", structured, structured)).toBe(true);
    expect(comparableBrandBrainValue("contentModes", "Concept Explainer; Do Not Post")).toContain("incompleteModeNames");
  });

  it("still flags genuine concurrent Brand edits as stale", () => {
    const preview = buildBrandBrainApplyPreview({
      brand: brand({
        contentPillars: ["The Exact Number", "Precision as Skill", "Changed Pillar"],
        relevantUrls: ["https://exact-stat.com"],
      }),
      reviews: [
        review({
          id: "pillars",
          fieldKey: "contentPillars",
          existingValue: "The Exact Number; Precision as Skill; Concept in Development",
          proposedValue: "New pillars",
        }),
        review({
          id: "urls",
          fieldKey: "relevantUrls",
          existingValue: "(empty)",
          proposedValue: "https://exact-stat.com/markets",
        }),
      ],
    });
    const byKey = Object.fromEntries(preview.rows.map((row) => [row.fieldKey, row]));
    expect(byKey.contentPillars.stale).toBe(true);
    expect(byKey.relevantUrls.stale).toBe(true);
  });

  it("does not mark formatting-only or empty-sentinel baselines as stale", () => {
    const preview = buildBrandBrainApplyPreview({
      brand: brand({
        contentPillars: ["The Exact Number", "Precision as Skill", "Concept in Development", "What We Are Learning"],
        preferredContent: ["Concept explainers", "Prototype learnings", "Exact-number prompts clearly labeled as concepts"],
        objectives: ["Test whether fans understand the exact-number mechanic", "Learn from prototype sessions", "Prepare a validated concept before any public launch"],
        relevantUrls: [],
        terminology: null,
      }),
      reviews: [
        review({
          id: "pillars",
          fieldKey: "contentPillars",
          existingValue: "The Exact Number; Precision as Skill; Concept in Development; What We Are Learning",
          proposedValue: "Predict the Exact Number; Beyond Binary",
        }),
        review({
          id: "preferred",
          fieldKey: "preferredContent",
          existingValue: "Concept explainers; Prototype learnings; Exact-number prompts clearly labeled as concepts",
          proposedValue: "Pregame challenges",
        }),
        review({
          id: "objectives",
          fieldKey: "objectives",
          existingValue: "Test whether fans understand the exact-number mechanic; Learn from prototype sessions; Prepare a validated concept before any public launch",
          proposedValue: "Establish measurable consumer interest",
        }),
        review({
          id: "urls",
          fieldKey: "relevantUrls",
          existingValue: "(empty)",
          proposedValue: "https://exact-stat.com",
        }),
        review({
          id: "terms",
          fieldKey: "terminology",
          existingValue: "(none stored)",
          proposedValue: "Preferred: exact number",
        }),
      ],
    });
    for (const row of preview.rows) {
      expect(row.stale).toBe(false);
      expect(row.applyable).toBe(true);
    }
    expect(preview.applyableCount).toBe(5);
  });
});

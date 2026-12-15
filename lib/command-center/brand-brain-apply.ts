import type { Brand, BrandBrainFieldReview, Prisma, PrismaClient } from "@prisma/client";
import { contentModesFromValue, parseContentModes } from "./brand-brain";
import { withSerializableRetry } from "../growth/tx";

export type BrandBrainFieldKind = "string" | "stringArray" | "contentModes" | "jsonText" | "urlArray";

export type BrandBrainFieldSpec = {
  fieldKey: string;
  brandColumn: keyof Brand;
  kind: BrandBrainFieldKind;
  label: string;
};

/** Writable Brand Brain columns addressable by review fieldKey. */
export const BRAND_BRAIN_APPLY_FIELDS: BrandBrainFieldSpec[] = [
  { fieldKey: "description", brandColumn: "description", kind: "string", label: "Product description" },
  { fieldKey: "purpose", brandColumn: "purpose", kind: "string", label: "Purpose" },
  { fieldKey: "corePromise", brandColumn: "corePromise", kind: "string", label: "Core promise" },
  { fieldKey: "coreProposition", brandColumn: "coreProposition", kind: "string", label: "Positioning" },
  { fieldKey: "audience", brandColumn: "audience", kind: "string", label: "Primary audience" },
  { fieldKey: "secondaryAudiences", brandColumn: "secondaryAudiences", kind: "stringArray", label: "Secondary audiences" },
  { fieldKey: "distributionAudiences", brandColumn: "distributionAudiences", kind: "stringArray", label: "Distribution audiences" },
  { fieldKey: "jobsToBeDone", brandColumn: "jobsToBeDone", kind: "stringArray", label: "Jobs to be done / participation loop" },
  { fieldKey: "contentPillars", brandColumn: "contentPillars", kind: "stringArray", label: "Messaging pillars" },
  { fieldKey: "contentModes", brandColumn: "contentModes", kind: "contentModes", label: "Content modes" },
  { fieldKey: "communicationPatterns", brandColumn: "communicationPatterns", kind: "stringArray", label: "Communication patterns" },
  { fieldKey: "objectives", brandColumn: "objectives", kind: "stringArray", label: "Objectives" },
  { fieldKey: "terminology", brandColumn: "terminology", kind: "jsonText", label: "Approved terminology" },
  { fieldKey: "factualRequirements", brandColumn: "factualRequirements", kind: "stringArray", label: "Factual requirements" },
  { fieldKey: "aiOperatingInstructions", brandColumn: "aiOperatingInstructions", kind: "stringArray", label: "AI operating instructions" },
  { fieldKey: "callToActionRules", brandColumn: "callToActionRules", kind: "string", label: "CTA rules" },
  { fieldKey: "defaultCadenceNotes", brandColumn: "defaultCadenceNotes", kind: "string", label: "Content cadence" },
  { fieldKey: "preferredContent", brandColumn: "preferredContent", kind: "stringArray", label: "Preferred content" },
  { fieldKey: "prohibitedContent", brandColumn: "prohibitedContent", kind: "stringArray", label: "Prohibited content" },
  { fieldKey: "relevantUrls", brandColumn: "relevantUrls", kind: "urlArray", label: "Website / destinations" },
  { fieldKey: "voice", brandColumn: "voice", kind: "string", label: "Voice" },
  { fieldKey: "primaryCtas", brandColumn: "primaryCtas", kind: "stringArray", label: "Primary CTAs" },
];

const fieldByKey = new Map(BRAND_BRAIN_APPLY_FIELDS.map((field) => [field.fieldKey, field]));

export function getBrandBrainApplyField(fieldKey: string) {
  return fieldByKey.get(fieldKey) ?? null;
}

/** Prefer the typed Brand column serialization; fall back only for unmapped proposal keys. */
export function baselineForBrandBrainProposal(brand: Brand, fieldKey: string, fallback: string) {
  const spec = getBrandBrainApplyField(fieldKey);
  if (!spec) return fallback;
  return captureBrandBrainFieldBaseline(spec.kind, brand[spec.brandColumn]);
}

function splitList(value: string) {
  return value
    .split(/\n|;/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function extractUrls(value: string) {
  const matches = value.match(/https?:\/\/[^\s)|,\]]+/gi) ?? [];
  return [...new Set(matches.map((url) => url.replace(/[.,;]+$/, "")))];
}

/** Human-readable empty placeholders that must never be treated as real Brand baselines. */
export function isEmptyBaselineSentinel(value: string | null | undefined): boolean {
  const raw = String(value ?? "").trim();
  if (!raw) return true;
  return /^\((?:empty(?:\s*\/[^)]*)?|none stored|not stored|not explicit)\)$/i.test(raw);
}

/**
 * Canonical review baseline for a Brand Brain column.
 * Always derive from the typed Brand value — never from display summaries.
 */
export function captureBrandBrainFieldBaseline(kind: BrandBrainFieldKind, value: unknown): string {
  return serializeBrandBrainField(kind, value);
}

export function serializeBrandBrainField(kind: BrandBrainFieldKind, value: unknown): string {
  if (value === null || value === undefined) return "";
  switch (kind) {
    case "string":
      return String(value);
    case "stringArray":
    case "urlArray":
      return Array.isArray(value) ? value.map(String).join("\n") : String(value);
    case "contentModes":
      return contentModesFromValue(value)
        .map((mode) => `${mode.name} | ${mode.goal}${mode.example ? ` | ${mode.example}` : ""}`)
        .join("\n");
    case "jsonText":
      if (typeof value === "string") return value;
      if (value && typeof value === "object" && "summary" in (value as object)) return String((value as { summary: unknown }).summary ?? "");
      if (Array.isArray(value) && value.length === 0) return "";
      if (value && typeof value === "object" && !Object.keys(value as object).length) return "";
      return JSON.stringify(value);
    default:
      return String(value);
  }
}

/**
 * Schema-aware comparable form for stale detection.
 * - stringArray/urlArray: semicolon vs newline formatting is ignored; item text must match
 * - empty display sentinels normalize to empty
 * - contentModes require structured name|goal lines; name-only summaries are not equal to full modes
 * - genuine concurrent Brand edits still produce unequal comparables
 */
export function comparableBrandBrainValue(kind: BrandBrainFieldKind, serialized: string | null | undefined): string {
  const raw = String(serialized ?? "");
  if (isEmptyBaselineSentinel(raw)) {
    return kind === "string" || kind === "jsonText" ? "" : "[]";
  }

  switch (kind) {
    case "string":
    case "jsonText":
      return raw.replace(/\s+/g, " ").trim();
    case "stringArray":
    case "urlArray":
      return JSON.stringify(splitList(raw));
    case "contentModes": {
      const structuredSource = raw.includes("|")
        ? raw
            .split(/\n/)
            .map((line) => line.trim())
            .filter(Boolean)
            .join("\n")
        : "";
      if (!structuredSource) {
        // Name-only / abbreviated baselines are incomplete — keep them unequal to structured Brand values.
        return JSON.stringify({ incompleteModeNames: splitList(raw) });
      }
      return JSON.stringify(
        parseContentModes(structuredSource).map((mode) => ({
          name: mode.name,
          goal: mode.goal,
          example: mode.example ?? "",
        })),
      );
    }
    default:
      return raw.replace(/\s+/g, " ").trim();
  }
}

export function brandBrainFieldValuesEqual(kind: BrandBrainFieldKind, leftSerialized: string | null | undefined, rightSerialized: string | null | undefined) {
  return comparableBrandBrainValue(kind, leftSerialized) === comparableBrandBrainValue(kind, rightSerialized);
}

export function parseProposedBrandBrainValue(kind: BrandBrainFieldKind, proposedValue: string | null | undefined): unknown {
  const raw = String(proposedValue ?? "").trim();
  switch (kind) {
    case "string":
      if (!raw) throw new Error("Proposed string value is empty");
      return raw;
    case "stringArray": {
      const items = splitList(raw);
      if (!items.length) throw new Error("Proposed string-array value is empty");
      return items;
    }
    case "urlArray": {
      const urls = extractUrls(raw);
      if (!urls.length) throw new Error("Proposed URL list must include at least one http(s) URL");
      for (const url of urls) {
        const parsed = new URL(url);
        if (!["http:", "https:"].includes(parsed.protocol)) throw new Error(`Unsupported URL protocol: ${url}`);
      }
      return urls;
    }
    case "contentModes": {
      const modes = raw.includes("|") ? parseContentModes(raw) : splitList(raw).map((name) => ({ name, goal: name }));
      if (!modes.length) throw new Error("Proposed content modes are empty");
      return modes;
    }
    case "jsonText":
      if (!raw) throw new Error("Proposed terminology/text JSON value is empty");
      return { summary: raw };
    default:
      throw new Error(`Unsupported Brand Brain field kind: ${kind}`);
  }
}

export type ApplyPreviewRow = {
  reviewId: string;
  fieldKey: string;
  label: string;
  decision: string;
  before: string;
  after: string;
  stale: boolean;
  staleDetail: string | null;
  applyable: boolean;
  blockReason: string | null;
};

export function buildBrandBrainApplyPreview(input: {
  brand: Brand;
  reviews: BrandBrainFieldReview[];
}): { rows: ApplyPreviewRow[]; applyableCount: number; blockedCount: number } {
  const rows: ApplyPreviewRow[] = input.reviews.map((review) => {
    const spec = getBrandBrainApplyField(review.fieldKey);
    if (!spec) {
      return {
        reviewId: review.id,
        fieldKey: review.fieldKey,
        label: review.fieldKey,
        decision: review.decision,
        before: review.existingValue ?? "",
        after: review.proposedValue ?? "",
        stale: false,
        staleDetail: null,
        applyable: false,
        blockReason: "Field key is not mapped to a writable Brand Brain column",
      };
    }

    const currentSerialized = captureBrandBrainFieldBaseline(spec.kind, input.brand[spec.brandColumn]);
    const baseline = String(review.existingValue ?? "");
    const stale = !brandBrainFieldValuesEqual(spec.kind, baseline, currentSerialized);
    let blockReason: string | null = null;
    let applyable = false;

    if (review.decision === "APPLIED" || review.appliedAt) {
      blockReason = "Already applied — duplicate application blocked";
    } else if (review.decision !== "APPROVED_FOR_WRITE") {
      blockReason = `Decision is ${review.decision}; only APPROVED_FOR_WRITE rows can be applied`;
    } else if (stale) {
      blockReason = "Stale proposal: Brand field changed since this review baseline was captured";
    } else {
      try {
        parseProposedBrandBrainValue(spec.kind, review.proposedValue);
        applyable = true;
      } catch (error) {
        blockReason = error instanceof Error ? error.message : "Invalid proposed value";
      }
    }

    return {
      reviewId: review.id,
      fieldKey: review.fieldKey,
      label: spec.label,
      decision: review.decision,
      before: currentSerialized,
      after: String(review.proposedValue ?? ""),
      stale,
      staleDetail: stale ? `Current Brand value differs from review baseline.\nBaseline: ${baseline || "—"}\nCurrent: ${currentSerialized || "—"}` : null,
      applyable,
      blockReason,
    };
  });

  return {
    rows,
    applyableCount: rows.filter((row) => row.applyable).length,
    blockedCount: rows.filter((row) => !row.applyable).length,
  };
}

export async function applyApprovedBrandBrainReviews(
  db: PrismaClient,
  input: { brandId: string; actorId: string; reviewIds?: string[]; now?: Date },
) {
  const now = input.now ?? new Date();
  return withSerializableRetry(db, async (tx) => {
    const brand = await tx.brand.findUnique({ where: { id: input.brandId } });
    if (!brand) throw new Error("Brand not found");

    const reviews = await tx.brandBrainFieldReview.findMany({
      where: {
        brandId: input.brandId,
        ...(input.reviewIds?.length ? { id: { in: input.reviewIds } } : { decision: "APPROVED_FOR_WRITE" }),
      },
      orderBy: { fieldKey: "asc" },
    });
    if (!reviews.length) throw new Error("No APPROVED_FOR_WRITE Brand Brain review rows selected to apply");

    const preview = buildBrandBrainApplyPreview({ brand, reviews });
    const applyable = preview.rows.filter((row) => row.applyable);
    if (!applyable.length) {
      const reasons = preview.rows.map((row) => `${row.fieldKey}: ${row.blockReason}`).join("; ");
      throw new Error(`No applyable Brand Brain rows. ${reasons}`);
    }
    // Explicit ID selection must be all-or-nothing so owners never partially apply a confirmed set by accident.
    if (input.reviewIds?.length && applyable.length !== reviews.length) {
      const blocked = preview.rows.filter((row) => !row.applyable).map((row) => `${row.fieldKey} (${row.blockReason})`);
      throw new Error(`Refusing partial apply of explicitly selected rows: ${blocked.join("; ")}`);
    }

    const patch: Prisma.BrandUpdateInput = {};
    const appliedDetails: { reviewId: string; fieldKey: string; before: string; after: string }[] = [];

    for (const row of applyable) {
      const spec = getBrandBrainApplyField(row.fieldKey)!;
      const parsed = parseProposedBrandBrainValue(spec.kind, row.after);
      (patch as Record<string, unknown>)[spec.brandColumn] = parsed;
      appliedDetails.push({ reviewId: row.reviewId, fieldKey: row.fieldKey, before: row.before, after: row.after });
    }

    const nextVersion = (brand.brandBrainVersion ?? 0) + 1;
    const updatedBrand = await tx.brand.update({
      where: { id: brand.id },
      data: {
        ...patch,
        brandBrainVersion: nextVersion,
        brandBrainConfiguredAt: brand.brandBrainConfiguredAt ?? now,
      },
    });

    await tx.brandBrainFieldReview.updateMany({
      where: { id: { in: applyable.map((row) => row.reviewId) } },
      data: {
        decision: "APPLIED",
        appliedAt: now,
        appliedById: input.actorId,
        appliedBrandVersion: nextVersion,
        updatedById: input.actorId,
      },
    });

    await tx.auditEvent.create({
      data: {
        actorId: input.actorId,
        action: "brand_brain.apply",
        entityType: "Brand",
        entityId: brand.id,
        metadata: {
          brandKey: brand.key,
          previousVersion: brand.brandBrainVersion,
          nextVersion,
          appliedReviewIds: applyable.map((row) => row.reviewId),
          fields: appliedDetails,
          note: "Explicit apply only. APPROVED_FOR_WRITE never mutates Brand by itself.",
        },
      },
    });

    return {
      brand: updatedBrand,
      appliedCount: applyable.length,
      nextVersion,
      applied: appliedDetails,
      preview,
    };
  });
}

import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { applyApprovedBrandBrainReviews, buildBrandBrainApplyPreview } from "./brand-brain-apply";

const url = process.env.GROWTH_OS_INTEGRATION_DATABASE_URL;

function assertLocalDatabase(raw: string) {
  const parsed = new URL(raw);
  if (!["localhost", "127.0.0.1"].includes(parsed.hostname) || /neon|vercel|ep-[a-z]+-[a-z]+-/i.test(raw)) {
    throw new Error("GROWTH_OS_INTEGRATION_DATABASE_URL must point at a local, isolated database");
  }
}

describe.skipIf(!url)("Brand Brain apply integration (local isolated DB only)", () => {
  let db: PrismaClient;
  const tag = `bb-apply-${randomUUID().slice(0, 8)}`;
  const ids: { brandId?: string; userId?: string } = {};

  beforeAll(async () => {
    assertLocalDatabase(url!);
    db = new PrismaClient({ datasourceUrl: url });
    const brand = await db.brand.create({
      data: {
        key: tag,
        name: `Apply Fixture ${tag}`,
        kind: "PRODUCT",
        description: "Fixture description",
        audience: "Fixture audience",
        voice: "Fixture voice",
        callToActionRules: "Fixture CTA rules",
        visualDirection: "Fixture visual",
        defaultCadenceNotes: "Fixture cadence",
        corePromise: "Old promise",
        purpose: "Old purpose",
        brandBrainVersion: 1,
        brandBrainConfiguredAt: new Date("2026-10-01T00:00:00.000Z"),
        active: false,
      },
    });
    const user = await db.user.create({ data: { email: `${tag}@example.invalid`, role: "OWNER" } });
    ids.brandId = brand.id;
    ids.userId = user.id;
  });

  afterAll(async () => {
    if (!db) return;
    if (ids.brandId) {
      await db.brandBrainFieldReview.deleteMany({ where: { brandId: ids.brandId } });
      await db.auditEvent.deleteMany({ where: { entityId: ids.brandId } });
      await db.brand.delete({ where: { id: ids.brandId } });
    }
    if (ids.userId) await db.user.delete({ where: { id: ids.userId } }).catch(() => undefined);
    await db.$disconnect();
  });

  it("applies only APPROVED_FOR_WRITE fields, preserves others, blocks stale/duplicate, and versions Brand Brain", async () => {
    const brandId = ids.brandId!;
    const actorId = ids.userId!;

    const approved = await db.brandBrainFieldReview.create({
      data: {
        brandId,
        fieldKey: "corePromise",
        existingValue: "Old promise",
        proposedValue: "Predict the exact number.",
        decision: "APPROVED_FOR_WRITE",
        updatedById: actorId,
      },
    });
    const pending = await db.brandBrainFieldReview.create({
      data: {
        brandId,
        fieldKey: "purpose",
        existingValue: "Old purpose",
        proposedValue: "Should not apply",
        decision: "PENDING",
        updatedById: actorId,
      },
    });
    const rejected = await db.brandBrainFieldReview.create({
      data: {
        brandId,
        fieldKey: "voice",
        existingValue: "Fixture voice",
        proposedValue: "Should stay rejected",
        decision: "REJECTED",
        updatedById: actorId,
      },
    });
    const stale = await db.brandBrainFieldReview.create({
      data: {
        brandId,
        fieldKey: "audience",
        existingValue: "Baseline that no longer matches",
        proposedValue: "New audience",
        decision: "APPROVED_FOR_WRITE",
        updatedById: actorId,
      },
    });

    const before = await db.brand.findUniqueOrThrow({ where: { id: brandId } });
    const preview = buildBrandBrainApplyPreview({
      brand: before,
      reviews: await db.brandBrainFieldReview.findMany({ where: { brandId } }),
    });
    expect(preview.rows.find((row) => row.reviewId === approved.id)?.applyable).toBe(true);
    expect(preview.rows.find((row) => row.reviewId === pending.id)?.applyable).toBe(false);
    expect(preview.rows.find((row) => row.reviewId === rejected.id)?.applyable).toBe(false);
    expect(preview.rows.find((row) => row.reviewId === stale.id)?.stale).toBe(true);

    const result = await applyApprovedBrandBrainReviews(db, { brandId, actorId });
    expect(result.appliedCount).toBe(1);
    expect(result.nextVersion).toBe(2);

    const after = await db.brand.findUniqueOrThrow({ where: { id: brandId } });
    expect(after.corePromise).toBe("Predict the exact number.");
    expect(after.purpose).toBe("Old purpose");
    expect(after.voice).toBe("Fixture voice");
    expect(after.audience).toBe("Fixture audience");
    expect(after.brandBrainVersion).toBe(2);

    const appliedRow = await db.brandBrainFieldReview.findUniqueOrThrow({ where: { id: approved.id } });
    expect(appliedRow.decision).toBe("APPLIED");
    expect(appliedRow.appliedAt).toBeTruthy();
    expect(appliedRow.appliedBrandVersion).toBe(2);

    await expect(applyApprovedBrandBrainReviews(db, { brandId, actorId, reviewIds: [approved.id] })).rejects.toThrow(/Already applied|No applyable/i);

    const audits = await db.auditEvent.findMany({ where: { entityId: brandId, action: "brand_brain.apply" } });
    expect(audits.length).toBe(1);
  });
});

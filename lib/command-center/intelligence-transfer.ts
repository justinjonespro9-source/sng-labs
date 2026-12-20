import type { Prisma, PrismaClient } from "@prisma/client";

export type IntelligenceExport = {
  schemaVersion: number;
  exportedAt: string;
  source: { hostClass: string; database: string };
  priorityBrandKeys: string[];
  brands: Array<Record<string, unknown> & { id: string; key: string }>;
  exactstat: {
    brandKey: "exactstat";
    localBrandId: string;
    brandBrainVersion: number | null;
    corePromise: string | null;
    reviews: Array<Record<string, unknown> & { id: string; brandId: string; fieldKey: string; decision: string }>;
    productRealities: Array<Record<string, unknown> & { id: string; brandId: string; revision: number; status: string }>;
    growthBriefs: Array<Record<string, unknown> & { id: string; brandId: string; revision: number; status: string }>;
  };
  socialAccounts: Array<Record<string, unknown> & { id: string; brandId: string; inventorySlotKey: string | null; platform: string }>;
  auditEvents: Array<Record<string, unknown> & { id: string; action: string; entityType: string; entityId: string | null; createdAt: string | Date }>;
  counts: Record<string, number>;
};

export type TransferAction = {
  entity: string;
  key: string;
  op: "create" | "update" | "skip" | "conflict" | "remap";
  reason: string;
};

export type TransferPlan = {
  dryRun: boolean;
  actions: TransferAction[];
  creates: number;
  updates: number;
  skips: number;
  conflicts: number;
  brandKeyToTargetId: Record<string, string>;
};

const BRAND_SYNC_FIELDS = [
  "name",
  "kind",
  "description",
  "purpose",
  "corePromise",
  "coreProposition",
  "audience",
  "secondaryAudiences",
  "distributionAudiences",
  "jobsToBeDone",
  "voice",
  "voiceTraits",
  "communicationPatterns",
  "primaryCtas",
  "relevantUrls",
  "terminology",
  "objectives",
  "contentPillars",
  "preferredContent",
  "prohibitedContent",
  "factualRequirements",
  "affiliationRestrictions",
  "contentModes",
  "aiOperatingInstructions",
  "brandBrainVersion",
  "brandBrainConfiguredAt",
  "callToActionRules",
  "visualDirection",
  "defaultCadenceNotes",
  "active",
  "socialDeskPriority",
] as const;

function stableJson(value: unknown) {
  return JSON.stringify(value);
}

function pickBrandData(brand: Record<string, unknown>) {
  const data: Record<string, unknown> = {};
  for (const field of BRAND_SYNC_FIELDS) {
    if (field in brand) data[field] = brand[field];
  }
  return data;
}

function asDate(value: unknown) {
  if (value instanceof Date) return value;
  if (typeof value === "string" || typeof value === "number") return new Date(value);
  return null;
}

export function summarizePlan(actions: TransferAction[], dryRun: boolean): TransferPlan {
  return {
    dryRun,
    actions,
    creates: actions.filter((action) => action.op === "create").length,
    updates: actions.filter((action) => action.op === "update").length,
    skips: actions.filter((action) => action.op === "skip").length,
    conflicts: actions.filter((action) => action.op === "conflict").length,
    brandKeyToTargetId: {},
  };
}

export async function planAndApplyIntelligenceTransfer(
  db: PrismaClient,
  payload: IntelligenceExport,
  options: { dryRun: boolean; forceSupersedeCurrent?: boolean; importBatchId?: string; syncBrandKeys?: string[] },
): Promise<TransferPlan> {
  if (payload.schemaVersion !== 1) throw new Error(`Unsupported export schemaVersion ${payload.schemaVersion}`);
  const actions: TransferAction[] = [];
  const brandKeyToTargetId: Record<string, string> = {};
  const localBrandIdToKey = new Map(payload.brands.map((brand) => [brand.id, brand.key]));
  const batchId = options.importBatchId ?? `import:${payload.exportedAt}`;

  const run = async (tx: Prisma.TransactionClient | PrismaClient) => {
    for (const brand of payload.brands) {
      const existing = await tx.brand.findUnique({ where: { key: brand.key } });
      const data = pickBrandData(brand);
      if (!existing) {
        if (options.syncBrandKeys && !options.syncBrandKeys.includes(brand.key)) {
          actions.push({ entity: "Brand", key: brand.key, op: "conflict", reason: "Brand key missing on target and outside the selective import scope" });
          continue;
        }
        actions.push({ entity: "Brand", key: brand.key, op: "create", reason: "Brand key missing on target" });
        if (!options.dryRun) {
          const created = await tx.brand.create({
            data: {
              ...(data as Omit<Prisma.BrandCreateInput, "key">),
              key: brand.key,
            },
          });
          brandKeyToTargetId[brand.key] = created.id;
        } else {
          brandKeyToTargetId[brand.key] = `dry-run:${brand.key}`;
        }
        continue;
      }

      const changed = BRAND_SYNC_FIELDS.some((field) => stableJson(existing[field as keyof typeof existing]) !== stableJson(brand[field]));
      brandKeyToTargetId[brand.key] = existing.id;
      if (options.syncBrandKeys && !options.syncBrandKeys.includes(brand.key)) {
        actions.push({ entity: "Brand", key: brand.key, op: "skip", reason: "Brand is outside the selective import scope" });
        continue;
      }
      if (!changed) {
        actions.push({ entity: "Brand", key: brand.key, op: "skip", reason: "Brand Brain fields already match export" });
        continue;
      }
      // Protect against silently clobbering a newer production Brand Brain version.
      if (
        existing.brandBrainVersion != null &&
        brand.brandBrainVersion != null &&
        Number(existing.brandBrainVersion) > Number(brand.brandBrainVersion)
      ) {
        actions.push({
          entity: "Brand",
          key: brand.key,
          op: "conflict",
          reason: `Target brandBrainVersion ${existing.brandBrainVersion} is newer than export ${brand.brandBrainVersion}`,
        });
        continue;
      }
      actions.push({ entity: "Brand", key: brand.key, op: "update", reason: "Brand Brain fields differ from export" });
      if (!options.dryRun) {
        await tx.brand.update({ where: { id: existing.id }, data: data as Prisma.BrandUpdateInput });
      }
    }

    if (actions.some((action) => action.op === "conflict")) {
      throw new Error("Aborting transfer due to Brand conflicts; resolve manually or re-export after review");
    }

    const exactTargetBrandId = brandKeyToTargetId.exactstat;
    if (!exactTargetBrandId) throw new Error("ExactStat target brand id unresolved");

    for (const review of payload.exactstat.reviews) {
      const existing = options.dryRun && exactTargetBrandId.startsWith("dry-run:")
        ? null
        : await tx.brandBrainFieldReview.findUnique({
            where: { brandId_fieldKey: { brandId: exactTargetBrandId, fieldKey: review.fieldKey } },
          });
      if (!existing) {
        actions.push({ entity: "BrandBrainFieldReview", key: review.fieldKey, op: "create", reason: "Review row missing on target" });
        if (!options.dryRun) {
          await tx.brandBrainFieldReview.create({
            data: {
              brandId: exactTargetBrandId,
              fieldKey: review.fieldKey,
              existingValue: (review.existingValue as string | null) ?? null,
              proposedValue: (review.proposedValue as string | null) ?? null,
              reason: (review.reason as string | null) ?? null,
              verificationDependency: (review.verificationDependency as string | null) ?? null,
              decision: review.decision as never,
              appliedAt: asDate(review.appliedAt),
              appliedBrandVersion: (review.appliedBrandVersion as number | null) ?? null,
            },
          });
        }
        continue;
      }
      const same =
        existing.decision === review.decision &&
        existing.proposedValue === review.proposedValue &&
        existing.existingValue === review.existingValue &&
        String(existing.appliedAt?.toISOString() ?? "") === String(asDate(review.appliedAt)?.toISOString() ?? "");
      if (same) {
        actions.push({ entity: "BrandBrainFieldReview", key: review.fieldKey, op: "skip", reason: "Review already matches export" });
        continue;
      }
      if (existing.decision === "APPLIED" && review.decision !== "APPLIED") {
        actions.push({
          entity: "BrandBrainFieldReview",
          key: review.fieldKey,
          op: "conflict",
          reason: "Target review is APPLIED but export is not; refusing downgrade",
        });
        continue;
      }
      actions.push({ entity: "BrandBrainFieldReview", key: review.fieldKey, op: "update", reason: "Review differs from export" });
      if (!options.dryRun) {
        await tx.brandBrainFieldReview.update({
          where: { id: existing.id },
          data: {
            existingValue: (review.existingValue as string | null) ?? null,
            proposedValue: (review.proposedValue as string | null) ?? null,
            reason: (review.reason as string | null) ?? null,
            verificationDependency: (review.verificationDependency as string | null) ?? null,
            decision: review.decision as never,
            appliedAt: asDate(review.appliedAt),
            appliedBrandVersion: (review.appliedBrandVersion as number | null) ?? null,
          },
        });
      }
    }

    // Product Reality CURRENT
    for (const reality of payload.exactstat.productRealities) {
      if (reality.status !== "CURRENT") {
        actions.push({ entity: "BrandProductReality", key: `r${reality.revision}`, op: "skip", reason: "Non-CURRENT export revision skipped" });
        continue;
      }
      const current = options.dryRun && exactTargetBrandId.startsWith("dry-run:")
        ? null
        : await tx.brandProductReality.findFirst({ where: { brandId: exactTargetBrandId, status: "CURRENT" } });
      if (!current) {
        actions.push({ entity: "BrandProductReality", key: `r${reality.revision}`, op: "create", reason: "No CURRENT Product Reality on target" });
        if (!options.dryRun) {
          const latest = await tx.brandProductReality.findFirst({ where: { brandId: exactTargetBrandId }, orderBy: { revision: "desc" } });
          await tx.brandProductReality.create({
            data: {
              brandId: exactTargetBrandId,
              revision: (latest?.revision ?? 0) + 1,
              status: "CURRENT",
              readiness: reality.readiness as never,
              verifiedCapabilities: (reality.verifiedCapabilities as string[]) ?? [],
              knownLimitations: (reality.knownLimitations as string[]) ?? [],
              proposedFutureCapabilities: (reality.proposedFutureCapabilities as string[]) ?? [],
              unverifiedClaims: (reality.unverifiedClaims as string[]) ?? [],
              publicParticipationAvailable: Boolean(reality.publicParticipationAvailable),
              publicParticipationNotes: (reality.publicParticipationNotes as string | null) ?? null,
              verifiedDestinations: (reality.verifiedDestinations as Prisma.InputJsonValue) ?? undefined,
              approvedCtas: (reality.approvedCtas as string[]) ?? [],
              trustedDataSources: (reality.trustedDataSources as string[]) ?? [],
              verifiedAt: asDate(reality.verifiedAt),
              evidence: (reality.evidence as Prisma.InputJsonValue) ?? undefined,
              notes: (reality.notes as string | null) ?? null,
              approvedAt: asDate(reality.approvedAt) ?? new Date(),
            },
          });
        }
        continue;
      }
      const same =
        stableJson(current.verifiedCapabilities) === stableJson(reality.verifiedCapabilities) &&
        stableJson(current.knownLimitations) === stableJson(reality.knownLimitations) &&
        current.readiness === reality.readiness &&
        current.publicParticipationAvailable === Boolean(reality.publicParticipationAvailable);
      if (same) {
        actions.push({ entity: "BrandProductReality", key: `current`, op: "skip", reason: "CURRENT Product Reality already matches export" });
        continue;
      }
      if (!options.forceSupersedeCurrent) {
        actions.push({
          entity: "BrandProductReality",
          key: "current",
          op: "conflict",
          reason: "Target CURRENT Product Reality differs; pass forceSupersedeCurrent to supersede",
        });
        continue;
      }
      actions.push({ entity: "BrandProductReality", key: "current", op: "update", reason: "Superseding CURRENT Product Reality from export" });
      if (!options.dryRun) {
        await tx.brandProductReality.update({ where: { id: current.id }, data: { status: "SUPERSEDED" } });
        await tx.brandProductReality.create({
          data: {
            brandId: exactTargetBrandId,
            revision: current.revision + 1,
            status: "CURRENT",
            readiness: reality.readiness as never,
            verifiedCapabilities: (reality.verifiedCapabilities as string[]) ?? [],
            knownLimitations: (reality.knownLimitations as string[]) ?? [],
            proposedFutureCapabilities: (reality.proposedFutureCapabilities as string[]) ?? [],
            unverifiedClaims: (reality.unverifiedClaims as string[]) ?? [],
            publicParticipationAvailable: Boolean(reality.publicParticipationAvailable),
            publicParticipationNotes: (reality.publicParticipationNotes as string | null) ?? null,
            verifiedDestinations: (reality.verifiedDestinations as Prisma.InputJsonValue) ?? undefined,
            approvedCtas: (reality.approvedCtas as string[]) ?? [],
            trustedDataSources: (reality.trustedDataSources as string[]) ?? [],
            verifiedAt: asDate(reality.verifiedAt),
            evidence: (reality.evidence as Prisma.InputJsonValue) ?? undefined,
            notes: (reality.notes as string | null) ?? null,
            approvedAt: asDate(reality.approvedAt) ?? new Date(),
            supersedesId: current.id,
          },
        });
      }
    }

    for (const brief of payload.exactstat.growthBriefs) {
      if (brief.status !== "CURRENT") {
        actions.push({ entity: "BrandGrowthBrief", key: `r${brief.revision}`, op: "skip", reason: "Non-CURRENT export brief skipped" });
        continue;
      }
      const current = options.dryRun && exactTargetBrandId.startsWith("dry-run:")
        ? null
        : await tx.brandGrowthBrief.findFirst({ where: { brandId: exactTargetBrandId, status: "CURRENT" } });
      if (!current) {
        actions.push({ entity: "BrandGrowthBrief", key: `r${brief.revision}`, op: "create", reason: "No CURRENT Growth Brief on target" });
        if (!options.dryRun) {
          const latest = await tx.brandGrowthBrief.findFirst({ where: { brandId: exactTargetBrandId }, orderBy: { revision: "desc" } });
          await tx.brandGrowthBrief.create({
            data: {
              brandId: exactTargetBrandId,
              revision: (latest?.revision ?? 0) + 1,
              status: "CURRENT",
              stage: brief.stage as never,
              priorityAudience: (brief.priorityAudience as string | null) ?? null,
              marketId: (brief.marketId as string | null) ?? null,
              geographyNotes: (brief.geographyNotes as string | null) ?? null,
              offer: (brief.offer as string | null) ?? null,
              activationDefinition: (brief.activationDefinition as string | null) ?? null,
              repeatDefinition: (brief.repeatDefinition as string | null) ?? null,
              bottleneck: (brief.bottleneck as string | null) ?? null,
              primaryMotion: (brief.primaryMotion as string | null) ?? null,
              capacityNotes: (brief.capacityNotes as string | null) ?? null,
              effectiveAt: asDate(brief.effectiveAt),
              reviewAt: asDate(brief.reviewAt),
              notes: (brief.notes as string | null) ?? null,
              evidence: (brief.evidence as Prisma.InputJsonValue) ?? undefined,
              approvedAt: asDate(brief.approvedAt) ?? new Date(),
            },
          });
        }
        continue;
      }
      const same =
        current.stage === brief.stage &&
        current.offer === brief.offer &&
        current.primaryMotion === brief.primaryMotion &&
        current.activationDefinition === brief.activationDefinition;
      if (same) {
        actions.push({ entity: "BrandGrowthBrief", key: "current", op: "skip", reason: "CURRENT Growth Brief already matches export" });
        continue;
      }
      if (!options.forceSupersedeCurrent) {
        actions.push({
          entity: "BrandGrowthBrief",
          key: "current",
          op: "conflict",
          reason: "Target CURRENT Growth Brief differs; pass forceSupersedeCurrent to supersede",
        });
        continue;
      }
      actions.push({ entity: "BrandGrowthBrief", key: "current", op: "update", reason: "Superseding CURRENT Growth Brief from export" });
      if (!options.dryRun) {
        await tx.brandGrowthBrief.update({ where: { id: current.id }, data: { status: "SUPERSEDED" } });
        await tx.brandGrowthBrief.create({
          data: {
            brandId: exactTargetBrandId,
            revision: current.revision + 1,
            status: "CURRENT",
            stage: brief.stage as never,
            priorityAudience: (brief.priorityAudience as string | null) ?? null,
            marketId: null,
            geographyNotes: (brief.geographyNotes as string | null) ?? null,
            offer: (brief.offer as string | null) ?? null,
            activationDefinition: (brief.activationDefinition as string | null) ?? null,
            repeatDefinition: (brief.repeatDefinition as string | null) ?? null,
            bottleneck: (brief.bottleneck as string | null) ?? null,
            primaryMotion: (brief.primaryMotion as string | null) ?? null,
            capacityNotes: (brief.capacityNotes as string | null) ?? null,
            effectiveAt: asDate(brief.effectiveAt),
            reviewAt: asDate(brief.reviewAt),
            notes: (brief.notes as string | null) ?? null,
            evidence: (brief.evidence as Prisma.InputJsonValue) ?? undefined,
            approvedAt: asDate(brief.approvedAt) ?? new Date(),
            supersedesId: current.id,
          },
        });
      }
    }

    for (const account of payload.socialAccounts) {
      if (!account.inventorySlotKey) {
        actions.push({ entity: "SocialAccount", key: account.id, op: "skip", reason: "Ad-hoc account without inventorySlotKey skipped" });
        continue;
      }
      const sourceBrandKey = localBrandIdToKey.get(account.brandId);
      if (!sourceBrandKey) {
        actions.push({
          entity: "SocialAccount",
          key: account.inventorySlotKey,
          op: "skip",
          reason: "Source brand id not in export brand map; registry row skipped (export incomplete)",
        });
        continue;
      }
      const targetBrandId = brandKeyToTargetId[sourceBrandKey];
      if (!targetBrandId) {
        actions.push({ entity: "SocialAccount", key: account.inventorySlotKey, op: "conflict", reason: `Target brand missing for ${sourceBrandKey}` });
        continue;
      }
      const existing = options.dryRun && targetBrandId.startsWith("dry-run:")
        ? null
        : await tx.socialAccount.findUnique({ where: { inventorySlotKey: account.inventorySlotKey } });
      if (!existing) {
        actions.push({ entity: "SocialAccount", key: account.inventorySlotKey, op: "create", reason: "Registry slot missing on target" });
        if (!options.dryRun) {
          await tx.socialAccount.create({
            data: {
              brandId: targetBrandId,
              platform: account.platform as never,
              inventorySlotKey: account.inventorySlotKey,
              accountType: (account.accountType as never) ?? "UNKNOWN",
              lifecycleStatus: (account.lifecycleStatus as never) ?? "KNOWN",
              existenceStatus: (account.existenceStatus as never) ?? "EXISTING",
              handle: (account.handle as string | null) ?? null,
              displayName: (account.displayName as string | null) ?? null,
              profileUrl: (account.profileUrl as string | null) ?? null,
              ownershipEmailRef: (account.ownershipEmailRef as string | null) ?? null,
              ownershipNotes: (account.ownershipNotes as string | null) ?? null,
              inventoryNotes: (account.inventoryNotes as string | null) ?? null,
              publishingEnabled: false,
              analyticsEnabled: false,
              communityEnabled: false,
              connectionStatus: "NOT_CONNECTED",
              publishingMode: "MANUAL",
              intendedPublishingMethod: (account.intendedPublishingMethod as never) ?? "MANUAL",
              publisherProvider: (account.publisherProvider as never) ?? "NONE",
              publisherExternalId: null,
              autopilotAllowed: false,
            },
          });
        }
        continue;
      }
      if (existing.brandId !== targetBrandId) {
        actions.push({
          entity: "SocialAccount",
          key: account.inventorySlotKey,
          op: "conflict",
          reason: "inventorySlotKey exists on a different brandId",
        });
        continue;
      }
      actions.push({ entity: "SocialAccount", key: account.inventorySlotKey, op: "skip", reason: "Registry slot already present" });
    }

    // Audit history: idempotent marker in metadata.importBatchId
    const relevantAudits = payload.auditEvents.filter((event) =>
      ["brand_brain.apply", "product_reality.approve", "growth_brief.approve", "brand_brain_review.decision"].includes(event.action),
    );
    for (const event of relevantAudits) {
      const already = options.dryRun
        ? false
        : Boolean(
            await tx.auditEvent.findFirst({
              where: {
                action: event.action,
                entityType: event.entityType,
                createdAt: asDate(event.createdAt) ?? undefined,
                metadata: { path: ["importBatchId"], equals: batchId },
              },
              select: { id: true },
            }),
          );
      if (already) {
        actions.push({ entity: "AuditEvent", key: event.action, op: "skip", reason: "Audit already imported for batch" });
        continue;
      }
      actions.push({ entity: "AuditEvent", key: `${event.action}:${String(event.createdAt)}`, op: "create", reason: "Import approval/audit history marker" });
      if (!options.dryRun) {
        let entityId = event.entityId;
        if (event.entityType === "Brand" && event.entityId && localBrandIdToKey.has(event.entityId)) {
          entityId = brandKeyToTargetId[localBrandIdToKey.get(event.entityId)!] ?? event.entityId;
        }
        await tx.auditEvent.create({
          data: {
            actorId: null,
            action: event.action,
            entityType: event.entityType,
            entityId,
            metadata: {
              ...(typeof event.metadata === "object" && event.metadata ? event.metadata : {}),
              importBatchId: batchId,
              importedFromExportAt: payload.exportedAt,
              sourceHostClass: payload.source.hostClass,
            } as Prisma.InputJsonValue,
            createdAt: asDate(event.createdAt) ?? new Date(),
          },
        });
      }
    }
  };

  if (options.dryRun) {
    await run(db);
  } else {
    // Neon round-trips make the default 5s interactive transaction too short for a full import.
    await db.$transaction(async (tx) => {
      await run(tx);
      if (actions.some((action) => action.op === "conflict")) {
        throw new Error("Validation conflicts detected; transaction rolled back");
      }
    }, { maxWait: 10_000, timeout: 120_000 });
  }

  const plan = summarizePlan(actions, options.dryRun);
  plan.brandKeyToTargetId = brandKeyToTargetId;
  if (plan.conflicts > 0 && !options.dryRun) {
    throw new Error("Transfer aborted with conflicts");
  }
  return plan;
}

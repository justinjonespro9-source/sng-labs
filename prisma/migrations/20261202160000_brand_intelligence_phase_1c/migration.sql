-- Phase 1C: Product Reality, Brand Brain field reviews, generation usage metering

CREATE TYPE "ProductReadiness" AS ENUM ('CONCEPT', 'DEVELOPMENT', 'PUBLIC_DEMO', 'PRE_LAUNCH', 'PUBLIC', 'GA');
CREATE TYPE "BrandBrainReviewDecision" AS ENUM ('PENDING', 'KEEP', 'UPDATE', 'REMOVE', 'UNKNOWN', 'APPROVED_FOR_WRITE', 'REJECTED');
CREATE TYPE "GenerationUsageSource" AS ENUM ('PROVIDER', 'ESTIMATED', 'UNKNOWN', 'MOCK');

ALTER TABLE "GenerationRun" ADD COLUMN "inputTokens" INTEGER;
ALTER TABLE "GenerationRun" ADD COLUMN "outputTokens" INTEGER;
ALTER TABLE "GenerationRun" ADD COLUMN "totalTokens" INTEGER;
ALTER TABLE "GenerationRun" ADD COLUMN "estimatedCostUsd" DECIMAL(12,6);
ALTER TABLE "GenerationRun" ADD COLUMN "usageSource" "GenerationUsageSource";

CREATE TABLE "BrandProductReality" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "status" "GrowthRecordStatus" NOT NULL DEFAULT 'DRAFT',
    "readiness" "ProductReadiness" NOT NULL DEFAULT 'DEVELOPMENT',
    "verifiedCapabilities" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "knownLimitations" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "proposedFutureCapabilities" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "unverifiedClaims" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "publicParticipationAvailable" BOOLEAN NOT NULL DEFAULT false,
    "publicParticipationNotes" TEXT,
    "verifiedDestinations" JSONB,
    "approvedCtas" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "trustedDataSources" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "verifiedAt" TIMESTAMP(3),
    "evidence" JSONB,
    "notes" TEXT,
    "createdById" TEXT,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "supersedesId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BrandProductReality_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "BrandProductReality_supersedesId_key" ON "BrandProductReality"("supersedesId");
CREATE INDEX "BrandProductReality_brandId_status_idx" ON "BrandProductReality"("brandId", "status");
CREATE INDEX "BrandProductReality_status_verifiedAt_idx" ON "BrandProductReality"("status", "verifiedAt");
CREATE UNIQUE INDEX "BrandProductReality_brandId_revision_key" ON "BrandProductReality"("brandId", "revision");
CREATE UNIQUE INDEX "BrandProductReality_one_current_per_brand" ON "BrandProductReality"("brandId") WHERE "status" = 'CURRENT';

ALTER TABLE "BrandProductReality" ADD CONSTRAINT "BrandProductReality_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BrandProductReality" ADD CONSTRAINT "BrandProductReality_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "BrandProductReality" ADD CONSTRAINT "BrandProductReality_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "BrandProductReality" ADD CONSTRAINT "BrandProductReality_supersedesId_fkey" FOREIGN KEY ("supersedesId") REFERENCES "BrandProductReality"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "BrandBrainFieldReview" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "fieldKey" TEXT NOT NULL,
    "existingValue" TEXT,
    "proposedValue" TEXT,
    "reason" TEXT,
    "verificationDependency" TEXT,
    "decision" "BrandBrainReviewDecision" NOT NULL DEFAULT 'PENDING',
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BrandBrainFieldReview_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "BrandBrainFieldReview_brandId_fieldKey_key" ON "BrandBrainFieldReview"("brandId", "fieldKey");
CREATE INDEX "BrandBrainFieldReview_brandId_decision_idx" ON "BrandBrainFieldReview"("brandId", "decision");
ALTER TABLE "BrandBrainFieldReview" ADD CONSTRAINT "BrandBrainFieldReview_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BrandBrainFieldReview" ADD CONSTRAINT "BrandBrainFieldReview_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

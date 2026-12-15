-- Phase 1D finalization: explicit Brand Brain apply state (APPLIED is never set by decision alone)

ALTER TYPE "BrandBrainReviewDecision" ADD VALUE 'APPLIED';

ALTER TABLE "BrandBrainFieldReview" ADD COLUMN "appliedAt" TIMESTAMP(3);
ALTER TABLE "BrandBrainFieldReview" ADD COLUMN "appliedById" TEXT;
ALTER TABLE "BrandBrainFieldReview" ADD COLUMN "appliedBrandVersion" INTEGER;

ALTER TABLE "BrandBrainFieldReview"
  ADD CONSTRAINT "BrandBrainFieldReview_appliedById_fkey"
  FOREIGN KEY ("appliedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

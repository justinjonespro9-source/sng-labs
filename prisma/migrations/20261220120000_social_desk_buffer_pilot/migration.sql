-- Social Desk Buffer pilot: additive only (new enums, nullable columns, new tables, indexes).
-- CreateEnum
CREATE TYPE "ProviderPostState" AS ENUM ('SUBMITTING', 'SUBMISSION_UNKNOWN', 'DRAFT', 'SCHEDULED', 'SENDING', 'SENT', 'ERROR', 'DELETED');

-- CreateEnum
CREATE TYPE "MediaAssetKind" AS ENUM ('IMAGE', 'GIF', 'VIDEO');

-- CreateEnum
CREATE TYPE "MediaAssetSource" AS ENUM ('EXISTING_URL', 'BRAND_LIBRARY', 'SPORTS_GRAPHIC', 'EXACTSTAT_CARD', 'AI_GENERATED', 'ANIMATED_GRAPHIC', 'VIDEO_PRODUCTION');

-- CreateEnum
CREATE TYPE "MediaStorageProvider" AS ENUM ('EXTERNAL_URL');

-- CreateEnum
CREATE TYPE "MediaAssetStatus" AS ENUM ('READY', 'REJECTED', 'ARCHIVED');

-- AlterTable
ALTER TABLE "Approval" ADD COLUMN     "contentHash" TEXT;

-- AlterTable
ALTER TABLE "Publication" ADD COLUMN     "attemptCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "authorizedApprovalId" TEXT,
ADD COLUMN     "authorizedAt" TIMESTAMP(3),
ADD COLUMN     "authorizedById" TEXT,
ADD COLUMN     "contentHash" TEXT,
ADD COLUMN     "lastProviderError" TEXT,
ADD COLUMN     "lastSyncedAt" TIMESTAMP(3),
ADD COLUMN     "metrics" JSONB,
ADD COLUMN     "metricsUpdatedAt" TIMESTAMP(3),
ADD COLUMN     "provider" "PublishingProviderTarget",
ADD COLUMN     "providerChannelId" TEXT,
ADD COLUMN     "providerPostId" TEXT,
ADD COLUMN     "providerSchedulingType" TEXT,
ADD COLUMN     "providerState" "ProviderPostState",
ADD COLUMN     "providerStatusRaw" TEXT,
ADD COLUMN     "submissionKey" TEXT,
ADD COLUMN     "submittedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "SocialAccount" ADD COLUMN     "publisherMetadata" JSONB,
ADD COLUMN     "publisherOrganizationId" TEXT,
ADD COLUMN     "publisherVerifiedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "MediaAsset" (
    "id" TEXT NOT NULL,
    "brandId" TEXT,
    "kind" "MediaAssetKind" NOT NULL,
    "source" "MediaAssetSource" NOT NULL DEFAULT 'EXISTING_URL',
    "storageProvider" "MediaStorageProvider" NOT NULL DEFAULT 'EXTERNAL_URL',
    "sourceUrl" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "byteSize" INTEGER,
    "width" INTEGER,
    "height" INTEGER,
    "durationMs" INTEGER,
    "sha256" TEXT,
    "altText" TEXT,
    "title" TEXT,
    "status" "MediaAssetStatus" NOT NULL DEFAULT 'READY',
    "rightsConfirmedAt" TIMESTAMP(3),
    "provenance" JSONB,
    "bufferAssetId" TEXT,
    "bufferOrganizationId" TEXT,
    "bufferUploadedAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MediaAsset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContentDraftMedia" (
    "id" TEXT NOT NULL,
    "draftId" TEXT NOT NULL,
    "mediaAssetId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContentDraftMedia_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MediaAsset_brandId_status_idx" ON "MediaAsset"("brandId", "status");

-- CreateIndex
CREATE INDEX "MediaAsset_sha256_idx" ON "MediaAsset"("sha256");

-- CreateIndex
CREATE INDEX "ContentDraftMedia_draftId_position_idx" ON "ContentDraftMedia"("draftId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "ContentDraftMedia_draftId_mediaAssetId_key" ON "ContentDraftMedia"("draftId", "mediaAssetId");

-- CreateIndex
CREATE UNIQUE INDEX "Publication_providerPostId_key" ON "Publication"("providerPostId");

-- CreateIndex
CREATE UNIQUE INDEX "Publication_submissionKey_key" ON "Publication"("submissionKey");

-- CreateIndex
CREATE INDEX "Publication_provider_providerState_idx" ON "Publication"("provider", "providerState");

-- AddForeignKey
ALTER TABLE "Publication" ADD CONSTRAINT "Publication_authorizedById_fkey" FOREIGN KEY ("authorizedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MediaAsset" ADD CONSTRAINT "MediaAsset_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MediaAsset" ADD CONSTRAINT "MediaAsset_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContentDraftMedia" ADD CONSTRAINT "ContentDraftMedia_draftId_fkey" FOREIGN KEY ("draftId") REFERENCES "ContentDraft"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContentDraftMedia" ADD CONSTRAINT "ContentDraftMedia_mediaAssetId_fkey" FOREIGN KEY ("mediaAssetId") REFERENCES "MediaAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

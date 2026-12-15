-- Social Desk Phase 1: account registry inventory fields (additive).

CREATE TYPE "SocialAccountExistenceStatus" AS ENUM ('NEEDS_CREATION', 'EXISTING', 'ARCHIVED');
CREATE TYPE "SocialDeskPriority" AS ENUM ('PRIORITY', 'DEFERRED');
CREATE TYPE "IntendedPublishingMethod" AS ENUM ('MANUAL', 'EXTERNAL_PROVIDER', 'DISCORD_WEBHOOK');
CREATE TYPE "PublishingProviderTarget" AS ENUM ('NONE', 'BUFFER', 'PUBLER', 'DISCORD_WEBHOOK');

ALTER TYPE "ConnectionStatus" ADD VALUE IF NOT EXISTS 'REAUTHORIZATION_REQUIRED';
ALTER TYPE "ConnectionStatus" ADD VALUE IF NOT EXISTS 'CONNECTION_ERROR';

ALTER TABLE "Brand"
  ADD COLUMN "socialDeskPriority" "SocialDeskPriority" NOT NULL DEFAULT 'PRIORITY';

ALTER TABLE "SocialAccount"
  ADD COLUMN "inventorySlotKey" TEXT,
  ADD COLUMN "existenceStatus" "SocialAccountExistenceStatus" NOT NULL DEFAULT 'EXISTING',
  ADD COLUMN "ownershipEmailRef" TEXT,
  ADD COLUMN "inventoryNotes" TEXT,
  ADD COLUMN "lastSuccessfulPublicationAt" TIMESTAMP(3),
  ADD COLUMN "intendedPublishingMethod" "IntendedPublishingMethod" NOT NULL DEFAULT 'MANUAL',
  ADD COLUMN "publisherProvider" "PublishingProviderTarget" NOT NULL DEFAULT 'NONE',
  ADD COLUMN "publisherExternalId" TEXT;

CREATE UNIQUE INDEX "SocialAccount_inventorySlotKey_key" ON "SocialAccount"("inventorySlotKey");
CREATE INDEX "SocialAccount_existenceStatus_publisherProvider_idx" ON "SocialAccount"("existenceStatus", "publisherProvider");
CREATE INDEX "SocialAccount_brandId_existenceStatus_idx" ON "SocialAccount"("brandId", "existenceStatus");

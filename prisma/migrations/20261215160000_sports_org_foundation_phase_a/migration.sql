-- Phase A: master sports foundation bridges + CRM organization shells support.
-- Additive only. Does not delete or rewrite existing CRM rows.

-- OrganizationType.LEAGUE for league-level commercial prospects
ALTER TYPE "OrganizationType" ADD VALUE IF NOT EXISTS 'LEAGUE';

CREATE TYPE "FranchiseLifecycleStatus" AS ENUM ('ACTIVE', 'FUTURE_EXPANSION', 'INACTIVE', 'HISTORICAL');

ALTER TABLE "League"
  ADD COLUMN "websiteUrl" TEXT,
  ADD COLUMN "foundationVersion" TEXT,
  ADD COLUMN "foundationSource" TEXT,
  ADD COLUMN "foundationVerifiedAt" TIMESTAMP(3);

ALTER TABLE "Team"
  ADD COLUMN "franchiseKey" TEXT,
  ADD COLUMN "lifecycleStatus" "FranchiseLifecycleStatus" NOT NULL DEFAULT 'ACTIVE',
  ADD COLUMN "foundationVersion" TEXT,
  ADD COLUMN "foundationSource" TEXT,
  ADD COLUMN "foundationVerifiedAt" TIMESTAMP(3);

ALTER TABLE "Organization"
  ADD COLUMN "key" TEXT,
  ADD COLUMN "primaryTeamId" TEXT,
  ADD COLUMN "leagueId" TEXT,
  ADD COLUMN "franchiseLifecycle" "FranchiseLifecycleStatus",
  ADD COLUMN "foundationVersion" TEXT,
  ADD COLUMN "foundationSource" TEXT,
  ADD COLUMN "foundationVerifiedAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "Organization_key_key" ON "Organization"("key");
CREATE UNIQUE INDEX "Organization_primaryTeamId_key" ON "Organization"("primaryTeamId");
CREATE UNIQUE INDEX "Organization_leagueId_key" ON "Organization"("leagueId");
CREATE INDEX "Organization_type_franchiseLifecycle_idx" ON "Organization"("type", "franchiseLifecycle");

CREATE UNIQUE INDEX "Team_leagueId_franchiseKey_key" ON "Team"("leagueId", "franchiseKey");
CREATE INDEX "Team_lifecycleStatus_league_idx" ON "Team"("lifecycleStatus", "league");

ALTER TABLE "Organization"
  ADD CONSTRAINT "Organization_primaryTeamId_fkey"
  FOREIGN KEY ("primaryTeamId") REFERENCES "Team"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Organization"
  ADD CONSTRAINT "Organization_leagueId_fkey"
  FOREIGN KEY ("leagueId") REFERENCES "League"("id") ON DELETE SET NULL ON UPDATE CASCADE;

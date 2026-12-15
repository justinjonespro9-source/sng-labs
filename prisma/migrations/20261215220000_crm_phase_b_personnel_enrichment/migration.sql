-- Phase B: CRM personnel enrichment (additive only).

-- RelationshipStage extensions
ALTER TYPE "RelationshipStage" ADD VALUE IF NOT EXISTS 'IDENTIFIED';
ALTER TYPE "RelationshipStage" ADD VALUE IF NOT EXISTS 'CONNECTION_REQUESTED';
ALTER TYPE "RelationshipStage" ADD VALUE IF NOT EXISTS 'CONNECTED';
ALTER TYPE "RelationshipStage" ADD VALUE IF NOT EXISTS 'INTRODUCED';
ALTER TYPE "RelationshipStage" ADD VALUE IF NOT EXISTS 'RESPONDED';
ALTER TYPE "RelationshipStage" ADD VALUE IF NOT EXISTS 'INTERESTED';
ALTER TYPE "RelationshipStage" ADD VALUE IF NOT EXISTS 'MEETING_SCHEDULED';
ALTER TYPE "RelationshipStage" ADD VALUE IF NOT EXISTS 'DEMONSTRATION_COMPLETED';
ALTER TYPE "RelationshipStage" ADD VALUE IF NOT EXISTS 'REFERRED';
ALTER TYPE "RelationshipStage" ADD VALUE IF NOT EXISTS 'UNRESPONSIVE';
ALTER TYPE "RelationshipStage" ADD VALUE IF NOT EXISTS 'NOT_INTERESTED';
ALTER TYPE "RelationshipStage" ADD VALUE IF NOT EXISTS 'DO_NOT_CONTACT';

-- ActivityType extensions
ALTER TYPE "ActivityType" ADD VALUE IF NOT EXISTS 'LINKEDIN';
ALTER TYPE "ActivityType" ADD VALUE IF NOT EXISTS 'INTRODUCTION';
ALTER TYPE "ActivityType" ADD VALUE IF NOT EXISTS 'REFERRAL';

-- New enums
CREATE TYPE "ContactEmploymentStatus" AS ENUM ('CURRENT', 'FORMER', 'UNKNOWN');
CREATE TYPE "ContactSeniority" AS ENUM ('EXECUTIVE', 'VP', 'DIRECTOR', 'MANAGER', 'SPECIALIST', 'COORDINATOR', 'INTERN', 'OTHER', 'UNKNOWN');
CREATE TYPE "ProductInterestStatus" AS ENUM ('NOT_INTRODUCED', 'INTRODUCED', 'INTERESTED', 'DEMONSTRATION_REQUESTED', 'PILOT_DISCUSSION', 'NOT_INTERESTED', 'UNKNOWN');

-- Contact enrichment columns
ALTER TABLE "Contact" ADD COLUMN IF NOT EXISTS "department" TEXT;
ALTER TABLE "Contact" ADD COLUMN IF NOT EXISTS "seniority" "ContactSeniority" NOT NULL DEFAULT 'UNKNOWN';
ALTER TABLE "Contact" ADD COLUMN IF NOT EXISTS "phone" TEXT;
ALTER TABLE "Contact" ADD COLUMN IF NOT EXISTS "linkedInUrl" TEXT;
ALTER TABLE "Contact" ADD COLUMN IF NOT EXISTS "informationSource" TEXT;
ALTER TABLE "Contact" ADD COLUMN IF NOT EXISTS "lastVerifiedAt" TIMESTAMP(3);
ALTER TABLE "Contact" ADD COLUMN IF NOT EXISTS "preferences" TEXT;
ALTER TABLE "Contact" ADD COLUMN IF NOT EXISTS "doNotContact" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Contact" ADD COLUMN IF NOT EXISTS "employmentStatus" "ContactEmploymentStatus" NOT NULL DEFAULT 'UNKNOWN';

CREATE INDEX IF NOT EXISTS "Contact_doNotContact_organizationId_idx" ON "Contact"("doNotContact", "organizationId");
CREATE INDEX IF NOT EXISTS "Contact_email_idx" ON "Contact"("email");
CREATE INDEX IF NOT EXISTS "Contact_linkedInUrl_idx" ON "Contact"("linkedInUrl");

-- Employment history
CREATE TABLE IF NOT EXISTS "ContactEmployment" (
    "id" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "title" TEXT,
    "department" TEXT,
    "isCurrent" BOOLEAN NOT NULL DEFAULT false,
    "startedAt" TIMESTAMP(3),
    "endedAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContactEmployment_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ContactEmployment_contactId_isCurrent_idx" ON "ContactEmployment"("contactId", "isCurrent");
CREATE INDEX IF NOT EXISTS "ContactEmployment_organizationId_endedAt_idx" ON "ContactEmployment"("organizationId", "endedAt");

DO $$ BEGIN
  ALTER TABLE "ContactEmployment" ADD CONSTRAINT "ContactEmployment_contactId_fkey"
    FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "ContactEmployment" ADD CONSTRAINT "ContactEmployment_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Product interest
CREATE TABLE IF NOT EXISTS "ContactProductInterest" (
    "id" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "status" "ProductInterestStatus" NOT NULL DEFAULT 'UNKNOWN',
    "evidence" TEXT,
    "notes" TEXT,
    "statusChangedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "introducedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContactProductInterest_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ContactProductInterest_contactId_brandId_key" ON "ContactProductInterest"("contactId", "brandId");
CREATE INDEX IF NOT EXISTS "ContactProductInterest_brandId_status_idx" ON "ContactProductInterest"("brandId", "status");
CREATE INDEX IF NOT EXISTS "ContactProductInterest_status_statusChangedAt_idx" ON "ContactProductInterest"("status", "statusChangedAt");

DO $$ BEGIN
  ALTER TABLE "ContactProductInterest" ADD CONSTRAINT "ContactProductInterest_contactId_fkey"
    FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "ContactProductInterest" ADD CONSTRAINT "ContactProductInterest_brandId_fkey"
    FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

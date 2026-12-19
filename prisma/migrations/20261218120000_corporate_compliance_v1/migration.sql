-- Corporate Compliance & Renewals V1 (additive only: new enums, tables, indexes, foreign keys).

-- CreateEnum
CREATE TYPE "ComplianceCategory" AS ENUM ('CORPORATE_REGISTRATION', 'ASSUMED_NAME', 'TAX', 'ACCOUNTING', 'PATENT', 'TRADEMARK', 'DOMAIN', 'INSURANCE', 'LICENSE_CONTRACT', 'OTHER');

-- CreateEnum
CREATE TYPE "ComplianceStatus" AS ENUM ('UPCOMING', 'DUE_SOON', 'OVERDUE', 'COMPLETED', 'NEEDS_VERIFICATION', 'NOT_APPLICABLE');

-- CreateEnum
CREATE TYPE "ComplianceRecurrence" AS ENUM ('ONE_TIME', 'MONTHLY', 'QUARTERLY', 'ANNUAL', 'CUSTOM');

-- CreateTable
CREATE TABLE "ComplianceObligation" (
    "id" TEXT NOT NULL,
    "key" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "category" "ComplianceCategory" NOT NULL,
    "brandId" TEXT,
    "jurisdiction" TEXT,
    "authority" TEXT,
    "filingReference" TEXT,
    "recurrence" "ComplianceRecurrence" NOT NULL DEFAULT 'ONE_TIME',
    "recurrenceIntervalMonths" INTEGER,
    "filingFeeCents" INTEGER,
    "responsibleParty" TEXT,
    "officialUrl" TEXT,
    "notes" TEXT,
    "documentReferences" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

CONSTRAINT "ComplianceObligation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ComplianceOccurrence" (
    "id" TEXT NOT NULL,
    "obligationId" TEXT NOT NULL,
    "periodLabel" TEXT,
    "dueDate" TIMESTAMP(3),
    "status" "ComplianceStatus" NOT NULL DEFAULT 'UPCOMING',
    "verifiedAt" TIMESTAMP(3),
    "verificationSource" TEXT,
    "completedAt" TIMESTAMP(3),
    "confirmationReference" TEXT,
    "feePaidCents" INTEGER,
    "notes" TEXT,
    "generatedFromId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

CONSTRAINT "ComplianceOccurrence_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ComplianceObligation_key_key" ON "ComplianceObligation"("key");

-- CreateIndex
CREATE INDEX "ComplianceObligation_category_idx" ON "ComplianceObligation"("category");

-- CreateIndex
CREATE INDEX "ComplianceObligation_brandId_idx" ON "ComplianceObligation"("brandId");

-- CreateIndex
CREATE UNIQUE INDEX "ComplianceOccurrence_generatedFromId_key" ON "ComplianceOccurrence"("generatedFromId");

-- CreateIndex
CREATE INDEX "ComplianceOccurrence_status_dueDate_idx" ON "ComplianceOccurrence"("status", "dueDate");

-- CreateIndex
CREATE UNIQUE INDEX "ComplianceOccurrence_obligationId_dueDate_key" ON "ComplianceOccurrence"("obligationId", "dueDate");

-- AddForeignKey
ALTER TABLE "ComplianceObligation" ADD CONSTRAINT "ComplianceObligation_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ComplianceOccurrence" ADD CONSTRAINT "ComplianceOccurrence_obligationId_fkey" FOREIGN KEY ("obligationId") REFERENCES "ComplianceObligation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ComplianceOccurrence" ADD CONSTRAINT "ComplianceOccurrence_generatedFromId_fkey" FOREIGN KEY ("generatedFromId") REFERENCES "ComplianceOccurrence"("id") ON DELETE SET NULL ON UPDATE CASCADE;

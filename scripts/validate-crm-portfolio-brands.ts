/**
 * Validates the nine-brand CRM portfolio is complete and associable.
 * Local / rehearsal by default; Production read-only unless ALLOW_PRODUCTION_BRAND_ENSURE=yes (then ensure may create missing).
 */
import { resolve } from "node:path";
import { config as loadDotenv } from "dotenv";
import { PrismaClient } from "@prisma/client";
import {
  canonicalPortfolioBrandKeys,
  ensureCanonicalPortfolioBrands,
  EXPECTED_PORTFOLIO_BRAND_COUNT,
  listCrmBrandOptions,
} from "../lib/command-center/crm-brands";

const PRODUCTION_HOST_FRAGMENT = "ep-snowy-star-awqzs6ol";

async function main() {
  const envFile = process.env.CRM_BRAND_ENV_FILE || ".env.phase1a.local";
  loadDotenv({ path: resolve(process.cwd(), envFile), override: true });
  const raw = process.env.DATABASE_URL_UNPOOLED || process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!raw) throw new Error("DATABASE_URL missing");
  const url = new URL(raw);
  const isProduction = url.hostname.includes(PRODUCTION_HOST_FRAGMENT);

  const prisma = new PrismaClient({ datasources: { db: { url: raw } } });
  try {
    let ensureResult = null as Awaited<ReturnType<typeof ensureCanonicalPortfolioBrands>> | null;
    if (!isProduction || process.env.ALLOW_PRODUCTION_BRAND_ENSURE === "yes") {
      ensureResult = await ensureCanonicalPortfolioBrands(prisma);
    }

    const options = await listCrmBrandOptions(prisma);
    const names = options.map((row) => row.name);
    const keys = options.map((row) => row.key);
    const orgCount = await prisma.organization.count();
    const relationshipCount = await prisma.relationship.count();

    const exactstat = options.find((row) => row.key === "exactstat");
    const voteyourcast = options.find((row) => row.key === "vote-your-cast");

    // Association smoke on non-Production only (no artificial Production CRM records).
    let associationOk = true;
    if (!isProduction && exactstat && voteyourcast) {
      const org =
        (await prisma.organization.findFirst({ where: { key: "org:team:minnesota-vikings" } })) ||
        (await prisma.organization.findFirst({ where: { type: "TEAM" }, orderBy: { name: "asc" } }));
      if (!org) throw new Error("No TEAM org for association smoke");
      await prisma.organization.update({
        where: { id: org.id },
        data: {
          relevantBrands: {
            connect: [{ id: exactstat.id }, { id: voteyourcast.id }],
          },
        },
      });
      const linked = await prisma.organization.findUnique({
        where: { id: org.id },
        include: { relevantBrands: { select: { key: true } } },
      });
      associationOk = Boolean(
        linked?.relevantBrands.some((b) => b.key === "exactstat") &&
          linked.relevantBrands.some((b) => b.key === "vote-your-cast"),
      );
      // Disconnect test links so local fixtures stay clean-ish
      await prisma.organization.update({
        where: { id: org.id },
        data: {
          relevantBrands: {
            disconnect: [{ id: exactstat.id }, { id: voteyourcast.id }],
          },
        },
      });
    }

    const payload = {
      ok:
        options.length === EXPECTED_PORTFOLIO_BRAND_COUNT &&
        canonicalPortfolioBrandKeys.every((key) => keys.includes(key)) &&
        Boolean(exactstat) &&
        Boolean(voteyourcast) &&
        associationOk &&
        (!ensureResult || ensureResult.missingKeys.length === 0),
      isProduction,
      ensureResult,
      portfolioNames: names,
      portfolioKeys: keys,
      organizationsPreservedProbe: orgCount,
      relationshipsPreservedProbe: relationshipCount,
      assertions: {
        nineBrands: options.length === EXPECTED_PORTFOLIO_BRAND_COUNT,
        exactstatPresent: Boolean(exactstat),
        voteyourcastPresent: Boolean(voteyourcast),
        associationOk,
      },
    };
    console.log(JSON.stringify(payload, null, 2));
    if (!payload.ok) process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

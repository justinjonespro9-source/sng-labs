import { PrismaClient } from "@prisma/client";
import { formatInventorySeedReport, seedSocialDeskInventory } from "../lib/social-desk/inventory-seed";

/**
 * Idempotent Social Desk inventory seed.
 * Use only against development or isolated Preview databases.
 * Do not run against Production without explicit owner approval.
 */
async function main() {
  if (process.env.VERCEL_ENV === "production") {
    throw new Error("Refusing to seed Social Desk inventory while VERCEL_ENV=production");
  }
  const prisma = new PrismaClient();
  try {
    const first = await seedSocialDeskInventory(prisma);
    console.log(formatInventorySeedReport(first));
    const second = await seedSocialDeskInventory(prisma);
    console.log("\nRe-run (idempotency check):");
    console.log(formatInventorySeedReport(second));
    if (second.created > 0) {
      throw new Error(`Idempotency failed: second run created ${second.created} rows`);
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

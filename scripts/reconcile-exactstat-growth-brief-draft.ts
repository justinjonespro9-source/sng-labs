import { PrismaClient } from "@prisma/client";

/**
 * Phase 1C: reconcile ExactStat DRAFT Growth Brief notes without approving CURRENT.
 * Refuses Production Neon.
 */
async function main() {
  const url = process.env.DATABASE_URL || "";
  if (!url) throw new Error("DATABASE_URL is required");
  if (url.includes("ep-snowy-star")) throw new Error("Refusing Production Neon");
  if (!url.includes("localhost") && !url.includes("127.0.0.1")) throw new Error("Refusing unknown remote host");

  const prisma = new PrismaClient();
  try {
    const brand = await prisma.brand.findUnique({ where: { key: "exactstat" } });
    if (!brand) throw new Error("ExactStat brand missing");
    const draft = await prisma.brandGrowthBrief.findFirst({ where: { brandId: brand.id, status: "DRAFT" }, orderBy: { revision: "desc" } });
    if (!draft) {
      console.log(JSON.stringify({ status: "no-draft" }));
      return;
    }
    if (draft.status === "CURRENT") throw new Error("Refusing to modify CURRENT brief");

    const updated = await prisma.brandGrowthBrief.update({
      where: { id: draft.id },
      data: {
        notes: [
          "Phase 1C reconciliation (DRAFT only — not CURRENT).",
          "Pending Product Reality verification for public simulation demo at https://exact-stat.com.",
          "Do not claim real-money availability, customer winnings, guaranteed returns, or commercial integrations without verified evidence.",
          "Previous onboarding note about 'no public destination' is superseded for planning purposes once Product Reality is owner-verified; this brief remains DRAFT until explicit approval.",
          draft.notes ? `Prior notes retained: ${draft.notes}` : "",
        ].filter(Boolean).join("\n\n"),
        evidence: {
          strategyPeriodDays: 90,
          secondaryObjective: "Commercial interest from operators evaluating engagement / loyalty applications",
          channelPriorities: "Primary X and Instagram; secondary Discord and TikTok",
          contentCadence: "Tied to verified simulation result availability — not invented volume",
          successIndicators: "Demo visits; qualified commercial conversations; educational engagement (no fake accuracy claims)",
          readinessDependencies: "CURRENT Product Reality with verified exact-stat.com and simulation labeling rules",
          phase1c: true,
          reconciledAt: new Date().toISOString(),
        },
      },
    });

    const currentCount = await prisma.brandGrowthBrief.count({ where: { brandId: brand.id, status: "CURRENT" } });
    console.log(JSON.stringify({ status: "reconciled-draft", revision: updated.revision, briefStatus: updated.status, currentCount }, null, 2));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

import type { PrismaClient } from "@prisma/client";
import { getGenerationLimits } from "./usage";

type RunCounter = { generationRun: Pick<PrismaClient["generationRun"], "count"> };

/** Counts every non-mock run in the last hour, including failures, because a failed provider call may still be billed. */
export async function assertWithinHourlyLimit(db: RunCounter, now = new Date()) {
  const { maxRequestsPerHour } = getGenerationLimits();
  const recent = await db.generationRun.count({ where: { createdAt: { gte: new Date(now.getTime() - 60 * 60_000) }, OR: [{ usageSource: null }, { usageSource: { not: "MOCK" } }] } });
  if (recent >= maxRequestsPerHour) throw new Error(`Hourly generation limit reached (${maxRequestsPerHour}/hour, AI_MAX_REQUESTS_PER_HOUR). Try again later.`);
  return { recent, limit: maxRequestsPerHour };
}

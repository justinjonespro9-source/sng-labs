import type { BrandProductReality } from "@prisma/client";
import { parseDestinations } from "./types";

/** Only CURRENT Product Reality is treated as verified marketing fact. DRAFT/unapproved must not drive public CTAs. */
export function buildProductRealitySnapshot(reality: BrandProductReality | null) {
  if (!reality || reality.status !== "CURRENT") {
    return {
      status: reality?.status ?? "ABSENT",
      verified: false as const,
      reason: reality ? `Product Reality r${reality.revision} is ${reality.status} and is not verified marketing fact` : "No CURRENT Product Reality for this Brand",
      revision: reality?.revision ?? null,
      id: reality?.id ?? null,
    };
  }

  const destinations = parseDestinations(reality.verifiedDestinations);
  return {
    status: "CURRENT" as const,
    verified: true as const,
    id: reality.id,
    revision: reality.revision,
    readiness: reality.readiness,
    verifiedCapabilities: reality.verifiedCapabilities,
    knownLimitations: reality.knownLimitations,
    proposedFutureCapabilities: reality.proposedFutureCapabilities,
    unverifiedClaims: reality.unverifiedClaims,
    publicParticipationAvailable: reality.publicParticipationAvailable,
    publicParticipationNotes: reality.publicParticipationNotes,
    verifiedDestinations: destinations,
    approvedCtas: reality.approvedCtas,
    trustedDataSources: reality.trustedDataSources,
    verifiedAt: reality.verifiedAt?.toISOString() ?? null,
    approvedAt: reality.approvedAt?.toISOString() ?? null,
    notes: reality.notes,
    provenance: {
      entityType: "BrandProductReality",
      id: reality.id,
      revision: reality.revision,
      status: reality.status,
    },
  };
}

export type ProductRealitySnapshot = ReturnType<typeof buildProductRealitySnapshot>;

/** Product-surface participation (enter/save/play on ExactStat), not social comment discussion. */
const PRODUCT_PARTICIPATION_CTA =
  /\b(join|sign[\s-]?up|create an account|play now|enter (the )?(market|demo)|save your (pick|prediction)|place (a )?(pick|position)|claim (your )?(reward|winnings)|wager|bet now|download)\b/i;

/** Informal social discussion / reaction CTAs that do not claim saved product participation. */
const SOCIAL_DISCUSSION_CTA =
  /\b(comment|comments|what'?s your exact number|what is your exact number|drop your prediction|how close were you|predict the exact number)\b/i;

/**
 * CURRENT Product Reality CTAs only.
 * When publicParticipationAvailable is false, keep explore/demo and social-discussion CTAs;
 * strip product participation CTAs so comment prompts are not treated as verified website play.
 */
export function publicCtaCandidates(snapshot: ProductRealitySnapshot) {
  if (!snapshot.verified || !("approvedCtas" in snapshot)) return [];
  if (snapshot.publicParticipationAvailable) return snapshot.approvedCtas;
  return snapshot.approvedCtas.filter((cta) => {
    if (SOCIAL_DISCUSSION_CTA.test(cta)) return true;
    if (PRODUCT_PARTICIPATION_CTA.test(cta)) return false;
    if (/\b(vote|join|sign[\s-]?up|play|download)\b/i.test(cta)) return false;
    return true;
  });
}

export function verifiedDestinationUrls(snapshot: ProductRealitySnapshot) {
  if (!snapshot.verified || !("verifiedDestinations" in snapshot)) return [];
  return snapshot.verifiedDestinations.map((item) => item.url);
}

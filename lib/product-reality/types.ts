import type { ProductReadiness } from "@prisma/client";

export type VerifiedDestination = {
  url: string;
  label: string;
  purpose: string;
  verifiedAt: string | null;
};

export type ProductRealityContent = {
  readiness: ProductReadiness;
  verifiedCapabilities: string[];
  knownLimitations: string[];
  proposedFutureCapabilities: string[];
  unverifiedClaims: string[];
  publicParticipationAvailable: boolean;
  publicParticipationNotes: string | null;
  verifiedDestinations: VerifiedDestination[];
  approvedCtas: string[];
  trustedDataSources: string[];
  verifiedAt: Date | null;
  notes: string | null;
  evidence?: unknown;
};

export const productReadinessLabels: Record<ProductReadiness, string> = {
  CONCEPT: "Concept",
  DEVELOPMENT: "Development",
  PUBLIC_DEMO: "Public demo / simulation",
  PRE_LAUNCH: "Pre-launch",
  PUBLIC: "Public",
  GA: "Generally available",
};

export function parseDestinations(value: unknown): VerifiedDestination[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const row = item as Record<string, unknown>;
    const url = String(row.url ?? "").trim();
    if (!url) return [];
    return [{
      url,
      label: String(row.label ?? "").trim() || url,
      purpose: String(row.purpose ?? "").trim() || "unspecified",
      verifiedAt: typeof row.verifiedAt === "string" ? row.verifiedAt : null,
    }];
  });
}

export function destinationsToText(destinations: VerifiedDestination[]) {
  return destinations.map((item) => [item.url, item.label, item.purpose, item.verifiedAt ?? ""].join(" | ")).join("\n");
}

export function parseDestinationsText(value: string): VerifiedDestination[] {
  return value.split("\n").map((line) => line.trim()).filter(Boolean).flatMap((line) => {
    const [url = "", label = "", purpose = "", verifiedAt = ""] = line.split("|").map((part) => part.trim());
    if (!url) return [];
    return [{ url, label: label || url, purpose: purpose || "unspecified", verifiedAt: verifiedAt || null }];
  });
}

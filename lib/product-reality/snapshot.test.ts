import { describe, expect, it } from "vitest";
import { buildProductRealitySnapshot, publicCtaCandidates, verifiedDestinationUrls } from "./snapshot";

function reality(overrides: Record<string, unknown> = {}) {
  return {
    id: "pr1",
    brandId: "b1",
    revision: 1,
    status: "CURRENT",
    readiness: "PUBLIC_DEMO",
    verifiedCapabilities: ["Simulation demo"],
    knownLimitations: ["Not real-money"],
    proposedFutureCapabilities: ["Commercial integrations"],
    unverifiedClaims: ["Customer winnings"],
    publicParticipationAvailable: true,
    publicParticipationNotes: null,
    verifiedDestinations: [{ url: "https://exact-stat.com", label: "ExactStat", purpose: "demo", verifiedAt: "2026-12-02" }],
    approvedCtas: ["Explore the simulation"],
    trustedDataSources: ["ExactStat exports"],
    verifiedAt: new Date("2026-12-02T00:00:00.000Z"),
    evidence: null,
    notes: null,
    createdById: null,
    approvedById: null,
    approvedAt: new Date("2026-12-02T00:00:00.000Z"),
    supersedesId: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  } as never;
}

describe("Product Reality snapshot", () => {
  it("does not treat DRAFT as verified fact", () => {
    const snapshot = buildProductRealitySnapshot(reality({ status: "DRAFT" }));
    expect(snapshot.verified).toBe(false);
    expect(publicCtaCandidates(snapshot)).toEqual([]);
    expect(verifiedDestinationUrls(snapshot)).toEqual([]);
  });

  it("exposes CURRENT destinations and CTAs", () => {
    const snapshot = buildProductRealitySnapshot(reality());
    expect(snapshot.verified).toBe(true);
    expect(verifiedDestinationUrls(snapshot)).toEqual(["https://exact-stat.com"]);
    expect(publicCtaCandidates(snapshot)).toContain("Explore the simulation");
  });

  it("keeps social discussion CTAs when product participation is disabled, including PUBLIC_DEMO", () => {
    const snapshot = buildProductRealitySnapshot(
      reality({
        publicParticipationAvailable: false,
        readiness: "PUBLIC_DEMO",
        approvedCtas: [
          "What's your exact number?",
          "Drop your prediction in the comments.",
          "How close were you?",
          "Explore the ExactStat demonstration.",
          "Join and play now",
          "Save your prediction",
        ],
      }),
    );
    const ctas = publicCtaCandidates(snapshot);
    expect(ctas).toEqual([
      "What's your exact number?",
      "Drop your prediction in the comments.",
      "How close were you?",
      "Explore the ExactStat demonstration.",
    ]);
  });

  it("treats absent reality as unverified", () => {
    expect(buildProductRealitySnapshot(null).verified).toBe(false);
  });
});

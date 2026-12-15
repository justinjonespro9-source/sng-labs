import { describe, expect, it } from "vitest";
import { findContactDuplicateWarnings } from "./duplicates";

describe("contact enrichment invariants", () => {
  it("keeps duplicate detection advisory (no silent merge implied)", () => {
    const warnings = findContactDuplicateWarnings(
      { name: "Sam Lee", organizationId: "o1", email: "sam@x.com" },
      [{ id: "c1", name: "Sam Lee", organizationId: "o1", organizationName: "Org", email: "sam@x.com", linkedInUrl: null }],
    );
    expect(warnings.length).toBeGreaterThan(0);
    expect(warnings.every((warning) => warning.id === "c1")).toBe(true);
  });
});

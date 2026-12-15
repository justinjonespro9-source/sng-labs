import { describe, expect, it } from "vitest";
import { findContactDuplicateWarnings, findOrganizationNameDuplicates } from "./duplicates";

describe("findContactDuplicateWarnings", () => {
  const existing = [
    {
      id: "c1",
      name: "Alex Rivera",
      organizationId: "org1",
      organizationName: "Minnesota Vikings",
      email: "alex@example.com",
      linkedInUrl: "https://www.linkedin.com/in/alex-rivera/",
    },
  ];

  it("warns on matching email without merging", () => {
    const warnings = findContactDuplicateWarnings(
      { name: "A. Rivera", email: "alex@example.com" },
      existing,
    );
    expect(warnings).toHaveLength(1);
    expect(warnings[0]?.reason).toBe("email");
    expect(warnings[0]?.id).toBe("c1");
  });

  it("warns on LinkedIn URL normalization", () => {
    const warnings = findContactDuplicateWarnings(
      { name: "Alex", linkedInUrl: "https://linkedin.com/in/alex-rivera" },
      existing,
    );
    expect(warnings[0]?.reason).toBe("linkedin");
  });

  it("warns on same name within organization", () => {
    const warnings = findContactDuplicateWarnings(
      { name: "Alex Rivera", organizationId: "org1" },
      existing,
    );
    expect(warnings[0]?.reason).toBe("name-org");
  });

  it("returns empty when no overlap", () => {
    expect(findContactDuplicateWarnings({ name: "Pat Lee", organizationId: "org2" }, existing)).toEqual([]);
  });
});

describe("findOrganizationNameDuplicates", () => {
  it("matches case-insensitive names", () => {
    expect(findOrganizationNameDuplicates("Minnesota Vikings", [{ id: "1", name: "minnesota vikings" }])).toHaveLength(1);
  });
});

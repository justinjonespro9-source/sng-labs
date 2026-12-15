import { describe, expect, it } from "vitest";
import {
  buildContactDirectoryWhere,
  contactDirectoryHref,
  deriveContactDirectoryMetrics,
  parseContactDirectoryFilters,
  sortContactDirectoryRows,
} from "./contact-directory";

describe("parseContactDirectoryFilters", () => {
  it("defaults sort and page", () => {
    expect(parseContactDirectoryFilters({})).toMatchObject({ sort: "name", page: 1, q: "" });
  });

  it("accepts known sorts and clamps page", () => {
    expect(parseContactDirectoryFilters({ sort: "nextFollowUp", page: "0" }).page).toBe(1);
    expect(parseContactDirectoryFilters({ sort: "bogus" as never }).sort).toBe("name");
  });
});

describe("contactDirectoryHref", () => {
  it("omits defaults", () => {
    expect(contactDirectoryHref({ sort: "name", page: 1 })).toBe("/command-center/contacts");
    expect(contactDirectoryHref({ q: "Ziggy", sort: "organization", page: 2 })).toBe(
      "/command-center/contacts?q=Ziggy&sort=organization&page=2",
    );
  });
});

describe("buildContactDirectoryWhere", () => {
  it("searches name org title department", () => {
    const where = buildContactDirectoryWhere(parseContactDirectoryFilters({ q: "Wilf" }));
    expect(where).toHaveProperty("AND");
  });
});

describe("sortContactDirectoryRows", () => {
  const rows = [
    {
      id: "1",
      name: "B",
      title: null,
      department: null,
      doNotContact: false,
      organization: { id: "o1", name: "Vikings" },
      relationships: [
        {
          id: "r1",
          stage: "CONNECTED",
          nextAction: "Call",
          nextFollowUpAt: new Date("2026-12-20T12:00:00Z"),
          lastOutreachAt: new Date("2026-12-01T12:00:00Z"),
          updatedAt: new Date("2026-12-01T12:00:00Z"),
        },
      ],
      activities: [{ occurredAt: new Date("2026-12-10T12:00:00Z") }],
    },
    {
      id: "2",
      name: "A",
      title: null,
      department: null,
      doNotContact: true,
      organization: { id: "o2", name: "Packers" },
      relationships: [],
      activities: [],
    },
  ];

  it("sorts by name", () => {
    expect(sortContactDirectoryRows(rows, "name").map((row) => row.name)).toEqual(["A", "B"]);
  });

  it("sorts by next follow-up with missing last", () => {
    expect(sortContactDirectoryRows(rows, "nextFollowUp").map((row) => row.id)).toEqual(["1", "2"]);
  });

  it("derives last communication from activities", () => {
    const metrics = deriveContactDirectoryMetrics(rows[0]!);
    expect(metrics.lastCommunication?.toISOString()).toBe("2026-12-10T12:00:00.000Z");
    expect(metrics.relationshipStage).toBe("CONNECTED");
  });
});

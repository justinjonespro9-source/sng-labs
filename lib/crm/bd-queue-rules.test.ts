import { describe, expect, it } from "vitest";
import { centralWallTimeToDate } from "../growth/time";
import {
  classifyDueAt,
  compareBdPriority,
  dedupeBdItems,
  deriveWaitingState,
  pickDerivedPriority,
  upcomingWithin,
} from "./bd-queue-rules";

describe("classifyDueAt (America/Chicago)", () => {
  const now = centralWallTimeToDate(2026, 12, 15, 15, 0); // 3pm CT

  it("does not mark later-today as overdue", () => {
    const laterToday = centralWallTimeToDate(2026, 12, 15, 18, 0);
    expect(classifyDueAt(laterToday, now)).toBe("today");
  });

  it("marks yesterday as overdue", () => {
    const yesterday = centralWallTimeToDate(2026, 12, 14, 9, 0);
    expect(classifyDueAt(yesterday, now)).toBe("overdue");
  });

  it("marks null as unscheduled", () => {
    expect(classifyDueAt(null, now)).toBe("unscheduled");
  });

  it("classifies tomorrow as upcoming", () => {
    const tomorrow = centralWallTimeToDate(2026, 12, 16, 10, 0);
    expect(classifyDueAt(tomorrow, now)).toBe("upcoming");
    expect(upcomingWithin(tomorrow, now, 7)).toBe(true);
  });
});

describe("dedupeBdItems", () => {
  it("keeps relationship commitment and drops matching growth action", () => {
    const items = dedupeBdItems([
      {
        sourceId: "RELATIONSHIP_COMMITMENT:r1",
        kind: "RELATIONSHIP_COMMITMENT" as const,
        relationshipId: "r1",
        title: "Send intro note",
      },
      {
        sourceId: "GROWTH_ACTION:g1",
        kind: "GROWTH_ACTION" as const,
        relationshipId: "r1",
        title: "Send intro note",
      },
      {
        sourceId: "GROWTH_ACTION:g2",
        kind: "GROWTH_ACTION" as const,
        relationshipId: "r1",
        title: "Prepare ExactStat one-pager",
      },
      {
        sourceId: "SUGGESTION:s1",
        kind: "SUGGESTION" as const,
        relationshipId: "r1",
        title: "Review unanswered introduction",
      },
    ]);
    expect(items.map((row) => row.sourceId)).toEqual([
      "RELATIONSHIP_COMMITMENT:r1",
      "GROWTH_ACTION:g2",
    ]);
  });
});

describe("waiting and priority", () => {
  it("distinguishes waiting on them vs us", () => {
    expect(
      deriveWaitingState({ hasOwnerNextAction: false, lastDirection: "OUTBOUND", awaitingOutbound: true }),
    ).toBe("waiting_on_them");
    expect(
      deriveWaitingState({ hasOwnerNextAction: true, lastDirection: "INBOUND", awaitingOutbound: false }),
    ).toBe("waiting_on_us");
  });

  it("ranks overdue above suggestions", () => {
    const overdue = pickDerivedPriority({
      bucket: "overdue",
      kind: "RELATIONSHIP_COMMITMENT",
      stage: "INTRODUCED",
      waiting: "waiting_on_them",
      hasCampaign: false,
      isSuggestion: false,
    });
    const suggestion = pickDerivedPriority({
      bucket: "unscheduled",
      kind: "SUGGESTION",
      stage: null,
      waiting: "no_active_obligation",
      hasCampaign: false,
      isSuggestion: true,
    });
    expect(overdue.rank).toBeGreaterThan(suggestion.rank);
  });

  it("lets owner priority override derived rank in sort", () => {
    const a = { ownerPriority: 1, derivedRank: 20, dueAt: null as Date | null, title: "A" };
    const b = { ownerPriority: null, derivedRank: 100, dueAt: null as Date | null, title: "B" };
    expect(compareBdPriority(a, b)).toBeLessThan(0);
  });
});

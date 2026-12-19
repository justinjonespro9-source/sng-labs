import { describe, expect, it } from "vitest";
import { centralDayKey, centralWallTimeToDate } from "../growth/time";
import {
  activeReminderThreshold,
  bucketComplianceOccurrences,
  canEditCompliance,
  assertCanEditCompliance,
  centralDaysUntil,
  deriveComplianceStatus,
  groupOccurrencesByMonth,
  nextPeriodLabel,
  parseMoneyToCents,
  projectNextDueDate,
  recurrenceMonths,
} from "./rules";

const ct = (y: number, m: number, d: number, h = 0, min = 0) => centralWallTimeToDate(y, m, d, h, min);
const day = (date: Date | null) => (date ? centralDayKey(date) : null);

describe("deriveComplianceStatus", () => {
  const due = ct(2027, 12, 31);

  it("keeps persisted closed and unverified states", () => {
    expect(deriveComplianceStatus({ status: "COMPLETED", dueDate: due }, ct(2028, 3, 1))).toBe("COMPLETED");
    expect(deriveComplianceStatus({ status: "NOT_APPLICABLE", dueDate: null }, ct(2028, 3, 1))).toBe("NOT_APPLICABLE");
    expect(deriveComplianceStatus({ status: "NEEDS_VERIFICATION", dueDate: due }, ct(2027, 1, 1))).toBe("NEEDS_VERIFICATION");
  });

  it("treats an open occurrence without a date as needing verification", () => {
    expect(deriveComplianceStatus({ status: "UPCOMING", dueDate: null }, ct(2027, 1, 1))).toBe("NEEDS_VERIFICATION");
  });

  it("is due-soon through the due date in Central time and overdue only from the next Central day", () => {
    expect(deriveComplianceStatus({ status: "UPCOMING", dueDate: due }, ct(2027, 12, 1, 0, 0))).toBe("DUE_SOON");
    expect(deriveComplianceStatus({ status: "UPCOMING", dueDate: due }, ct(2027, 11, 30, 23, 59))).toBe("UPCOMING");
    expect(deriveComplianceStatus({ status: "UPCOMING", dueDate: due }, ct(2027, 12, 31, 23, 59))).toBe("DUE_SOON");
    expect(deriveComplianceStatus({ status: "UPCOMING", dueDate: due }, ct(2028, 1, 1, 0, 0))).toBe("OVERDUE");
  });

  it("uses Central, not UTC, day boundaries (6pm CST Dec 31 is already Jan 1 UTC)", () => {
    const eveningCentral = ct(2027, 12, 31, 18, 30);
    expect(eveningCentral.toISOString().slice(0, 10)).toBe("2028-01-01");
    expect(centralDaysUntil(due, eveningCentral)).toBe(0);
    expect(deriveComplianceStatus({ status: "UPCOMING", dueDate: due }, eveningCentral)).toBe("DUE_SOON");
  });

  it("counts days across the DST change without drift", () => {
    expect(centralDaysUntil(ct(2027, 3, 15), ct(2027, 3, 13, 12))).toBe(2);
    expect(centralDaysUntil(ct(2027, 11, 8), ct(2027, 11, 6, 23))).toBe(2);
  });
});

describe("activeReminderThreshold", () => {
  it("maps days-until to the tightest crossed threshold", () => {
    expect(activeReminderThreshold(120)).toBeNull();
    expect(activeReminderThreshold(91)).toBeNull();
    expect(activeReminderThreshold(90)).toBe(90);
    expect(activeReminderThreshold(61)).toBe(90);
    expect(activeReminderThreshold(60)).toBe(60);
    expect(activeReminderThreshold(30)).toBe(30);
    expect(activeReminderThreshold(15)).toBe(30);
    expect(activeReminderThreshold(14)).toBe(14);
    expect(activeReminderThreshold(7)).toBe(7);
    expect(activeReminderThreshold(2)).toBe(7);
    expect(activeReminderThreshold(1)).toBe(1);
    expect(activeReminderThreshold(0)).toBe(1);
    expect(activeReminderThreshold(-1)).toBeNull();
  });
});

describe("recurrence projection", () => {
  it("knows cadence lengths and rejects unusable custom intervals", () => {
    expect(recurrenceMonths("ANNUAL")).toBe(12);
    expect(recurrenceMonths("QUARTERLY")).toBe(3);
    expect(recurrenceMonths("MONTHLY")).toBe(1);
    expect(recurrenceMonths("CUSTOM", 6)).toBe(6);
    expect(recurrenceMonths("CUSTOM", null)).toBeNull();
    expect(recurrenceMonths("CUSTOM", 0)).toBeNull();
    expect(recurrenceMonths("ONE_TIME")).toBeNull();
  });

  it("projects annual Dec 31 to the next Dec 31 as Central midnight", () => {
    const next = projectNextDueDate(ct(2026, 12, 31), "ANNUAL");
    expect(day(next)).toBe("2027-12-31");
    expect(next?.getTime()).toBe(ct(2027, 12, 31).getTime());
  });

  it("clamps to month end and keeps month-end anchors", () => {
    expect(day(projectNextDueDate(ct(2027, 1, 31), "MONTHLY"))).toBe("2027-02-28");
    expect(day(projectNextDueDate(ct(2027, 2, 28), "MONTHLY"))).toBe("2027-03-31");
    expect(day(projectNextDueDate(ct(2027, 1, 15), "MONTHLY"))).toBe("2027-02-15");
    expect(day(projectNextDueDate(ct(2028, 2, 29), "ANNUAL"))).toBe("2029-02-28");
    expect(day(projectNextDueDate(ct(2027, 2, 28), "ANNUAL"))).toBe("2028-02-29");
  });

  it("rolls quarters and custom intervals across year boundaries", () => {
    expect(day(projectNextDueDate(ct(2027, 11, 15), "QUARTERLY"))).toBe("2028-02-15");
    expect(day(projectNextDueDate(ct(2027, 9, 30), "CUSTOM", 6))).toBe("2028-03-31");
  });

  it("does not project one-time obligations or unknown dates", () => {
    expect(projectNextDueDate(ct(2027, 1, 1), "ONE_TIME")).toBeNull();
    expect(projectNextDueDate(null, "ANNUAL")).toBeNull();
  });

  it("advances year labels only for annual series", () => {
    expect(nextPeriodLabel("2026", "ANNUAL")).toBe("2027");
    expect(nextPeriodLabel("Q1 2027", "QUARTERLY")).toBeNull();
    expect(nextPeriodLabel(null, "ANNUAL")).toBeNull();
  });
});

describe("dashboard buckets", () => {
  const now = ct(2027, 12, 1, 9);
  const rows = [
    { id: "overdue", status: "UPCOMING", dueDate: ct(2027, 11, 30), completedAt: null },
    { id: "due-today", status: "UPCOMING", dueDate: ct(2027, 12, 1), completedAt: null },
    { id: "due-31", status: "UPCOMING", dueDate: ct(2028, 1, 1), completedAt: null },
    { id: "due-90", status: "UPCOMING", dueDate: ct(2028, 2, 29), completedAt: null },
    { id: "due-91", status: "UPCOMING", dueDate: ct(2028, 3, 1), completedAt: null },
    { id: "unverified", status: "NEEDS_VERIFICATION", dueDate: null, completedAt: null },
    { id: "done-this-year", status: "COMPLETED", dueDate: null, completedAt: ct(2027, 1, 1, 0, 5) },
    { id: "done-last-year", status: "COMPLETED", dueDate: null, completedAt: ct(2026, 12, 31, 23, 30) },
    { id: "na", status: "NOT_APPLICABLE", dueDate: null, completedAt: null },
  ];
  const buckets = bucketComplianceOccurrences(rows, now);
  const ids = (list: { id: string }[]) => list.map((row) => row.id);

  it("separates overdue, 30-day, 90-day, completed-this-year and unverified", () => {
    expect(ids(buckets.overdue)).toEqual(["overdue"]);
    expect(ids(buckets.dueWithin30)).toEqual(["due-today"]);
    expect(ids(buckets.dueWithin90)).toEqual(["due-today", "due-31", "due-90"]);
    expect(ids(buckets.unverified)).toEqual(["unverified"]);
    expect(ids(buckets.completedThisYear)).toEqual(["done-this-year"]);
  });

  it("groups dated non-N/A occurrences into Central months", () => {
    const months = groupOccurrencesByMonth(rows).map((group) => group.month);
    expect(months).toEqual(["2027-11", "2027-12", "2028-01", "2028-02", "2028-03"]);
  });
});

describe("authorization and parsing", () => {
  it("restricts compliance changes to owners and admins", () => {
    expect(canEditCompliance("OWNER")).toBe(true);
    expect(canEditCompliance("ADMIN")).toBe(true);
    expect(canEditCompliance("EDITOR")).toBe(false);
    expect(canEditCompliance("VIEWER")).toBe(false);
    expect(canEditCompliance(undefined)).toBe(false);
    expect(() => assertCanEditCompliance("EDITOR")).toThrow(/Forbidden/);
    expect(() => assertCanEditCompliance("OWNER")).not.toThrow();
  });

  it("parses fees to integer cents and keeps unknown fees null", () => {
    expect(parseMoneyToCents("")).toBeNull();
    expect(parseMoneyToCents("0")).toBe(0);
    expect(parseMoneyToCents("$155.5")).toBe(15550);
    expect(parseMoneyToCents("1,234.56")).toBe(123456);
    expect(() => parseMoneyToCents("-5")).toThrow();
    expect(() => parseMoneyToCents("12.345")).toThrow();
  });
});

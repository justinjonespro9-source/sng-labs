import { centralDayKey, centralWallTimeToDate } from "../growth/time";

export const COMPLIANCE_CATEGORIES = [
  "CORPORATE_REGISTRATION",
  "ASSUMED_NAME",
  "TAX",
  "ACCOUNTING",
  "PATENT",
  "TRADEMARK",
  "DOMAIN",
  "INSURANCE",
  "LICENSE_CONTRACT",
  "OTHER",
] as const;
export type ComplianceCategoryValue = (typeof COMPLIANCE_CATEGORIES)[number];

export const COMPLIANCE_STATUSES = ["UPCOMING", "DUE_SOON", "OVERDUE", "COMPLETED", "NEEDS_VERIFICATION", "NOT_APPLICABLE"] as const;
export type ComplianceStatusValue = (typeof COMPLIANCE_STATUSES)[number];

export const COMPLIANCE_RECURRENCES = ["ONE_TIME", "MONTHLY", "QUARTERLY", "ANNUAL", "CUSTOM"] as const;
export type ComplianceRecurrenceValue = (typeof COMPLIANCE_RECURRENCES)[number];

export const COMPLIANCE_CATEGORY_LABELS: Record<ComplianceCategoryValue, string> = {
  CORPORATE_REGISTRATION: "Corporate registration & annual renewal",
  ASSUMED_NAME: "Assumed name / DBA",
  TAX: "Federal & state tax",
  ACCOUNTING: "Accounting",
  PATENT: "Patent / provisional",
  TRADEMARK: "Trademark",
  DOMAIN: "Domain / digital asset",
  INSURANCE: "Insurance",
  LICENSE_CONTRACT: "License / contract",
  OTHER: "Other",
};

export const COMPLIANCE_STATUS_LABELS: Record<ComplianceStatusValue, string> = {
  UPCOMING: "Upcoming",
  DUE_SOON: "Due soon",
  OVERDUE: "Overdue",
  COMPLETED: "Completed",
  NEEDS_VERIFICATION: "Needs verification",
  NOT_APPLICABLE: "Not applicable",
};

export const COMPLIANCE_RECURRENCE_LABELS: Record<ComplianceRecurrenceValue, string> = {
  ONE_TIME: "One-time",
  MONTHLY: "Monthly",
  QUARTERLY: "Quarterly",
  ANNUAL: "Annual",
  CUSTOM: "Custom interval",
};

/** In-app reminder thresholds, in days before the due date. */
export const COMPLIANCE_REMINDER_THRESHOLDS = [90, 60, 30, 14, 7, 1] as const;
export const COMPLIANCE_DUE_SOON_DAYS = 30;

/** Persisted statuses that an operator can set; UPCOMING/DUE_SOON/OVERDUE are derived from the due date. */
export const PERSISTED_OPEN_STATUS: ComplianceStatusValue = "UPCOMING";

const complianceEditors = new Set<string>(["OWNER", "ADMIN"]);

export function canEditCompliance(role: string | null | undefined) {
  return complianceEditors.has(String(role));
}

export function assertCanEditCompliance(role: string | null | undefined) {
  if (!canEditCompliance(role)) throw new Error("Forbidden: corporate compliance changes require an Owner or Admin");
}

function keyToUtcDay(key: string) {
  const [year, month, day] = key.split("-").map(Number);
  return Date.UTC(year, month - 1, day);
}

/** Whole Central calendar days from today to the due date (0 = due today, negative = past due). */
export function centralDaysUntil(dueDate: Date, now: Date) {
  return Math.round((keyToUtcDay(centralDayKey(dueDate)) - keyToUtcDay(centralDayKey(now))) / 86_400_000);
}

export type ComplianceStatusInput = { status: ComplianceStatusValue | string; dueDate: Date | null };

/**
 * Effective status shown to operators. Closed and unverified states are persisted;
 * open occurrences are bucketed by Central calendar day so a deadline is not overdue until the following day.
 */
export function deriveComplianceStatus(occurrence: ComplianceStatusInput, now: Date): ComplianceStatusValue {
  const status = occurrence.status as ComplianceStatusValue;
  if (status === "COMPLETED" || status === "NOT_APPLICABLE" || status === "NEEDS_VERIFICATION") return status;
  if (!occurrence.dueDate) return "NEEDS_VERIFICATION";
  const days = centralDaysUntil(occurrence.dueDate, now);
  if (days < 0) return "OVERDUE";
  if (days <= COMPLIANCE_DUE_SOON_DAYS) return "DUE_SOON";
  return "UPCOMING";
}

export function isOpenStatus(status: ComplianceStatusValue) {
  return status === "UPCOMING" || status === "DUE_SOON" || status === "OVERDUE" || status === "NEEDS_VERIFICATION";
}

/** Tightest reminder threshold the occurrence has crossed, e.g. 25 days out → 30. Null when outside 90 days or past due. */
export function activeReminderThreshold(daysUntil: number, thresholds: readonly number[] = COMPLIANCE_REMINDER_THRESHOLDS): number | null {
  if (daysUntil < 0) return null;
  const crossed = thresholds.filter((threshold) => daysUntil <= threshold);
  return crossed.length ? Math.min(...crossed) : null;
}

export function recurrenceMonths(recurrence: ComplianceRecurrenceValue | string, customIntervalMonths?: number | null): number | null {
  switch (recurrence) {
    case "MONTHLY":
      return 1;
    case "QUARTERLY":
      return 3;
    case "ANNUAL":
      return 12;
    case "CUSTOM":
      return customIntervalMonths && customIntervalMonths > 0 ? customIntervalMonths : null;
    default:
      return null;
  }
}

function daysInMonth(year: number, month: number) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Cadence projection only: shifts the Central calendar date by whole months, clamping to month end
 * and keeping month-end anchors at month end. It never applies jurisdiction rules, so callers must
 * store projected dates as NEEDS_VERIFICATION unless the owner supplied the date.
 */
export function projectNextDueDate(dueDate: Date | null, recurrence: ComplianceRecurrenceValue | string, customIntervalMonths?: number | null): Date | null {
  const months = recurrenceMonths(recurrence, customIntervalMonths);
  if (!dueDate || months === null) return null;
  const [year, month, day] = centralDayKey(dueDate).split("-").map(Number);
  const monthIndex = month - 1 + months;
  const nextYear = year + Math.floor(monthIndex / 12);
  const nextMonth = (monthIndex % 12) + 1;
  const wasMonthEnd = day === daysInMonth(year, month);
  const nextDay = wasMonthEnd ? daysInMonth(nextYear, nextMonth) : Math.min(day, daysInMonth(nextYear, nextMonth));
  return centralWallTimeToDate(nextYear, nextMonth, nextDay);
}

/** Advances a "2026"-style label for annual series; other labels are left for the operator. */
export function nextPeriodLabel(label: string | null | undefined, recurrence: ComplianceRecurrenceValue | string): string | null {
  if (!label) return null;
  const year = /^(\d{4})$/.exec(label.trim());
  if (year && recurrence === "ANNUAL") return String(Number(year[1]) + 1);
  return null;
}

export function parseMoneyToCents(raw: FormDataEntryValue | string | null | undefined): number | null {
  const value = String(raw ?? "").trim().replace(/[$,\s]/g, "");
  if (!value) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(value)) throw new Error("Fee must be a dollar amount such as 0, 35 or 155.00");
  const [whole, fraction = ""] = value.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

export function formatCents(cents: number | null | undefined) {
  if (cents === null || cents === undefined) return "Not recorded";
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
}

export type ComplianceDashboardOccurrence = {
  status: ComplianceStatusValue | string;
  dueDate: Date | null;
  completedAt: Date | null;
};

export type ComplianceDashboardBuckets<T> = {
  overdue: T[];
  dueWithin30: T[];
  dueWithin90: T[];
  completedThisYear: T[];
  unverified: T[];
};

/** Buckets are cumulative for 30/90 days (an item due in 10 days is in both) and exclude overdue items. */
export function bucketComplianceOccurrences<T extends ComplianceDashboardOccurrence>(occurrences: T[], now: Date): ComplianceDashboardBuckets<T> {
  const currentYear = centralDayKey(now).slice(0, 4);
  const buckets: ComplianceDashboardBuckets<T> = { overdue: [], dueWithin30: [], dueWithin90: [], completedThisYear: [], unverified: [] };
  for (const occurrence of occurrences) {
    const effective = deriveComplianceStatus(occurrence, now);
    if (effective === "COMPLETED") {
      if (occurrence.completedAt && centralDayKey(occurrence.completedAt).slice(0, 4) === currentYear) buckets.completedThisYear.push(occurrence);
      continue;
    }
    if (effective === "NOT_APPLICABLE") continue;
    if (effective === "NEEDS_VERIFICATION") {
      buckets.unverified.push(occurrence);
      continue;
    }
    if (effective === "OVERDUE") {
      buckets.overdue.push(occurrence);
      continue;
    }
    const days = centralDaysUntil(occurrence.dueDate as Date, now);
    if (days <= 30) buckets.dueWithin30.push(occurrence);
    if (days <= 90) buckets.dueWithin90.push(occurrence);
  }
  const byDue = (a: T, b: T) => (a.dueDate?.getTime() ?? Number.MAX_SAFE_INTEGER) - (b.dueDate?.getTime() ?? Number.MAX_SAFE_INTEGER);
  buckets.overdue.sort(byDue);
  buckets.dueWithin30.sort(byDue);
  buckets.dueWithin90.sort(byDue);
  buckets.unverified.sort(byDue);
  buckets.completedThisYear.sort((a, b) => (b.completedAt?.getTime() ?? 0) - (a.completedAt?.getTime() ?? 0));
  return buckets;
}

/** Groups dated, non-N/A occurrences into Central "YYYY-MM" months for the calendar view. */
export function groupOccurrencesByMonth<T extends { dueDate: Date | null; status: string }>(occurrences: T[]) {
  const months = new Map<string, T[]>();
  for (const occurrence of occurrences) {
    if (!occurrence.dueDate || occurrence.status === "NOT_APPLICABLE") continue;
    const month = centralDayKey(occurrence.dueDate).slice(0, 7);
    months.set(month, [...(months.get(month) ?? []), occurrence]);
  }
  return [...months.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, items]) => ({ month, items: items.sort((a, b) => (a.dueDate as Date).getTime() - (b.dueDate as Date).getTime()) }));
}

import type { ApiOffsiteStay } from "@/lib/api/offsite";

type Dates = { startDate: string; endDate: string | null };

/** Whole days from one date to another, both counted. Zero when they are the wrong way round. */
export function daysBetween(from: string, to: string): number {
  const days = (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1;
  return Number.isFinite(days) ? Math.max(0, Math.round(days)) : 0;
}

export type StayPhase = "now" | "next" | "past";

export function stayPhase(stay: Dates, today: string): StayPhase {
  if (stay.startDate > today) return "next";
  return stay.endDate !== null && stay.endDate < today ? "past" : "now";
}

/**
 * Days in months whose payroll is approved, that nothing has paid for yet. The next payroll pays
 * them unless somebody says they were already paid, so the form has to ask.
 */
export function daysToAnswerFor(
  dates: Dates,
  approvedThrough: string | null,
  stay: Pick<ApiOffsiteStay, "paidDays" | "settledDays"> | null,
): number {
  if (!approvedThrough || !dates.startDate) return 0;
  const end =
    dates.endDate && dates.endDate < approvedThrough
      ? dates.endDate
      : approvedThrough;
  return Math.max(
    0,
    daysBetween(dates.startDate, end) -
      (stay?.paidDays ?? 0) -
      (stay?.settledDays ?? 0),
  );
}

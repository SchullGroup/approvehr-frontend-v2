import type { ApiRosterRow, AttendanceStatus } from "@/lib/api/attendance";
import type { ApiRotaCell } from "@/lib/api/shifts";
import type { StatusTone } from "@/components/ui";
import { hoursLabel } from "@/lib/api/shifts";

/**
 * One day's people, sorted into the questions somebody asks about a day.
 *
 * Nobody's status is worked out here. The server's answer decides, and the two
 * splits it does not make are facts it does not have: whether a person was on
 * the rota that day at all, and whether their day has started yet. Somebody due
 * at 22:00 is not missing at 18:00, and somebody the rota gives the day off is
 * not missing at any time.
 */

export type DayGroup =
  "missing" | "late" | "away" | "site" | "later" | "in" | "off";

/** The order a reader wants them in: what needs somebody, then the rest. */
export const DAY_GROUPS: readonly DayGroup[] = [
  "missing",
  "late",
  "away",
  "site",
  "later",
  "in",
  "off",
];

export type DayRota = {
  /** The shift they are on that day, from the rota. Null for a day off or no rota. */
  shiftOn: (employeeId: string, date: string) => ApiRotaCell | null;
  onRota: ReadonlySet<string>;
};

export function isOffOnRota(
  row: Pick<ApiRosterRow, "employeeId">,
  date: string,
  rota: DayRota,
): boolean {
  return (
    rota.onRota.has(row.employeeId) &&
    rota.shiftOn(row.employeeId, date) === null
  );
}

/** When this person's day starts, `HH:MM`, where anything says so. */
export function startOf(
  row: Pick<ApiRosterRow, "employeeId" | "expectedStart">,
  date: string,
  rota: DayRota,
): string | null {
  return (
    rota.shiftOn(row.employeeId, date)?.startTime ?? row.expectedStart ?? null
  );
}

export function groupDay(
  rows: readonly ApiRosterRow[],
  {
    date,
    now,
    rota,
  }: {
    date: string;
    /** The server's `HH:MM` for today, or null for a day that is over. */
    now: string | null;
    rota: DayRota;
  },
): Record<DayGroup, ApiRosterRow[]> {
  const groups: Record<DayGroup, ApiRosterRow[]> = {
    missing: [],
    late: [],
    away: [],
    site: [],
    later: [],
    in: [],
    off: [],
  };
  for (const row of rows) groups[groupOf(row, date, now, rota)].push(row);
  return groups;
}

function groupOf(
  row: ApiRosterRow,
  date: string,
  now: string | null,
  rota: DayRota,
): DayGroup {
  if (row.status === "LATE") return "late";
  if (row.status === "ON_LEAVE") return "away";
  /* Anybody with a clock-in is in, whatever kind of day it is for them: the
     server calls a rest day a rest day before it looks at the clock. */
  if (row.clockIn) return "in";
  /* At work where there is nowhere to clock in, on a weekend as much as a Monday. */
  if (row.offsite) return "site";
  if (row.status !== "ABSENT") return "off";
  if (isOffOnRota(row, date, rota)) return "off";
  const start = startOf(row, date, rota);
  return now !== null && start !== null && start > now ? "later" : "missing";
}

/** The dot beside a status, wherever a day is one line of a table. */
export const STATUS_DOT: Record<AttendanceStatus, StatusTone> = {
  PRESENT: "good",
  LATE: "waiting",
  ABSENT: "waiting",
  ON_LEAVE: "quiet",
  HOLIDAY: "quiet",
  REST_DAY: "quiet",
};

/** "31 min late", "2h 5m late". */
export function lateBy(minutes: number): string {
  return `${minutes > 60 ? hoursLabel(minutes) : `${String(minutes)} min`} late`;
}

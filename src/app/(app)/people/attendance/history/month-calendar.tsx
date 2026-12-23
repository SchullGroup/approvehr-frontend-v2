"use client";

import { useMemo } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";
import { IconButton, Skeleton } from "@/components/ui";
import type { ApiAttendanceDay } from "@/lib/api/attendance";

/**
 * A month, deliberately plain: a grid, arrows for the month either side, one
 * press to pick a day. The question it answers is "which day should I open".
 *
 * Under each working day is a short bar: how much of the company came in. It is
 * what lets somebody scan a month and find the day worth looking at, and it
 * comes from one request for the whole month, resolved by the same code as the
 * day beside it, so the two cannot disagree.
 *
 * ## What a cell never says
 *
 * That nobody came in when nothing was recorded. A day before the company
 * started clocking in has `absent: null`, and it gets no bar at all rather than
 * an empty one; its label says "no attendance recorded". Rest days and holidays
 * get none either, because nobody was expected.
 *
 * ## Nothing is conveyed by colour alone
 *
 * A public holiday has a solid ring and a date awaiting proclamation a dashed
 * one, the same language `people/leave/holiday-calendar.tsx` uses. Every cell
 * carries its counts as an accessible label.
 */

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** Monday first: the Nigerian working week, and what every wall calendar shows. */
const WEEKDAYS = [
  { short: "Mon", long: "Monday" },
  { short: "Tue", long: "Tuesday" },
  { short: "Wed", long: "Wednesday" },
  { short: "Thu", long: "Thursday" },
  { short: "Fri", long: "Friday" },
  { short: "Sat", long: "Saturday" },
  { short: "Sun", long: "Sunday" },
];

const pad = (n: number): string => String(n).padStart(2, "0");

/** `2026-08` → `August 2026`. */
function monthLabel(month: string): string {
  const index = Number(month.slice(5, 7)) - 1;
  return `${MONTHS[index] ?? month} ${month.slice(0, 4)}`;
}

/** The month `offset` months from this one, as `YYYY-MM`. */
function shiftMonth(month: string, offset: number): string {
  const year = Number(month.slice(0, 4));
  const index = Number(month.slice(5, 7)) - 1 + offset;
  const moved = new Date(Date.UTC(year, index, 1));
  return `${moved.getUTCFullYear()}-${pad(moved.getUTCMonth() + 1)}`;
}

/**
 * The month as rows of seven, `null` for the leading and trailing blanks.
 *
 * All UTC. Building a grid from local `Date` arithmetic loses or gains a day for
 * anybody east or west of the server — the same reason `lib/api/shifts.ts` parses
 * its dates as UTC.
 */
function weeksOf(month: string): (string | null)[][] {
  const year = Number(month.slice(0, 4));
  const index = Number(month.slice(5, 7)) - 1;
  const first = new Date(Date.UTC(year, index, 1));
  /* Monday-first: `getUTCDay` puts Sunday at 0, so rotate by six. */
  const lead = (first.getUTCDay() + 6) % 7;
  const length = new Date(Date.UTC(year, index + 1, 0)).getUTCDate();

  const cells: (string | null)[] = Array.from({ length: lead }, () => null);
  for (let day = 1; day <= length; day += 1) cells.push(`${month}-${pad(day)}`);
  while (cells.length % 7 !== 0) cells.push(null);

  const weeks: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/** What a cell draws and what it says to a screen reader, so the two cannot drift. */
function cellClaim(day: ApiAttendanceDay): {
  /** How much of the company came in, 0 to 1. Null where that is not a question. */
  share: number | null;
  /** The full sentence, for the button's accessible name. */
  label: string;
} {
  const date = `${Number(day.date.slice(8, 10))} ${MONTHS[Number(day.date.slice(5, 7)) - 1]}`;

  /* The dashed disc is a shape, and a shape is not a sentence. An ungazetted
     date is a working day here while payroll is already costing it, so the one
     cue that reaches a screen reader has to say both halves. */
  const expected =
    day.holiday && !day.holiday.confirmed
      ? `, ${day.holiday.name} is expected but not gazetted, so it counts as a working day here`
      : "";

  if (day.future) {
    return { share: null, label: `${date}, still to come${expected}` };
  }
  if (day.kind === "HOLIDAY") {
    return {
      share: null,
      label: `${date}, public holiday${day.holiday ? `, ${day.holiday.name}` : ""}`,
    };
  }
  if (day.kind === "REST_DAY") {
    return { share: null, label: `${date}, rest day${expected}` };
  }

  /* No record is not a record of absence. */
  if (day.absent === null) {
    return { share: null, label: `${date}, no attendance recorded${expected}` };
  }

  const inCount = day.present + day.late;
  const spoken = [`${inCount} in`];
  if (day.absent > 0) spoken.push(`${day.absent} not accounted for`);
  if (day.onLeave > 0) spoken.push(`${day.onLeave} on approved leave`);

  return {
    share: day.people > 0 ? inCount / day.people : null,
    label: `${date}, ${spoken.join(", ")}, of ${day.people} on the payroll${expected}`,
  };
}

export function MonthCalendar({
  month,
  days,
  today,
  selected,
  loading,
  onMonth,
  onSelect,
}: {
  month: string;
  days: ApiAttendanceDay[];
  /** The day to mark. The server's when connected, `TODAY` in demo mode. */
  today: string;
  selected: string;
  loading: boolean;
  onMonth: (month: string) => void;
  onSelect: (date: string) => void;
}) {
  const weeks = useMemo(() => weeksOf(month), [month]);
  const byDate = useMemo(() => {
    const map = new Map<string, ApiAttendanceDay>();
    for (const day of days) map.set(day.date, day);
    return map;
  }, [days]);

  const marked = days.some((day) => day.holiday !== null);
  const awaiting = days.some((day) => day.holiday && !day.holiday.confirmed);

  return (
    <section aria-label={monthLabel(month)}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-body-md font-semibold text-ink">
          {monthLabel(month)}
        </h2>
        <div className="flex items-center gap-1">
          <IconButton
            label={`Show ${monthLabel(shiftMonth(month, -1))}`}
            size="sm"
            onClick={() => onMonth(shiftMonth(month, -1))}
          >
            <ChevronLeft aria-hidden="true" className="size-4" />
          </IconButton>
          <IconButton
            label={`Show ${monthLabel(shiftMonth(month, 1))}`}
            size="sm"
            onClick={() => onMonth(shiftMonth(month, 1))}
          >
            <ChevronRight aria-hidden="true" className="size-4" />
          </IconButton>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-1">
        {WEEKDAYS.map((weekday) => (
          <div
            key={weekday.long}
            className="pb-1 text-center text-meta text-muted"
          >
            <abbr title={weekday.long} className="no-underline">
              {weekday.short}
            </abbr>
          </div>
        ))}

        {weeks.flat().map((date, index) => {
          if (date === null) {
            return <div key={`blank-${String(index)}`} aria-hidden="true" />;
          }
          const day = byDate.get(date);
          if (loading || !day) {
            return <Skeleton key={date} className="h-11 rounded-md" />;
          }

          const { share, label } = cellClaim(day);
          const isSelected = date === selected;
          const holiday = day.holiday;

          return (
            <button
              key={date}
              type="button"
              aria-label={label}
              aria-current={isSelected ? "date" : undefined}
              disabled={day.future}
              onClick={() => onSelect(date)}
              className={cn(
                "flex h-11 flex-col items-center justify-center gap-0.5 rounded-md transition-colors",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                /* `future` decides first: `:hover` fires on a disabled button,
                   and a cell that lights up is offering something. */
                day.future
                  ? "cursor-default"
                  : isSelected
                    ? "cursor-pointer bg-accent text-white"
                    : "cursor-pointer hover:bg-canvas",
              )}
            >
              <span
                className={cn(
                  "tabular flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-body-sm",
                  holiday && "border border-current",
                  holiday && !holiday.confirmed && "border-dashed",
                  isSelected
                    ? "font-semibold"
                    : holiday
                      ? "text-warning-text"
                      : date === today
                        ? "font-semibold text-accent-text"
                        : day.kind === "REST_DAY" || day.future
                          ? "text-faint"
                          : "text-ink",
                )}
              >
                {Number(date.slice(8, 10))}
              </span>
              {/* Kept for every cell, so a row of numbers stays on one line. */}
              <span
                aria-hidden="true"
                className={cn(
                  "h-[3px] w-5 overflow-hidden rounded-full",
                  share === null
                    ? "bg-transparent"
                    : isSelected
                      ? "bg-white/30"
                      : "bg-line",
                )}
              >
                {share !== null && (
                  <span
                    className={cn(
                      "block h-full rounded-full",
                      isSelected ? "bg-white" : "bg-accent",
                    )}
                    style={{ width: `${String(Math.round(share * 100))}%` }}
                  />
                )}
              </span>
            </button>
          );
        })}
      </div>

      {marked && (
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-meta text-muted">
          <li className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="size-3.5 rounded-full border border-warning-text"
            />
            Public holiday
          </li>
          {awaiting && (
            <li className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="size-3.5 rounded-full border border-dashed border-warning-text"
              />
              Not gazetted yet
            </li>
          )}
        </ul>
      )}
    </section>
  );
}

"use client";

import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";
import {
  IconButton,
  LedgerHead,
  LedgerSection,
  LoadState,
} from "@/components/ui";
import { type PublicHolidayRow } from "@/lib/api/leave";
import { spokenDay } from "@/lib/api/shifts";
import { usePublicHolidays } from "@/lib/store/holidays";
import { DayFigure } from "../attendance/day-people";

/**
 * The year's public holidays: the next one, then twelve small months.
 *
 * ## Why a calendar and not a list
 *
 * The question people bring here is not "which dates are holidays", it is "is
 * the week I want off mostly holiday anyway", and a list of eleven dates cannot
 * answer that without arithmetic. Each month names its own underneath, so "when
 * is Eid" does not need the squares counted either.
 *
 * ## The unconfirmed distinction does not depend on colour
 *
 * A gazetted date is a **filled** disc. One awaiting proclamation is a **dashed
 * outline**, and says so in words under its month. It is worth telling apart:
 * payroll already treats an unannounced date as a holiday and the timesheet does
 * not.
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
  { short: "M", long: "Monday" },
  { short: "T", long: "Tuesday" },
  { short: "W", long: "Wednesday" },
  { short: "T", long: "Thursday" },
  { short: "F", long: "Friday" },
  { short: "S", long: "Saturday" },
  { short: "S", long: "Sunday" },
];

const pad = (n: number): string => String(n).padStart(2, "0");

const iso = (year: number, month: number, day: number): string =>
  `${String(year)}-${pad(month + 1)}-${pad(day)}`;

/**
 * The month as rows of seven, `null` for the leading and trailing blanks.
 *
 * All UTC. Building a grid with local `Date` arithmetic loses or gains a day for
 * anybody east or west of the server, which is the same reason `lib/api/shifts.ts`
 * parses its dates as UTC.
 */
function weeksOf(year: number, month: number): (number | null)[][] {
  const first = new Date(Date.UTC(year, month, 1));
  const lead = (first.getUTCDay() + 6) % 7;
  const length = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

  const cells: (number | null)[] = Array.from({ length: lead }, () => null);
  for (let day = 1; day <= length; day += 1) cells.push(day);
  while (cells.length % 7 !== 0) cells.push(null);

  const weeks: (number | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

export function PublicHolidays({
  today,
}: {
  /** `YYYY-MM-DD`. The screen's, because demo mode runs on a fixed one. */
  today: string;
}) {
  const thisYear = Number(today.slice(0, 4));
  const [year, setYear] = useState(thisYear);
  const calendar = usePublicHolidays(year);
  /* After Christmas the next one is in January. */
  const now = usePublicHolidays(thisYear);
  const after = usePublicHolidays(thisYear + 1);

  const next = [...now.holidays, ...after.holidays]
    .filter((holiday) => holiday.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date))[0];

  /* One pass, so a twelve-month grid does not scan the list 366 times. */
  const byDate = useMemo(() => {
    const map = new Map<string, PublicHolidayRow[]>();
    for (const holiday of calendar.holidays) {
      map.set(holiday.date, [...(map.get(holiday.date) ?? []), holiday]);
    }
    return map;
  }, [calendar.holidays]);

  return (
    <div className="flex flex-col gap-10">
      {next && (
        <LedgerHead
          title="Next public holiday"
          figure={<DayFigure>{next.name}</DayFigure>}
          subline={
            <>
              <span>{spokenDay(next.date)}</span>
              {!next.confirmed && <span>Not confirmed yet</span>}
            </>
          }
        />
      )}
      <LedgerSection
        title={String(year)}
        action={
          <div className="flex items-center gap-2">
            <IconButton
              label={`Show ${String(year - 1)}`}
              onClick={() => setYear((y) => y - 1)}
            >
              <ChevronLeft aria-hidden="true" className="size-4" />
            </IconButton>
            <IconButton
              label={`Show ${String(year + 1)}`}
              onClick={() => setYear((y) => y + 1)}
            >
              <ChevronRight aria-hidden="true" className="size-4" />
            </IconButton>
          </div>
        }
      >
        <LoadState
          loading={calendar.loading}
          error={calendar.error}
          subject={`the ${String(year)} holiday calendar`}
          onRetry={calendar.reload}
        >
          {/* Only once the year has answered: an empty list also means "still
              asking" and "it failed". */}
          {calendar.holidays.length === 0 && (
            <p className="mb-6 text-body-sm text-muted">
              No public holidays on file for {year}.
            </p>
          )}
          <div className="grid grid-cols-2 gap-x-5 gap-y-8 border-t border-line pt-6 lg:grid-cols-3 lg:gap-x-10 xl:grid-cols-4">
            {MONTHS.map((name, month) => (
              <MiniMonth
                key={name}
                year={year}
                month={month}
                today={today}
                byDate={byDate}
              />
            ))}
          </div>
        </LoadState>
      </LedgerSection>
    </div>
  );
}

function MiniMonth({
  year,
  month,
  today,
  byDate,
}: {
  year: number;
  month: number;
  today: string;
  byDate: Map<string, PublicHolidayRow[]>;
}) {
  const weeks = useMemo(() => weeksOf(year, month), [year, month]);
  const prefix = iso(year, month, 1).slice(0, 8);
  const here = [...byDate]
    .filter(([date]) => date.startsWith(prefix))
    .sort(([a], [b]) => a.localeCompare(b))
    .flatMap(([, rows]) => rows);

  return (
    <div className="min-w-0">
      <table className="w-full table-fixed">
        <caption className="mb-1.5 text-left text-body-sm font-medium text-ink">
          {MONTHS[month]}
        </caption>
        <thead>
          <tr>
            {WEEKDAYS.map((day) => (
              <th
                key={day.long}
                scope="col"
                className="pb-1 text-meta font-normal text-muted"
              >
                <abbr title={day.long} className="no-underline">
                  {day.short}
                </abbr>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week, index) => (
            <tr key={`${prefix}w${String(index)}`}>
              {week.map((day, column) => {
                if (day === null) return <td key={`blank-${String(column)}`} />;
                const date = iso(year, month, day);
                const holiday = byDate.get(date)?.[0];
                return (
                  <td key={date} className="p-0 text-center">
                    <span
                      className={cn(
                        "tabular inline-flex size-5.5 items-center justify-center rounded-full text-meta sm:size-7",
                        holiday
                          ? holiday.confirmed
                            ? "bg-accent font-medium text-white"
                            : "border border-dashed border-warning-text font-medium text-warning-text"
                          : date === today
                            ? "font-semibold text-accent-text"
                            : column >= 5
                              ? "text-faint"
                              : "text-body",
                      )}
                    >
                      {day}
                      {holiday && (
                        <span className="sr-only">{`, ${holiday.name}`}</span>
                      )}
                    </span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {here.length > 0 && (
        <ul className="mt-2 flex flex-col gap-1">
          {here.map((holiday) => (
            <li key={holiday.id} className="flex gap-2 text-meta">
              <span className="tabular w-5 shrink-0 text-muted">
                {Number(holiday.date.slice(8))}
              </span>
              <span className="min-w-0 text-ink">
                {holiday.name}
                {!holiday.confirmed && (
                  <span className="text-warning-text">, not confirmed yet</span>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

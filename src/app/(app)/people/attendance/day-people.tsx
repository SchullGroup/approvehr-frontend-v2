"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import {
  AttentionMark,
  Avatar,
  Input,
  StatusLine,
  type RowActionItem,
  type StatusTone,
} from "@/components/ui";
import { timesLabel } from "@/lib/api/shifts";
import {
  CLOSED_BY_APP,
  type ApiAttendancePolicy,
  type ApiRosterRow,
} from "@/lib/api/attendance";
import { formatDay, weekdayIn } from "@/lib/time";
import { shortDate } from "@/lib/today";
import {
  DAY_GROUPS,
  groupDay,
  isOffOnRota,
  lateBy,
  startOf,
  type DayGroup,
  type DayRota,
} from "./day-groups";
import { RowMenu } from "./page-menu";
import { PersonName } from "@/components/people/person-name";

/** "Wednesday, 23 Dec 2026". */
export function dayTitle(date: string): string {
  return `${weekdayIn(`${date}T00:00:00Z`, "UTC")}, ${formatDay(date)}`;
}

/** The one thing a day comes to, in the size a page's figure is. */
export function DayFigure({
  children,
  rest,
}: {
  children: React.ReactNode;
  /** The quieter half: "of 67 in". */
  rest?: string;
}) {
  return (
    <p className="tabular text-h2 font-semibold tracking-[-0.03em] text-ink sm:text-[2.75rem] sm:leading-[1.15]">
      {children}
      {rest && <span className="text-muted"> {rest}</span>}
    </p>
  );
}

const HEADING: Record<DayGroup, [StatusTone, string]> = {
  missing: ["waiting", "Not in"],
  late: ["waiting", "Late"],
  away: ["quiet", "Away"],
  site: ["good", "Working away"],
  later: ["quiet", "Starts later"],
  in: ["good", "On time"],
  off: ["quiet", "Off"],
};

/** How many of each are shown before "Show all". The people who are fine wait. */
const FIRST: Record<DayGroup, number> = {
  missing: 24,
  late: 24,
  away: 12,
  site: 12,
  later: 8,
  in: 12,
  off: 0,
};

/** Below this a day is read, not searched. */
const SEARCH_FROM = 25;

/** For the end of the day's own heading. Nothing on a day short enough to read. */
export function FindSomebody({
  people,
  value,
  onChange,
}: {
  people: number;
  value: string;
  onChange: (value: string) => void;
}) {
  if (people < SEARCH_FROM) return null;
  return (
    <div className="relative sm:w-64">
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted"
      />
      <Input
        type="search"
        aria-label="Find somebody by name or job"
        placeholder="Find somebody"
        className="pl-9"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

/**
 * A day, as the people in it.
 *
 * Shared by today and by any earlier day, so the two cannot come to describe
 * the same Tuesday differently. Each group is a few names to a line with the one
 * fact that put them there; anything further about a person (an odd clock-in, a
 * correction) is behind the mark beside their name, and what can be done is in
 * their own menu.
 */
export function DayPeople({
  rows,
  date,
  now,
  policy,
  rota,
  search = "",
  actionsFor,
}: {
  rows: readonly ApiRosterRow[];
  /** `YYYY-MM-DD`. */
  date: string;
  /** The server's `HH:MM` when this is today, null for a day that is over. */
  now: string | null;
  policy: ApiAttendancePolicy | null;
  rota: DayRota;
  /** Narrows every group, and shows all of what is left. */
  search?: string;
  actionsFor: (row: ApiRosterRow, group: DayGroup) => readonly RowActionItem[];
}) {
  const [all, setAll] = useState<ReadonlySet<DayGroup>>(new Set());
  const typed = search.trim().toLowerCase();

  const groups = groupDay(
    typed
      ? rows.filter((row) =>
          `${row.employeeName} ${row.jobTitle}`.toLowerCase().includes(typed),
        )
      : rows,
    { date, now, rota },
  );
  /* Named only when there is more than one: "Lagos HQ" on sixty rows is the
     name of the company. */
  const places = new Set(rows.flatMap((row) => row.workLocation ?? []));
  /* Before anybody arrives the whole company is "not in", and a page of names
     says no more than the figure above it. */
  const nobodyYet = rows.length > 8 && rows.every((row) => !row.clockIn);
  const shown = DAY_GROUPS.filter((group) => groups[group].length > 0);

  return (
    <div className="flex flex-col gap-8">
      {shown.length === 0 && typed && (
        <p className="text-body-sm text-muted">Nobody matches that.</p>
      )}

      {shown.map((group) => {
        const people = groups[group];
        const [tone, label] = HEADING[group];
        const first = typed
          ? people.length
          : nobodyYet && group === "missing"
            ? 0
            : FIRST[group];
        /* Hiding two people behind a button is not worth the button. */
        const open = all.has(group) || people.length <= first + 2;
        const list = open ? people : people.slice(0, first);
        return (
          <section key={group} aria-label={label} className="@container">
            <h2 className="flex items-center gap-2 border-b border-line pb-3">
              <StatusLine tone={tone} strong>
                {label}
              </StatusLine>
              <span className="tabular text-body-sm text-muted">
                {people.length}
              </span>
            </h2>
            {list.length > 0 && (
              <ul className="grid gap-x-8 pt-2 @lg:grid-cols-2 @5xl:grid-cols-3 @7xl:grid-cols-4">
                {list.map((row) => (
                  <Person
                    key={row.employeeId}
                    row={row}
                    actions={actionsFor(row, group)}
                    marks={marksFor(row, isOffOnRota(row, date, rota))}
                  >
                    <PersonFact
                      row={row}
                      group={group}
                      date={date}
                      over={now === null}
                      policy={policy}
                      rota={rota}
                      showPlace={places.size > 1}
                    />
                  </Person>
                ))}
              </ul>
            )}
            {!open && (
              <button
                type="button"
                onClick={() => setAll((was) => new Set(was).add(group))}
                className="mt-2 min-h-10 cursor-pointer text-body-sm font-medium text-accent-text underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                {`Show ${list.length > 0 ? "all " : ""}${people.length.toLocaleString("en-NG")}`}
                <span className="sr-only">{`: ${label.toLowerCase()}`}</span>
              </button>
            )}
          </section>
        );
      })}
    </div>
  );
}

function Person({
  row,
  marks,
  actions,
  children,
}: {
  row: ApiRosterRow;
  marks: readonly string[];
  actions: readonly RowActionItem[];
  children: React.ReactNode;
}) {
  return (
    <li className="flex min-w-0 items-center gap-3 py-2">
      <Avatar
        name={row.employeeName}
        employeeId={row.employeeId}
        size="sm"
        tone="accent"
      />
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1">
          <PersonName
            id={row.employeeId}
            name={row.employeeName}
            className="truncate text-body-sm font-medium text-ink"
          />
          <AttentionMark text={marks} />
        </p>
        <p className="truncate text-meta text-muted">{children}</p>
      </div>
      <RowMenu label={`Actions for ${row.employeeName}`} items={actions} />
    </li>
  );
}

/** What is odd about somebody's day, for the mark beside their name. */
function marksFor(row: ApiRosterRow, offOnRota: boolean): string[] {
  return [
    row.anomaly ? `${row.anomaly}.` : "",
    offOnRota && row.clockIn
      ? "Worked a rest day on their rota. It may be overtime."
      : "",
    /* The app's own note on a day it closed. Nobody corrected anything, and the
       line below says who closed it. */
    row.correctionNote && !row.clockOutByApp
      ? `Corrected: ${row.correctionNote}`
      : "",
  ].filter(Boolean);
}

/** The one line under a name: what put them in the group they are in. */
function PersonFact({
  row,
  group,
  date,
  over,
  policy,
  rota,
  showPlace,
}: {
  row: ApiRosterRow;
  group: DayGroup;
  date: string;
  /** The day is finished, so an open clock-in was never closed. */
  over: boolean;
  policy: ApiAttendancePolicy | null;
  rota: DayRota;
  showPlace: boolean;
}) {
  const shift = rota.shiftOn(row.employeeId, date);
  if (group === "away") {
    return row.leave
      ? `${row.leave.type}, to ${shortDate(row.leave.endDate)}`
      : "On leave";
  }
  if (group === "site") {
    const { place = "", until = null } = row.offsite ?? {};
    return until ? `${place}, to ${shortDate(until)}` : place;
  }
  if (group === "off") {
    return row.status === "HOLIDAY"
      ? "Public holiday"
      : row.status === "REST_DAY"
        ? "Rest day"
        : "Off on their rota";
  }
  if (group === "later") {
    const start = startOf(row, date, rota) ?? "";
    return shift ? `${shift.shiftName}, from ${start}` : `From ${start}`;
  }
  if (group === "missing") {
    const start = startOf(row, date, rota);
    if (shift) return `${shift.shiftName}, ${timesLabel(shift)}`;
    return start !== null && policy !== null && start !== policy.shiftStart
      ? `Expected ${start}`
      : row.jobTitle;
  }
  return (
    <>
      <span className="tabular">{row.clockIn}</span>
      {row.clockOut ? (
        <>
          {" to "}
          <span className="tabular">{row.clockOut}</span>
          {row.clockOutByApp && `, ${CLOSED_BY_APP.toLowerCase()}`}
        </>
      ) : over ? (
        ", no clock-out"
      ) : (
        <span className="sr-only">{" still in"}</span>
      )}
      {row.lateByMinutes > 0 && (
        <span className="text-warning-text">
          {`, ${lateBy(row.lateByMinutes)}`}
        </span>
      )}
      {shift && `, ${shift.shiftName}`}
      {showPlace && row.workLocation && `, ${row.workLocation}`}
    </>
  );
}

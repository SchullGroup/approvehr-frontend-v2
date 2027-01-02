"use client";

import { useState } from "react";
import { Lock } from "lucide-react";
import {
  ButtonLink,
  EmptyState,
  LedgerHead,
  LoadState,
  Skeleton,
  StatusLine,
} from "@/components/ui";
import { LedgerPage, PageBody, PageHeader } from "@/components/portal/shell";
import type { ApiRosterRow } from "@/lib/api/attendance";
import { addDays } from "@/lib/api/shifts";
import { useCan, useIsManager } from "@/lib/permissions";
import {
  STATUS_LABEL,
  useAttendanceRoster,
  useRotaContext,
  type RosterState,
} from "@/lib/store/attendance";
import { useAttendanceMonth } from "@/lib/store/attendance-history";
import { useOrgTimezone, useSession } from "@/lib/store/session";
import { formatDay, todayIn } from "@/lib/time";
import { TODAY } from "@/lib/today";
import { CorrectionDialog } from "../correction-dialog";
import { isOffOnRota } from "../day-groups";
import { DayFigure, DayPeople, FindSomebody, dayTitle } from "../day-people";
import { PageMenu } from "../page-menu";
import { useOpened } from "../use-opened";
import { useDayHoliday } from "./day-holiday";
import { MonthCalendar } from "./month-calendar";

/**
 * Attendance history: a month to pick from, and the day picked out of it.
 *
 * Its own address rather than a tab on Attendance because a day has to be
 * linkable: "look at the 3rd" is a thing one person sends another, and
 * `?date=` opens on it.
 *
 * ## Two requests, never thirty-one
 *
 * `GET /attendance/summary?month=` for the grid and `GET /attendance/roster?date=`
 * for the day. The day is drawn from its own read alone, so looking at another
 * month never takes the day away.
 *
 * ## Nothing here resolves a status
 *
 * Holiday, then rest day, then approved leave, then no clock-in, then late or
 * present: the server resolves that in one place and both reads call it. The day
 * is laid out by the same component today's is.
 *
 * ## The claim this screen exists to get right
 *
 * "Nobody clocked in" and "there is no record for that day" are different
 * sentences. Before a company started recording attendance every row comes back
 * `ABSENT` and none of them means anything, so nobody is listed as missing.
 *
 * ## Who sees it
 *
 * `useIsManager()` (their own reports) or `EDIT_RECORDS` (the company's), the
 * same as the roster, and the API enforces both. There is no personal reading of
 * a who-came-in calendar, so anybody else is told that rather than shown less.
 *
 * ## Putting a past day right
 *
 * `EDIT_RECORDS` alone gets it in each person's menu, and only on a day that has
 * happened: the API's `PATCH /attendance/entries/:employeeId/:date` refuses a
 * manager. A day with no entry for somebody is recorded by the same form.
 */
export function HistoryScreen({
  initialDate = null,
}: {
  initialDate?: string | null;
}) {
  const { isConnected } = useSession();
  const timeZone = useOrgTimezone();
  /* Two separate hook calls, never short-circuited into one expression — see
     `attendance-screen.tsx`'s identical comment: a conditional `||` would skip
     `useCan` on whichever render `useIsManager` answers true first, and the
     two must run every render in the same order. */
  const isManager = useIsManager();
  const canEditRecords = useCan("EDIT_RECORDS");
  const canSeeHistory = isManager || canEditRecords;

  /* Demo mode runs on `TODAY`; the seed is a fixed snapshot and the real clock
     would open the calendar on a month it has nothing in. Same line as
     `people/leave/leave-screen.tsx`. The authoritative "today" for marking and
     for refusing a future day is `month.today`, which is the server's. */
  const today = isConnected ? todayIn(timeZone) : TODAY;

  /* A requested day in the future is not a day anybody can look at, so it is
     today instead of an empty cell. */
  const opening =
    initialDate !== null && initialDate <= today ? initialDate : today;
  const [selected, setSelected] = useState(opening);
  const [month, setMonth] = useState(opening.slice(0, 7));

  const summary = useAttendanceMonth(month);
  const roster = useAttendanceRoster(selected);

  const header = (
    <PageHeader
      title="Attendance history"
      breadcrumb={[
        { href: "/people/attendance", label: "Attendance" },
        { href: "/people/attendance/history", label: "History" },
      ]}
    />
  );

  if (!canSeeHistory) {
    return (
      <LedgerPage>
        {header}
        <PageBody>
          <EmptyState
            plain
            icon={<Lock aria-hidden="true" />}
            title="Attendance history is not part of your access"
            description="Only a manager or somebody who can edit records can open it."
            action={
              <ButtonLink href="/people/attendance" variant="outline">
                Go to attendance
              </ButtonLink>
            }
          />
        </PageBody>
      </LedgerPage>
    );
  }

  return (
    <LedgerPage>
      {header}
      <PageBody>
        <div className="grid gap-x-12 gap-y-10 lg:grid-cols-[19rem_minmax(0,1fr)]">
          <div className="min-w-0">
            <div className="lg:sticky lg:top-22">
              {summary.error ? (
                <LoadState
                  loading={false}
                  error={summary.error}
                  subject="this month's attendance"
                  onRetry={summary.reload}
                >
                  {null}
                </LoadState>
              ) : (
                <MonthCalendar
                  month={summary.month}
                  days={summary.days}
                  today={summary.today}
                  selected={selected}
                  loading={summary.loading}
                  onMonth={setMonth}
                  onSelect={setSelected}
                />
              )}
            </div>
          </div>

          <div className="min-w-0">
            <LoadState
              loading={roster.loading || roster.date !== selected}
              error={roster.error}
              subject="that day"
              onRetry={roster.reload}
              skeleton="list"
            >
              <Day
                key={selected}
                roster={roster}
                today={summary.today}
                firstRecordedDate={summary.firstRecordedDate}
                canCorrect={canEditRecords && selected <= summary.today}
                onHolidayChanged={() => {
                  summary.reload();
                  roster.reload();
                }}
              />
            </LoadState>
          </div>
        </div>
      </PageBody>
    </LedgerPage>
  );
}

/* -------------------------------------------------------------------------- */

/** The day picked, as the people in it. Keyed by its date. */
function Day({
  roster,
  today,
  firstRecordedDate,
  canCorrect,
  onHolidayChanged,
}: {
  roster: RosterState;
  /** The server's. */
  today: string;
  firstRecordedDate: string | null;
  canCorrect: boolean;
  onHolidayChanged: () => void;
}) {
  const { date, rows } = roster;
  const correcting = useOpened<ApiRosterRow>();
  const [search, setSearch] = useState("");
  /* A four-week window round the day: a rota row exists only for a day somebody
     is on, so one day cannot tell "off" from "not on a rota at all". */
  const rota = useRotaContext(addDays(date, -13), addDays(date, 14));
  const holiday = useDayHoliday({ date, onChanged: onHolidayChanged });

  /* The whole company on the same kind of day off. A holiday or a rest day is a
     fact about the calendar, true whether or not anybody was clocking in then,
     so it is asked before whether anything was recorded. */
  const closed =
    rows.length > 0 && rows.every((row) => row.status === "HOLIDAY")
      ? "HOLIDAY"
      : rows.length > 0 && rows.every((row) => row.status === "REST_DAY")
        ? "REST_DAY"
        : null;
  const unrecorded = closed === null && !roster.tracked;
  const inThatDay = rows.filter((row) => row.clockIn || row.offsite);
  const anyAway = rows.some((row) => !row.clockIn && row.offsite);

  /* On a day off only somebody who came in anyway is worth a line: leave nobody
     cancelled, or work somebody is owed for. On a day with no record at all, the
     one thing that is still true is approved leave. */
  const shown = closed
    ? inThatDay
    : unrecorded
      ? rows.filter((row) => row.status === "ON_LEAVE")
      : rows;

  return (
    <div className="flex flex-col gap-8">
      <LedgerHead
        title={dayTitle(date)}
        figure={
          <DayFigure
            {...(closed || unrecorded || rows.length === 0
              ? {}
              : {
                  rest: `of ${String(rows.length)} ${anyAway ? "at work" : "in"}`,
                })}
          >
            {closed
              ? closed === "HOLIDAY"
                ? (holiday.name ?? STATUS_LABEL.HOLIDAY)
                : STATUS_LABEL.REST_DAY
              : unrecorded
                ? "No attendance recorded"
                : rows.length === 0
                  ? "Nobody on the payroll"
                  : inThatDay.length}
          </DayFigure>
        }
        subline={
          <>
            {closed === "HOLIDAY" && holiday.name && (
              <span>{STATUS_LABEL.HOLIDAY}</span>
            )}
            {closed === null && holiday.name && (
              <StatusLine tone="waiting">
                {`${holiday.name}, not gazetted yet`}
              </StatusLine>
            )}
            {closed && inThatDay.length === 0 && <span>Nobody clocked in</span>}
            {unrecorded && (
              <span>
                {firstRecordedDate
                  ? `The first clock-in here was on ${formatDay(firstRecordedDate)}`
                  : "Nobody has ever clocked in here"}
              </span>
            )}
          </>
        }
        action={
          <>
            <FindSomebody
              people={shown.length}
              value={search}
              onChange={setSearch}
            />
            <span className="max-sm:flex-none!">
              <PageMenu
                label={`Actions for ${formatDay(date)}`}
                items={holiday.items}
              />
            </span>
          </>
        }
      />
      {holiday.refused && (
        <p role="alert" className="-mt-4 text-body-sm text-body">
          {holiday.refused}
        </p>
      )}

      {rota.loading && rows.length > 0 ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <DayPeople
          rows={shown}
          date={date}
          now={date === today ? roster.time : null}
          policy={roster.policy}
          rota={rota}
          search={search}
          actionsFor={(row) => [
            {
              label:
                row.clockIn || row.clockOut
                  ? "Correct the day"
                  : "Record the day",
              onSelect: () => correcting.show(row),
              available: canCorrect && !unrecorded,
            },
            {
              label: "Check overtime",
              href: "/people/overtime",
              available:
                row.clockIn !== null &&
                (closed !== null || isOffOnRota(row, date, rota)),
            },
          ]}
        />
      )}

      {holiday.dialogs}
      {/* Nothing to refresh afterwards: `correct` announces, and the day and
          the month both listen. */}
      {canCorrect && correcting.value && (
        <CorrectionDialog
          key={correcting.key}
          open={correcting.open}
          row={correcting.value}
          date={date}
          pastDay={date < today}
          onClose={correcting.hide}
        />
      )}
    </div>
  );
}

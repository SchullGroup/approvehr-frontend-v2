"use client";

import { useState } from "react";
import { DoorOpen } from "lucide-react";
import {
  ButtonLink,
  EmptyState,
  LedgerHead,
  LoadState,
  Tabs,
  type RowActionItem,
} from "@/components/ui";
import { useBulkInvite } from "@/components/portal/bulk-invite";
import { MyClockCard } from "@/components/portal/my-clock-card";
import { LedgerPage, PageBody, PageHeader } from "@/components/portal/shell";
import { todayDate } from "@/lib/today";
import { lateAfterLabel, type ApiRosterRow } from "@/lib/api/attendance";
import { addDays } from "@/lib/api/shifts";
import { useCan, useIsManager } from "@/lib/permissions";
import {
  STATUS_LABEL,
  useAttendanceRoster,
  useAttendanceTimesheet,
  useRotaContext,
  useWorkLocations,
  type RosterState,
} from "@/lib/store/attendance";
import { useFeatures } from "@/lib/store/features";
import { useSession } from "@/lib/store/session";
import { MyRota } from "../shifts";
import { AfterHoursPanel } from "./after-hours-panel";
import {
  AttendanceSettingsDialog,
  useMaySetAttendance,
} from "./attendance-settings";
import { CorrectionDialog } from "./correction-dialog";
import { isOffOnRota } from "./day-groups";
import { DayFigure, DayPeople, FindSomebody, dayTitle } from "./day-people";
import { MyAttendanceHistoryPanel } from "./my-attendance-history";
import { PageMenu } from "./page-menu";
import { TIMESHEET_DAYS, TimesheetView } from "./timesheet";
import { OffsiteDialog } from "./offsite-dialog";
import { OffsitePanel } from "./offsite-panel";
import { useOpened } from "./use-opened";

type View = "today" | "timesheet" | "offsite" | "after-hours" | "mine";

/**
 * The tabs somebody who can see other people's days gets.
 *
 * "After hours" is door scans waiting for a decision about somebody's pay, so it
 * is `EDIT_RECORDS` only: a manager who can see the roster still cannot count a
 * scan. "Your days" is there for anybody with a staff record, because whoever
 * runs the roster is staff too and their own days go wrong the same way.
 */
export function attendanceViews({
  canEditRecords,
  hasOwnRecord,
}: {
  canEditRecords: boolean;
  hasOwnRecord: boolean;
}): { id: View; label: string }[] {
  return [
    { id: "today", label: "Today" },
    { id: "timesheet", label: "Timesheet" },
    ...(canEditRecords
      ? [
          { id: "offsite" as const, label: "Working away" },
          { id: "after-hours" as const, label: "After hours" },
        ]
      : []),
    ...(hasOwnRecord ? [{ id: "mine" as const, label: "Your days" }] : []),
  ];
}

/**
 * Attendance: one address, and what is on it depends on who is looking.
 *
 * - **Everybody** gets their own clock. It is the one thing every employee does
 *   here, so for them it leads the page, with their own days under it.
 * - **A manager** (their own reports) or `EDIT_RECORDS` (the company) gets the
 *   day first: who is not in, who is late, who is away, and everybody else, as
 *   names. The API scopes the roster and the timesheet the same way
 *   (`attendance/router.ts#attendanceScope`); what is decided here is only
 *   which reading a person is shown.
 *
 * ## What this screen must not invent
 *
 * The status of a day (the server resolves holiday, rest day, leave, no
 * clock-in, late or present, in that order), what an absence costs, and
 * overtime, which `/people/overtime` owns.
 *
 * ## And the one thing it adds
 *
 * The attendance endpoints measure everybody against the office week. Payroll
 * measures anybody with rostered days against **their rota**, so each view reads
 * `/shifts/rota` for its own window. A shift worker shown as missing on their
 * day off is the fastest way to lose their trust.
 */
export function AttendanceScreen() {
  const session = useSession();
  /* Two separate hook calls, never short-circuited into one expression: a
     conditional `||` would skip `useCan` on whichever render `useIsManager`
     answers true first, and the two must run every render in the same order. */
  const isManager = useIsManager();
  const canEditRecords = useCan("EDIT_RECORDS");
  const canImport = useCan("IMPORT_DATA");
  const maySet = useMaySetAttendance();
  const invite = useBulkInvite();
  const features = useFeatures();
  const canSeeRoster = isManager || canEditRecords;
  const hasOwnRecord = session.employeeId !== null;

  /* An account with no employee record, and no permission to see everybody's,
     has nothing on this screen at all, and both halves are known before any
     request. The API refuses every read here for this person, so none is made
     and the one explanation below is the whole page. */
  const nothingHere = !hasOwnRecord && !canSeeRoster;

  const roster = useAttendanceRoster(undefined, !nothingHere);
  const sheet = useAttendanceTimesheet(
    TIMESHEET_DAYS,
    !nothingHere && canSeeRoster,
  );

  const [view, setView] = useState<View>("today");
  const correcting = useOpened<ApiRosterRow>();
  const away = useOpened<ApiRosterRow>();
  const settings = useOpened<true>();

  /* Nothing on this screen refreshes itself after a clock or a correction.
     Every mutation that can move it calls `announceClock()`, and both reads here
     subscribe to it. An explicit reload changes each hook's cache key, which
     aborts the request the announcement had just started. */

  const menu: RowActionItem[] = [
    {
      label: "Attendance history",
      href: "/people/attendance/history",
      available: canSeeRoster,
    },
    { label: "Overtime", href: "/people/overtime" },
    "separator",
    {
      label: "Import attendance",
      href: "/people/attendance/import",
      available: canImport,
    },
    {
      label: invite.waiting
        ? `Send invitations (${String(invite.waiting)})`
        : "Send invitations",
      onSelect: invite.open,
      available: invite.offered,
    },
    {
      label: "Attendance settings",
      onSelect: () => settings.show(true),
      available: maySet,
    },
  ];

  return (
    <LedgerPage>
      <PageHeader
        title="Attendance"
        action={
          nothingHere ? undefined : canSeeRoster || canImport || maySet ? (
            <PageMenu label="Attendance actions" items={menu} />
          ) : (
            <ButtonLink href="/people/overtime" variant="outline" size="sm">
              Overtime
            </ButtonLink>
          )
        }
        tabs={
          canSeeRoster ? (
            <Tabs
              look="plain"
              items={attendanceViews({ canEditRecords, hasOwnRecord })}
              value={view}
              onChange={(id) => setView(id as View)}
            />
          ) : undefined
        }
      />

      <PageBody className="flex flex-col gap-8">
        {nothingHere ? (
          <NoRecordHere />
        ) : (
          <>
            {canEditRecords && <SetUpAttendance />}

            {canSeeRoster ? (
              view === "today" ? (
                <LoadState
                  loading={roster.loading}
                  error={roster.error}
                  subject="today's attendance"
                  onRetry={roster.reload}
                  skeleton="list"
                  hasData={roster.date !== ""}
                >
                  <TodayView
                    roster={roster}
                    canCorrect={canEditRecords}
                    onCorrect={correcting.show}
                    onAway={away.show}
                  />
                </LoadState>
              ) : view === "timesheet" ? (
                <LoadState
                  loading={sheet.loading}
                  error={sheet.error}
                  subject="the timesheet"
                  onRetry={sheet.reload}
                  skeleton="table"
                  hasData={sheet.from !== ""}
                >
                  <TimesheetView sheet={sheet} />
                </LoadState>
              ) : view === "offsite" ? (
                <OffsitePanel
                  today={roster.date || todayDate().toISOString().slice(0, 10)}
                />
              ) : view === "after-hours" ? (
                <AfterHoursPanel />
              ) : (
                <>
                  {features.shifts && <MyRota onlyWithShifts />}
                  <MyAttendanceHistoryPanel />
                </>
              )
            ) : (
              <>
                <MyClockCard />
                {features.shifts && <MyRota onlyWithShifts />}
                <MyAttendanceHistoryPanel />
              </>
            )}
          </>
        )}
      </PageBody>

      {invite.dialog}
      {settings.value && (
        <AttendanceSettingsDialog
          open={settings.open}
          onClose={settings.hide}
        />
      )}
      {correcting.value && (
        <CorrectionDialog
          key={correcting.key}
          open={correcting.open}
          row={correcting.value}
          /* A night shift carried past midnight is yesterday's entry, so that
             is the day the correction is about, not the one on screen. */
          date={correcting.value.startedOn ?? roster.date}
          onClose={correcting.hide}
        />
      )}
      {away.value && (
        <OffsiteDialog
          key={away.key}
          open={away.open}
          stay={null}
          person={{ id: away.value.employeeId, name: away.value.employeeName }}
          from={roster.date}
          approvedThrough={null}
          lastPlace={
            roster.rows.find((row) => row.offsite)?.offsite?.place ?? null
          }
          onClose={away.hide}
          onSaved={away.hide}
        />
      )}
    </LedgerPage>
  );
}

/* -------------------------------------------------------------------------- */

/**
 * The whole screen, for an account with no staff record and nobody to look
 * after. Nothing has gone wrong and nothing here is theirs to fix, so it says
 * who can.
 */
function NoRecordHere() {
  return (
    <EmptyState
      plain
      icon={<DoorOpen aria-hidden="true" />}
      title="There is no attendance to show you"
      description="This account is not linked to an employee record. Whoever looks after your people records can link it."
    />
  );
}

/**
 * Today, as the people in it.
 *
 * Mounted only once the roster has a date, so the rota it reads covers the day
 * on screen rather than a guess made while the first request was in flight.
 */
function TodayView({
  roster,
  onCorrect,
  onAway,
  canCorrect,
}: {
  roster: RosterState;
  onCorrect: (row: ApiRosterRow) => void;
  /** They are not missing: they are working where nobody can clock in. */
  onAway: (row: ApiRosterRow) => void;
  /**
   * `EDIT_RECORDS` alone, not the wider gate this view is behind: a manager
   * with reports sees the day and still cannot correct a record, and a form that
   * only finds that out on Save is worse than none.
   */
  canCorrect: boolean;
}) {
  /* A four-week window round the day, not the day itself. A rota row exists only
     for a day somebody is on, so a one-day window cannot tell "off today" from
     "not on a rota at all", and those need opposite treatment. Four weeks covers
     any cycle in use. */
  const rota = useRotaContext(
    addDays(roster.date, -13),
    addDays(roster.date, 14),
  );

  /* Anybody with a clock-in, not the server's PRESENT and LATE: it calls a rest
     day a rest day before it looks at the clock, so somebody who turned up on
     one would be in neither count. */
  const inNow = roster.rows.filter((row) => row.clockIn || row.offsite).length;
  const anyAway = roster.rows.some((row) => !row.clockIn && row.offsite);
  const closed =
    roster.rows.length > 0 &&
    inNow === 0 &&
    roster.rows.every(
      (row) => row.status === "REST_DAY" || row.status === "HOLIDAY",
    )
      ? STATUS_LABEL[roster.rows[0]!.status]
      : null;
  const [search, setSearch] = useState("");
  const anyLate = roster.rows.some((row) => row.status === "LATE");

  return (
    <div className="flex flex-col gap-8">
      <LedgerHead
        title={dayTitle(roster.date)}
        figure={
          closed ? (
            <DayFigure>{closed}</DayFigure>
          ) : roster.rows.length === 0 ? (
            <DayFigure>Nobody here yet</DayFigure>
          ) : (
            <DayFigure
              rest={`of ${String(roster.rows.length)} ${anyAway ? "at work" : "in"}`}
            >
              {inNow}
            </DayFigure>
          )
        }
        subline={
          anyLate && roster.policy ? (
            <span>{`Late ${lateAfterLabel(roster.policy, roster.rows)}`}</span>
          ) : undefined
        }
        action={
          <FindSomebody
            people={roster.rows.length}
            value={search}
            onChange={setSearch}
          />
        }
      />

      <MyClockCard look="line" showFailure={false} />

      <DayPeople
        rows={roster.rows}
        date={roster.date}
        now={roster.time}
        policy={roster.policy}
        rota={rota}
        search={search}
        actionsFor={(row, group) => [
          {
            label: "Edit clock-in",
            onSelect: () => onCorrect(row),
            available: canCorrect,
          },
          {
            label: "Mark as working away",
            onSelect: () => onAway(row),
            available: canCorrect && group === "missing",
          },
          {
            label: "See leave requests",
            href: "/people/leave",
            available: group === "missing",
          },
          {
            label: "Check overtime",
            href: "/people/overtime",
            available:
              row.clockIn !== null && isOffOnRota(row, roster.date, rota),
          },
        ]}
      />
    </div>
  );
}

/**
 * First use: one next step until there is somewhere to clock in. Shown to
 * people who set the company up, and only while the offices list has been read
 * and is empty (never while loading, never on a failed read).
 */
export function SetUpAttendance() {
  const { locations, loading, error } = useWorkLocations();
  if (loading || error !== null || locations.length > 0) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-y border-line py-3.5">
      <p className="text-body-sm text-body">
        Add the office people clock in at.
      </p>
      <ButtonLink href="/settings/locations" variant="accent" size="sm">
        Add office
      </ButtonLink>
    </div>
  );
}

"use client";

import { useMemo, useState } from "react";
import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";
import {
  Button,
  ButtonLink,
  ConfirmDialog,
  EmptyState,
  IconButton,
  LedgerHead,
  LoadState,
  Skeleton,
  Tabs,
  type RowActionItem,
  type TabItem,
} from "@/components/ui";
import { LedgerPage, PageBody, PageHeader } from "@/components/portal/shell";
import { FeatureOffLine } from "@/components/portal/feature-off-line";
import { ApiError } from "@/lib/api/client";
import {
  addDays,
  daysBetween,
  hoursLabel,
  isWeekend,
  shortDay,
  spokenDay,
  timesLabel,
  weekStart,
  type ApiRota,
  type ApiRotaCell,
  type ApiRotaRow,
  type ApiShift,
} from "@/lib/api/shifts";
import { useCan } from "@/lib/permissions";
import { useFeatures } from "@/lib/store/features";
import { useOrgTimezone, useSession } from "@/lib/store/session";
import { todayIn } from "@/lib/time";
import {
  useRota,
  useShiftCatalogue,
  useShiftMutations,
} from "@/lib/store/shifts";
import { TODAY, shortDate } from "@/lib/today";
import { DayFigure } from "../attendance/day-people";
import { PageMenu } from "../attendance/page-menu";
import { useOpened } from "../attendance/use-opened";
import { ChangeShift } from "./change-shift";
import { FillWeek } from "./fill-week";
import { shiftColours } from "./palette";
import { RequestSwapModal } from "./request-swap";
import { RotaGrid } from "./rota-grid";
import { firstOpenDay, lastPaidDay, useRotaEdits } from "./rota-edits";
import { ShiftCatalogue } from "./shift-catalogue";
import { PastCoverRequests, SwapPanel, useOpenCover } from "./swaps";
import { SHIFT_TABS, isShiftTab, type ShiftTab } from "./tabs";

/* Labels only. The ids and their order come from `tabs.ts`, which the server
   page also reads: see the note there about the client boundary. */
const LABELS: Record<ShiftTab, string> = {
  rota: "Rota",
  catalogue: "Shifts and cycles",
};

const TABS: TabItem[] = SHIFT_TABS.map((id) => ({ id, label: LABELS[id] }));

/**
 * The rota.
 *
 * ## The flag
 *
 * This whole screen is behind `useFeatures().shifts`, and the way that is handled
 * is by **not being in the nav**: a company that answered "no" to shifts never
 * sees it. What is here for the deep-linked case is a title and a button that
 * turns it on.
 *
 * ## Reading is ungated; the controls are three grants, not one
 *
 * A rota is pinned to the wall in every factory and clinic that has one, so
 * nobody needs a permission to look at it.
 *
 * - `MANAGE_ROTA`: putting somebody on a day, taking them off, moving them to
 *   another shift, asking a colleague to cover somebody else's shift. Everything
 *   on the grid.
 * - `MANAGE_SHIFTS`: defining a shift or a cycle, which is company setup:
 *   changing a shift's hours moves every rota already built on it.
 * - `APPROVE_SHIFT_SWAP`: on the cover requests, in `swaps.tsx`.
 *
 * Controls the reader cannot use are absent rather than disabled. The one
 * exception, and it is deliberate: **asking a colleague to cover your own shift
 * needs nothing**, and agreeing to cover somebody else's cannot be done for them.
 *
 * ## The week is the page
 *
 * It opens on this week, the arrows move it, and pressing a square fills it.
 * Everything about how it is shown is in the page's menu.
 */
export function ShiftsScreen({ initialTab }: { initialTab: ShiftTab }) {
  const features = useFeatures();
  const { employeeId, isConnected } = useSession();
  const timeZone = useOrgTimezone();
  const canEdit = useCan("MANAGE_ROTA");
  const canManageShifts = useCan("MANAGE_SHIFTS");
  const canSwitchModules = useCan("MANAGE_SETTINGS");

  /* Connected, the data is real and so is the date. In demo mode the seed is a
     fixed snapshot and `TODAY` is its "now". */
  const today = isConnected ? todayIn(timeZone) : TODAY;

  const [tab, setTab] = useState<ShiftTab>(initialTab);
  const [weekOf, setWeekOf] = useState(() => weekStart(today));
  const [weeks, setWeeks] = useState<1 | 2>(1);
  const [everybody, setEverybody] = useState(false);

  const from = weekOf;
  const to = addDays(weekOf, weeks * 7 - 1);

  const catalogue = useShiftCatalogue();
  const grid = useRota({ from, to, includeUnrostered: everybody });
  const rota = useKept(grid.rota, `${from}|${to}|${String(everybody)}`);
  const shifts = catalogue.shifts;
  const cover = useOpenCover();

  const filling = useOpened<{ id: string; name: string } | "choose">();
  const changing = useOpened<{ id: string; name: string }>();
  const [past, setPast] = useState(false);

  /* The grid and every preview read one map, so a colour cannot mean two things
     on one screen. The rota also carries shifts that have been archived, without
     saying so: those are coloured after the ones in use. */
  const colours = useMemo(() => {
    const inUse = new Set(shifts.map((shift) => shift.id));
    return shiftColours([
      ...shifts,
      ...(rota?.shifts ?? [])
        .filter((shift) => !inUse.has(shift.id))
        .map((shift) => ({ ...shift, archived: true })),
    ]);
  }, [rota, shifts]);

  const reload = () => {
    grid.reload();
    catalogue.reload();
    /* A day taken off, or moved to another shift, withdraws its request. */
    cover.reload();
  };

  /** What was written is what the grid shows next. */
  const showWritten = (day: string | null) => {
    if (day && (day < from || day > to)) setWeekOf(weekStart(day));
    if (day) changeTab("rota");
    reload();
  };

  /**
   * The tab is in the query string, so a link to the catalogue opens on it.
   *
   * `replaceState` rather than a router push: switching tab is not a navigation,
   * should not add a back-button step, and must not re-run a server render that
   * would throw away the week you had paged to.
   */
  const changeTab = (next: string) => {
    if (!isShiftTab(next)) return;
    setTab(next);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", next);
    window.history.replaceState(null, "", url);
  };

  if (features.loading) {
    return (
      <LedgerPage>
        <PageHeader title="Shifts" />
        <PageBody>
          <Skeleton className="h-96 w-full" />
        </PageBody>
      </LedgerPage>
    );
  }

  if (!features.shifts) {
    return (
      <LedgerPage>
        <PageHeader title="Shifts" />
        <PageBody>
          <EmptyState
            plain
            title="Shifts are switched off"
            description="Rotas, night duty and weekend cover instead of one working pattern."
            action={
              canSwitchModules ? (
                <ButtonLink variant="accent" href="/settings/features">
                  Turn shifts on
                </ButtonLink>
              ) : undefined
            }
          />
        </PageBody>
      </LedgerPage>
    );
  }

  const noShiftsYet =
    !catalogue.loading &&
    !catalogue.error &&
    !shifts.some((shift) => shift.active && !shift.archived);
  const nobodyOn = rota !== null && rota.totals.rosteredDays === 0;
  const mayStart = noShiftsYet ? canManageShifts : canEdit;
  const start = () => filling.show("choose");
  /* A week that has gone is not where a new rota starts. */
  const paidTo = lastPaidDay(rota);
  const startFrom = firstOpenDay(
    from > today || to < today ? from : today,
    paidTo,
    today,
  );

  const startButton = mayStart ? (
    <Button variant="accent" onClick={start}>
      {noShiftsYet ? "Set up your shifts" : "Put people on the rota"}
    </Button>
  ) : undefined;

  const menu: RowActionItem[] = [
    {
      label: weeks === 1 ? "Show two weeks" : "Show one week",
      onSelect: () => setWeeks(weeks === 1 ? 2 : 1),
    },
    {
      label: everybody ? "Only people on the rota" : "Show everybody",
      onSelect: () => setEverybody(!everybody),
    },
    { label: "All cover requests", onSelect: () => setPast(true) },
  ];

  return (
    <LedgerPage>
      <PageHeader
        title="Shifts"
        action={
          tab === "rota" && !noShiftsYet ? (
            <>
              <PageMenu label="Rota actions" items={menu} />
              {!nobodyOn && startButton}
            </>
          ) : undefined
        }
        tabs={
          noShiftsYet ? undefined : (
            <Tabs look="plain" items={TABS} value={tab} onChange={changeTab} />
          )
        }
      />

      <PageBody className="flex flex-col gap-8">
        <FeatureOffLine feature="shifts" />

        {noShiftsYet ? (
          <EmptyState
            plain
            title="No shifts yet"
            {...(startButton ? { action: startButton } : {})}
          />
        ) : tab === "catalogue" ? (
          <LoadState
            loading={catalogue.loading}
            error={catalogue.error}
            subject="the shifts"
            onRetry={catalogue.reload}
            skeleton="table"
            hasData={shifts.length > 0}
          >
            <ShiftCatalogue
              shifts={shifts}
              patterns={catalogue.patterns}
              editable={canManageShifts}
              onChanged={reload}
            />
          </LoadState>
        ) : (
          <>
            <SwapPanel requests={cover} onChanged={reload} />

            <LedgerHead
              title={weekTitle(from, today)}
              figure={<DayFigure>{rangeLabel(from, to)}</DayFigure>}
              subline={
                rota && !nobodyOn ? <WeekFacts rota={rota} /> : undefined
              }
              action={
                <div className="flex items-center gap-2 max-sm:flex-none!">
                  <IconButton
                    label="Previous week"
                    onClick={() => setWeekOf(addDays(weekOf, -7))}
                  >
                    <ChevronLeft aria-hidden="true" className="size-4" />
                  </IconButton>
                  <IconButton
                    label="Next week"
                    onClick={() => setWeekOf(addDays(weekOf, 7))}
                  >
                    <ChevronRight aria-hidden="true" className="size-4" />
                  </IconButton>
                  {weekOf !== weekStart(today) && (
                    <Button
                      variant="outline"
                      onClick={() => setWeekOf(weekStart(today))}
                    >
                      This week
                    </Button>
                  )}
                </div>
              }
            />

            <LoadState
              loading={grid.loading}
              error={grid.error}
              subject="the rota"
              onRetry={grid.reload}
              hasData={rota !== null}
              skeleton="table"
            >
              {rota === null ? null : rota.rows.length === 0 ? (
                <EmptyState
                  plain
                  title={
                    weeks === 1
                      ? "Nobody is on the rota this week"
                      : "Nobody is on the rota these two weeks"
                  }
                  {...(startButton ? { action: startButton } : {})}
                />
              ) : (
                <Week
                  rota={rota}
                  colours={colours}
                  today={today}
                  shifts={shifts}
                  canEdit={canEdit}
                  mine={employeeId}
                  onChanged={reload}
                  onFill={(row) =>
                    filling.show({ id: row.employeeId, name: row.name })
                  }
                  onChangeShift={(row) =>
                    changing.show({ id: row.employeeId, name: row.name })
                  }
                />
              )}
            </LoadState>
          </>
        )}
      </PageBody>

      {filling.value && (
        <FillWeek
          key={`fill-${String(filling.key)}`}
          open={filling.open}
          onClose={filling.hide}
          patterns={catalogue.patterns}
          shifts={shifts}
          defaultFrom={startFrom}
          paidTo={paidTo}
          person={filling.value === "choose" ? null : filling.value}
          canCreateShifts={canManageShifts}
          canFill={canEdit}
          onDone={showWritten}
        />
      )}
      {changing.value && (
        <ChangeShift
          key={`change-${String(changing.key)}`}
          open={changing.open}
          person={changing.value}
          shifts={shifts}
          patterns={catalogue.patterns}
          defaultFrom={startFrom}
          onClose={changing.hide}
          onDone={showWritten}
        />
      )}
      {past && (
        <PastCoverRequests
          open
          onClose={() => setPast(false)}
          onChanged={reload}
        />
      )}
    </LedgerPage>
  );
}

/* --------------------------------------------------------------- the week */

/**
 * The last answer for this week, kept while the next is on its way.
 *
 * Every square filled asks for the week again, and a grid that turned into a
 * skeleton between two presses could not be filled in at all.
 */
function useKept(rota: ApiRota | null, week: string): ApiRota | null {
  const [kept, setKept] = useState<{ week: string; rota: ApiRota } | null>(
    null,
  );
  if (rota && kept?.rota !== rota) setKept({ week, rota });
  return rota ?? (kept?.week === week ? kept.rota : null);
}

function weekTitle(from: string, today: string): string {
  const away = daysBetween(weekStart(today), from) / 7;
  if (away === 0) return "This week";
  if (away === 1) return "Next week";
  if (away === -1) return "Last week";
  return away > 0 ? `In ${String(away)} weeks` : `${String(-away)} weeks ago`;
}

/** "21 to 27 Dec", "28 Dec to 3 Jan". */
function rangeLabel(from: string, to: string): string {
  return from.slice(0, 7) === to.slice(0, 7)
    ? `${String(Number(from.slice(8)))} to ${shortDate(to)}`
    : `${shortDate(from)} to ${shortDate(to)}`;
}

/** How many are on it, and any working day that has nobody. */
function WeekFacts({ rota }: { rota: ApiRota }) {
  const empty = rota.coverage
    .filter((day) => day.shifts.length === 0 && !isWeekend(day.date))
    .map((day) => day.date);
  /* `totals.people` counts the rows, and the rows can be everybody. */
  const on = rota.rows.filter((row) => row.rosteredDays > 0).length;
  return (
    <>
      <span>
        {`${String(on)} ${on === 1 ? "person" : "people"} on the rota`}
      </span>
      {empty.length > 0 && (
        <span>
          {empty.length > 3
            ? `Nobody on ${String(empty.length)} weekdays`
            : `Nobody on ${empty.map(shortDay).join(", ")}`}
        </span>
      )}
    </>
  );
}

/** The grid, and what a square and a row can do. */
function Week({
  rota,
  colours,
  today,
  shifts,
  canEdit,
  mine,
  onChanged,
  onFill,
  onChangeShift,
}: {
  rota: ApiRota;
  colours: ReturnType<typeof shiftColours>;
  today: string;
  shifts: readonly ApiShift[];
  canEdit: boolean;
  /** The reader's own employee id. */
  mine: string | null;
  onChanged: () => void;
  onFill: (row: ApiRotaRow) => void;
  onChangeShift: (row: ApiRotaRow) => void;
}) {
  const { setDay } = useRotaEdits();
  const { removeAssignment } = useShiftMutations();
  const [busy, setBusy] = useState<string | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const covering = useOpened<{ row: ApiRotaRow; cell: ApiRotaCell }>();
  const removing = useOpened<{ row: ApiRotaRow; cell: ApiRotaCell }>();
  const [taking, setTaking] = useState(false);
  const [notTaken, setNotTaken] = useState<string | null>(null);

  const usable = shifts.filter((shift) => shift.active && !shift.archived);

  /* Your own week first: it is what an employee opened the page for. */
  const ordered = useMemo(
    () => ({
      ...rota,
      rows: [...rota.rows].sort(
        (a, b) => Number(b.employeeId === mine) - Number(a.employeeId === mine),
      ),
    }),
    [rota, mine],
  );

  const choose = async (
    row: ApiRotaRow,
    date: string,
    cell: ApiRotaCell | null,
    shiftId: string,
  ) => {
    if (cell?.shiftId === shiftId) return;
    setBusy(`${row.employeeId}|${date}`);
    setRefused(null);
    try {
      await setDay(row.employeeId, date, cell, shiftId);
    } catch (caught) {
      setRefused(
        caught instanceof Error
          ? caught.message
          : "That did not go through. Try again.",
      );
    } finally {
      setBusy(null);
      onChanged();
    }
  };

  const take = async () => {
    if (!removing.value) return;
    setTaking(true);
    setNotTaken(null);
    try {
      await removeAssignment(removing.value.cell.assignmentId);
      removing.hide();
      onChanged();
    } catch (caught) {
      setNotTaken(
        caught instanceof ApiError
          ? caught.message
          : "Something went wrong. Try again.",
      );
    } finally {
      setTaking(false);
    }
  };

  return (
    <div>
      {refused && (
        <p role="alert" className="mb-3 text-body-sm text-ink">
          {refused}
        </p>
      )}
      <RotaGrid
        rota={ordered}
        colours={colours}
        today={today}
        busy={busy}
        /* Nothing to offer on an empty day to somebody who cannot fill it. */
        canOpen={(_, cell) => cell !== null || (canEdit && usable.length > 0)}
        menuFor={(row) => [
          {
            label: "Change shift",
            available: canEdit && row.rosteredDays > 0,
            onSelect: () => onChangeShift(row),
          },
          {
            label: "Fill in their week",
            available: canEdit,
            onSelect: () => onFill(row),
          },
        ]}
        panel={({ row, date, cell, close }) => (
          <DayContent
            row={row}
            date={date}
            cell={cell}
            shifts={usable}
            paid={
              cell
                ? shifts.find((shift) => shift.id === cell.shiftId)?.paidMinutes
                : undefined
            }
            canEdit={canEdit}
            locked={rota.lockedDays?.includes(date) ?? false}
            /* The API refuses a shift that has already happened. */
            canAskCover={
              cell !== null &&
              date >= today &&
              (canEdit || row.employeeId === mine)
            }
            onChoose={(shiftId) => {
              close(true);
              void choose(row, date, cell, shiftId);
            }}
            onAskCover={() => {
              close();
              if (cell) covering.show({ row, cell });
            }}
            onRemove={() => {
              close();
              if (cell) removing.show({ row, cell });
            }}
          />
        )}
      />

      {covering.value && (
        <RequestSwapModal
          key={covering.key}
          open={covering.open}
          onClose={covering.hide}
          shift={covering.value.cell}
          employeeId={covering.value.row.employeeId}
          employeeName={covering.value.row.name}
          onDone={onChanged}
        />
      )}
      <ConfirmDialog
        open={removing.open}
        onClose={() => {
          removing.hide();
          setNotTaken(null);
        }}
        onConfirm={() => void take()}
        title={
          removing.value
            ? `Take ${removing.value.row.name} off ${shortDay(removing.value.cell.date)}?`
            : "Take them off?"
        }
        confirmLabel="Take off"
        loading={taking}
        {...(notTaken ? { notice: notTaken } : {})}
        body="Any cover request on that day is withdrawn. Payroll counts days on the rota, so this changes what the month divides by."
      />
    </div>
  );
}

/** What is on one square, and what it could be instead. */
function DayContent({
  row,
  date,
  cell,
  shifts,
  paid,
  canEdit: mayEdit,
  locked,
  canAskCover,
  onChoose,
  onAskCover,
  onRemove,
}: {
  row: ApiRotaRow;
  date: string;
  cell: ApiRotaCell | null;
  shifts: readonly ApiShift[];
  paid: number | undefined;
  canEdit: boolean;
  /** Approved pay already counted this day. */
  locked: boolean;
  canAskCover: boolean;
  onChoose: (shiftId: string) => void;
  onAskCover: () => void;
  onRemove: () => void;
}) {
  const canEdit = mayEdit && !locked;
  const item =
    "flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-left text-body-sm text-body hover:bg-canvas hover:text-ink focus-visible:bg-canvas focus-visible:text-ink focus-visible:outline-none sm:min-h-9 sm:py-1.5";
  return (
    <>
      <div className="px-3 pt-2 pb-1.5">
        <p className="text-meta text-muted">
          {`${row.name}, ${spokenDay(date)}`}
        </p>
        {cell && (
          <>
            <p className="mt-0.5 text-body-sm font-medium text-ink">
              {cell.shiftName}
            </p>
            <p className="tabular text-meta text-muted">
              {`${timesLabel(cell)}${paid === undefined ? "" : `, ${hoursLabel(paid)} paid`}`}
            </p>
            {cell.note && (
              <p className="mt-0.5 text-meta text-body">{cell.note}</p>
            )}
          </>
        )}
      </div>
      {mayEdit && locked && (
        <p className="px-3 pb-2 text-meta text-muted">
          Already paid, so it stays as it is.
        </p>
      )}
      {canEdit &&
        shifts.map((shift) => {
          const on = shift.id === cell?.shiftId;
          return (
            <button
              key={shift.id}
              type="button"
              aria-pressed={on}
              onClick={() => onChoose(shift.id)}
              className={item}
            >
              <span className="min-w-0 flex-1 truncate">{shift.name}</span>
              {on ? (
                <Check
                  aria-hidden="true"
                  className="size-4 shrink-0 text-accent-text"
                />
              ) : (
                <span className="tabular shrink-0 text-meta text-muted">
                  {`${shift.startTime} to ${shift.endTime}`}
                </span>
              )}
            </button>
          );
        })}
      {cell && (canAskCover || canEdit) && (
        <div className={cn(canEdit && "mt-1 border-t border-line pt-1")}>
          {canAskCover && (
            <button type="button" onClick={onAskCover} className={item}>
              Ask somebody to cover
            </button>
          )}
          {canEdit && (
            <button type="button" onClick={onRemove} className={item}>
              Take off the rota
            </button>
          )}
        </div>
      )}
    </>
  );
}

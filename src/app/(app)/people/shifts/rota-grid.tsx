"use client";

import {
  useCallback,
  useId,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { Plus } from "lucide-react";
import { cn } from "@/lib/cn";
import { Avatar, type RowActionItem } from "@/components/ui";
import {
  dayAbbrev,
  dayOfMonth,
  isWeekend,
  spokenDay,
  timesLabel,
  type ApiRota,
  type ApiRotaCell,
  type ApiRotaRow,
} from "@/lib/api/shifts";
import { RowMenu } from "../attendance/page-menu";
import { DayPanel } from "./day-panel";
import { colourFor, type ShiftColour } from "./palette";

/**
 * The rota: people down the side, days across, a shift in each square.
 *
 * ## Filling it in
 *
 * Pressing a square opens a small panel on it. Choosing a shift there closes the
 * panel and moves to the next day, so a week is seven presses with the same
 * hand, not seven pop-ups.
 *
 * ## Keyboard
 *
 * A real `role="grid"` with a roving tabindex: giving every cell `tabIndex={0}`
 * would put a 200-person fortnight behind 2,800 tab stops. One cell is in the tab
 * order at a time; arrows move between them.
 *
 * | Key | Does |
 * |---|---|
 * | Arrows | Move one cell |
 * | Home / End | First or last day of the row |
 * | Ctrl+Home / Ctrl+End | First or last cell of the grid |
 * | Enter or Space | Open that day |
 *
 * The focused position is **clamped during render** rather than reset in an
 * effect: changing week changes the number of columns, and a stored position read
 * through `Math.min` cannot go stale.
 *
 * ## On a phone
 *
 * The same grid with the name on a line of its own above the seven days, so a
 * week fits the screen without dragging it sideways.
 *
 * ## Every cell says who, when and what
 *
 * "Grace Adeyemi, Monday 24 August, Nights, 22:00 to 06:00, next day", not
 * "Nights": a cell read out of the grid has to name its own row and column.
 */

/** What the panel on one square is given. */
export type OpenDay = {
  row: ApiRotaRow;
  date: string;
  cell: ApiRotaCell | null;
  /** Closes the panel. `next` moves on to the day after. */
  close: (next?: boolean) => void;
};

const COLUMNS =
  "grid grid-cols-7 gap-1 sm:grid-cols-[minmax(9.5rem,15rem)_repeat(var(--days),minmax(0,1fr))_2.5rem]";

export function RotaGrid({
  rota,
  colours,
  today,
  busy,
  canOpen,
  panel,
  menuFor,
}: {
  rota: ApiRota;
  colours: Map<string, ShiftColour>;
  /** `YYYY-MM-DD`, marked in the headings. */
  today: string;
  /** The square being saved, as `employeeId|date`. */
  busy: string | null;
  /** Whether pressing a square has anything to show. */
  canOpen: (row: ApiRotaRow, cell: ApiRotaCell | null) => boolean;
  panel: (day: OpenDay) => ReactNode;
  menuFor: (row: ApiRotaRow) => readonly RowActionItem[];
}) {
  const { days, rows } = rota;
  const wide = days.length > 7;
  const [at, setAt] = useState({ row: 0, col: 0 });
  const [open, setOpen] = useState<{
    row: number;
    col: number;
    anchor: HTMLElement;
  } | null>(null);
  const gridId = useId();
  const cellId = (row: number, col: number) =>
    `${gridId}-${String(row)}-${String(col)}`;

  const focus = {
    row: Math.min(at.row, Math.max(0, rows.length - 1)),
    col: Math.min(at.col, Math.max(0, days.length - 1)),
  };

  const move = (row: number, col: number) => {
    const next = {
      row: Math.max(0, Math.min(row, rows.length - 1)),
      col: Math.max(0, Math.min(col, days.length - 1)),
    };
    setAt(next);
    document.getElementById(cellId(next.row, next.col))?.focus();
  };

  const openAt = (row: number, col: number) => {
    const person = rows[row];
    const anchor = document.getElementById(cellId(row, col));
    if (!person || !anchor || !canOpen(person, person.days[col] ?? null))
      return;
    setOpen({ row, col, anchor });
  };

  const onKeyDown = (event: React.KeyboardEvent, row: number, col: number) => {
    const edge = event.ctrlKey || event.metaKey;
    const keys: Record<string, () => void> = {
      ArrowRight: () => move(row, col + 1),
      ArrowLeft: () => move(row, col - 1),
      ArrowDown: () => move(row + 1, col),
      ArrowUp: () => move(row - 1, col),
      Home: () => (edge ? move(0, 0) : move(row, 0)),
      End: () =>
        edge
          ? move(rows.length - 1, days.length - 1)
          : move(row, days.length - 1),
      Enter: () => openAt(row, col),
      " ": () => openAt(row, col),
    };
    const handler = keys[event.key];
    if (!handler) return;
    event.preventDefault();
    handler();
  };

  const closePanel = useCallback(
    (returnFocus: boolean) => {
      if (returnFocus) open?.anchor.focus({ preventScroll: true });
      setOpen(null);
    },
    [open],
  );

  /** "2 on Nights, 4 on Early": the question a rota exists to answer. */
  const coverageOf = (date: string) =>
    rota.coverage.find((entry) => entry.date === date)?.shifts ?? [];
  const nameOfShift = (shiftId: string) =>
    rota.shifts.find((shift) => shift.id === shiftId)?.name ?? "a shift";
  const inUse = rota.shifts.filter((shift) =>
    rota.coverage.some((day) =>
      day.shifts.some((entry) => entry.shiftId === shift.id),
    ),
  );

  const openRow = open ? rows[open.row] : undefined;
  const openDate = open ? days[open.col] : undefined;

  return (
    <div style={{ "--days": days.length } as CSSProperties} className="min-w-0">
      <div
        role="grid"
        aria-label={`Rota, ${spokenDay(rota.from)} to ${spokenDay(rota.to)}`}
        aria-rowcount={rows.length + 1}
        aria-colcount={days.length + 1}
      >
        <div
          role="row"
          className={cn(
            COLUMNS,
            "sticky top-14 z-10 border-b border-line bg-surface py-2",
          )}
        >
          <div role="columnheader" className="max-sm:sr-only">
            <span className="sr-only">Person</span>
          </div>
          {days.map((date) => {
            const cover = coverageOf(date);
            return (
              <div
                key={date}
                role="columnheader"
                aria-label={
                  cover.length > 0
                    ? `${spokenDay(date)}. ${cover
                        .map(
                          (entry) =>
                            `${String(entry.people)} on ${nameOfShift(entry.shiftId)}`,
                        )
                        .join(", ")}`
                    : `${spokenDay(date)}. Nobody on.`
                }
                className="text-center"
              >
                <span className="block text-meta text-muted">
                  {dayAbbrev(date)}
                </span>
                <span
                  className={cn(
                    "tabular block text-body-sm font-medium",
                    date === today
                      ? "text-accent-text"
                      : isWeekend(date)
                        ? "text-muted"
                        : "text-ink",
                  )}
                >
                  {dayOfMonth(date)}
                </span>
              </div>
            );
          })}
        </div>

        {rows.map((row, r) => {
          const menu = menuFor(row);
          return (
            <div
              key={row.employeeId}
              role="row"
              className={cn(
                COLUMNS,
                "items-center border-b border-line py-2 max-sm:pb-3",
              )}
            >
              <div
                role="rowheader"
                className="flex min-w-0 items-center gap-3 max-sm:col-span-7"
              >
                <Avatar
                  name={row.name}
                  employeeId={row.employeeId}
                  size="sm"
                  tone="accent"
                  {...(wide ? { className: "max-lg:hidden" } : {})}
                />
                <span className="min-w-0 flex-1 truncate text-body-sm font-medium text-ink">
                  {row.name}
                </span>
                <span className="sm:hidden">
                  <RowMenu label={`Actions for ${row.name}`} items={menu} />
                </span>
              </div>

              {days.map((date, c) => {
                const cell = row.days[c] ?? null;
                const pressable = canOpen(row, cell);
                const saving = busy === `${row.employeeId}|${date}`;
                return (
                  <div
                    key={date}
                    role="gridcell"
                    id={cellId(r, c)}
                    tabIndex={focus.row === r && focus.col === c ? 0 : -1}
                    aria-label={
                      cell
                        ? `${row.name}, ${spokenDay(date)}, ${cell.shiftName}, ${timesLabel(cell)}`
                        : `${row.name}, ${spokenDay(date)}: no shift`
                    }
                    aria-busy={saving || undefined}
                    onKeyDown={(event) => onKeyDown(event, r, c)}
                    onFocus={() => setAt({ row: r, col: c })}
                    onClick={() => openAt(r, c)}
                    className={cn(
                      "group flex h-10 min-w-0 items-center justify-center rounded-md border px-1 text-meta font-medium transition-colors",
                      "focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent",
                      pressable ? "cursor-pointer" : "cursor-default",
                      cell
                        ? colourFor(colours, cell.shiftId).block
                        : pressable
                          ? "border-transparent bg-canvas text-muted hover:border-line-strong"
                          : "border-transparent",
                      open?.row === r &&
                        open.col === c &&
                        "ring-2 ring-accent ring-offset-1 ring-offset-surface",
                      saving && "animate-pulse",
                    )}
                  >
                    {cell ? (
                      <>
                        <span className={cn("truncate", !wide && "sm:hidden")}>
                          {cell.shortName}
                        </span>
                        {!wide && (
                          <span className="hidden truncate sm:inline">
                            {cell.shiftName}
                          </span>
                        )}
                      </>
                    ) : (
                      pressable && (
                        <Plus
                          aria-hidden="true"
                          className="size-3.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
                        />
                      )
                    )}
                  </div>
                );
              })}

              <div className="flex justify-end max-sm:hidden">
                <RowMenu label={`Actions for ${row.name}`} items={menu} />
              </div>
            </div>
          );
        })}
      </div>

      {/* How many are on each shift, which is also what names the colours. The
          headings above say the same to a screen reader. */}
      {inUse.length > 0 && (
        <div aria-hidden="true" className="pt-3">
          {inUse.map((shift) => (
            <div key={shift.id} className={cn(COLUMNS, "items-center py-1")}>
              <div className="flex min-w-0 items-center gap-2 max-sm:col-span-7 max-sm:pt-1">
                <span
                  className={cn(
                    "size-3 shrink-0 rounded-sm",
                    colourFor(colours, shift.id).swatch,
                  )}
                />
                <span className="truncate text-meta text-muted">
                  <span className="text-ink">
                    {wide ? `${shift.shortName} ${shift.name}` : shift.name}
                  </span>{" "}
                  <span className="tabular">
                    {`${shift.startTime} to ${shift.endTime}`}
                  </span>
                </span>
              </div>
              {days.map((date) => {
                const people =
                  coverageOf(date).find((entry) => entry.shiftId === shift.id)
                    ?.people ?? 0;
                return (
                  <span
                    key={date}
                    className={cn(
                      "tabular text-center text-body-sm",
                      people === 0 ? "text-faint" : "text-body",
                    )}
                  >
                    {people}
                  </span>
                );
              })}
            </div>
          ))}
        </div>
      )}

      {open && openRow && openDate && (
        <DayPanel
          key={`${openRow.employeeId}|${openDate}`}
          anchor={open.anchor}
          label={`${openRow.name}, ${spokenDay(openDate)}`}
          onClose={closePanel}
        >
          {panel({
            row: openRow,
            date: openDate,
            cell: openRow.days[open.col] ?? null,
            close: (next = false) => {
              setOpen(null);
              move(open.row, next ? open.col + 1 : open.col);
            },
          })}
        </DayPanel>
      )}
    </div>
  );
}

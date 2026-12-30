"use client";

import { useCallback } from "react";
import { ApiError } from "@/lib/api/client";
import {
  addDays,
  daysBetween,
  eachDay,
  shortDay,
  weekStart,
  type ApiRota,
  type ApiRotaCell,
} from "@/lib/api/shifts";
import { useShiftMutations } from "@/lib/store/shifts";

/**
 * Turning "this is their week" and "nights from Monday" into the writes the API
 * takes.
 *
 * The API writes one shift over an unbroken run of days, or one day, and refuses
 * a day that is already taken. So a week is cut into runs, and moving somebody
 * from one shift to another takes the old days off first and puts them back if
 * the new ones are refused.
 */

/** Monday first. `null` is a day off. */
export type Week = readonly (string | null)[];

export type Placed = { date: string; shiftId: string };

export type Run = { shiftId: string; from: string; to: string };

/** Consecutive days on one shift, as one run. `days` is in date order. */
export function runsOf(days: readonly Placed[]): Run[] {
  const runs: Run[] = [];
  for (const day of days) {
    const last = runs.at(-1);
    if (last?.shiftId === day.shiftId && addDays(last.to, 1) === day.date) {
      last.to = day.date;
    } else {
      runs.push({ shiftId: day.shiftId, from: day.date, to: day.date });
    }
  }
  return runs;
}

/** The days a week puts somebody on, from one date to another. */
export function daysOfWeek(week: Week, from: string, to: string): Placed[] {
  return eachDay(from, to).flatMap((date) => {
    const shiftId = week[daysBetween(weekStart(date), date)] ?? null;
    return shiftId ? [{ date, shiftId }] : [];
  });
}

export type Block = Run & { employeeIds: string[] };

/**
 * The same week for several people, leaving alone any day already filled.
 *
 * People with the same gaps are written together. In date order, so if a later
 * block is refused what was written is the earlier part of the rota and not a
 * scatter of it.
 */
export function planWeek({
  employeeIds,
  week,
  from,
  to,
  taken,
}: {
  employeeIds: readonly string[];
  week: Week;
  from: string;
  to: string;
  /** The dates each person already has a shift on. */
  taken: ReadonlyMap<string, ReadonlySet<string>>;
}): { blocks: Block[]; kept: { employeeId: string; days: number }[] } {
  const wanted = daysOfWeek(week, from, to);
  const kept: { employeeId: string; days: number }[] = [];
  const groups = new Map<string, { ids: string[]; days: Placed[] }>();

  for (const employeeId of employeeIds) {
    const has = taken.get(employeeId);
    const days = has ? wanted.filter((day) => !has.has(day.date)) : wanted;
    if (days.length < wanted.length) {
      kept.push({ employeeId, days: wanted.length - days.length });
    }
    if (days.length === 0) continue;
    const key = days.map((day) => day.date).join();
    const group = groups.get(key);
    if (group) group.ids.push(employeeId);
    else groups.set(key, { ids: [employeeId], days });
  }

  const blocks = [...groups.values()]
    .flatMap(({ ids, days }) =>
      runsOf(days).map((run) => ({ ...run, employeeIds: ids })),
    )
    .sort((a, b) => a.from.localeCompare(b.from));
  return { blocks, kept };
}

/** The days a move changes: everything they are on that is not already that shift. */
export function daysToMove(
  cells: readonly (ApiRotaCell | null)[],
  shiftId: string,
): ApiRotaCell[] {
  return cells.filter(
    (cell): cell is ApiRotaCell => cell !== null && cell.shiftId !== shiftId,
  );
}

/** The last day shown that approved pay already counted, so it stays as it is. */
export const lastPaidDay = (rota: ApiRota | null): string | null =>
  rota?.lockedDays?.at(-1) ?? null;

/** Where a new rota starts: never on a day that is already paid. */
export function firstOpenDay(
  wanted: string,
  paidTo: string | null,
  today: string,
): string {
  if (paidTo === null || wanted > paidTo) return wanted;
  const next = addDays(paidTo, 1);
  return next > today ? next : today;
}

/** Said before anything is filled in, not after it is refused. */
export const paidLine = (paidTo: string): string =>
  `Payroll is approved up to ${shortDay(paidTo)}, so those days stay as they are.`;

const sentence = (caught: unknown): string =>
  caught instanceof ApiError
    ? caught.message
    : "That did not go through. Try again.";

export function useRotaEdits() {
  const { assign, bulkAssign, removeAssignment } = useShiftMutations();

  /**
   * Takes some of a person's days off, then does the new writing.
   *
   * Two calls where the API has no single one, so a refusal halfway has to leave
   * the rota as it was found: whatever came off goes back on. The person is told
   * once, by the new writing, and not that they lost a day they are about to get back.
   */
  const replace = useCallback(
    async (
      employeeId: string,
      cells: readonly ApiRotaCell[],
      write: () => Promise<unknown>,
    ) => {
      const gone: ApiRotaCell[] = [];
      try {
        const taken = await Promise.allSettled(
          cells.map(async (cell) => {
            await removeAssignment(cell.assignmentId, true);
            gone.push(cell);
          }),
        );
        const refused = taken.find((result) => result.status === "rejected");
        if (refused) throw refused.reason;
        await write();
      } catch (caught) {
        const back = await Promise.allSettled(
          gone.map((cell) =>
            assign({
              employeeId,
              shiftId: cell.shiftId,
              onDate: cell.date,
              quiet: true,
              ...(cell.note ? { note: cell.note } : {}),
            }),
          ),
        );
        const lost = back.filter((result) => result.status === "rejected");
        throw new Error(
          lost.length === 0
            ? sentence(caught)
            : `${sentence(caught)} ${String(lost.length)} ${lost.length === 1 ? "day" : "days"} came off the rota and could not be put back.`,
          { cause: caught },
        );
      }
    },
    [assign, removeAssignment],
  );

  /** One square: put on, or moved to another shift. */
  const setDay = useCallback(
    async (
      employeeId: string,
      date: string,
      cell: ApiRotaCell | null,
      shiftId: string,
    ) => {
      const put = () => assign({ employeeId, shiftId, onDate: date });
      if (cell) await replace(employeeId, [cell], put);
      else await put();
    },
    [assign, replace],
  );

  /** The same days on another shift, an unbroken run at a time. */
  const moveTo = useCallback(
    async (
      employeeId: string,
      cells: readonly ApiRotaCell[],
      shiftId: string,
    ) => {
      const runs = runsOf(cells.map((cell) => ({ date: cell.date, shiftId })));
      for (const [done, run] of runs.entries()) {
        try {
          await replace(
            employeeId,
            cells.filter(
              (cell) => cell.date >= run.from && cell.date <= run.to,
            ),
            () => bulkAssign({ employeeIds: [employeeId], ...run }),
          );
        } catch (caught) {
          throw done === 0
            ? caught
            : new Error(
                `${caught instanceof Error ? caught.message : "That did not go through."} The days before that have moved.`,
                { cause: caught },
              );
        }
      }
    },
    [bulkAssign, replace],
  );

  /** Everything they are on in the range comes off, and a cycle decides instead. */
  const moveToCycle = useCallback(
    async (
      employeeId: string,
      cells: readonly ApiRotaCell[],
      patternId: string,
      from: string,
      to: string,
    ) => {
      await replace(employeeId, cells, () =>
        bulkAssign({ employeeIds: [employeeId], patternId, from, to }),
      );
    },
    [bulkAssign, replace],
  );

  return { setDay, moveTo, moveToCycle };
}

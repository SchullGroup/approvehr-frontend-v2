import { describe, expect, it } from "vitest";
import {
  groupDay,
  lateBy,
  type DayRota,
} from "@/app/(app)/people/attendance/day-groups";
import type { ApiRosterRow } from "@/lib/api/attendance";
import type { ApiRotaCell } from "@/lib/api/shifts";

/**
 * Who is missing, and who only looks it.
 *
 * The server says "no clock-in". Two kinds of person with no clock-in are not
 * missing: somebody the rota gives the day off, and somebody whose shift has not
 * started yet. Naming either of them as not in is an accusation.
 */

const DATE = "2026-12-22";

const row = (employeeId: string, over: Partial<ApiRosterRow> = {}) =>
  ({
    employeeId,
    employeeName: employeeId,
    jobTitle: "Guard",
    status: "ABSENT",
    clockIn: null,
    clockOut: null,
    lateByMinutes: 0,
    earlyByMinutes: 0,
    workLocation: null,
    leave: null,
    anomaly: null,
    correctionNote: null,
    expectedStart: "08:00",
    ...over,
  }) as ApiRosterRow;

const NO_ROTA: DayRota = { onRota: new Set(), shiftOn: () => null };

const names = (
  rows: ApiRosterRow[],
  now: string | null,
  rota: DayRota = NO_ROTA,
) =>
  Object.fromEntries(
    Object.entries(groupDay(rows, { date: DATE, now, rota }))
      .filter(([, people]) => people.length > 0)
      .map(([group, people]) => [group, people.map((p) => p.employeeId)]),
  );

describe("groupDay", () => {
  it("calls somebody missing only once their day has started", () => {
    const rows = [row("day"), row("night", { expectedStart: "22:00" })];
    expect(names(rows, "09:00")).toEqual({
      missing: ["day"],
      later: ["night"],
    });
    /* A day that is over has no later. */
    expect(names(rows, null)).toEqual({ missing: ["day", "night"] });
  });

  it("leaves out somebody the rota gives the day off", () => {
    const rota: DayRota = {
      onRota: new Set(["off", "on"]),
      shiftOn: (id) =>
        id === "on" ? ({ startTime: "14:00" } as ApiRotaCell) : null,
    };
    expect(names([row("off"), row("on")], "15:00", rota)).toEqual({
      off: ["off"],
      missing: ["on"],
    });
    /* Their shift decides when their day starts, not the office's hours. */
    expect(names([row("on")], "13:00", rota)).toEqual({ later: ["on"] });
  });

  it("counts anybody who clocked in as in, whatever kind of day it was", () => {
    expect(
      names(
        [
          row("a", { status: "PRESENT", clockIn: "08:01" }),
          row("b", { status: "REST_DAY", clockIn: "10:00" }),
          row("c", { status: "LATE", clockIn: "09:10" }),
          row("d", { status: "REST_DAY" }),
          row("e", { status: "ON_LEAVE", clockIn: "08:00" }),
        ],
        "12:00",
      ),
    ).toEqual({ in: ["a", "b"], late: ["c"], off: ["d"], away: ["e"] });
  });
});

describe("lateBy", () => {
  it("is minutes up to an hour, then hours", () => {
    expect(lateBy(31)).toBe("31 min late");
    expect(lateBy(60)).toBe("60 min late");
    expect(lateBy(125)).toBe("2h 5m late");
  });
});

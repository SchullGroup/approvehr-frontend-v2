import { describe, expect, it } from "vitest";
import {
  daysOfWeek,
  daysToMove,
  firstOpenDay,
  lastPaidDay,
  planWeek,
  runsOf,
} from "@/app/(app)/people/shifts/rota-edits";
import type { ApiRota, ApiRotaCell } from "@/lib/api/shifts";

const D = "day";
const N = "night";
const MON_TO_FRI = [D, D, D, D, D, null, null];

const cell = (date: string, shiftId: string): ApiRotaCell =>
  ({ assignmentId: `a-${date}`, date, shiftId }) as ApiRotaCell;

describe("runsOf", () => {
  it("joins neighbouring days on one shift and splits at a gap or a change", () => {
    expect(
      runsOf([
        { date: "2026-12-30", shiftId: D },
        { date: "2026-12-31", shiftId: D },
        { date: "2027-01-01", shiftId: D },
        { date: "2027-01-02", shiftId: N },
        { date: "2027-01-04", shiftId: N },
      ]),
    ).toEqual([
      { shiftId: D, from: "2026-12-30", to: "2027-01-01" },
      { shiftId: N, from: "2027-01-02", to: "2027-01-02" },
      { shiftId: N, from: "2027-01-04", to: "2027-01-04" },
    ]);
  });
});

describe("daysOfWeek", () => {
  it("reads the week from Monday whatever day it starts on", () => {
    /* A Thursday. */
    expect(
      daysOfWeek(MON_TO_FRI, "2026-12-24", "2026-12-29").map((d) => d.date),
    ).toEqual(["2026-12-24", "2026-12-25", "2026-12-28", "2026-12-29"]);
  });
});

describe("planWeek", () => {
  const from = "2026-12-21";
  const to = "2026-12-27";

  it("writes people with the same free days together", () => {
    const { blocks, kept } = planWeek({
      employeeIds: ["a", "b"],
      week: MON_TO_FRI,
      from,
      to,
      taken: new Map(),
    });
    expect(blocks).toEqual([
      {
        employeeIds: ["a", "b"],
        shiftId: D,
        from: "2026-12-21",
        to: "2026-12-25",
      },
    ]);
    expect(kept).toEqual([]);
  });

  it("leaves a day somebody already has, and counts it", () => {
    const { blocks, kept } = planWeek({
      employeeIds: ["a", "b"],
      week: MON_TO_FRI,
      from,
      to,
      taken: new Map([["b", new Set(["2026-12-23"])]]),
    });
    expect(kept).toEqual([{ employeeId: "b", days: 1 }]);
    const forB = blocks.filter((block) => block.employeeIds.includes("b"));
    expect(forB.map((block) => [block.from, block.to])).toEqual([
      ["2026-12-21", "2026-12-22"],
      ["2026-12-24", "2026-12-25"],
    ]);
    expect(
      blocks.find((block) => block.employeeIds.includes("a")),
    ).toMatchObject({ from: "2026-12-21", to: "2026-12-25" });
  });

  it("does not count a shift on a day the week has off", () => {
    const { kept } = planWeek({
      employeeIds: ["a"],
      week: MON_TO_FRI,
      from,
      to,
      taken: new Map([["a", new Set(["2026-12-26"])]]),
    });
    expect(kept).toEqual([]);
  });

  it("writes in date order, so a refusal leaves the earlier part standing", () => {
    const { blocks } = planWeek({
      employeeIds: ["a", "b"],
      week: [D, D, N, N, N, null, D],
      from,
      to: "2027-01-03",
      taken: new Map([["b", new Set(["2026-12-22"])]]),
    });
    const starts = blocks.map((block) => block.from);
    expect(starts).toEqual([...starts].sort());
  });
});

describe("daysToMove", () => {
  it("skips days off and days already on the new shift", () => {
    expect(
      daysToMove([cell("2026-12-21", D), null, cell("2026-12-23", N)], N).map(
        (c) => c.date,
      ),
    ).toEqual(["2026-12-21"]);
  });
});

describe("a rota with days already paid", () => {
  it("knows the last of them, and says nothing when there are none", () => {
    const rota = { lockedDays: ["2026-12-21", "2026-12-22"] } as ApiRota;
    expect(lastPaidDay(rota)).toBe("2026-12-22");
    expect(lastPaidDay({} as ApiRota)).toBeNull();
    expect(lastPaidDay(null)).toBeNull();
  });

  it("starts on the first day still open, and leaves a later start alone", () => {
    expect(firstOpenDay("2026-12-21", "2026-12-22", "2026-12-23")).toBe(
      "2026-12-23",
    );
    expect(firstOpenDay("2026-12-28", "2026-12-22", "2026-12-23")).toBe(
      "2026-12-28",
    );
    expect(firstOpenDay("2026-12-21", null, "2026-12-23")).toBe("2026-12-21");
  });
});

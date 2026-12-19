import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ClockMenu } from "@/components/portal/clock-menu";
import { MyClockCard } from "@/components/portal/my-clock-card";
import { ToastProvider } from "@/components/ui";
import { DayTimer } from "@/app/(app)/people/attendance/day-timer";
import {
  clockedInAt,
  type ApiAttendancePolicy,
  type ApiRosterRow,
} from "@/lib/api/attendance";
import type { RosterState } from "@/lib/store/attendance";

/**
 * Somebody on a night shift, pressing the same two buttons as everybody else.
 *
 * What is pinned is what the card *says*: a shift still running at 03:00 began at
 * 22:03 yesterday, so it reads "On shift since 22:03 yesterday" and not "Clocked
 * in at 22:03", and a night worker who has not started yet is told their shift in
 * one soft line where day staff are told their hours. The button is the one it
 * always was, and nobody on day hours sees anything different.
 */

const company: ApiAttendancePolicy = {
  id: "p",
  shiftStart: "08:00",
  shiftEnd: "17:00",
  graceMinutes: 15,
  workingWeekdays: [1, 2, 3, 4, 5],
  selfServiceClockIn: true,
};

const row = (over: Partial<ApiRosterRow> = {}): ApiRosterRow => ({
  employeeId: "e1",
  employeeName: "Ada Obi",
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
  ...over,
});

/** A night worker, mid-shift at 03:00 on the 19th: the shift began on the 18th. */
const carriedRow = (over: Partial<ApiRosterRow> = {}) =>
  row({
    status: "PRESENT",
    clockIn: "22:03",
    expectedStart: "22:00",
    expectedEnd: "06:00",
    overnight: true,
    startedOn: "2026-12-18",
    ...over,
  });

/** A night worker before their shift: nothing clocked, 20:00 to 06:00 ahead. */
const waitingRow = (over: Partial<ApiRosterRow> = {}) =>
  row({
    expectedStart: "20:00",
    expectedEnd: "06:00",
    overnight: true,
    startedOn: null,
    ...over,
  });

const roster = (rows: ApiRosterRow[], over: Partial<RosterState> = {}) =>
  ({
    date: "2026-12-19",
    time: "03:00",
    policy: company,
    rows,
    recorded: 0,
    tracked: true,
    earlierOpen: null,
    loading: false,
    error: null,
    source: "api",
    reload: () => undefined,
    ...over,
  }) satisfies RosterState;

const current = vi.hoisted(() => ({ roster: null as unknown }));

vi.mock("@/lib/store/session", () => ({
  useOrgTimezone: () => "Africa/Lagos",
  useSession: () => ({
    isConnected: true,
    isLoading: false,
    employeeId: "e1",
    displayName: "Ada Obi",
  }),
}));
vi.mock("@/lib/permissions", () => ({
  useCan: () => false,
  usePermissions: () => ({ can: () => false, loading: false }),
}));
vi.mock("@/lib/store/attendance", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/store/attendance")>();
  return {
    ...real,
    useAttendanceRoster: () => current.roster,
    useWorkLocations: () => ({
      locations: [],
      loading: false,
      error: null,
      source: "api",
      create: vi.fn(),
    }),
    useAttendanceMutations: () => ({
      clockIn: vi.fn(),
      clockOut: vi.fn(),
      undoClockOut: vi.fn(),
    }),
    useLastClockLocation: () => null,
    useHomeLocationId: () => null,
    useMyCorrections: () => ({ requests: [], loading: false, error: null }),
  };
});

beforeEach(() => {
  current.roster = null;
});

const card = (hero = false) =>
  render(
    <ToastProvider>
      <MyClockCard hero={hero} />
    </ToastProvider>,
  );

describe("a night shift that is still running this morning", () => {
  it("says on shift since 22:03 yesterday, on the blue home card", () => {
    current.roster = roster([carriedRow()]);
    card(true);
    expect(screen.getByText("On shift since 22:03 yesterday")).toBeTruthy();
    expect(screen.queryByText(/Clocked in at/)).toBeNull();
  });

  it("says it on the plain card too", () => {
    current.roster = roster([carriedRow()]);
    card();
    expect(screen.getByText("On shift since 22:03 yesterday.")).toBeTruthy();
    expect(screen.queryByText(/^In at 22:03/)).toBeNull();
  });

  it("keeps the one button where it was: Clock out, and nothing beside it", () => {
    current.roster = roster([carriedRow()]);
    card();
    expect(screen.getByRole("button", { name: "Clock out" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Clock in" })).toBeNull();
    expect(screen.queryByRole("button", { name: /undo/i })).toBeNull();
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });

  it("names the date when the shift began before yesterday", () => {
    current.roster = roster([carriedRow({ startedOn: "2026-12-17" })]);
    card();
    expect(screen.getByText("On shift since 22:03 on 17 Dec.")).toBeTruthy();
  });

  it("counts the time from 22:03 last night, not from a clock-in later than now", () => {
    current.roster = roster([carriedRow()]);
    card();
    // 22:03 to 03:00 is 4h 57m. Read as a same-day clock-in it would be a
    // clock-in in the future, and the timer would say nothing.
    expect(screen.getByText("4h 57m")).toBeTruthy();
    // Measured against the night shift's own 22:00 to 06:00: eight hours from 22:03.
    expect(screen.getByText(/a full day at 06:03/)).toBeTruthy();
  });

  it("still says in and out, with the day, once it is closed this morning", () => {
    current.roster = roster([carriedRow({ clockOut: "06:01" })], {
      time: "06:30",
    });
    card();
    expect(
      screen.getByText("In at 22:03 yesterday, out at 06:01."),
    ).toBeTruthy();
  });
});

describe("a night worker who has not started", () => {
  it("is told the shift in one soft line, on the plain card", () => {
    current.roster = roster([waitingRow()], {
      date: "2026-12-18",
      time: "19:00",
    });
    card();
    expect(screen.getByText("Night shift 20:00 to 06:00")).toBeTruthy();
    expect(screen.queryByText(/Expected/)).toBeNull();
    expect(screen.getByRole("button", { name: "Clock in" })).toBeTruthy();
  });

  it("is told it on the blue home card, with the grace after it", () => {
    current.roster = roster([waitingRow()], {
      date: "2026-12-18",
      time: "19:00",
    });
    card(true);
    expect(
      screen.getByText("Night shift 20:00 to 06:00 · 15 min grace"),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Clock in" })).toBeTruthy();
  });

  it("and the clock menu says the same", async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <ClockMenu
          roster={roster([waitingRow()], { date: "2026-12-18", time: "19:00" })}
        />
      </ToastProvider>,
    );
    await user.click(screen.getByRole("button", { name: "Your clock" }));
    expect(screen.getByText("Night shift 20:00 to 06:00")).toBeTruthy();
  });

  it("reads clocked in at 22:03 once they start, because that is today's", () => {
    current.roster = roster(
      [waitingRow({ status: "PRESENT", clockIn: "22:03" })],
      { date: "2026-12-18", time: "22:30" },
    );
    card(true);
    expect(screen.getByText("Clocked in at 22:03")).toBeTruthy();
    expect(screen.queryByText(/On shift since/)).toBeNull();
  });
});

describe("the clock menu, mid-shift", () => {
  it("says on shift since 22:03 yesterday", async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <ClockMenu roster={roster([carriedRow()])} />
      </ToastProvider>,
    );
    // The icon itself says it too, for somebody who cannot see the dot.
    await user.click(
      screen.getByRole("button", {
        name: "Your clock, on the clock since 22:03 yesterday",
      }),
    );
    expect(screen.getByText("On shift since 22:03 yesterday.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Clock out" })).toBeTruthy();
  });
});

describe("everybody on day hours", () => {
  it("reads exactly as it did: clocked in at 08:12, expected 08:00–17:00", () => {
    current.roster = roster(
      [
        row({
          status: "PRESENT",
          clockIn: "08:12",
          expectedStart: "08:00",
          expectedEnd: "17:00",
          overnight: false,
          startedOn: null,
        }),
      ],
      { time: "10:00" },
    );
    card(true);
    expect(screen.getByText("Clocked in at 08:12")).toBeTruthy();
    expect(screen.queryByText(/On shift since/)).toBeNull();
    expect(screen.queryByText(/yesterday/)).toBeNull();
    expect(screen.queryByText(/Night shift/)).toBeNull();
  });

  it("reads exactly as it did on the plain card, from an API that sends neither field", () => {
    current.roster = roster([row({ status: "PRESENT", clockIn: "08:12" })], {
      time: "10:00",
    });
    card();
    expect(screen.getByText("In at 08:12.")).toBeTruthy();
    expect(screen.queryByText(/On shift since/)).toBeNull();
  });

  it("still says expected 08:00–17:00 before they clock in", () => {
    current.roster = roster([row()], { time: "07:10" });
    card();
    expect(screen.getByText("Expected 08:00–17:00")).toBeTruthy();
    expect(screen.queryByText(/Night shift/)).toBeNull();
  });
});

describe("clockedInAt", () => {
  it("is the time itself for a clock-in today, and for a row that says nothing", () => {
    expect(clockedInAt("08:12", null, "2026-12-19")).toBe("08:12");
    expect(clockedInAt("08:12", undefined, "2026-12-19")).toBe("08:12");
    expect(clockedInAt("22:03", "2026-12-19", "2026-12-19")).toBe("22:03");
  });

  it("says yesterday for the day before, across a month and a year", () => {
    expect(clockedInAt("22:03", "2026-12-18", "2026-12-19")).toBe(
      "22:03 yesterday",
    );
    expect(clockedInAt("22:03", "2026-02-28", "2026-03-01")).toBe(
      "22:03 yesterday",
    );
    expect(clockedInAt("22:03", "2026-12-31", "2027-01-01")).toBe(
      "22:03 yesterday",
    );
  });

  it("names the date when it is older than that", () => {
    expect(clockedInAt("22:03", "2026-12-17", "2026-12-19")).toBe(
      "22:03 on 17 Dec",
    );
  });
});

describe("the timer across midnight", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const night = {
    ...company,
    shiftStart: "22:00",
    shiftEnd: "06:00",
  } satisfies ApiAttendancePolicy;

  it("keeps counting a night shift past 00:00 instead of calling it out of date", () => {
    render(
      <DayTimer
        clockIn="22:03"
        serverTime="23:59"
        date="2026-12-18"
        policy={night}
        overnight
      />,
    );
    expect(screen.getByText("1h 56m")).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(3 * 60_000);
    });
    // 22:03 to 00:02 is 1h 59m, and it is still the same shift.
    expect(screen.getByText("1h 59m")).toBeTruthy();
    expect(screen.queryByText(/Out of date/)).toBeNull();
  });

  it("still says a day shift's roster is out of date once midnight passes", () => {
    render(
      <DayTimer
        clockIn="08:12"
        serverTime="23:59"
        date="2026-12-18"
        policy={company}
      />,
    );
    act(() => {
      vi.advanceTimersByTime(3 * 60_000);
    });
    expect(screen.getByText(/Out of date: a new day has started/)).toBeTruthy();
  });
});

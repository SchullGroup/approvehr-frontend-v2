import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AttendanceScreen } from "@/app/(app)/people/attendance/attendance-screen";
import type { ApiAttendancePolicy, ApiRosterRow } from "@/lib/api/attendance";

/**
 * A night worker on today's roster, and HR putting their shift right.
 *
 * At 03:00 on the 19th a guard who clocked in at 22:03 on the 18th is on today's
 * row, still in, so the roster says "in 22:03, still in" and the ordinary actions
 * work. What is pinned is the one thing that would otherwise be wrong: the entry
 * on that row belongs to the 18th, so "Edit clock-in" has to open the 18th and not
 * today, or HR would be correcting a day that has no entry while looking at one
 * that does.
 */

const company: ApiAttendancePolicy = {
  id: "p",
  shiftStart: "08:00",
  shiftEnd: "17:00",
  graceMinutes: 15,
  workingWeekdays: [1, 2, 3, 4, 5],
  selfServiceClockIn: true,
};

const row = (over: Partial<ApiRosterRow>): ApiRosterRow => ({
  employeeId: "e2",
  employeeName: "Bayo Eze",
  jobTitle: "Guard",
  status: "PRESENT",
  clockIn: "22:03",
  clockOut: null,
  lateByMinutes: 0,
  earlyByMinutes: 0,
  workLocation: null,
  leave: null,
  anomaly: null,
  correctionNote: null,
  expectedStart: "22:00",
  expectedEnd: "06:00",
  overnight: true,
  startedOn: "2026-12-18",
  ...over,
});

const current = vi.hoisted(() => ({ rows: [] as unknown[] }));
const opened = vi.hoisted(() => ({
  seen: [] as { date: string; employeeId: string; overnight: boolean }[],
}));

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
  useCan: (permission: string) => permission === "EDIT_RECORDS",
  useIsManager: () => false,
  usePermissions: () => ({ can: () => false, loading: false }),
}));
vi.mock("@/components/portal/my-clock-card", () => ({
  MyClockCard: () => null,
}));
vi.mock("@/components/portal/bulk-invite", () => ({
  useBulkInvite: () => ({
    offered: false,
    waiting: 0,
    start: () => undefined,
    dialog: null,
  }),
}));
vi.mock("@/components/portal/shell", () => ({
  PageHeader: () => null,
  PageBody: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  LedgerPage: ({ children }: { children: React.ReactNode }) => (
    <main>{children}</main>
  ),
}));
vi.mock("@/app/(app)/people/attendance/attendance-settings", () => ({
  AttendanceSettingsDialog: () => null,
  useMaySetAttendance: () => false,
}));
vi.mock("@/app/(app)/people/attendance/after-hours-panel", () => ({
  AfterHoursPanel: () => null,
}));
vi.mock("@/app/(app)/people/attendance/my-attendance-history", () => ({
  MyAttendanceHistoryPanel: () => null,
}));
vi.mock("@/app/(app)/people/attendance/correction-dialog", () => ({
  CorrectionDialog: ({
    date,
    row: opening,
  }: {
    date: string;
    row: ApiRosterRow;
  }) => {
    opened.seen.push({
      date,
      employeeId: opening.employeeId,
      overnight: opening.overnight === true,
    });
    return <div role="dialog" aria-label={`Correcting ${date}`} />;
  },
}));
vi.mock("@/lib/store/attendance", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/store/attendance")>();
  return {
    ...real,
    useAttendanceRoster: () => ({
      date: "2026-12-19",
      time: "03:00",
      policy: company,
      rows: current.rows,
      recorded: 1,
      tracked: true,
      earlierOpen: null,
      loading: false,
      error: null,
      source: "api",
      reload: () => undefined,
    }),
    useAttendanceTimesheet: () => ({
      from: "",
      to: "",
      workingDays: 0,
      rows: [],
      withExceptions: 0,
      loading: false,
      error: null,
      source: "api",
      reload: () => undefined,
    }),
    useRotaContext: () => ({
      onRota: new Set<string>(),
      rosteredDays: new Map<string, number>(),
      shiftOn: () => null,
      loading: false,
    }),
    useWorkLocations: () => ({
      locations: [],
      loading: false,
      error: null,
      source: "api",
      create: vi.fn(),
    }),
  };
});

beforeEach(() => {
  current.rows = [];
  opened.seen = [];
});

const editClockIn = async (name: string) => {
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: `Actions for ${name}` }));
  await user.click(screen.getByRole("menuitem", { name: "Edit clock-in" }));
};

describe("correcting a night worker from today's roster", () => {
  it("opens the day the shift began, since that is the entry on the row", async () => {
    current.rows = [row({})];
    render(<AttendanceScreen />);
    await editClockIn("Bayo Eze");
    expect(opened.seen.at(-1)).toEqual({
      date: "2026-12-18",
      employeeId: "e2",
      overnight: true,
    });
  });

  it("shows the clock-in as usual, and still in, with nothing added", () => {
    current.rows = [row({})];
    render(<AttendanceScreen />);
    expect(screen.getAllByText("22:03").length).toBeGreaterThan(0);
    expect(screen.getAllByText("still in").length).toBeGreaterThan(0);
    expect(screen.queryByText(/yesterday/)).toBeNull();
    expect(screen.queryByText(/next day/)).toBeNull();
  });

  it("opens today for everybody else, as it always did", async () => {
    current.rows = [
      row({
        employeeId: "e3",
        employeeName: "Chidi Okafor",
        jobTitle: "Clerk",
        clockIn: "08:05",
        expectedStart: "08:00",
        expectedEnd: "17:00",
        overnight: false,
        startedOn: null,
      }),
    ];
    render(<AttendanceScreen />);
    await editClockIn("Chidi Okafor");
    expect(opened.seen.at(-1)).toEqual({
      date: "2026-12-19",
      employeeId: "e3",
      overnight: false,
    });
  });
});

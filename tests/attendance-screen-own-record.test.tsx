import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AttendanceScreen } from "@/app/(app)/people/attendance/attendance-screen";
import type { ApiAttendancePolicy } from "@/lib/api/attendance";

/**
 * Who gets "Your day-by-day record", with its way to say a day is wrong.
 *
 * Under their clock for an employee; a view of its own for somebody who also
 * reads other people's days. It used to render only when the reader could not see the company roster, so a
 * manager or somebody in HR, the people who see everybody else's day, had no way
 * to say their own was wrong. The decision is the same for them as for anybody
 * (HR decides) except that nobody decides their own, which the API enforces, so
 * what is pinned here is that the panel reaches them and nobody twice.
 *
 * Everything heavy on the screen is replaced with a marker: this is about which
 * panels are mounted for which reader, not about drawing a roster.
 */

const company: ApiAttendancePolicy = {
  id: "p",
  shiftStart: "08:00",
  shiftEnd: "17:00",
  graceMinutes: 15,
  workingWeekdays: [1, 2, 3, 4, 5],
  selfServiceClockIn: true,
};

const who = vi.hoisted(() => ({
  employeeId: "e1" as string | null,
  isManager: false,
  can: new Set<string>(),
}));

vi.mock("@/lib/store/session", () => ({
  useOrgTimezone: () => "Africa/Lagos",
  useSession: () => ({
    isConnected: true,
    isLoading: false,
    employeeId: who.employeeId,
    displayName: "Ada Obi",
  }),
}));
vi.mock("@/lib/permissions", () => ({
  useCan: (permission: string) => who.can.has(permission),
  useIsManager: () => who.isManager,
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
  PageHeader: ({
    title,
    action,
    tabs,
  }: {
    title: string;
    action?: React.ReactNode;
    tabs?: React.ReactNode;
  }) => (
    <header>
      <h1>{title}</h1>
      {action}
      {tabs}
    </header>
  ),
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
vi.mock("@/app/(app)/people/attendance/correction-dialog", () => ({
  CorrectionDialog: () => null,
}));
vi.mock("@/app/(app)/people/attendance/my-attendance-history", () => ({
  MyAttendanceHistoryPanel: () => (
    <section aria-label="Your day-by-day record" />
  ),
}));
vi.mock("@/lib/store/attendance", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/store/attendance")>();
  return {
    ...real,
    useAttendanceRoster: () => ({
      date: "2026-11-28",
      time: "09:10",
      policy: company,
      rows: [],
      recorded: 0,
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
      locations: [{}],
      loading: false,
      error: null,
      source: "api",
      create: vi.fn(),
    }),
  };
});

beforeEach(() => {
  who.employeeId = "e1";
  who.isManager = false;
  who.can = new Set();
});

/** For somebody with a roster, their own days are a view of their own. */
const openYourDays = () =>
  fireEvent.click(screen.getByRole("tab", { name: "Your days" }));

const ownRecord = () => screen.queryAllByLabelText("Your day-by-day record");

describe("the attendance screen's own-record panel", () => {
  it("is there once for a plain employee, as before", () => {
    render(<AttendanceScreen />);
    expect(ownRecord()).toHaveLength(1);
  });

  it("reaches somebody in HR, beside the company roster and not instead of it", () => {
    who.can = new Set(["EDIT_RECORDS"]);
    render(<AttendanceScreen />);
    openYourDays();
    expect(ownRecord()).toHaveLength(1);
    /* The roster views are still there, which only a roster reader gets. */
    expect(screen.getByRole("tab", { name: "Timesheet" })).toBeTruthy();
  });

  it("reaches a manager who can see their team but not edit records", () => {
    who.isManager = true;
    render(<AttendanceScreen />);
    openYourDays();
    expect(ownRecord()).toHaveLength(1);
    expect(screen.getByRole("tab", { name: "Today" })).toBeTruthy();
  });

  it("does not reach an administrator with no staff record, who has no days of their own", () => {
    who.can = new Set(["EDIT_RECORDS"]);
    who.employeeId = null;
    render(<AttendanceScreen />);
    expect(ownRecord()).toHaveLength(0);
    expect(screen.queryByRole("tab", { name: "Your days" })).toBeNull();
    expect(screen.getByRole("tab", { name: "Today" })).toBeTruthy();
  });
});

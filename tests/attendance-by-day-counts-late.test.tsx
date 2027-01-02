import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AttendanceByDay } from "@/app/(app)/dashboard/attendance-by-day";
import type { ApiAttendanceDay } from "@/lib/api/attendance";
import { todayIn } from "@/lib/time";

/**
 * The API keeps LATE apart from PRESENT, and the chart drew only PRESENT: it said
 * 12 on a day 16 people were in, and 1 on a day 9 were.
 */

let days: ApiAttendanceDay[] = [];

vi.mock("@/lib/store/attendance-history", () => ({
  useAttendanceMonth: () => ({
    month: "",
    today: "",
    firstRecordedDate: "2026-01-01",
    days,
    loading: false,
    error: null,
    source: "server",
    reload: () => undefined,
  }),
}));

vi.mock("@/lib/store/session", async (original) => ({
  ...(await original<typeof import("@/lib/store/session")>()),
  useOrgTimezone: () => "Africa/Lagos",
}));

function day(overrides: Partial<ApiAttendanceDay>): ApiAttendanceDay {
  return {
    date: `${todayIn("Africa/Lagos").slice(0, 7)}-01`,
    kind: "WORKING",
    holiday: null,
    people: 20,
    recorded: 0,
    tracked: true,
    future: false,
    present: 0,
    late: 0,
    onLeave: 0,
    absent: 0,
    ...overrides,
  };
}

beforeEach(() => {
  days = [];
});

describe("Attendance by day", () => {
  it("counts everybody who came in, with the late ones as part of it", () => {
    days = [day({ present: 12, late: 4 })];
    render(<AttendanceByDay />);
    const row = within(screen.getByRole("table")).getAllByRole("row")[1]!;
    const cells = within(row).getAllByRole("cell");
    expect(cells[0]).toHaveTextContent(/^16$/);
    expect(cells[1]).toHaveTextContent(/^4$/);
    expect(screen.getByText("On time")).toBeInTheDocument();
  });

  it("still draws a day on which everybody was late", () => {
    days = [day({ present: 0, late: 9 })];
    render(<AttendanceByDay />);
    expect(screen.getByText("Attendance by day")).toBeInTheDocument();
    expect(screen.getAllByText("9").length).toBeGreaterThan(0);
  });

  it("says nothing about late people when nobody was", () => {
    days = [day({ present: 8, late: 0 })];
    render(<AttendanceByDay />);
    expect(screen.queryByText("On time")).toBeNull();
  });

  it("draws nothing when nobody has clocked in", () => {
    days = [day({})];
    const { container } = render(<AttendanceByDay />);
    expect(container).toBeEmptyDOMElement();
  });
});

import { act, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ClockMenu } from "@/components/portal/clock-menu";
import { MyClockCard } from "@/components/portal/my-clock-card";
import { ToastProvider } from "@/components/ui";

/**
 * A record marked as not a member of staff, in the demo, where one store stands in for the API:
 * it leaves every list and count, is found with its own filter, and is not asked to clock in.
 */

const ME = vi.hoisted(() => ({ id: "" }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/people",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/permissions", async (original) => ({
  ...(await original<typeof import("@/lib/permissions")>()),
  useCan: () => true,
}));
vi.mock("@/lib/store/session", async (original) => ({
  ...(await original<typeof import("@/lib/store/session")>()),
  useOrgTimezone: () => "Africa/Lagos",
  useSession: () => ({
    isConnected: false,
    isLoading: false,
    employeeId: ME.id,
    permissions: [],
    roles: [],
    can: () => true,
  }),
}));

const { useEmployeeStore } = await import("@/lib/store/employees");
const { useDirectorySummary, useEmployeeDirectory } =
  await import("@/lib/store/employees-api");
const { useAttendanceRoster } = await import("@/lib/store/attendance");
const { Directory } = await import("@/app/(app)/people/directory");

const everybody = { pageSize: 200 };
const hook = <T,>(use: () => T) => renderHook(use).result.current;
const mark = (notStaff: boolean) => {
  const { result } = renderHook(() => useEmployeeStore());
  act(() => result.current.update(ME.id, { notStaff }));
};

beforeEach(() => {
  ME.id = hook(() => useEmployeeDirectory(everybody)).employees[0]!.id;
});
afterEach(() => mark(false));

describe("a record marked as not a member of staff", () => {
  it("leaves the list and the count, and its own filter finds it", () => {
    const before = hook(() => useDirectorySummary({}));
    mark(true);
    const listed = hook(() => useEmployeeDirectory(everybody)).employees;
    expect(listed.map((e) => e.id)).not.toContain(ME.id);
    expect(
      hook(() =>
        useEmployeeDirectory({ ...everybody, includeArchived: true }),
      ).employees.map((e) => e.id),
    ).not.toContain(ME.id);
    const after = hook(() => useDirectorySummary({}));
    expect(after.total).toBe(before.total! - 1);
    expect(after.notStaff).toBe(1);
    expect(
      hook(() => useEmployeeDirectory({ notStaff: true })).employees.map(
        (e) => e.id,
      ),
    ).toEqual([ME.id]);
  });

  it("puts a Not staff view in the directory only while there is one", () => {
    const screenOf = () =>
      render(
        <ToastProvider>
          <Directory />
        </ToastProvider>,
      );
    const { unmount } = screenOf();
    expect(screen.queryByText(/^Not staff/)).toBeNull();
    unmount();
    mark(true);
    screenOf();
    expect(screen.getByText(/^Not staff/)).toBeInTheDocument();
  });

  it("is not asked to clock in, on Home or in the top bar", () => {
    const Clocks = () => {
      const roster = useAttendanceRoster();
      return (
        <ToastProvider>
          <MyClockCard hero />
          <ClockMenu roster={{ ...roster, tracked: true }} />
        </ToastProvider>
      );
    };
    const { unmount } = render(<Clocks />);
    expect(screen.getAllByRole("button").length).toBeGreaterThan(0);
    unmount();
    mark(true);
    render(<Clocks />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByText(/clock/i)).toBeNull();
  });
});

import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AttendancePolicyForm } from "@/app/(app)/settings/attendance/form";
import { ToastProvider } from "@/components/ui";

/**
 * Settings → Attendance has three tabs connected, and only the company hours
 * offline.
 *
 * What is pinned is the hours said as a sentence and changed in one save, where
 * the other two tabs sit, that they are absent rather than empty in demo mode,
 * and that a link can open on one of them.
 */

const policyState = vi.hoisted(() => ({
  source: "api" as "api" | "demo",
  loading: false,
  save: vi.fn(),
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
    <div>
      <h1>{title}</h1>
      {action}
      {tabs}
    </div>
  ),
  PageBody: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));
vi.mock("@/lib/store/attendance", () => ({
  useAttendancePolicy: () => ({
    policy: {
      id: "p",
      shiftStart: "08:00",
      shiftEnd: "17:00",
      graceMinutes: 15,
      workingWeekdays: [1, 2, 3, 4, 5],
      selfServiceClockIn: true,
    },
    loading: policyState.loading,
    error: null,
    saving: false,
    editable: true,
    source: policyState.source,
    save: policyState.save,
    reload: vi.fn(),
  }),
}));
vi.mock("@/lib/store/work-schedules", () => ({
  useWorkSchedules: () => ({
    schedules: [],
    loading: false,
    error: null,
    available: true,
    editable: true,
    reload: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
  }),
  useSpecialDays: () => ({
    days: [],
    loading: false,
    error: null,
    available: true,
    editable: true,
    reload: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
  }),
}));
vi.mock("@/lib/store/session", () => ({
  useOrgTimezone: () => "Africa/Lagos",
  useSession: () => ({ isConnected: true, isLoading: false }),
}));

beforeEach(() => {
  policyState.source = "api";
  policyState.loading = false;
  policyState.save.mockReset().mockResolvedValue({});
});

const mount = (initialTab?: "hours" | "schedules" | "special-days") =>
  render(
    <ToastProvider>
      <AttendancePolicyForm {...(initialTab ? { initialTab } : {})} />
    </ToastProvider>,
  );

describe("Settings → Attendance, connected", () => {
  it("has Company hours, Schedules and Special days, opening on the first", () => {
    mount();
    const tabs = screen.getAllByRole("tab").map((tab) => tab.textContent);
    expect(tabs).toEqual(["Company hours", "Schedules", "Special days"]);
    expect(
      screen
        .getByRole("tab", { name: "Company hours" })
        .getAttribute("aria-selected"),
    ).toBe("true");
    expect(screen.getByText("Monday to Friday")).toBeTruthy();
    expect(screen.getByText("08:00 to 17:00")).toBeTruthy();
    expect(screen.getByText("Late after 08:15")).toBeTruthy();
  });

  it("changes the hours in one save, sending only what changed", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("button", { name: "Change hours" }));
    fireEvent.change(screen.getByLabelText("Starts"), {
      target: { value: "09:00" },
    });
    await user.click(screen.getByRole("checkbox", { name: "Saturday" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(policyState.save).toHaveBeenCalledWith({
      shiftStart: "09:00",
      workingWeekdays: [1, 2, 3, 4, 5, 6],
    });
  });

  it("will not save a company with no working days", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("button", { name: "Change hours" }));
    for (const day of ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"])
      await user.click(screen.getByRole("checkbox", { name: day }));
    expect(screen.getByText("Choose at least one working day.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("moves between them", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("tab", { name: "Schedules" }));
    expect(screen.getByRole("button", { name: "Add schedule" })).toBeTruthy();
    expect(screen.queryByText("Late after 08:15")).toBeNull();

    await user.click(screen.getByRole("tab", { name: "Special days" }));
    expect(
      screen.getByRole("button", { name: "Add a special day" }),
    ).toBeTruthy();

    await user.click(screen.getByRole("tab", { name: "Company hours" }));
    expect(screen.getByText("Late after 08:15")).toBeTruthy();
  });

  it("opens on the tab a link asked for", () => {
    mount("special-days");
    expect(
      screen
        .getByRole("tab", { name: "Special days" })
        .getAttribute("aria-selected"),
    ).toBe("true");
    expect(
      screen.getByRole("button", { name: "Add a special day" }),
    ).toBeTruthy();
  });

  it("waits for the company's hours before showing a tab that starts from them", () => {
    policyState.loading = true;
    mount("schedules");
    expect(screen.queryByRole("button", { name: "Add schedule" })).toBeNull();
  });
});

describe("Settings → Attendance, offline", () => {
  it("offers no tabs at all: the company hours are the page", () => {
    policyState.source = "demo";
    mount("schedules");
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.queryByRole("tab")).toBeNull();
    expect(screen.getByText("08:00 to 17:00")).toBeTruthy();
    expect(screen.queryByText("Schedules")).toBeNull();
  });
});

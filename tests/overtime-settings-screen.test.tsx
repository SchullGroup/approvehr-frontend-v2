import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Overtime settings, pressed. What is pinned is what would move money: only the
 * answer that changed is sent, letting overtime be paid with nobody looking asks
 * first, and the sentence that says when a change reaches pay is on every form.
 */

const state = vi.hoisted(() => ({
  policy: {} as Record<string, unknown>,
  editable: true,
  save: vi.fn(),
}));

vi.mock("@/components/portal/shell", () => ({
  PageHeader: ({ action }: { action?: React.ReactNode }) => <div>{action}</div>,
  PageBody: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));
vi.mock("@/lib/payroll/use-settings", () => ({
  usePayrollSettings: () => ({ settings: { workingDaysPerMonth: 22 } }),
}));
vi.mock("@/lib/store/overtime", () => ({
  useOvertimePolicy: () => ({
    policy: state.policy,
    loading: false,
    error: null,
    saving: false,
    editable: state.editable,
    source: "api",
    save: state.save,
    reload: vi.fn(),
  }),
}));

const { OvertimePolicyForm } =
  await import("@/app/(app)/settings/overtime/form");

const APPLIES = /Days already worked out keep the rate they were valued at/;

beforeEach(() => {
  state.policy = {
    enabled: true,
    manualEntry: false,
    graceMinutes: 30,
    dailyCapMinutes: 360,
    weekdayRate: 1.5,
    weekendRate: 2,
    holidayRate: 2,
    requiresApproval: true,
    hoursPerDay: 8,
    hourlyBasis: "WORKING_DAYS",
  };
  state.editable = true;
  state.save.mockReset().mockResolvedValue({});
});

describe("overtime settings", () => {
  it("says each rate beside what it comes to", () => {
    render(<OvertimePolicyForm />);
    /* ₦1,000,000 ÷ 22 days ÷ 8 hours is ₦5,681.82, and half as much again. */
    const row = screen.getByRole("row", { name: /Overtime on a weekday/ });
    expect(row.textContent).toContain("1.5×");
    expect(row.textContent).toContain("8,522.73");
  });

  it("sends only the rate that changed, and says when it applies", async () => {
    const user = userEvent.setup();
    render(<OvertimePolicyForm />);
    await user.click(screen.getByRole("button", { name: "Change the rates" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(APPLIES)).toBeTruthy();
    await user.selectOptions(
      within(dialog).getByLabelText("On a public holiday"),
      "2.5",
    );
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(state.save).toHaveBeenCalledWith({ holidayRate: 2.5 });
  });

  it("asks before overtime is paid with nobody approving it", async () => {
    const user = userEvent.setup();
    render(<OvertimePolicyForm />);
    await user.click(
      screen.getByRole("switch", { name: /A manager approves it first/ }),
    );
    expect(state.save).not.toHaveBeenCalled();
    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByText(/the next payroll pays it with nobody looking/),
    ).toBeTruthy();
    await user.click(
      within(dialog).getByRole("button", { name: "Switch approval off" }),
    );
    expect(state.save).toHaveBeenCalledWith({ requiresApproval: false });
  });

  it("does not ask what counts, or offer to skip approval, when hours are typed", () => {
    state.policy = { ...state.policy, manualEntry: true };
    render(<OvertimePolicyForm />);
    expect(screen.queryByText("Most one day can pay")).toBeNull();
    expect(
      screen.queryByRole("switch", { name: /A manager approves/ }),
    ).toBeNull();
  });

  it("is answers and no controls without the pay permission", () => {
    state.editable = false;
    render(<OvertimePolicyForm />);
    expect(screen.queryByRole("switch")).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Change the rates" }),
    ).toBeNull();
    expect(screen.getByText("Most one day can pay")).toBeTruthy();
  });
});

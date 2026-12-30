import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_OVERTIME_POLICY } from "@/lib/overtime/derive";
import type { OvertimeRow } from "@/lib/store/overtime";

/**
 * A month of overtime approved in one press.
 *
 * It used to be offered only where heads of department type the hours. Where the clock
 * finds them there is a row for every late evening, so forty people were several hundred
 * presses. A day held at the most one day may count is not swept up with the rest.
 */

const approveMany = vi.fn();
const workOut = vi.fn();
const state = vi.hoisted(() => ({
  rows: [] as unknown[],
  granted: new Set<string>(),
  manualEntry: false,
}));

vi.mock("@/lib/permissions", async (original) => ({
  ...(await original<typeof import("@/lib/permissions")>()),
  useCan: () => true,
  usePermissions: () => ({
    permissions: state.granted,
    loading: false,
    can: (key: string) => state.granted.has(key),
  }),
}));
vi.mock("@/lib/store/overtime", async (original) => {
  const policy = () => ({
    ...DEFAULT_OVERTIME_POLICY,
    enabled: true,
    manualEntry: state.manualEntry,
  });
  return {
    ...(await original<typeof import("@/lib/store/overtime")>()),
    useOvertimePolicy: () => ({
      policy: policy(),
      loading: false,
      error: null,
    }),
    useOvertime: () => ({
      rows: state.rows,
      total: state.rows.length,
      policy: policy(),
      policyKnown: true,
      loading: false,
      error: null,
      connected: true,
      reload: vi.fn(),
      workOut,
      approve: vi.fn(),
      approveMany,
      decline: vi.fn(),
      ownEmployeeId: "emp-hr",
    }),
  };
});
vi.mock("next/navigation", () => ({
  usePathname: () => "/people/overtime",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const { OvertimeScreen } =
  await import("@/app/(app)/people/overtime/overtime-screen");

const row = (id: string, over: Partial<OvertimeRow> = {}): OvertimeRow => ({
  id,
  employeeId: `emp-${id}`,
  employeeNo: id,
  name: `Person ${id}`,
  onDate: "2026-12-14",
  minutes: 120,
  rawMinutes: null,
  kind: "WEEKDAY",
  rate: 1.5,
  hourlyRateKobo: 100_000,
  amountKobo: 300_000,
  status: "PENDING",
  declinedReason: null,
  onPayslip: false,
  atCap: false,
  ...over,
});

beforeEach(() => {
  approveMany.mockReset().mockResolvedValue([]);
  workOut.mockReset();
  state.manualEntry = false;
  state.granted = new Set([
    "VIEW_SALARIES",
    "APPROVE_LEAVE_ALL",
    "RUN_PAYROLL",
  ]);
  state.rows = [
    row("a"),
    row("b"),
    row("b2", { employeeId: "emp-b" }),
    row("long", { atCap: true, minutes: 360 }),
    row("mine", { employeeId: "emp-hr" }),
    row("done", { status: "APPROVED" }),
  ];
});

const mount = () => render(<OvertimeScreen startWith="2026-12" />);

describe("approving the month", () => {
  it("is the one main button where the clock finds the hours, and says what it covers", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(
      screen.getByRole("button", { name: "Approve 6h for 2 people" }),
    );
    /* Not your own, not one already decided, and not a day somebody should look at. */
    expect(approveMany).toHaveBeenCalledWith(["a", "b", "b2"]);

    const done = await screen.findByRole("dialog", {
      name: "December overtime approved",
    });
    expect(done).toHaveTextContent(
      "1 long day is still waiting. Check its clock-out first.",
    );
  });

  it("keeps working the month out within reach, in the menu", async () => {
    const user = userEvent.setup();
    mount();
    expect(
      screen.queryByRole("button", { name: "Work out December" }),
    ).toBeNull();
    await user.click(screen.getByRole("button", { name: "Overtime actions" }));
    await user.click(
      screen.getByRole("menuitem", { name: "Work out December again" }),
    );
    await waitFor(() => expect(workOut).toHaveBeenCalledWith("2026-12"));
  });

  it("goes back to working the month out once only a long day is left", () => {
    state.rows = [
      row("long", { atCap: true }),
      row("mine", { employeeId: "emp-hr" }),
    ];
    mount();
    expect(screen.queryByRole("button", { name: /^Approve \d/ })).toBeNull();
    expect(
      screen.getByRole("button", { name: "Work out December" }),
    ).toBeInTheDocument();
  });

  it("is not offered to somebody who may only read the money", () => {
    state.granted = new Set(["VIEW_SALARIES", "RUN_PAYROLL"]);
    mount();
    expect(screen.queryByRole("button", { name: /^Approve/ })).toBeNull();
  });

  it("says why some are still waiting instead of saying it is done", async () => {
    approveMany.mockResolvedValue(["Set Ada's monthly pay first."]);
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("button", { name: /^Approve 6h/ }));
    expect(
      await screen.findByText(/Some are still waiting\. Set Ada's monthly pay/),
    ).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("the list under it", () => {
  it("is counted in full, so the figure is the month's and not a page's", () => {
    mount();
    expect(screen.getByText("Waiting for approval")).toBeInTheDocument();
    expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(
      7,
    );
  });
});

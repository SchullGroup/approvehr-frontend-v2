import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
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
  onPayroll: [] as unknown[],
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
      onPayroll: state.onPayroll,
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
  state.onPayroll = [];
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

/**
 * A company that types its hours on the payroll had payslips carrying overtime and
 * a page saying there was none.
 */
describe("overtime entered on the payroll", () => {
  const typed = {
    run: { id: "run-dec", period: "2026-12", sequence: 1, label: null },
    employeeId: "emp-ada",
    name: "Ada Okafor",
    minutes: 1_260,
    kind: "WEEKDAY",
    amountKobo: 4_142_471,
  };

  it("fills a month with nothing else in it, and leads to its payroll", () => {
    state.rows = [];
    state.onPayroll = [typed];
    mount();
    expect(screen.queryByText(/^No overtime for/)).toBeNull();
    const table = within(
      screen.getByRole("table", { name: /entered on the payroll/i }),
    );
    expect(
      screen.getByRole("heading", { name: "Entered on the payroll" }),
    ).toBeInTheDocument();
    expect(table.getByText("Ada Okafor")).toBeInTheDocument();
    expect(table.getByText("21h")).toBeInTheDocument();
    expect(
      table.getByRole("link", { name: "December 2026 payroll" }),
    ).toHaveAttribute("href", "/payroll/runs/new?period=2026-12");
    /* For reading: the payroll is what gets approved. */
    expect(table.queryByRole("button")).toBeNull();
  });

  it("opens the extra payroll the hours are on, not the month's main one", () => {
    state.onPayroll = [
      { ...typed, run: { ...typed.run, sequence: 2, label: "Bonus" } },
    ];
    mount();
    expect(screen.getAllByRole("link", { name: "Bonus" })[0]).toHaveAttribute(
      "href",
      "/payroll/runs/new?period=2026-12&run=run-dec",
    );
  });

  it("adds nothing to the figure at the top or to what is approved", () => {
    mount();
    const before = screen
      .getByText("Waiting for approval")
      .closest("section")?.textContent;
    cleanup();
    state.onPayroll = [typed];
    mount();
    expect(
      screen.getByText("Waiting for approval").closest("section")?.textContent,
    ).toBe(before);
    expect(
      screen.getByRole("button", { name: "Approve 6h for 2 people" }),
    ).toBeInTheDocument();
  });

  it("still says there is none where there is none", () => {
    state.rows = [];
    mount();
    expect(
      screen.getByText("No overtime for December 2026 yet"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Entered on the payroll")).toBeNull();
  });
});

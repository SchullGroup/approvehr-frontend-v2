import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_OVERTIME_POLICY } from "@/lib/overtime/derive";
import type { OvertimeRow } from "@/lib/store/overtime";

/**
 * Who may decide a row of overtime.
 *
 * The API refuses a decision on your own hours and on anything already on a
 * payslip, and only `APPROVE_LEAVE_ALL` may decide at all, so none of those is
 * offered: not as the button on the row, and not in its menu.
 */

vi.mock("@/lib/permissions", async (original) => ({
  ...(await original<typeof import("@/lib/permissions")>()),
  useCan: () => true,
}));

const { OvertimeList } =
  await import("@/app/(app)/people/overtime/overtime-list");

const policy = { ...DEFAULT_OVERTIME_POLICY, enabled: true };
const row = (over: Partial<OvertimeRow> = {}): OvertimeRow => ({
  id: "o1",
  employeeId: "emp-ada",
  employeeNo: "A-1",
  name: "Ada Okafor",
  onDate: "2026-12-14",
  minutes: 180,
  rawMinutes: null,
  kind: "WEEKDAY",
  rate: 1.5,
  hourlyRateKobo: 100_000,
  amountKobo: 450_000,
  status: "PENDING",
  declinedReason: null,
  onPayslip: false,
  atCap: false,
  ...over,
});

const onApprove = vi.fn();
const onDecline = vi.fn();
beforeEach(() => {
  onApprove.mockReset();
  onDecline.mockReset();
});

const mount = (
  one: OvertimeRow,
  {
    canDecide = true,
    me = "emp-hr",
  }: { canDecide?: boolean; me?: string } = {},
) => {
  render(
    <OvertimeList
      rows={[one]}
      policy={policy}
      month="December 2026"
      ownEmployeeId={me}
      canDecide={canDecide}
      busy={null}
      refused={null}
      onApprove={onApprove}
      onDecline={onDecline}
    />,
  );
  /* jsdom does not apply `sm:`, so the phone's list is in the document too. */
  const table = within(screen.getByRole("table"));
  fireEvent.click(table.getByRole("button", { name: /^Actions for/ }));
  return {
    table,
    menu: screen.getAllByRole("menuitem").map((item) => item.textContent ?? ""),
  };
};

describe("deciding a row of overtime", () => {
  it("offers Approve on the row and Decline in its menu while it is waiting", () => {
    const { table, menu } = mount(row());
    fireEvent.click(
      table.getByRole("button", { name: /^Approve Ada Okafor's overtime/ }),
    );
    expect(onApprove).toHaveBeenCalledTimes(1);
    expect(menu).toEqual(["Decline", "See their record"]);
  });

  it("lets a decision be changed until it is on a payslip", () => {
    expect(mount(row({ status: "APPROVED" })).menu).toContain("Decline");
  });

  it("offers to approve hours that were declined, and says why they were", () => {
    const { table, menu } = mount(
      row({ status: "DECLINED", declinedReason: "The plant was shut." }),
    );
    expect(menu).toContain("Approve");
    expect(table.getByText("The plant was shut.")).toBeInTheDocument();
  });

  it.each([
    ["on a payslip", row({ status: "PAID" }), {}],
    ["your own", row(), { me: "emp-ada" }],
    ["somebody else's to decide", row(), { canDecide: false }],
  ])("offers no decision on hours that are %s", (_name, one, who) => {
    const { table, menu } = mount(one, who);
    expect(table.queryByRole("button", { name: /^Approve/ })).toBeNull();
    expect(menu).toEqual(["See their record"]);
  });

  it("asks about a day held at the most, with a way to that day", () => {
    const { table } = mount(
      row({ minutes: 360, rawMinutes: 1200, atCap: true }),
    );
    expect(
      table.getByText(/The clock said 20h, held at 6 hours\./),
    ).toBeInTheDocument();
    expect(
      table.getByRole("link", { name: "Check the clock-out" }),
    ).toHaveAttribute("href", "/people/attendance/history?date=2026-12-14");
  });
});

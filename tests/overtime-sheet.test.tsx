/**
 * Overtime typed by a head of department (Kene, 23 Dec 2026): a name, a box for
 * the hours, and one button that sends the month for approval.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { DEFAULT_OVERTIME_POLICY } from "@/lib/overtime/derive";

const { sheet, sendSheet } = vi.hoisted(() => ({
  sheet: vi.fn(),
  sendSheet: vi.fn(),
}));
vi.mock("@/lib/api/overtime", async (original) => {
  const actual = await original<typeof import("@/lib/api/overtime")>();
  return {
    ...actual,
    overtimeApi: { ...actual.overtimeApi, sheet, sendSheet },
  };
});

import {
  OvertimeSheet,
  columnsFor,
  minutesFrom,
} from "@/app/(app)/people/overtime/overtime-sheet";

const policy = { ...DEFAULT_OVERTIME_POLICY, enabled: true, manualEntry: true };
const person = (name: string, over = {}) => ({
  employeeId: name.toLowerCase(),
  name,
  department: { id: "d", name: "Plant" },
  weekdayMinutes: 0,
  weekendMinutes: 0,
  holidayMinutes: 0,
  status: null,
  declinedReason: null,
  ...over,
});
const answer = (over = {}) => ({
  closed: false,
  needsApproval: true,
  people: [
    person("Ada"),
    person("Bola", {
      weekdayMinutes: 120,
      holidayMinutes: 60,
      status: "PENDING",
    }),
  ],
  ...over,
});

beforeEach(() => {
  sheet.mockReset().mockResolvedValue(answer());
  sendSheet
    .mockReset()
    .mockResolvedValue({ people: 1, minutes: 450, approved: false });
});

describe("a box for each rate", () => {
  it("puts kinds that pay the same in one box", () => {
    expect(columnsFor(policy).map((c) => c.label)).toEqual([
      "Weekday",
      "Weekend or holiday",
    ]);
    expect(
      columnsFor({ ...policy, weekendRate: 1.5, holidayRate: 1.5 }).map(
        (c) => c.label,
      ),
    ).toEqual(["Hours"]);
  });

  it("reads half hours, and nothing as none", () => {
    expect(minutesFrom("7.5")).toBe(450);
    expect(minutesFrom("")).toBe(0);
    expect(minutesFrom(".")).toBe(0);
  });
});

describe("the sheet", () => {
  it("sends only the people whose hours changed", async () => {
    render(<OvertimeSheet period="2026-12" policy={policy} />);
    const box = await screen.findByLabelText("Weekday hours for Ada");
    const send = screen.getByRole("button", { name: "Send for approval" });
    expect(send).toBeDisabled();
    fireEvent.change(box, { target: { value: "7.5" } });
    fireEvent.click(send);
    await waitFor(() =>
      expect(sendSheet).toHaveBeenCalledWith("2026-12", [
        {
          employeeId: "ada",
          weekdayMinutes: 450,
          weekendMinutes: 0,
          holidayMinutes: 0,
        },
      ]),
    );
    expect(await screen.findByText("Sent for approval")).toBeInTheDocument();
  });

  it("shows holiday hours in the box they share with weekends", async () => {
    render(<OvertimeSheet period="2026-12" policy={policy} />);
    expect(
      await screen.findByLabelText("Weekend or holiday hours for Bola"),
    ).toHaveValue("1");
    expect(screen.getByText("Waiting")).toBeInTheDocument();
  });

  it("says why hours were turned down, beside the person", async () => {
    sheet.mockResolvedValue(
      answer({
        people: [
          person("Ada", {
            status: "DECLINED",
            declinedReason: "The plant was shut that weekend",
          }),
        ],
      }),
    );
    render(<OvertimeSheet period="2026-12" policy={policy} />);
    expect(
      await screen.findByText("The plant was shut that weekend"),
    ).toBeInTheDocument();
  });

  it("is final once the month's payroll is approved", async () => {
    sheet.mockResolvedValue(answer({ closed: true }));
    render(<OvertimeSheet period="2026-12" policy={policy} />);
    expect(
      await screen.findByLabelText("Weekday hours for Ada"),
    ).toBeDisabled();
    expect(screen.queryByRole("button", { name: /approval|Save/ })).toBeNull();
  });
});

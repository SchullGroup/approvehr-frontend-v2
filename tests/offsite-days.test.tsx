/**
 * Working away, such as offshore: nowhere to clock in, so HR gives the dates. They count as days
 * at work, and a bonus for each one goes on the payslip by itself.
 *
 * The rule that matters: days in a month whose payroll is approved were either paid another way or
 * are still owed. Only a person knows which, so the form asks, with neither chosen for them.
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  daysBetween,
  daysToAnswerFor,
  stayPhase,
} from "@/app/(app)/people/attendance/offsite-days";
import { groupDay } from "@/app/(app)/people/attendance/day-groups";
import { OffsitePanel } from "@/app/(app)/people/attendance/offsite-panel";

const api = vi.hoisted(() => ({
  list: vi.fn(),
  add: vi.fn(),
  change: vi.fn(),
  remove: vi.fn(),
}));
const can = vi.hoisted(() => ({ pay: true }));

vi.mock("@/lib/api/offsite", () => ({ offsiteApi: api }));
vi.mock("@/lib/permissions", () => ({
  useCan: () => can.pay,
  usePermissions: () => ({ can: () => can.pay, loading: false }),
}));
vi.mock("@/lib/store/session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/store/session")>()),
  useSession: () => ({ isConnected: true }),
}));
vi.mock("@/lib/store/employees-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/store/employees-api")>()),
  useEmployeeDirectory: () => ({
    loading: false,
    employees: [
      { id: "e1", firstName: "Ada", lastName: "Obi", jobTitle: "Welder" },
      { id: "e2", firstName: "Bola", lastName: "Eze", jobTitle: "Rigger" },
    ],
  }),
}));

const stay = (over = {}) => ({
  id: "s1",
  employeeId: "e1",
  name: "Ada Obi",
  jobTitle: "Welder",
  department: null,
  place: "Offshore",
  startDate: "2026-06-01",
  endDate: "2026-06-22",
  dailyBonusKobo: 1_500_000,
  paidDays: 0,
  settledDays: 0,
  ...over,
});

const TODAY = "2026-06-10";
const date = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const pick = async (name: string) => {
  await userEvent.click(screen.getByRole("combobox", { name: /Who/ }));
  await userEvent.click(screen.getByRole("option", { name: new RegExp(name) }));
};

beforeEach(() => {
  vi.clearAllMocks();
  can.pay = true;
  api.list.mockResolvedValue({ stays: [], approvedThrough: "2026-05-31" });
  api.add.mockResolvedValue([stay()]);
  api.change.mockResolvedValue(stay());
  api.remove.mockResolvedValue(undefined);
});

describe("the days", () => {
  it("counts both ends", () => {
    expect(daysBetween("2026-06-01", "2026-06-22")).toBe(22);
    expect(daysBetween("2026-06-02", "2026-06-01")).toBe(0);
  });
  it("knows who is away now, going, and back", () => {
    expect(stayPhase(stay(), TODAY)).toBe("now");
    expect(stayPhase(stay({ endDate: null }), TODAY)).toBe("now");
    expect(stayPhase(stay({ startDate: "2026-06-11" }), TODAY)).toBe("next");
    expect(stayPhase(stay({ endDate: "2026-06-09" }), TODAY)).toBe("past");
  });
  it("asks only about days in an approved month that nothing has paid", () => {
    const dates = { startDate: "2026-05-25", endDate: "2026-06-05" };
    expect(daysToAnswerFor(dates, "2026-05-31", null)).toBe(7);
    expect(daysToAnswerFor(dates, "2026-04-30", null)).toBe(0);
    expect(daysToAnswerFor(dates, null, null)).toBe(0);
    expect(
      daysToAnswerFor(dates, "2026-05-31", { paidDays: 4, settledDays: 3 }),
    ).toBe(0);
  });
  it("puts them in their own group for the day, not under Not in", () => {
    const away = {
      employeeId: "e1",
      status: "PRESENT",
      clockIn: null,
      offsite: { place: "Offshore", until: null },
    };
    const day = groupDay([away] as never, {
      date: TODAY,
      now: "09:30",
      rota: { onRota: new Set(), shifts: new Map() } as never,
    });
    expect(day.site).toHaveLength(1);
    expect(day.missing).toHaveLength(0);
  });
});

describe("working away", () => {
  it("adds one set of dates for several people, and says what each is owed", async () => {
    render(<OffsitePanel today={TODAY} />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Add dates" }),
    );
    await pick("Ada Obi");
    await pick("Bola Eze");
    date(/^First day/, "2026-06-01");
    date(/^Last day/, "2026-06-22");
    date(/^Bonus for each day/, "15000");
    expect(screen.getByText("22 days, ₦330,000.00 each")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(api.add).toHaveBeenCalledWith({
        employeeIds: ["e1", "e2"],
        place: "Offshore",
        startDate: "2026-06-01",
        endDate: "2026-06-22",
        dailyBonusKobo: 1_500_000,
      }),
    );
  });

  it("will not guess whether days in an approved month were already paid", async () => {
    render(<OffsitePanel today={TODAY} />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Add dates" }),
    );
    await pick("Ada Obi");
    date(/^First day/, "2026-05-10");
    date(/^Last day/, "2026-05-31");
    date(/^Bonus for each day/, "15000");
    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toBeDisabled();
    for (const choice of screen.getAllByRole("radio")) {
      expect(choice).not.toBeChecked();
    }
    await userEvent.click(screen.getByRole("radio", { name: /already paid/ }));
    await userEvent.click(save);
    await waitFor(() =>
      expect(api.add).toHaveBeenCalledWith(
        expect.objectContaining({ alreadyPaid: true }),
      ),
    );
  });

  it("does not ask about pay, or send any, for somebody who may not see it", async () => {
    can.pay = false;
    render(<OffsitePanel today={TODAY} />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Add dates" }),
    );
    expect(screen.queryByLabelText(/^Bonus/)).toBeNull();
    await pick("Ada Obi");
    date(/^First day/, "2026-05-10");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(api.add).toHaveBeenCalledTimes(1));
    expect(api.add.mock.calls[0]![0]).not.toHaveProperty("dailyBonusKobo");
  });

  it("lists who is away, and offers no Remove once payroll has paid the days", async () => {
    api.list.mockResolvedValue({
      stays: [stay({ paidDays: 9 })],
      approvedThrough: null,
    });
    render(<OffsitePanel today={TODAY} />);
    expect(await screen.findByText("Away now")).toBeInTheDocument();
    expect(screen.getByText("22 days")).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Actions for Ada Obi" }),
    );
    expect(await screen.findByText("Change dates")).toBeInTheDocument();
    expect(screen.queryByText("Remove")).toBeNull();
  });
});

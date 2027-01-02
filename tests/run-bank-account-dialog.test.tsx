/**
 * What is missing on a payroll is asked for one person at a time, over the
 * payroll. It was a card of warnings, with a link out to the person's record
 * and back for each of them (U84, and owner direction, 23 Dec 2026).
 */
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/components/payments/account-verification", () => ({
  AccountVerificationHint: () => null,
}));
vi.mock("@/lib/store/grades", () => ({
  useGrades: () => ({ on: false, rows: [] }),
}));

import {
  SortOutDialog,
  type Need,
  type PersonToSort,
} from "@/app/(app)/payroll/runs/new/sort-out";

const person = (name: string, ...needs: Need[]): PersonToSort => ({
  employeeId: name,
  name,
  department: "Finance",
  needs,
});

const acts = {
  onSave: vi.fn(),
  onLeaveOff: vi.fn(),
  onChanged: vi.fn(),
  onClose: vi.fn(),
};
const approve = vi.fn();
const rate = {
  workingDays: 30,
  partsKobo: [],
  besidesKobo: 0,
  dailyRateKobo: 1_500_000,
  paidByDay: true,
  daysAtWork: 19,
};
const daysOf = vi.fn();

const draw = (
  people: PersonToSort[],
  over: Partial<Parameters<typeof SortOutDialog>[0]> = {},
) =>
  render(
    <SortOutDialog
      open
      people={people}
      canEdit
      period="2026-06-01"
      daysOf={daysOf}
      updating={false}
      next={{ label: "Approve payroll", onSelect: approve }}
      {...acts}
      {...over}
    />,
  );

const press = (name: string) =>
  userEvent.click(screen.getByRole("button", { name }));
const type = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
async function chooseBank(name: string) {
  await userEvent.click(screen.getByRole("combobox", { name: /^Bank/ }));
  await userEvent.click(screen.getByRole("option", { name }));
}

beforeEach(() => {
  vi.clearAllMocks();
  acts.onSave.mockResolvedValue(undefined);
  acts.onLeaveOff.mockResolvedValue(undefined);
  daysOf.mockResolvedValue(rate);
});

describe("sorting people out on a payroll", () => {
  it("asks about one person, saves them, and goes to the next", async () => {
    draw([person("Ada Eze", "bank"), person("Bola Obi", "bank")]);
    expect(screen.getByText("Ada Eze")).toBeInTheDocument();
    expect(screen.queryByText("Bola Obi")).toBeNull();

    const save = screen.getByRole("button", { name: "Save and next" });
    expect(save).toBeDisabled();
    await chooseBank("Access Bank");
    type(/^Account number/, "012345678");
    expect(save).toBeDisabled();
    type(/^Account number/, "0123456789");
    await userEvent.click(save);

    expect(acts.onSave).toHaveBeenCalledWith(
      "Ada Eze",
      { bankName: "Access Bank", bankAccount: "0123456789" },
      null,
    );
    expect(await screen.findByText("Bola Obi")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Account number/)).toHaveValue("");
    /* Working it out again waits for the last person. */
    expect(acts.onChanged).not.toHaveBeenCalled();
  });

  it("leaves somebody off with one press, then offers what is next", async () => {
    draw([person("Ada Eze", "bank")]);
    await press("Leave off this payroll");
    expect(acts.onLeaveOff).toHaveBeenCalledWith(
      "Ada Eze",
      expect.stringContaining("No account number"),
    );
    expect(await screen.findByText("That is everybody")).toBeInTheDocument();
    expect(acts.onChanged).toHaveBeenCalledTimes(1);
    await press("Approve payroll");
    expect(approve).toHaveBeenCalledTimes(1);
  });

  it("keeps what was typed and says why when the save is refused", async () => {
    acts.onSave.mockRejectedValue(new Error("That account is not valid."));
    draw([person("Ada Eze", "bank")]);
    await chooseBank("Access Bank");
    type(/^Account number/, "0123456789");
    await press("Save");
    expect(
      await screen.findByText("That account is not valid."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/^Account number/)).toHaveValue("0123456789");
    expect(acts.onChanged).not.toHaveBeenCalled();
  });

  it("uses one state for everybody else who needs only that", async () => {
    draw([
      person("Ada Eze", "state"),
      person("Bola Obi", "state"),
      person("Chidi Nwosu", "state"),
    ]);
    await userEvent.selectOptions(
      screen.getByLabelText(/^State they pay tax in/),
      "Lagos",
    );
    await press("Use Lagos for the other 2 too");
    expect(await screen.findByText("3 updated")).toBeInTheDocument();
    expect(acts.onSave).toHaveBeenCalledTimes(3);
  });

  it("can only leave people off for somebody who cannot edit records", () => {
    draw([person("Ada Eze", "bank")], { canEdit: false });
    expect(screen.queryByLabelText(/^Account number/)).toBeNull();
    expect(screen.queryByRole("button", { name: /^Save/ })).toBeNull();
    expect(
      screen.getByRole("button", { name: "Leave off this payroll" }),
    ).toBeEnabled();
  });

  it("asks somebody paid by the day only for their days, from the days they were at work", async () => {
    draw([person("Ada Eze", "days")]);
    const box = await screen.findByLabelText(/^Days worked this month/);
    await waitFor(() => expect(box).toHaveValue("19"));
    expect(screen.getByRole("status")).toHaveTextContent("₦285,000.00");
    fireEvent.change(box, { target: { value: "31" } });
    expect(screen.getByText("This month has 30 days.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    fireEvent.change(box, { target: { value: "20" } });
    await press("Save");
    expect(acts.onSave).toHaveBeenCalledWith("Ada Eze", {}, 20);
  });

  it("lets whoever runs payroll enter days without editing records", async () => {
    draw([person("Ada Eze", "days")], { canEdit: false });
    expect(
      await screen.findByLabelText(/^Days worked this month/),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();
  });

  it("sets a day rate and the days together", async () => {
    daysOf.mockRejectedValue(new Error("no pay yet"));
    draw([person("Ada Eze", "pay")]);
    expect(screen.queryByLabelText(/^Days worked/)).toBeNull();
    await userEvent.click(screen.getByRole("radio", { name: "Day" }));
    type(/^Gross pay a day/, "15,000");
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    type(/^Days worked this month/, "22");
    await press("Save");
    expect(acts.onSave).toHaveBeenCalledWith(
      "Ada Eze",
      { dailyRate: 15000 },
      22,
    );
  });

  it("starts blank each time it opens", async () => {
    function Page() {
      const [open, setOpen] = useState(true);
      return (
        <>
          <button onClick={() => setOpen((was) => !was)}>toggle</button>
          <SortOutDialog
            {...acts}
            open={open}
            people={[person("Ada Eze", "bank")]}
            canEdit
            period="2026-06-01"
            daysOf={daysOf}
            updating={false}
            next={null}
          />
        </>
      );
    }
    render(<Page />);
    type(/^Account number/, "0123456789");
    const toggle = screen.getByText("toggle");
    fireEvent.click(toggle);
    fireEvent.click(toggle);
    expect(await screen.findByLabelText(/^Account number/)).toHaveValue("");
  });
});

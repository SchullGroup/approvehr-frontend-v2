import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { RunException } from "@/lib/api/payroll";
import {
  CheckPeopleDialog,
  peopleToCheck,
} from "@/app/(app)/payroll/runs/new/check-people";

/**
 * What payroll knew and did not say (HR tester, 24 Dec 2026).
 *
 * A man whose last day was in November was still being paid in February, and the only sign was a
 * small mark inside his own panel.
 */

const raised = (
  code: string,
  employeeId: string | null,
  message: string,
): RunException => ({
  id: `${code}-${employeeId ?? "run"}`,
  severity: "WARNING",
  code,
  employeeId,
  message,
});

const who = (id: string) =>
  id === "gone-already" ? null : { name: `Name ${id}`, department: "Finance" };

const exceptions = [
  raised("exit_last_day_passed", "musa", "Musa left on 14 Nov 2026."),
  raised("paid_nothing", "lawal", "Lawal is paid nothing this month."),
  raised("pay_ran_out", "lawal", "₦10 is still owed."),
  raised("overtime_entered_by_hand", "ada", "Somebody typed this."),
  raised("nhf_not_deducted", null, "Not about a person."),
  raised("paid_nothing", "gone-already", "Not on this payroll."),
];

describe("peopleToCheck", () => {
  it("keeps what somebody should see, one entry a person", () => {
    const people = peopleToCheck(exceptions, who, new Set());
    expect(
      people.map((row) => [row.employeeId, row.notes.length, row.gone]),
    ).toEqual([
      ["musa", 1, true],
      ["lawal", 2, false],
    ]);
  });

  it("drops a person once looked at, until something new is said about them", () => {
    const [musa] = peopleToCheck(exceptions, who, new Set());
    const looked = new Set([musa!.key]);
    expect(
      peopleToCheck(exceptions, who, looked).map((row) => row.employeeId),
    ).toEqual(["lawal"]);
    const more = [
      ...exceptions,
      raised("paid_nothing", "musa", "Paid nothing."),
    ];
    expect(
      peopleToCheck(more, who, looked).map((row) => row.employeeId),
    ).toEqual(["musa", "lawal"]);
  });
});

describe("CheckPeopleDialog", () => {
  function setup(canEdit = true) {
    const spies = {
      onClose: vi.fn(),
      onLooked: vi.fn(),
      onChangePay: vi.fn(),
      onLeaveOff: vi.fn<(id: string) => Promise<void>>(() => Promise.resolve()),
      onChanged: vi.fn(),
    };
    render(
      <CheckPeopleDialog
        open
        people={peopleToCheck(exceptions, who, new Set())}
        canEdit={canEdit}
        {...spies}
      />,
    );
    return { ...spies, user: userEvent.setup() };
  }

  it("goes through them one at a time, and works the payroll out once at the end", async () => {
    const { user, onLeaveOff, onChanged, onLooked, onClose } = setup();
    expect(screen.getByText("Name musa")).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: "Leave off this payroll" }),
    );
    expect(await screen.findByText("Name lawal")).toBeInTheDocument();
    expect(onLeaveOff).toHaveBeenCalledWith("musa");
    expect(onChanged).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Looks right" }));
    expect(onLooked).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    expect(onClose).toHaveBeenCalled();
  });

  it("opens their pay when it is the pay that is wrong", async () => {
    const { user, onChangePay, onClose } = setup();
    await user.click(screen.getByRole("button", { name: "Keep them on" }));
    await user.click(screen.getByRole("button", { name: "Change their pay" }));
    expect(onChangePay).toHaveBeenCalledWith("lawal");
    expect(onClose).toHaveBeenCalled();
  });

  it("lets an approver read each one without changing anything", () => {
    setup(false);
    expect(
      screen.queryByRole("button", { name: "Leave off this payroll" }),
    ).toBeNull();
    expect(
      screen.getByRole("button", { name: "Looks right" }),
    ).toBeInTheDocument();
  });
});

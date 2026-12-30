import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  StartExtraDialog,
  type ExtraPayroll,
} from "@/app/(app)/payroll/runs/new/start-extra";

/**
 * Paying a few people outside the month's payroll (HR tester, 24 Dec 2026).
 *
 * It used to start a second payroll for the whole company and then ask who to take off. Cancelling
 * the question left everybody ready to be paid twice.
 */

const people = Array.from({ length: 10 }, (_, i) => ({
  employeeId: `p${String(i)}`,
  name: `Person ${String(i)}`,
  employeeNo: `EMP-00${String(i)}`,
}));

function setup(answer: string | null = null, me: string | null = null) {
  const onStart = vi.fn<(input: ExtraPayroll) => Promise<string | null>>(() =>
    Promise.resolve(answer),
  );
  const onClose = vi.fn();
  render(
    <StartExtraDialog
      people={people}
      payDate="2026-12-28"
      me={me}
      bonuses
      onClose={onClose}
      onStart={onStart}
    />,
  );
  return { onStart, onClose, user: userEvent.setup() };
}

const next = () => screen.getByRole("button", { name: "Continue" });

describe("StartExtraDialog", () => {
  it("starts with nobody chosen, and makes nothing when it is closed", async () => {
    const { onStart, onClose, user } = setup();
    expect(screen.getByText("0 of 10 chosen")).toBeInTheDocument();
    expect(next()).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalled();
    expect(onStart).not.toHaveBeenCalled();
  });

  it("asks who, then what for, and starts it for them alone", async () => {
    const { onStart, onClose, user } = setup();
    await user.type(screen.getByLabelText("Search people"), "emp-003");
    await user.click(screen.getByRole("checkbox", { name: /Person 3/ }));
    await user.click(next());

    expect(screen.getByText("Pay Person 3")).toBeInTheDocument();
    await user.type(screen.getByLabelText(/What is it for/), "Spot bonus");
    await user.type(screen.getByLabelText(/Amount/), "100,000");
    expect(onStart).not.toHaveBeenCalled();
    await user.click(next());

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onStart).toHaveBeenCalledWith({
      employeeIds: ["p3"],
      payDate: "2026-12-28",
      label: "Spot bonus",
      amountKobo: 10_000_000,
    });
  });

  it("stays open and says why when it is refused", async () => {
    const { onStart, onClose, user } = setup("Approve December first.");
    await user.click(screen.getByRole("checkbox", { name: /Person 1/ }));
    await user.click(next());
    await user.click(next());
    /* Named even when nobody named it, so it is not a second "December 2026". */
    expect(onStart.mock.calls[0]?.[0].label).toBe("Extra pay");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Approve December first.",
    );
    expect(onClose).not.toHaveBeenCalled();
  });
});

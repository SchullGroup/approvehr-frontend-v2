import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ChoosePaidDialog } from "@/components/payroll/choose-paid-dialog";

/**
 * Choosing who is paid on an extra payroll.
 *
 * An extra payroll starts with everybody on it, and the reason to make one is
 * usually to pay one person. So the list has to get from "everybody" to "just
 * them" in a few presses, write nothing until the button is pressed, leave
 * exactly the unticked people off and, when somebody does not go through, say
 * who and keep them unticked so pressing it again is the retry.
 */

const people = [
  { employeeId: "a", name: "Ada Obi", employeeNo: "EMP-001" },
  { employeeId: "b", name: "Bola Ade", employeeNo: "EMP-002" },
  { employeeId: "c", name: "Chike Eze", employeeNo: "EMP-003" },
];

function setup(
  leaveOff: (id: string) => Promise<unknown> = () => Promise.resolve(),
) {
  const onDone = vi.fn();
  const onClose = vi.fn();
  const leave = vi.fn(leaveOff);
  render(
    <ChoosePaidDialog
      open
      onClose={onClose}
      people={people}
      leaveOff={leave}
      onDone={onDone}
    />,
  );
  return { leave, onDone, onClose };
}

describe("ChoosePaidDialog", () => {
  it("starts with everybody ticked and nothing to press", () => {
    setup();
    expect(screen.getByText("3 of 3 ticked")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pay 3 people" })).toBeDisabled();
  });

  it("will not leave everybody off", async () => {
    const user = userEvent.setup();
    setup();
    await user.click(screen.getByRole("button", { name: "Untick everyone" }));
    expect(screen.getByText("0 of 3 ticked")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Tick at least one" }),
    ).toBeDisabled();
  });

  it("leaves off everybody who is not ticked, and only them", async () => {
    const user = userEvent.setup();
    const { leave, onDone } = setup();

    await user.click(screen.getByRole("button", { name: "Untick everyone" }));
    await user.click(screen.getByRole("checkbox", { name: /Bola Ade/ }));
    await user.click(screen.getByRole("button", { name: "Pay 1 person" }));

    await waitFor(() =>
      expect(onDone).toHaveBeenCalledWith({ leftOff: 2, failed: 0 }),
    );
    expect(leave.mock.calls.map(([id]) => id)).toEqual(["a", "c"]);
  });

  it("writes nothing until the button is pressed", async () => {
    const user = userEvent.setup();
    const { leave } = setup();
    await user.click(screen.getByRole("button", { name: "Untick everyone" }));
    await user.click(screen.getByRole("checkbox", { name: /Ada Obi/ }));
    expect(leave).not.toHaveBeenCalled();
  });

  it("finds somebody by name or staff number", async () => {
    const user = userEvent.setup();
    setup();
    await user.type(screen.getByLabelText("Search people"), "emp-003");
    expect(
      screen.getByRole("checkbox", { name: /Chike Eze/ }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("checkbox", { name: /Ada Obi/ }),
    ).not.toBeInTheDocument();
  });

  it("says who did not go through and keeps only them unticked", async () => {
    const user = userEvent.setup();
    const { onDone } = setup((id) =>
      id === "c" ? Promise.reject(new Error("no")) : Promise.resolve(),
    );

    await user.click(screen.getByRole("button", { name: "Untick everyone" }));
    await user.click(screen.getByRole("checkbox", { name: /Ada Obi/ }));
    await user.click(screen.getByRole("button", { name: "Pay 1 person" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Chike Eze");
    /* Bola went through; Chike is the only one still to try. */
    expect(onDone).toHaveBeenCalledWith({ leftOff: 1, failed: 1 });
    expect(screen.getByText("2 of 3 ticked")).toBeInTheDocument();
    expect(
      screen.getByRole("checkbox", { name: /Chike Eze/ }),
    ).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: /Bola Ade/ })).toBeChecked();
  });
});

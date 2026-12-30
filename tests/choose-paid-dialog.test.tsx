import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ChoosePaidDialog } from "@/components/payroll/choose-paid-dialog";

/**
 * Choosing who is paid on an extra payroll that exists.
 *
 * Whoever is on it is ticked. One list takes people off and puts people on, writes nothing until
 * Save, changes exactly the ones that moved and, when somebody does not go through, says who and
 * tries only them again.
 */

const people = [
  { employeeId: "a", name: "Ada Obi", employeeNo: "EMP-001", on: true },
  { employeeId: "b", name: "Bola Ade", employeeNo: "EMP-002", on: true },
  { employeeId: "c", name: "Chike Eze", employeeNo: "EMP-003", on: false },
];

function setup(
  leaveOff: (id: string) => Promise<unknown> = () => Promise.resolve(),
) {
  const onDone = vi.fn();
  const onClose = vi.fn();
  const leave = vi.fn(leaveOff);
  const putBack = vi.fn<(id: string) => Promise<void>>(() => Promise.resolve());
  render(
    <ChoosePaidDialog
      onClose={onClose}
      people={people}
      leaveOff={leave}
      putBack={putBack}
      onDone={onDone}
    />,
  );
  return { leave, putBack, onDone, onClose };
}

const box = (name: RegExp) => screen.getByRole("checkbox", { name });
const save = () => screen.getByRole("button", { name: "Save" });

describe("ChoosePaidDialog", () => {
  it("starts with whoever is on it ticked, and nobody else", () => {
    setup();
    expect(screen.getByText("2 of 3 chosen")).toBeInTheDocument();
    expect(box(/Ada Obi/)).toBeChecked();
    expect(box(/Chike Eze/)).not.toBeChecked();
  });

  it("will not leave everybody off", async () => {
    const user = userEvent.setup();
    setup();
    await user.click(box(/Ada Obi/));
    await user.click(box(/Bola Ade/));
    expect(save()).toBeDisabled();
  });

  it("changes exactly the people who moved, both ways, and only on Save", async () => {
    const user = userEvent.setup();
    const { leave, putBack, onDone, onClose } = setup();
    await user.click(box(/Bola Ade/));
    await user.click(box(/Chike Eze/));
    expect(leave).not.toHaveBeenCalled();
    expect(putBack).not.toHaveBeenCalled();

    await user.click(save());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(leave.mock.calls).toEqual([["b"]]);
    expect(putBack.mock.calls).toEqual([["c"]]);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("says who did not go through and tries only them again", async () => {
    const user = userEvent.setup();
    let refuse = true;
    const { leave, putBack, onClose } = setup(() =>
      refuse ? Promise.reject(new Error("no")) : Promise.resolve(),
    );
    await user.click(box(/Ada Obi/));
    await user.click(box(/Chike Eze/));
    await user.click(save());

    expect(await screen.findByRole("alert")).toHaveTextContent("Ada Obi");
    expect(onClose).not.toHaveBeenCalled();

    refuse = false;
    await user.click(save());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(leave.mock.calls).toEqual([["a"], ["a"]]);
    expect(putBack).toHaveBeenCalledTimes(1);
  });
});

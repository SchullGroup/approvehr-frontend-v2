import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { DepartmentScope } from "@/components/performance/department-scope";

const all = [
  { id: "d-sales", name: "Sales" },
  { id: "d-support", name: "Support" },
];

const mount = (
  over: Partial<Parameters<typeof DepartmentScope>[0]> = {},
  onSave = vi.fn().mockResolvedValue(null),
) => {
  render(
    <DepartmentScope
      name="Core"
      value={[]}
      offered={all}
      known={all}
      disabled={false}
      onSave={onSave}
      {...over}
    />,
  );
  return onSave;
};

/**
 * The control that says which departments something is asked of, and changes it. It decides no rule of
 * the product: it offers what it is given and shows the server's sentence when a write is refused.
 */
describe("the department control", () => {
  it("starts blank every time it opens, so what was ticked and cancelled is not ticked the next time", async () => {
    const user = userEvent.setup();
    mount();
    const open = () =>
      user.click(
        screen.getByRole("button", {
          name: "All departments, departments for Core",
        }),
      );
    await open();
    await user.click(screen.getByLabelText("Sales"));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await open();
    expect(screen.getByLabelText("Sales")).not.toBeChecked();
    expect(screen.getByLabelText("All departments")).toBeChecked();
  });

  it("unticks every department when All departments is ticked, and All when a department is", async () => {
    const user = userEvent.setup();
    mount({ value: ["d-sales"] });
    await user.click(
      screen.getByRole("button", { name: "Sales, departments for Core" }),
    );
    expect(screen.getByLabelText("All departments")).not.toBeChecked();
    await user.click(screen.getByLabelText("All departments"));
    expect(screen.getByLabelText("Sales")).not.toBeChecked();
    await user.click(screen.getByLabelText("Support"));
    expect(screen.getByLabelText("All departments")).not.toBeChecked();
  });

  it("closes once the write went in, and stays open with the sentence when it was refused", async () => {
    const user = userEvent.setup();
    const onSave = vi
      .fn()
      .mockResolvedValueOnce("That was refused.")
      .mockResolvedValueOnce(null);
    mount({}, onSave);
    await user.click(
      screen.getByRole("button", {
        name: "All departments, departments for Core",
      }),
    );
    await user.click(screen.getByLabelText("Sales"));
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("That was refused.")).toBeInTheDocument();
    /* A dialog told to close stays in the page for its exit animation, so wait it out: only one that
       is still open after that was kept open. */
    await new Promise((resolve) => setTimeout(resolve, 450));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByLabelText("Sales")).toBeChecked();
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(onSave).toHaveBeenLastCalledWith(["d-sales"]);
  });

  it("keeps a department that is on the list but no longer offered, ticked and named as not listed", async () => {
    const user = userEvent.setup();
    mount({ value: ["d-gone"], offered: [all[0]!] });
    await user.click(
      screen.getByRole("button", { name: /departments for Core$/ }),
    );
    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByLabelText("A department that is not listed"),
    ).toBeChecked();
  });

  it("cannot be opened while disabled, and says why a child is offered fewer", () => {
    mount({ disabled: true, reason: "Core is asked of Sales only." });
    expect(
      screen.getByRole("button", {
        name: "All departments, departments for Core",
      }),
    ).toBeDisabled();
    expect(
      screen.getByText("Core is asked of Sales only."),
    ).toBeInTheDocument();
  });
});

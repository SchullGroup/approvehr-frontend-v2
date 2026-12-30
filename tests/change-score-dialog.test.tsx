import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A score is changed on the scale it is read on. The API keeps basis points, so
 * what is typed is turned into them once, and a score left as it was keeps the
 * exact figure it had.
 */
const calibrate = vi.fn(() => Promise.resolve());

vi.mock("@/lib/permissions", () => ({ useCan: () => false }));
vi.mock("@/lib/store/performance", () => ({
  useCycleMutations: () => ({ calibrate, clearCalibration: vi.fn() }),
  useReviewFlag: () => ({ flag: null }),
}));

const { CalibrateDialog } =
  await import("@/components/performance/calibrate-dialog");

const open = () =>
  render(
    <CalibrateDialog
      open
      onClose={() => undefined}
      onChanged={() => undefined}
      cycleId="c1"
      employeeId="e1"
      employeeName="Ada Obi"
      computedBp={5822}
      existing={null}
    />,
  );

beforeEach(() => calibrate.mockClear());
afterEach(cleanup);

describe("changing a score", () => {
  it("opens on the score out of 5, and saves what was typed", async () => {
    open();
    const user = userEvent.setup();
    const field = screen.getByLabelText(/New score/);
    expect(field).toHaveValue("3.3");
    await user.clear(field);
    await user.type(field, "3.4");
    await user.type(screen.getByLabelText(/Why/), "Agreed at the meeting");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(calibrate).toHaveBeenCalledWith("c1", "e1", {
      calibratedBp: 6000,
      reason: "Agreed at the meeting",
    });
  });

  it("keeps the exact figure when the score is left as it was", async () => {
    open();
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/Why/), "Agreed at the meeting");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(calibrate).toHaveBeenCalledWith(
      "c1",
      "e1",
      expect.objectContaining({ calibratedBp: 5822 }),
    );
  });

  it("refuses a figure off the scale, and says what one looks like", async () => {
    open();
    const user = userEvent.setup();
    const field = screen.getByLabelText(/New score/);
    await user.clear(field);
    await user.type(field, "60");
    await user.type(screen.getByLabelText(/Why/), "Agreed at the meeting");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(calibrate).not.toHaveBeenCalled();
    expect(
      screen.getByText("Give a score from 1.0 to 5.0, like 3.4."),
    ).toBeInTheDocument();
  });
});

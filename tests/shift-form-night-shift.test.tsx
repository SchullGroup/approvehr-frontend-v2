import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ShiftCatalogue } from "@/app/(app)/people/shifts/shift-catalogue";
import { ToastProvider } from "@/components/ui";

/**
 * The rota's shift form already takes a night shift: an end earlier than the
 * start is the next morning, and the API derives `crossesMidnight` from the two
 * times. What is pinned is the one quiet line that says so, in the same words the
 * schedule and special-day forms use.
 */

vi.mock("@/lib/store/shifts", () => ({
  useShiftMutations: () => ({
    createShift: vi.fn(),
    updateShift: vi.fn(),
    archiveShift: vi.fn(),
    createPattern: vi.fn(),
    updatePattern: vi.fn(),
  }),
}));

const open = async () => {
  const user = userEvent.setup();
  render(
    <ToastProvider>
      <ShiftCatalogue shifts={[]} patterns={[]} editable onChanged={() => {}} />
    </ToastProvider>,
  );
  // The empty list and the card header each offer it; either opens the form.
  const [add] = screen.getAllByRole("button", { name: "Add a shift" });
  await user.click(add!);
};

describe("the shift form", () => {
  it("says nothing about the next morning for a day shift", async () => {
    await open();
    // It opens as 06:00 to 14:00.
    expect(screen.queryByText("Ends the next morning")).toBeNull();
  });

  it("says Ends the next morning, once, when the end is earlier than the start", async () => {
    await open();
    fireEvent.change(screen.getByLabelText(/^Starts/), {
      target: { value: "22:00" },
    });
    fireEvent.change(screen.getByLabelText(/^Ends/), {
      target: { value: "06:00" },
    });
    expect(screen.getAllByText("Ends the next morning")).toHaveLength(1);
  });
});

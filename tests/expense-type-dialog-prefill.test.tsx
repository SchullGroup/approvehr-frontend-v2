import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TypeModal } from "@/app/(app)/payroll/expenses/expense-types";
import type { ExpenseType } from "@/lib/store/reimbursements";

/**
 * Editing a kind of expense opens on its own values. It once opened empty, and
 * saving a new name wrote a blank limit and a receipt rule over the real ones.
 */

const fuel: ExpenseType = {
  id: "t-fuel",
  name: "Fuel",
  description: "Diesel for the generator and petrol for the pool car",
  requiresReceipt: false,
  cap: 15000,
  active: true,
  archived: false,
  claimCount: 3,
  claimable: true,
};

function open(type?: ExpenseType) {
  const onSave = vi.fn().mockResolvedValue(undefined);
  render(<TypeModal open type={type} onClose={vi.fn()} onSave={onSave} />);
  return onSave;
}
const name = () => screen.getByLabelText(/^name/i);
const limit = () => screen.getByLabelText(/limit for one claim/i);

describe("editing a kind of expense", () => {
  it("keeps the limit, the description and the receipt rule when only the name changes", async () => {
    const onSave = open(fuel);
    expect(limit()).toHaveValue("15,000.00");
    expect(screen.getByLabelText(/what it covers/i)).toHaveValue(
      fuel.description,
    );
    expect(
      screen.getByRole("switch", { name: /receipt needed/i }),
    ).not.toBeChecked();

    fireEvent.change(name(), { target: { value: "Fuel and diesel" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledWith({
      name: "Fuel and diesel",
      description: fuel.description,
      requiresReceipt: false,
      cap: 15000,
    });
  });

  it("keeps the kobo in a limit", async () => {
    const onSave = open({ ...fuel, cap: 25000.5 });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({ cap: 25000.5 }),
      ),
    );
  });

  it("starts a new one empty, with a receipt needed", () => {
    open();
    expect(name()).toHaveValue("");
    expect(limit()).toHaveValue("");
    expect(
      screen.getByRole("switch", { name: /receipt needed/i }),
    ).toBeChecked();
  });

  it("does not save a limit that is not an amount", () => {
    open(fuel);
    fireEvent.change(limit(), { target: { value: "lots" } });
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });
});

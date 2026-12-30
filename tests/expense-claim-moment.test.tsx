import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import { ClaimForm } from "@/app/(app)/payroll/expenses/claim-form";
import type { ExpenseType } from "@/lib/store/reimbursements";

/**
 * Sending a claim ends in what was sent, for how much, and stays until somebody
 * closes it. A kind's limit and receipt rule are said before it is sent.
 */

const people = [{ value: "amara", label: "Amara Nwachukwu" }];
vi.mock("@/lib/store/employees-api", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/store/employees-api")>()),
  useEmployeeSearch: () => ({
    search: () => {},
    options: people,
    pending: false,
    failed: false,
    retry: () => {},
    more: false,
  }),
}));

const kind = (over: Partial<ExpenseType>): ExpenseType => ({
  id: "t-fuel",
  name: "Fuel",
  description: null,
  requiresReceipt: false,
  cap: null,
  active: true,
  archived: false,
  claimCount: 0,
  claimable: true,
  ...over,
});
const types = [
  kind({}),
  kind({ id: "t-meals", name: "Meals", cap: 20000, requiresReceipt: true }),
];

const amount = () => screen.getByLabelText(/^amount/i);
const what = () => screen.getByLabelText(/what was it for/i);
const send = () => screen.getByRole("button", { name: "Send for approval" });

function fill(type = "t-fuel") {
  fireEvent.change(screen.getByLabelText(/kind of expense/i), {
    target: { value: type },
  });
  fireEvent.change(what(), { target: { value: "Diesel for the generator" } });
  fireEvent.change(amount(), { target: { value: "12000" } });
}

function renderForm(
  over: Partial<React.ComponentProps<typeof ClaimForm>> = {},
) {
  const onClose = vi.fn();
  const onSubmit = vi.fn().mockResolvedValue(undefined);
  render(
    <ToastProvider>
      <ClaimForm
        open
        onClose={onClose}
        types={types}
        onSubmit={onSubmit}
        {...over}
      />
    </ToastProvider>,
  );
  return { onClose, onSubmit };
}

describe("sending an expense claim", () => {
  it("ends in what was sent, and closes only on Done", async () => {
    const { onClose, onSubmit } = renderForm();
    fill();
    fireEvent.click(send());

    expect(
      await screen.findByRole("dialog", {
        name: "Your claim is sent for approval",
      }),
    ).toHaveTextContent("₦12,000.00");
    expect(onSubmit).toHaveBeenCalledOnce();
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("files it for the person chosen, and keeps them for the next one", async () => {
    const { onSubmit } = renderForm({ canFileForOthers: true });
    fireEvent.click(
      screen.getByRole("button", { name: "Claim for somebody else" }),
    );
    fill();
    expect(send()).toBeDisabled();
    fireEvent.click(screen.getByRole("combobox", { name: /who is it for/i }));
    fireEvent.click(screen.getByRole("option", { name: /Amara Nwachukwu/ }));
    fireEvent.click(send());

    await screen.findByRole("dialog", {
      name: "Amara Nwachukwu's claim is sent for approval",
    });
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ employeeId: "amara", amount: 12000 }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Add another" }));
    expect(amount()).toHaveValue("");
    expect(what()).toHaveValue("");
    expect(
      screen.getByRole("combobox", { name: /who is it for/i }),
    ).toHaveValue("Amara Nwachukwu");
    expect(send()).toBeDisabled();
  });

  it("does not offer to claim for somebody else without the permission", () => {
    renderForm();
    expect(
      screen.queryByRole("button", { name: "Claim for somebody else" }),
    ).toBeNull();
  });

  it("holds a claim over the limit, and says the limit", () => {
    renderForm();
    fill("t-meals");
    fireEvent.change(screen.getByLabelText(/^receipt/i), {
      target: { value: "No. 4471" },
    });
    expect(screen.getByText("Up to ₦20,000.00 a claim")).toBeInTheDocument();
    expect(send()).toBeEnabled();

    fireEvent.change(amount(), { target: { value: "20000.01" } });
    expect(
      screen.getByText("Meals is up to ₦20,000.00 a claim"),
    ).toBeInTheDocument();
    expect(send()).toBeDisabled();
  });

  it("holds a claim with no receipt when the kind needs one", () => {
    renderForm();
    fill("t-meals");
    expect(send()).toBeDisabled();
  });

  it("keeps the form, and says why, when the API refuses", async () => {
    renderForm({ onSubmit: vi.fn().mockRejectedValue(new Error("no")) });
    fill();
    fireEvent.click(send());

    expect(
      await screen.findByText("Something went wrong. Try again."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Done" })).toBeNull();
    expect(what()).toHaveValue("Diesel for the generator");
  });
});

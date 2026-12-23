/**
 * PAYE, pension, the housing fund and the salary split, each changed on its own.
 *
 * Whether a deduction is made at all, and at what rate, are two saves on the
 * API: the switch goes through `saveDeduction` and the rates through `save`,
 * which never touches the switches. What is pinned is that each is sent only
 * when it changed, that a rate below the law is refused before it is sent, and
 * that a refusal leaves the pop-up open saying why.
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const quote = vi.hoisted(() => vi.fn());
vi.mock("@/lib/store/payslip-quote", async (original) => ({
  ...(await original<typeof import("@/lib/store/payslip-quote")>()),
  usePayslipQuote: (ask: unknown) => {
    quote(ask);
    return {
      quote: ask ? { slip: { netKobo: 77_190_000 } } : null,
      loading: false,
      error: null,
      available: true,
    };
  },
}));

import { DEFAULT_SETTINGS } from "@/lib/payroll/settings";
import {
  RuleDialog,
  type Rule,
} from "@/app/(app)/payroll/pay-setup/rule-dialogs";

const saveDeduction = vi.fn();
const save = vi.fn();
const onClose = vi.fn();

const open = (rule: Rule) =>
  render(
    <RuleDialog
      open
      rule={rule}
      settings={DEFAULT_SETTINGS}
      saveDeduction={saveDeduction}
      save={save}
      onClose={onClose}
    />,
  );
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const saveButton = () => screen.getByRole("button", { name: "Save" });

beforeEach(() => {
  saveDeduction.mockReset().mockResolvedValue(undefined);
  save.mockReset().mockResolvedValue(undefined);
  onClose.mockReset();
});

describe("a rule about pay", () => {
  it("has nothing to save until something changes", () => {
    open("pension");
    expect(saveButton()).toBeDisabled();
  });

  it("switches a deduction off without sending the rates", async () => {
    open("paye");
    fireEvent.click(screen.getByRole("switch", { name: "Deduct PAYE" }));
    expect(screen.getByText(/Nobody's pay has tax taken off/)).toBeVisible();
    fireEvent.click(saveButton());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(saveDeduction).toHaveBeenCalledWith("payeEnabled", false);
    expect(save).not.toHaveBeenCalled();
  });

  it("saves a new rate without sending the switch", async () => {
    open("pension");
    type("Staff pay", "9.5");
    fireEvent.click(saveButton());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(saveDeduction).not.toHaveBeenCalled();
    expect(save).toHaveBeenCalledWith({
      ...DEFAULT_SETTINGS,
      pension: { ...DEFAULT_SETTINGS.pension, employeeRate: 0.095 },
    });
  });

  it("refuses a pension rate below the law, at its own box, and asks for no figure", () => {
    open("pension");
    type("Staff pay", "5");
    expect(screen.getByText(/cannot be below the statutory 8%/)).toBeVisible();
    expect(saveButton()).toBeDisabled();
    expect(quote).toHaveBeenLastCalledWith(null);
    expect(screen.queryByText(/takes home/)).toBeNull();
  });

  it("refuses a salary split that does not add up", () => {
    open("split");
    type("Housing", "0");
    expect(saveButton()).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent(/100%/);
  });

  it("shows what the draft does to take-home, before it is saved", () => {
    open("nhf");
    expect(screen.getByText(/somebody takes home/)).toHaveTextContent(
      "₦771,900.00",
    );
  });

  it("stays open and says why when it is refused, and does not send the rates after", async () => {
    saveDeduction.mockRejectedValue(new Error("Only the owner can do this."));
    open("nhf");
    fireEvent.click(
      screen.getByRole("switch", { name: "Deduct the National Housing Fund" }),
    );
    fireEvent.click(saveButton());
    expect(
      await screen.findByText("Only the owner can do this."),
    ).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  });
});

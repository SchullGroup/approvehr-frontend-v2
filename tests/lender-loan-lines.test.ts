import { describe, expect, it } from "vitest";
import type { PayslipLine } from "@/lib/api/payroll";
import {
  isLenderLoanLabel,
  isLoanLabel,
  isStaffLoanLabel,
} from "@/lib/loans/labels";
import {
  isLoanLine,
  loanLinesFor,
} from "@/app/(app)/payroll/runs/new/loan-lines";

/**
 * A lender's instalment is a loan line, never an "other deduction" to adjust.
 *
 * The API writes the label and the label is the only thing that marks the line,
 * so these are the same patterns as `isLenderLoanLabel` in the API's
 * `lending/payroll-hooks.ts`. A line these missed would be offered for editing
 * on the run screen, and the edit would be refused when the run is approved.
 */

const line = (
  label: string,
  kind: PayslipLine["kind"] = "DEDUCTION",
): PayslipLine => ({
  id: label,
  kind,
  label,
  amountKobo: 3_633_333,
  taxable: false,
});

describe("which labels are loan instalments", () => {
  it("knows a lender's instalment, and one carried over from an earlier month", () => {
    expect(isLenderLoanLabel("Loan from Sandbox Lender 1 of 3")).toBe(true);
    expect(
      isLenderLoanLabel(
        "Loan from Acme Credit Ltd 2 of 6 (carried from November 2026)",
      ),
    ).toBe(true);
  });

  it("does not take a staff loan for a lender's, or the other way about", () => {
    expect(isLenderLoanLabel("Staff loan 1 of 3")).toBe(false);
    expect(isStaffLoanLabel("Loan from Sandbox Lender 1 of 3")).toBe(false);
  });

  it("does not take a hand-entered line that merely starts with a word of it", () => {
    expect(isLoanLabel("Loan from the cooperative")).toBe(false);
    expect(isLoanLabel("Union dues")).toBe(false);
  });
});

describe("the run's loan lines", () => {
  it("shows a lender's instalment as a read-only loan line", () => {
    const lines = [line("Loan from Sandbox Lender 1 of 3"), line("Union dues")];
    expect(lines.filter(isLoanLine).map((l) => l.label)).toEqual([
      "Loan from Sandbox Lender 1 of 3",
    ]);
    const rows = loanLinesFor(lines, []);
    expect(rows).toHaveLength(1);
    // No edit behind it: the run's own staff-loan read has nothing to say about it.
    expect(rows[0]?.loan).toBeNull();
    expect(rows[0]?.label).toBe("Loan from Sandbox Lender 1 of 3");
  });

  it("does not count an earning with the same words as a deduction", () => {
    expect(isLoanLine(line("Loan from Sandbox Lender 1 of 3", "EARNING"))).toBe(
      false,
    );
  });
});

/**
 * How a payslip line says it is a loan instalment.
 *
 * The API writes the label and nothing else marks the line, so these two
 * patterns are the contract. They mirror the API: `loans/service.ts` for staff
 * loans and `isLenderLoanLabel` in `lending/payroll-hooks.ts` for loans from a
 * lender. They are deliberately unlike each other so neither can claim the
 * other's line: `Staff loan 1 of 3` against `Loan from Acme 1 of 3`.
 *
 * ## Why the run screens need to know
 *
 * An instalment is not something to adjust. A staff loan is changed on its own
 * screen, and a lender's is a contract with somebody else: payroll takes what
 * is due and the API refuses to approve a run that took anything different. A
 * line the screens did not recognise would be offered as an "other deduction"
 * to edit, and the edit would be refused at approval.
 */

/** `Staff loan 2 of 6`, however the company's own loan is described after it. */
export const isStaffLoanLabel = (label: string): boolean =>
  label.startsWith("Staff loan");

/** `Loan from Acme 1 of 3`, or `Loan from Acme 1 of 3 (carried from November 2026)`. */
export const isLenderLoanLabel = (label: string): boolean =>
  /^Loan from .+ \d+ of \d+( \(carried from .+\))?$/.test(label);

/** Either kind: a deduction that repays a loan. */
export const isLoanLabel = (label: string): boolean =>
  isStaffLoanLabel(label) || isLenderLoanLabel(label);

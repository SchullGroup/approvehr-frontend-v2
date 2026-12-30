import { formatMoney } from "@/components/ui/money-format";
import type { ApiLoan } from "@/lib/api/loans";
import { proposedLoan } from "@/lib/loans/proposed";
import { monthLabel } from "@/lib/loans/schedule";

/**
 * What is said when a staff loan is asked for, or approved.
 *
 * Kept apart from the components so every sentence can be tested without
 * rendering anything, because each has to be true of what just happened:
 *
 * - **Asking is not getting.** A request leaves nothing deducted and nothing
 *   decided, and says so. The first deduction is the month that was *asked
 *   for*: whoever approves it may change the terms, and the API leaves the start
 *   month empty until somebody decides.
 * - **Nobody is said to have been told.** Applying writes a loan row the queue
 *   reads. Nothing in the answer says an approver was messaged, so nothing here
 *   does either.
 * - **Every figure comes from the loan the API answered with**, not from the
 *   form: what is shown is what was saved. The one exception is the start month
 *   on a request, which the API does not echo until a decision.
 */

/** Naira, in full, from the API's kobo. */
const money = (amountKobo: number): string =>
  formatMoney(Math.round(amountKobo) / 100, "NGN", { decimals: true });

const months = (n: number): string =>
  `${String(n)} ${n === 1 ? "month" : "months"}`;

/** For the animated finish: the amount is drawn between the two. */
export type FinishCopy = { title: string; line: string };

type Terms = {
  principalKobo: number;
  termMonths: number;
  monthlyRepaymentKobo: number;
  interestKobo: number;
  /** What was still owed on the loan they had, once this one took it in. */
  carriedForwardKobo?: number;
};

/** What was lent this time, without what they already owed. */
export const newMoneyKobo = (loan: Terms): number =>
  loan.principalKobo - (loan.carriedForwardKobo ?? 0);

/** "₦50,000.00 a month from January 2027, for 6 months". */
const monthlyLine = (loan: Terms, startPeriod: string): string =>
  loan.termMonths === 1
    ? `${money(loan.monthlyRepaymentKobo)} in ${monthLabel(startPeriod)}`
    : `${money(loan.monthlyRepaymentKobo)} a month from ${monthLabel(startPeriod)}, for ${months(loan.termMonths)}`;

/** The terms approving a request would give it, as `proposedLoan` prices them. */
function asAsked(loan: ApiLoan, startPeriod: string): Terms {
  const priced = proposedLoan({ ...loan, startPeriod }, startPeriod);
  return priced
    ? {
        ...loan,
        termMonths: priced.lines.length,
        monthlyRepaymentKobo: priced.instalmentKobo,
      }
    : loan;
}

/** ", with the ₦5,000.00 they still owe", or nothing. */
const withOwed = (owedKobo: number, words: string): string =>
  owedKobo > 0 ? `, with the ${money(owedKobo)} ${words}` : "";

/**
 * A loan that has just been asked for.
 *
 * `forName` is set only when it was asked for on somebody else's behalf. The
 * figure is what approving it would take each month, older balance and all.
 */
export function loanRequestedCopy({
  loan,
  own = false,
  startPeriod,
  forName,
}: {
  loan: ApiLoan;
  own?: boolean;
  /** The month asked for. The API does not echo it until a decision. */
  startPeriod: string;
  forName?: string | null;
}): FinishCopy {
  const name = forName?.trim() || null;
  return {
    title: name ? `${name}'s loan sent for approval` : "Sent for approval",
    line:
      monthlyLine(asAsked(loan, startPeriod), startPeriod) +
      withOwed(
        loan.combinesWith?.owedKobo ?? 0,
        own ? "you still owe" : "they still owe",
      ),
  };
}

/** A loan added by somebody who could approve it, which is then approved. */
export function loanAddedCopy(
  loan: Terms & { employeeName: string; startPeriod: string | null },
  asked: string,
): FinishCopy {
  return {
    title: `Loan added for ${loan.employeeName}`,
    line:
      monthlyLine(loan, loan.startPeriod ?? asked) +
      withOwed(loan.carriedForwardKobo ?? 0, "they still owed"),
  };
}

/**
 * A loan an approver has just approved.
 *
 * `askedFor` is present only for an approval on different terms, and changes the
 * words: "approved" on its own would let an approver and an applicant each read
 * a different loan into it.
 */
export function loanApprovedTitle({
  loan,
  askedFor,
}: {
  loan: Terms & { employeeName: string };
  askedFor?: { principalKobo: number; termMonths: number };
}): string {
  const changed =
    askedFor !== undefined &&
    (askedFor.principalKobo !== newMoneyKobo(loan) ||
      askedFor.termMonths !== loan.termMonths);
  return changed
    ? `${loan.employeeName}'s loan is approved on different terms`
    : `${loan.employeeName}'s loan is approved`;
}

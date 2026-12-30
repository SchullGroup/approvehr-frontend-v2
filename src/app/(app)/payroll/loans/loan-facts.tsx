"use client";

import { Money, ProgressMeter, formatMoney } from "@/components/ui";
import type { LedgerFact } from "@/components/ui/ledger";
import { naira, type ApiLoan, type ApiLoanProgress } from "@/lib/api/loans";
import { borrowedOf, loanFinish } from "@/lib/loans/group";
import { monthSpan, spanOf } from "@/lib/loans/loan-rail";
import { monthLabel, type Schedule } from "@/lib/loans/schedule";

const text = (amountKobo: number) =>
  formatMoney(naira(amountKobo), "NGN", { decimals: true });

const amount = (kobo: number) => (
  <Money amount={naira(kobo)} decimals quietKobo size="inherit" />
);

export const isRunning = (loan: Pick<ApiLoan, "status">): boolean =>
  loan.status === "ACTIVE" || loan.status === "APPROVED";

/** The figure a loan leads with: what is left while it runs, else its amount. */
export const leadingKobo = (
  loan: ApiLoan,
  progress?: ApiLoanProgress,
): number =>
  isRunning(loan)
    ? (progress?.remainingKobo ?? loan.outstandingKobo)
    : loan.principalKobo;

/**
 * The few figures that explain that one, for the strip under it. What does not
 * apply is not there: no "₦0.00 interest", and nothing owed is not a fact.
 */
export function loanFacts({
  loan,
  priced,
  progress,
  own = false,
}: {
  loan: ApiLoan;
  /** For a request: what approving it now would create. */
  priced?: Schedule | null;
  progress?: ApiLoanProgress;
  own?: boolean;
}): (LedgerFact | null)[] {
  const running = isRunning(loan);
  const finish = loanFinish(loan);
  const interestKobo = priced?.interestKobo ?? loan.interestKobo;
  const repaidKobo = loan.alreadyRepaidKobo ?? 0;
  const owedKobo = priced ? (loan.combinesWith?.owedKobo ?? 0) : 0;
  const waivedKobo = progress?.waivedKobo ?? 0;
  const span = spanOf(priced);

  return [
    running ? { label: "Borrowed", value: amount(borrowedOf(loan)) } : null,
    priced
      ? { label: "Comes off pay", value: amount(priced.instalmentKobo) }
      : running
        ? { label: "Comes off pay", value: amount(loan.monthlyRepaymentKobo) }
        : null,
    span ? { label: "For", value: monthSpan(span.from, span.to) } : null,
    running && finish ? { label: "Ends", value: monthLabel(finish) } : null,
    interestKobo > 0
      ? {
          label: `Interest, ${String(Number((loan.interestRate * 100).toFixed(2)))}% a year`,
          value: amount(interestKobo),
        }
      : null,
    priced && repaidKobo > 0
      ? { label: "Already repaid", value: amount(repaidKobo) }
      : null,
    owedKobo > 0
      ? { label: own ? "You still owe" : "Still owes", value: amount(owedKobo) }
      : null,
    priced && priced.totalKobo !== loan.principalKobo
      ? {
          label: owedKobo > 0 ? "New total" : "To repay",
          value: amount(priced.totalKobo),
        }
      : null,
    waivedKobo > 0 ? { label: "Written off", value: amount(waivedKobo) } : null,
  ];
}

/** How far along a loan being repaid is. */
export function PaidSoFar({
  loan,
  progress,
}: {
  loan: ApiLoan;
  /** From the single-loan read. Without it the bar is worked out from the totals. */
  progress?: ApiLoanProgress;
}) {
  const earlierKobo = loan.earlierRepaidKobo ?? 0;
  const scheduledKobo = progress?.scheduledKobo ?? loan.totalRepayableKobo;
  const totalKobo = scheduledKobo + earlierKobo;
  const paidKobo =
    (progress?.paidKobo ?? scheduledKobo - loan.outstandingKobo) + earlierKobo;
  const waivedKobo = progress?.waivedKobo ?? 0;
  if (!isRunning(loan) || totalKobo <= 0) return null;
  return (
    <ProgressMeter
      label={`${text(paidKobo)} of ${text(totalKobo)} paid`}
      value={((paidKobo + waivedKobo) / totalKobo) * 100}
    />
  );
}

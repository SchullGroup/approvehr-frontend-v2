"use client";

import type { ReactNode } from "react";
import { Money, ProgressMeter, formatMoney } from "@/components/ui";
import { cn } from "@/lib/cn";
import { naira, type ApiLoan, type ApiLoanProgress } from "@/lib/api/loans";
import { loanFinish } from "@/lib/loans/group";
import { monthLabel } from "@/lib/loans/schedule";

const money = (amountKobo: number) =>
  formatMoney(naira(amountKobo), "NGN", { decimals: true });

const TONE: Partial<Record<ApiLoan["status"], string>> = {
  PENDING: "bg-well-peri-soft",
  APPROVED: "bg-well-peri-soft",
  ACTIVE: "bg-well-peri-soft",
  SETTLED: "bg-well-green-soft",
};

const TITLE: Record<ApiLoan["status"], string> = {
  PENDING: "Asked for",
  APPROVED: "Left to pay",
  ACTIVE: "Left to pay",
  SETTLED: "Fully repaid",
  DECLINED: "Declined",
  CONSOLIDATED: "Borrowed",
  CANCELLED: "Borrowed",
};

/**
 * One loan in one row, the way a payroll is one row: the figure that matters in
 * its state, the few facts about it, how far along it is, and the next step.
 *
 * - Being repaid: what is left, what comes off a month, when it ends.
 * - Asked for: the amount, and what it would take a month.
 * - Finished one way or another: the amount that was borrowed or asked for.
 */
export function LoanHero({
  loan,
  progress,
  proposed,
  title = TITLE[loan.status],
  extra = [],
  action,
  children,
}: {
  loan: ApiLoan;
  /** From the single-loan read. Without it the bar is worked out from the totals. */
  progress?: ApiLoanProgress;
  /** For a request: what approving it now would create. */
  proposed?: { monthlyKobo: number; from: string; to: string } | undefined;
  /** Said instead of the state, where the reader is the one waiting on it. */
  title?: string;
  /** Facts only this screen knows. */
  extra?: readonly (string | null)[];
  action?: ReactNode;
  children?: ReactNode;
}) {
  const running = loan.status === "ACTIVE" || loan.status === "APPROVED";
  const leftKobo = progress?.remainingKobo ?? loan.outstandingKobo;
  const totalKobo = progress?.scheduledKobo ?? loan.totalRepayableKobo;
  const paidKobo = progress?.paidKobo ?? totalKobo - loan.outstandingKobo;
  const waivedKobo = progress?.waivedKobo ?? 0;
  const finish = loanFinish(loan);

  const facts = [
    running ? `${money(loan.principalKobo)} borrowed` : null,
    running ? `${money(loan.monthlyRepaymentKobo)} a month` : null,
    running && finish ? `Ends ${monthLabel(finish)}` : null,
    proposed ? `${money(proposed.monthlyKobo)} a month` : null,
    proposed
      ? proposed.from === proposed.to
        ? `In ${monthLabel(proposed.from)}`
        : `${monthLabel(proposed.from)} to ${monthLabel(proposed.to)}`
      : null,
    loan.interestKobo > 0
      ? `${money(loan.interestKobo)} interest (${(loan.interestRate * 100).toFixed(2)}% a year)`
      : null,
    ...extra,
  ].filter((fact): fact is string => fact !== null);

  return (
    <section
      aria-label={title}
      className={cn(
        "flex flex-col gap-4 rounded-xl border border-line px-5 py-4",
        TONE[loan.status] ?? "bg-surface",
      )}
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:gap-8">
        <div className="min-w-0">
          <h2 className="text-body-sm font-medium text-body">{title}</h2>
          <Money
            amount={naira(running ? leftKobo : loan.principalKobo)}
            decimals
            size="xl"
          />
          {facts.length > 0 && (
            <p className="mt-0.5 flex flex-wrap gap-x-4 text-body-sm text-muted">
              {facts.map((fact) => (
                <span key={fact}>{fact}</span>
              ))}
            </p>
          )}
        </div>
        {running && totalKobo > 0 && (
          <div className="lg:ml-auto lg:w-88">
            <ProgressMeter
              label={`${money(paidKobo)} of ${money(totalKobo)} paid`}
              value={((paidKobo + waivedKobo) / totalKobo) * 100}
            />
            {waivedKobo > 0 && (
              <p className="mt-1 text-meta text-muted">
                {money(waivedKobo)} written off
              </p>
            )}
          </div>
        )}
        {action && (
          <div
            className={cn(
              "flex shrink-0 flex-wrap items-center gap-3 max-sm:w-full max-sm:[&>*]:w-full",
              !running && "lg:ml-auto",
            )}
          >
            {action}
          </div>
        )}
      </div>
      {children}
    </section>
  );
}

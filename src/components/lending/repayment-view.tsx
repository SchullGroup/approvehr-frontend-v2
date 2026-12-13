"use client";

import {
  AttentionMark,
  Button,
  Disclosure,
  ProgressMeter,
} from "@/components/ui";
import type { ApiApplication, ApiInstalment, ApiLoan } from "@/lib/api/lending";
import {
  dateText,
  instalmentWord,
  monthText,
  monthsText,
  nairaText,
} from "@/lib/lending/words";
import { cn } from "@/lib/cn";

/**
 * A loan being repaid: how much has come off, what is next, and every instalment as a short
 * vertical timeline. Only an instalment that was missed or part taken gets a mark, and it is
 * ochre, never red. Used for a repaying loan, a loan that is behind, and inside the history drawer.
 */

const MARKS: Partial<Record<ApiInstalment["status"], string>> = {
  MISSED: "This instalment was not taken from your payslip.",
  PARTIAL: "Only part of this instalment was taken from your payslip.",
};

function dot(status: ApiInstalment["status"]): string {
  if (status === "MISSED" || status === "PARTIAL") return "bg-warning";
  if (status === "SCHEDULED") return "bg-line-strong";
  return "bg-accent";
}

export function InstalmentTimeline({
  loan,
  className,
}: {
  loan: ApiLoan;
  className?: string;
}) {
  return (
    <ol className={cn("flex flex-col", className)} aria-label="Instalments">
      {loan.instalments.map((instalment, index) => (
        <li
          key={instalment.sequence}
          className="relative flex gap-3 pb-4 last:pb-0"
        >
          {index < loan.instalments.length - 1 && (
            <span
              aria-hidden="true"
              className="absolute bottom-0 left-[5px] top-4 w-px bg-line"
            />
          )}
          <span
            aria-hidden="true"
            className={cn(
              "relative z-10 mt-1.5 size-[11px] shrink-0 rounded-full",
              dot(instalment.status),
            )}
          />
          <div className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3">
            <p className="text-body-sm text-ink">
              {monthText(instalment.dueDate)}
              <span className="tabular ml-2 text-muted">
                {nairaText(instalment.amountKobo)}
              </span>
            </p>
            <p className="inline-flex items-center gap-1 text-meta text-muted">
              {instalmentWord(instalment.status, loan.lender)}
              {instalment.deductedAt
                ? `, ${dateText(instalment.deductedAt)}`
                : ""}
              <AttentionMark text={MARKS[instalment.status]} />
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}

/** The first instalment still to come. */
export function nextInstalment(loan: ApiLoan): ApiInstalment | null {
  return (
    loan.instalments.find((instalment) => instalment.status === "SCHEDULED") ??
    null
  );
}

export function LoanFacts({
  loan,
  application,
}: {
  loan: ApiLoan;
  application: ApiApplication | null;
}) {
  const salary = application?.salaryUsed ?? null;
  const rows: { term: string; value: string }[] = [
    { term: "Borrowed", value: nairaText(loan.principalKobo) },
    { term: "You received", value: nairaText(loan.netPayoutKobo) },
    { term: "You repay in total", value: nairaText(loan.totalRepayableKobo) },
    ...(application
      ? [
          { term: "Applied", value: dateText(application.appliedAt) },
          { term: "Repaid over", value: monthsText(application.termMonths) },
        ]
      : []),
    ...(loan.acceptedAt
      ? [{ term: "Accepted", value: dateText(loan.acceptedAt) }]
      : []),
    ...(loan.paidOutAt
      ? [{ term: "Paid out", value: dateText(loan.paidOutAt) }]
      : []),
    ...(salary
      ? [
          {
            term: "Net pay it was worked out from",
            value: nairaText(salary.netPayKobo),
          },
          {
            term: "Already taken each month",
            value: nairaText(salary.existingMonthlyDeductionsKobo),
          },
        ]
      : []),
  ];
  return (
    <dl className="divide-y divide-line">
      {rows.map((row) => (
        <div
          key={row.term}
          className="flex items-baseline justify-between gap-4 py-2 first:pt-0 last:pb-0"
        >
          <dt className="text-meta text-muted">{row.term}</dt>
          <dd className="tabular text-right text-body-sm text-ink">
            {row.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function RepaymentView({
  loan,
  application,
  onAskEarly,
}: {
  loan: ApiLoan;
  application: ApiApplication | null;
  /** Opens the ask-to-repay-early confirmation. Left out, the action is not offered. */
  onAskEarly?: () => void;
}) {
  const next = nextInstalment(loan);
  const asked = loan.earlyRepayRequest;
  /* `null` is "has not asked"; `undefined` is an API that predates the request, so nothing is
     offered that it could not take. */
  const canAsk = onAskEarly !== undefined && asked === null;
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <ProgressMeter
          value={loan.paidKobo}
          max={Math.max(loan.totalRepayableKobo, 1)}
          label={`${nairaText(loan.paidKobo)} of ${nairaText(loan.totalRepayableKobo)} repaid`}
          showValue={false}
        />
        <div className="flex flex-wrap items-center justify-between gap-x-3">
          {next ? (
            <p className="text-body-sm text-muted">
              Next: {monthText(next.dueDate)}, {nairaText(next.amountKobo)}
            </p>
          ) : (
            <span />
          )}
          {asked?.status === "OPEN" ? (
            <p className="text-body-sm text-muted">
              Early repayment asked on {dateText(asked.askedAt)}
            </p>
          ) : canAsk ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onAskEarly}
            >
              Ask to repay early
            </Button>
          ) : null}
        </div>
      </div>

      <InstalmentTimeline loan={loan} />

      <Disclosure title="Loan details" level={3} dense>
        <LoanFacts loan={loan} application={application} />
      </Disclosure>
    </div>
  );
}

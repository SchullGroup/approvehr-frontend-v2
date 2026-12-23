"use client";

import { Disclosure, ProgressMeter } from "@/components/ui";
import { LedgerSection, StatusLine } from "@/components/ui/ledger";
import type { ApiApplication, ApiInstalment, ApiLoan } from "@/lib/api/lending";
import {
  dateText,
  instalmentTone,
  instalmentWord,
  monthText,
  monthsText,
  nairaText,
} from "@/lib/lending/words";

export function InstalmentTimeline({
  loan,
  wide = false,
}: {
  loan: ApiLoan;
  /** Across a page the three sit on one line; in a side panel they stack. */
  wide?: boolean;
}) {
  return (
    <ol
      data-wide={wide}
      className="divide-y divide-line border-y border-line"
      aria-label="Instalments"
    >
      {loan.instalments.map((instalment) => (
        <li
          key={instalment.sequence}
          className="grid grid-cols-[1fr_auto] items-baseline gap-x-6 gap-y-1 py-3 sm:in-data-[wide=true]:grid-cols-[6rem_1fr_auto]"
        >
          <span className="text-ink">{monthText(instalment.dueDate)}</span>
          <StatusLine
            tone={instalmentTone(instalment.status)}
            className="order-last col-span-2 sm:in-data-[wide=true]:order-none sm:in-data-[wide=true]:col-span-1"
          >
            {instalmentWord(instalment.status, loan.lender)}
            {instalment.deductedAt
              ? `, ${dateText(instalment.deductedAt)}`
              : ""}
          </StatusLine>
          <span className="tabular font-medium text-ink">
            {nairaText(instalment.amountKobo)}
          </span>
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
          <dt className="text-body-sm text-muted">{row.term}</dt>
          <dd className="tabular text-right text-body-sm text-ink">
            {row.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Below the figure: how far along it is, every month, and the terms. */
export function RepaymentView({
  loan,
  application,
}: {
  loan: ApiLoan;
  application: ApiApplication | null;
}) {
  return (
    <div className="flex flex-col gap-8">
      <ProgressMeter
        value={loan.paidKobo}
        max={Math.max(loan.totalRepayableKobo, 1)}
        label={`${nairaText(loan.paidKobo)} of ${nairaText(loan.totalRepayableKobo)} repaid`}
        showValue={false}
      />
      <LedgerSection title="Month by month">
        <InstalmentTimeline loan={loan} wide />
      </LedgerSection>
      <Disclosure title="Loan details" level={3} dense>
        <LoanFacts loan={loan} application={application} />
      </Disclosure>
    </div>
  );
}

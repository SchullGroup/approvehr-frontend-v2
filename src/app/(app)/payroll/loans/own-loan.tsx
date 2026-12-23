"use client";

import { useState } from "react";
import {
  Button,
  ButtonLink,
  FactStrip,
  LedgerHead,
  Money,
  StatusLine,
} from "@/components/ui";
import { naira, type ApiLoan } from "@/lib/api/loans";
import { loanStatus } from "@/lib/loans/loan-rail";
import { proposedLoan } from "@/lib/loans/proposed";
import { useLoanStartMonth } from "@/lib/store/loans";
import { DeclineLoanModal } from "./decisions";
import { PaidSoFar, leadingKobo, loanFacts } from "./loan-facts";

/**
 * Somebody's own loan, wherever they meet it: the loans page and their profile.
 *
 * Waiting for an answer, it can be taken back. Being repaid, there is nothing to
 * do but look, so the button is the way to every month of it.
 */
export function OwnLoan({
  loan,
  compact = false,
}: {
  loan: ApiLoan;
  /** On a page that is about more than the loan. */
  compact?: boolean;
}) {
  const first = useLoanStartMonth();
  const [withdrawing, setWithdrawing] = useState(false);

  const pending = loan.status === "PENDING";
  const priced = pending ? proposedLoan(loan, first) : null;
  const status = loanStatus(loan);

  return (
    <div className="flex flex-col gap-5">
      <LedgerHead
        title={pending ? "Your request" : "Your loan"}
        figure={
          <Money
            amount={naira(leadingKobo(loan))}
            decimals
            quietKobo
            size={compact ? "xl" : "figure"}
          />
        }
        subline={
          <>
            <StatusLine tone={status.tone} strong>
              {status.label}
            </StatusLine>
            {loan.reason && (
              <span className="line-clamp-1 min-w-0">{loan.reason}</span>
            )}
          </>
        }
        action={
          pending ? (
            <Button variant="outline" onClick={() => setWithdrawing(true)}>
              Withdraw
            </Button>
          ) : (
            <ButtonLink variant="outline" href={`/payroll/loans/${loan.id}`}>
              See every month
            </ButtonLink>
          )
        }
      />
      <FactStrip facts={loanFacts({ loan, priced, own: true })} />
      <PaidSoFar loan={loan} />
      {withdrawing && (
        <DeclineLoanModal
          loan={loan}
          own
          onClose={() => setWithdrawing(false)}
        />
      )}
    </div>
  );
}

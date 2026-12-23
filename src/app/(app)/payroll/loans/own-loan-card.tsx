"use client";

import { useState } from "react";
import { Button, ButtonLink } from "@/components/ui";
import { formatMoney } from "@/components/ui/money-format";
import type { ApiLoan } from "@/lib/api/loans";
import { proposedLoan } from "@/lib/loans/proposed";
import { useLoanStartMonth } from "@/lib/store/loans";
import { DeclineLoanModal } from "./decisions";
import { LoanHero } from "./loan-hero";

/**
 * Somebody's own loan, wherever they meet it: the loans page and their profile.
 *
 * Waiting for an answer, it can be taken back. Being repaid, there is nothing to
 * do but look, so the button is the way to every month of it.
 */
export function OwnLoanCard({ loan }: { loan: ApiLoan }) {
  const first = useLoanStartMonth();
  const [withdrawing, setWithdrawing] = useState(false);

  if (loan.status !== "PENDING") {
    return (
      <LoanHero
        loan={loan}
        action={
          <ButtonLink
            size="sm"
            className="bg-surface"
            href={`/payroll/loans/${loan.id}`}
          >
            See every month
          </ButtonLink>
        }
      />
    );
  }

  const priced = proposedLoan(loan, first);
  const owedKobo = loan.combinesWith?.owedKobo ?? 0;
  return (
    <>
      <LoanHero
        loan={loan}
        title="Waiting for approval"
        proposed={
          priced
            ? {
                monthlyKobo: priced.instalmentKobo,
                from: priced.lines[0]?.dueDate ?? first,
                to: priced.lines[priced.lines.length - 1]?.dueDate ?? first,
              }
            : undefined
        }
        extra={[
          owedKobo > 0
            ? `Includes ${formatMoney(owedKobo / 100, "NGN", { decimals: true })} you still owe`
            : null,
        ]}
        action={
          <Button
            size="sm"
            className="bg-surface"
            onClick={() => setWithdrawing(true)}
          >
            Withdraw
          </Button>
        }
      />
      {withdrawing && (
        <DeclineLoanModal
          loan={loan}
          own
          onClose={() => setWithdrawing(false)}
        />
      )}
    </>
  );
}

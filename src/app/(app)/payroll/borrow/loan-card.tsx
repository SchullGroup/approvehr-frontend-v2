"use client";

import {
  Badge,
  Card,
  CardBody,
  CardHeader,
  Money,
  Stat,
  StatGrid,
} from "@/components/ui";
import type { ApiLoan } from "@/lib/api/lending";
import { instalmentCopy, loanCopy, monthOf } from "./borrow-copy";

const ONE_NAIRA = 100;

/**
 * One loan: what is left, and each instalment and where it has got to.
 *
 * "Taken from your pay" and "Paid to the lender" are two rows because they are
 * two things: payroll takes it, then the company sends it. Showing the first as
 * if it were the second would tell somebody a debt was cleared that the lender
 * has not yet been paid.
 */
export function LoanCard({ loan }: { loan: ApiLoan }) {
  const copy = loanCopy(loan);
  return (
    <Card>
      <CardHeader
        level={2}
        title={`Loan from ${loan.lender}`}
        description={copy.lead}
        action={<Badge tone={copy.tone}>{copy.label}</Badge>}
      />
      <CardBody className="flex flex-col gap-4">
        <StatGrid columns={3}>
          <Stat
            label="Still to repay"
            value={
              <Money
                amount={loan.outstandingKobo / ONE_NAIRA}
                decimals
                size="xl"
              />
            }
          />
          <Stat
            label="You borrowed"
            value={
              <Money
                amount={loan.principalKobo / ONE_NAIRA}
                decimals
                size="xl"
              />
            }
            /* The schedule is written when the lender pays out, so until then
               there is nothing to count and "0 instalments" would be wrong. */
            {...(loan.instalments.length > 0
              ? { hint: `${String(loan.instalments.length)} instalments` }
              : {})}
          />
          <Stat
            label="Paid into your account"
            value={
              <Money
                amount={loan.netPayoutKobo / ONE_NAIRA}
                decimals
                size="xl"
              />
            }
            hint="after the lender's fee"
          />
        </StatGrid>

        <ol className="flex flex-col">
          {loan.instalments.map((instalment) => {
            const state = instalmentCopy(instalment.status, loan.lender);
            return (
              <li
                key={instalment.sequence}
                className="flex flex-wrap items-center gap-3 border-b border-line py-2 last:border-0"
              >
                <span className="min-w-0 flex-1 text-body-sm text-body">
                  {monthOf(instalment.dueDate)}
                </span>
                <Money amount={instalment.amountKobo / ONE_NAIRA} decimals />
                <Badge tone={state.tone}>{state.label}</Badge>
              </li>
            );
          })}
        </ol>
      </CardBody>
    </Card>
  );
}

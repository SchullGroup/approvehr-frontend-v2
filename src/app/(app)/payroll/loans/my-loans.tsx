"use client";

import { useState } from "react";
import {
  Button,
  Card,
  CardBody,
  CardHeader,
  LoadState,
  TextLink,
} from "@/components/ui";
import { useLoans } from "@/lib/store/loans";
import { useSession } from "@/lib/store/session";
import { ApplyLoanModal } from "./apply-loan";
import { OwnLoanCard } from "./own-loan-card";

/**
 * The employee's own loan, for `/profile`.
 *
 * The same card the loans page shows them (`OwnLoanCard`), so there is one
 * answer to "how much is left and when does it stop". Every month of it is one
 * link away: a profile is a summary.
 *
 * `GET /loans/me` needs no permission and answers with an empty page for a login
 * with no employee record, so this renders for everybody without a role check.
 */
export function MyLoans({ className }: { className?: string }) {
  const { employeeId } = useSession();
  const { loans, loading, error, reload } = useLoans({
    scope: "mine",
    pageSize: 20,
  });
  const [asking, setAsking] = useState(false);

  const live = loans.filter(
    (loan) =>
      loan.status === "ACTIVE" ||
      loan.status === "APPROVED" ||
      loan.status === "PENDING",
  );

  return (
    <>
      <Card className={className}>
        <CardHeader
          title="Staff loan"
          level={3}
          action={
            loading || error || live.length > 0 ? undefined : (
              <Button size="sm" onClick={() => setAsking(true)}>
                Ask for a loan
              </Button>
            )
          }
        />
        <CardBody className="flex flex-col gap-4">
          <LoadState
            loading={loading}
            error={error}
            subject="your loan"
            onRetry={reload}
            skeleton="list"
            hasData={loans.length > 0}
          >
            {live.length > 0 ? (
              live.map((loan) => <OwnLoanCard key={loan.id} loan={loan} />)
            ) : (
              <p className="text-body-sm text-muted">You have no loan.</p>
            )}
            {loans.length > live.length && (
              <TextLink href="/payroll/loans" className="text-body-sm">
                Earlier loans
              </TextLink>
            )}
          </LoadState>
        </CardBody>
      </Card>

      {asking && (
        <ApplyLoanModal
          onClose={() => setAsking(false)}
          forEmployeeId={employeeId}
        />
      )}
    </>
  );
}

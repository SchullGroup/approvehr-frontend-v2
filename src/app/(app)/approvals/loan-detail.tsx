"use client";

import { useState } from "react";
import { LoadState, TextLink } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import { naira, type ApiLoanDetail } from "@/lib/api/loans";
import { formatKobo } from "@/lib/api/payroll";
import { monthSpan, spanOf } from "@/lib/loans/loan-rail";
import { proposedLoan } from "@/lib/loans/proposed";
import { useCan } from "@/lib/permissions";
import { useLoan, useLoanActions, useLoanStartMonth } from "@/lib/store/loans";
import { usePayPreview } from "@/lib/store/pay-components";
import { useSession } from "@/lib/store/session";
import { DeclineLoanModal } from "../payroll/loans/decisions";
import {
  DecisionBar,
  DetailFrame,
  Fact,
  FactMoney,
  Facts,
  OpenBar,
  type DetailProps,
} from "./detail-parts";
import { RowsLoading } from "./payroll-detail";

/** A staff loan: what comes off their pay, for how long, and what that leaves. */
export function LoanDetail({
  item,
  onDecided,
  ...frame
}: DetailProps & {
  onDecided: (decision: "approved" | "declined") => void;
}) {
  const { loan, loading, error } = useLoan(item.subjectId ?? null);
  const { approve } = useLoanActions();
  const { employeeId } = useSession();
  const canApprove = useCan("APPROVE_LOANS");

  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const [declining, setDeclining] = useState(false);

  const href = item.subjectId ? `/payroll/loans/${item.subjectId}` : item.href;
  /* Never their own: the API refuses that too. */
  const decidable =
    loan !== null &&
    loan.status === "PENDING" &&
    canApprove &&
    loan.employeeId !== employeeId;

  async function decide(shown: ApiLoanDetail) {
    setBusy(true);
    setRefused(null);
    try {
      await approve(shown.id);
      onDecided("approved");
    } catch (failure) {
      setBusy(false);
      setRefused(
        failure instanceof ApiError
          ? failure.message
          : "Something went wrong. Try again.",
      );
    }
  }

  return (
    <>
      <DetailFrame
        {...frame}
        what={
          loan ? `Loan for ${loan.employeeName}, ${loan.jobTitle}` : item.title
        }
        amount={loan ? naira(loan.principalKobo) : item.amount}
        bar={
          loan && decidable ? (
            <DecisionBar
              busy={busy}
              refused={refused}
              onApprove={() => void decide(loan)}
              onDecline={() => {
                setRefused(null);
                setDeclining(true);
              }}
            />
          ) : loading ? null : (
            <OpenBar href={href} label="Open loan" />
          )
        }
      >
        <LoadState
          loading={loading}
          error={error}
          subject="this loan"
          hasData={loan !== null}
          skeleton={<RowsLoading />}
        >
          {loan && <LoanFacts loan={loan} deciding={decidable} />}
          {decidable && (
            <p className="text-body-sm">
              <TextLink href={href}>Full details</TextLink>
            </p>
          )}
        </LoadState>
      </DetailFrame>
      {loan && declining && (
        <DeclineLoanModal
          loan={loan}
          onClose={() => setDeclining(false)}
          onDone={() => onDecided("declined")}
        />
      )}
    </>
  );
}

function LoanFacts({
  loan,
  deciding,
}: {
  loan: ApiLoanDetail;
  deciding: boolean;
}) {
  const first = useLoanStartMonth();
  const pay = usePayPreview(deciding ? loan.employeeId : null);
  const priced = proposedLoan(loan, first);
  const span = spanOf(priced);
  const owedKobo = loan.combinesWith?.owedKobo ?? 0;
  const repaidKobo = loan.alreadyRepaidKobo ?? 0;
  const netKobo = pay.data?.payslip.netKobo ?? null;

  return (
    <>
      <Facts>
        <Fact label="Comes off pay each month">
          <FactMoney
            amount={naira(priced?.instalmentKobo ?? loan.monthlyRepaymentKobo)}
          />
        </Fact>
        {span && <Fact label="From">{monthSpan(span.from, span.to)}</Fact>}
        {priced && priced.interestKobo > 0 && (
          <Fact label="Interest">
            <FactMoney amount={naira(priced.interestKobo)} />
          </Fact>
        )}
        {repaidKobo > 0 && (
          <Fact label="Already repaid">
            <FactMoney amount={naira(repaidKobo)} />
          </Fact>
        )}
        {owedKobo > 0 && (
          <Fact label="Still owes">
            <FactMoney amount={naira(owedKobo)} />
          </Fact>
        )}
        {priced && priced.totalKobo !== loan.principalKobo && (
          <Fact label={owedKobo > 0 ? "New total" : "To repay"}>
            <FactMoney amount={naira(priced.totalKobo)} />
          </Fact>
        )}
        {loan.reason && <Fact label="Reason">{loan.reason}</Fact>}
      </Facts>
      {priced && netKobo !== null && netKobo > 0 && (
        <TakeHome netKobo={netKobo} takenKobo={priced.instalmentKobo} />
      )}
    </>
  );
}

/**
 * What a month's pay is now, and what this would leave.
 *
 * `netKobo` is this month's take-home, before the new loan.
 */
function TakeHome({
  netKobo,
  takenKobo,
}: {
  netKobo: number;
  takenKobo: number;
}) {
  const left = netKobo - takenKobo;
  return (
    <section>
      <h3 className="mb-3 text-body-md font-semibold text-ink">
        Monthly take-home
      </h3>
      {left < 0 ? (
        <p className="text-body-sm text-body">
          This takes more than the whole {formatKobo(netKobo)}.
        </p>
      ) : (
        <div className="flex flex-col gap-4">
          <PayBar label="Now" amountKobo={netKobo} share={1} />
          <PayBar
            label="With this loan"
            amountKobo={left}
            share={left / netKobo}
          />
        </div>
      )}
    </section>
  );
}

function PayBar({
  label,
  amountKobo,
  share,
}: {
  label: string;
  amountKobo: number;
  /** Of the pay they have now, 0 to 1. */
  share: number;
}) {
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-4 text-body-sm">
        <span className="text-muted">{label}</span>
        <span className="font-semibold">
          <FactMoney amount={naira(amountKobo)} />
        </span>
      </div>
      <div
        aria-hidden="true"
        className="h-3 overflow-hidden rounded-full bg-[repeating-linear-gradient(-45deg,var(--color-line-strong)_0_1.5px,transparent_1.5px_6px)]"
      >
        <div
          className="h-full bg-accent"
          style={{ width: `${String(share * 100)}%` }}
        />
      </div>
    </div>
  );
}

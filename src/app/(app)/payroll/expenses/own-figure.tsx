"use client";

import { LedgerHead, Money, StatusLine, useHasAnswered } from "@/components/ui";
import type { useExpenseClaims } from "@/lib/store/reimbursements";
import { claimCount, claimStatus } from "./expense-moments-copy";

/** What the company owes the reader, or what of theirs is still being decided. */
export function OwnFigure({
  own,
}: {
  own: Pick<
    ReturnType<typeof useExpenseClaims>,
    "outstanding" | "awaitingDecision" | "loading" | "error" | "claims"
  >;
}) {
  const answered = useHasAnswered(own.loading);
  if ((own.loading && !answered) || own.error) return null;
  const owed = own.outstanding.claimCount > 0;
  const about = owed ? own.outstanding : own.awaitingDecision;
  if (about.claimCount === 0) return null;
  const [tone] = claimStatus({
    status: owed ? "APPROVED" : "SUBMITTED",
    settledThrough: null,
  });
  return (
    <LedgerHead
      title={owed ? "Owed to you" : "Waiting for approval"}
      figure={<Money amount={about.amount} decimals quietKobo size="figure" />}
      subline={
        <StatusLine tone={tone} strong>
          {claimCount(about.claimCount)}
          {owed ? " approved" : ""}
        </StatusLine>
      }
    />
  );
}

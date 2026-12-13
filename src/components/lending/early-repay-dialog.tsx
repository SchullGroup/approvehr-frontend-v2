"use client";

import { useState } from "react";
import { ConfirmDialog, useToast } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import { lendingApi, type ApiLoan } from "@/lib/api/lending";

/**
 * What asking to repay early does, in one sentence. It asks the lender for a figure and nothing
 * else: no money moves and no instalment changes, so a person is told that plainly. Kept here so
 * the screen and its tests say the same.
 */
export function earlyRepayLine(lender: string): string {
  return `${lender} will tell you how much it would take to repay this loan in full. Nothing is taken from your pay because of this request, and your repayments carry on until the loan is settled.`;
}

export function EarlyRepayDialog({
  open,
  onClose,
  loan,
  onAsked,
}: {
  open: boolean;
  onClose: () => void;
  loan: ApiLoan;
  onAsked: () => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  function close() {
    setProblem(null);
    onClose();
  }

  async function ask() {
    setBusy(true);
    setProblem(null);
    try {
      await lendingApi.askToRepayEarly(loan.id);
      toast.push({ tone: "success", title: "Request sent" });
      onClose();
      onAsked();
    } catch (caught) {
      setProblem(
        caught instanceof ApiError
          ? caught.message
          : "Could not send the request.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <ConfirmDialog
      open={open}
      onClose={busy ? () => {} : close}
      onConfirm={() => void ask()}
      title={`Ask ${loan.lender} about repaying early?`}
      body={earlyRepayLine(loan.lender)}
      confirmLabel="Ask to repay early"
      cancelLabel="Not now"
      tone="primary"
      loading={busy}
      notice={problem}
    />
  );
}

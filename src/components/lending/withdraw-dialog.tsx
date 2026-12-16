"use client";

import { useState } from "react";
import { ConfirmDialog, useToast } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import { lendingApi, type ApiApplication } from "@/lib/api/lending";

/**
 * Taking an application back, for as long as nothing has been paid out. The sentence says what
 * happens to the thing she is giving up: an application the lender is still looking at, or an
 * offer she has been made. Kept here so the screen and its tests say the same.
 */
export function withdrawLine(application: ApiApplication): string {
  const { lender } = application;
  return application.status === "OFFERED"
    ? `The offer from ${lender} will be closed and you will not be able to accept it. You can apply again whenever you like.`
    : `${lender} will be told you no longer want this loan. You can apply again whenever you like.`;
}

export function WithdrawDialog({
  open,
  onClose,
  application,
  onWithdrawn,
}: {
  open: boolean;
  onClose: () => void;
  application: ApiApplication;
  onWithdrawn: () => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  function close() {
    setProblem(null);
    onClose();
  }

  async function withdraw() {
    setBusy(true);
    setProblem(null);
    try {
      await lendingApi.withdraw(application.id);
      toast.push({ tone: "success", title: "Application withdrawn" });
      onClose();
      onWithdrawn();
    } catch (caught) {
      /* The API's own words: it says when the lender could not be reached and the application is
         still open, which is the one thing she must not be left guessing. */
      setProblem(
        caught instanceof ApiError
          ? caught.message
          : "Could not withdraw the application.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <ConfirmDialog
      open={open}
      onClose={busy ? () => {} : close}
      onConfirm={() => void withdraw()}
      title={`Withdraw your application to ${application.lender}?`}
      body={withdrawLine(application)}
      confirmLabel="Withdraw it"
      cancelLabel="Keep it"
      /* She can apply again straight away, so this is a choice, not a loss: no red. */
      tone="primary"
      loading={busy}
      notice={problem}
    />
  );
}

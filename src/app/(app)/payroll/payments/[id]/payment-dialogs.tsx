"use client";

import { useState } from "react";
import { Button, ConfirmDialog, Field, Modal, Textarea } from "@/components/ui";
import type { ApiBatchDetail } from "@/lib/api/payments";
import { people } from "../format";
import { cash } from "./payment-copy";

type Say = {
  open: boolean;
  batch: ApiBatchDetail;
  busy: boolean;
  /** The server's own reason, when it refused. */
  error: string | null;
  onClose: () => void;
};

/** The amount and the account again: the first press is a decision, this one is a signature. */
export function ApprovePayment({
  onConfirm,
  busy,
  error,
  batch,
  ...rest
}: Say & { onConfirm: () => void }) {
  return (
    <ConfirmDialog
      {...rest}
      loading={busy}
      onConfirm={onConfirm}
      tone="primary"
      title={`Approve ${cash(batch.computedTotalKobo)}?`}
      confirmLabel={`Approve ${cash(batch.computedTotalKobo)}`}
      body={
        <span className="flex flex-col gap-2">
          <span>
            {people(batch.itemCount)} will be paid from {batch.sourceBankName}{" "}
            {batch.sourceAccountMasked}.
          </span>
          <span>Your name goes on this approval.</span>
        </span>
      }
      {...(error ? { notice: error } : {})}
    />
  );
}

/** Handing the money to the bank. Never one press, and never a bare "Submit". */
export function ReleasePayment({
  onConfirm,
  busy,
  error,
  batch,
  ...rest
}: Say & { onConfirm: () => void }) {
  return (
    <ConfirmDialog
      {...rest}
      loading={busy}
      onConfirm={onConfirm}
      tone="primary"
      title={`Pay ${cash(batch.computedTotalKobo)} to ${people(batch.itemCount)}?`}
      confirmLabel={`Pay ${cash(batch.computedTotalKobo)}`}
      body={
        <span className="flex flex-col gap-2">
          <span>
            Leaving {batch.sourceBankName} {batch.sourceAccountMasked},
            reference {batch.reference}.
          </span>
          <span>This cannot be undone once a bank has taken it.</span>
        </span>
      }
      {...(error ? { notice: error } : {})}
    />
  );
}

/** Stopping it, with the reason kept: next month somebody will want to know why. */
export function StopPayment({
  open,
  busy,
  error,
  onClose,
  onStop,
}: Omit<Say, "batch"> & { onStop: (reason: string) => void }) {
  const [reason, setReason] = useState("");
  const ready = reason.trim().length >= 3 && !busy;
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Stop this payment?"
      description="Nobody in it is paid. You can prepare it again on the payroll."
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Keep it
          </Button>
          <Button
            variant="danger"
            disabled={!ready}
            loading={busy}
            onClick={() => onStop(reason.trim())}
          >
            Stop this payment
          </Button>
        </>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (ready) onStop(reason.trim());
        }}
      >
        <Field label="Why are you stopping it?">
          <Textarea
            rows={3}
            value={reason}
            autoFocus
            onChange={(event) => setReason(event.target.value)}
          />
        </Field>
        {error && (
          <p role="alert" className="mt-4 text-body-sm font-medium text-ink">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}

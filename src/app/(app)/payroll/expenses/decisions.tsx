"use client";

import { useState } from "react";
import {
  Button,
  Callout,
  Field,
  Input,
  Modal,
  Textarea,
  formatMoney,
} from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import { today, type Claim } from "@/lib/store/reimbursements";
import { useOrgTimezone } from "@/lib/store/session";

/**
 * The two answers to a claim that need something typed. Approving does not: it
 * is one press where the claim is read.
 *
 * Both say a refusal beside the button. See `useOpened` for how they open.
 */

const said = (error: unknown): string =>
  error instanceof ApiError
    ? error.message
    : "Something went wrong. Try again.";

function Ask({
  open,
  title,
  claim,
  label,
  ready,
  onConfirm,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  claim: Claim;
  /** What the button does. */
  label: string;
  ready: boolean;
  onConfirm: () => Promise<void>;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  async function go() {
    setBusy(true);
    setRefused(null);
    try {
      await onConfirm();
      onClose();
    } catch (error) {
      setRefused(said(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title={title}
      description={`${formatMoney(claim.amount, "NGN", { decimals: true })} for ${claim.type}`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="accent"
            loading={busy}
            disabled={!ready}
            onClick={() => void go()}
          >
            {label}
          </Button>
        </>
      }
    >
      {refused && <Callout tone="danger">{refused}</Callout>}
      {children}
    </Modal>
  );
}

/** Saying no, or taking your own back: the API records both the same way. */
export function DeclineClaimModal({
  open,
  claim,
  own,
  onDecline,
  onClose,
}: {
  open: boolean;
  claim: Claim;
  own: boolean;
  onDecline: (reason: string) => Promise<void>;
  onClose: () => void;
}) {
  const [reason, setReason] = useState("");
  return (
    <Ask
      open={open}
      title={
        own ? "Withdraw your claim" : `Decline ${claim.employeeName}'s claim`
      }
      claim={claim}
      label={own ? "Withdraw" : "Decline"}
      ready={reason.trim() !== ""}
      onConfirm={() => onDecline(reason.trim())}
      onClose={onClose}
    >
      <Field label={own ? "Why?" : "Tell them why"} required>
        <Textarea
          rows={3}
          value={reason}
          maxLength={500}
          placeholder={
            own
              ? "The client paid for it."
              : "Send it again with the distance and I will approve it."
          }
          onChange={(event) => setReason(event.target.value)}
        />
      </Field>
    </Ask>
  );
}

/**
 * Paid outside payroll. It records that the money went and does not send it. The
 * day is asked for because it is what a bank statement is matched against.
 */
export function MarkPaidModal({
  open,
  claim,
  onMarkPaid,
  onClose,
}: {
  open: boolean;
  claim: Claim;
  onMarkPaid: (paidOn: string) => Promise<void>;
  onClose: () => void;
}) {
  const now = today(useOrgTimezone());
  const [paidOn, setPaidOn] = useState(now);
  return (
    <Ask
      open={open}
      title={`Mark ${claim.employeeName}'s claim as paid`}
      claim={claim}
      label="Mark as paid"
      ready={paidOn !== "" && paidOn <= now}
      onConfirm={() => onMarkPaid(paidOn)}
      onClose={onClose}
    >
      <Field label="Day it was paid" required>
        <Input
          type="date"
          max={now}
          value={paidOn}
          onChange={(event) => setPaidOn(event.target.value)}
        />
      </Field>
    </Ask>
  );
}

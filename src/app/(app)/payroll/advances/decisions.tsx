"use client";

import { useState } from "react";
import {
  Button,
  Callout,
  ConfirmDialog,
  Field,
  Modal,
  Textarea,
} from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import type { ApiAdvance } from "@/lib/api/advances";
import { money } from "./advance-moments-copy";

/** The answers to a request for early pay that ask something first. */

const said = (error: unknown): string =>
  error instanceof ApiError
    ? error.message
    : "Something went wrong. Try again.";

export function DeclineAdvanceModal({
  open,
  advance,
  onDecline,
  onClose,
}: {
  open: boolean;
  advance: ApiAdvance;
  onDecline: (reason: string) => Promise<void>;
  onClose: () => void;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  async function go() {
    setBusy(true);
    setRefused(null);
    try {
      await onDecline(reason.trim());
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
      title={`Decline ${advance.employeeName}'s request`}
      description={`${money(advance.amountKobo)} drawn early`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="accent"
            loading={busy}
            disabled={reason.trim() === ""}
            onClick={() => void go()}
          >
            Decline
          </Button>
        </>
      }
    >
      {refused && <Callout tone="danger">{refused}</Callout>}
      <Field label="Tell them why" required>
        <Textarea
          rows={3}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
      </Field>
    </Modal>
  );
}

/** Taking your own back, or saying the money has been sent. One sentence each. */
export function ConfirmAdvance({
  open,
  title,
  body,
  confirmLabel,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  onConfirm: () => Promise<void>;
  onClose: () => void;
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
    <ConfirmDialog
      open={open}
      onClose={onClose}
      onConfirm={() => void go()}
      loading={busy}
      tone="primary"
      title={title}
      body={body}
      confirmLabel={confirmLabel}
      notice={refused}
    />
  );
}

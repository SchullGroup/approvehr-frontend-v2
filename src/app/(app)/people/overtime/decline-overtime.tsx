"use client";

import { useState } from "react";
import { Button, Field, Modal, Money, Textarea } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import { hoursLabel, naira, whenLabel } from "@/lib/api/overtime";
import type { OvertimeRow } from "@/lib/store/overtime";

/**
 * Turning somebody's overtime down.
 *
 * The reason is required because the API requires it and because the person it
 * belongs to reads it. A decline with no reason is a wage argument next month.
 *
 * A refusal is said here, with what was typed still in the box.
 */
export function DeclineOvertimeModal({
  row,
  open,
  onClose,
  onDecline,
}: {
  row: OvertimeRow;
  open: boolean;
  onClose: () => void;
  onDecline: (reason: string) => Promise<void>;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const decline = async () => {
    setBusy(true);
    setRefused(null);
    try {
      await onDecline(reason.trim());
      onClose();
    } catch (caught) {
      setRefused(
        caught instanceof ApiError
          ? caught.message
          : "That did not work. Try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title={`Decline ${row.name}'s overtime?`}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="danger"
            loading={busy}
            disabled={reason.trim().length === 0}
            onClick={() => void decline()}
          >
            Decline
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <p className="text-body-sm text-body">
          {`${whenLabel(row)}, ${hoursLabel(row.minutes)}. `}
          <Money
            amount={naira(row.amountKobo)}
            decimals
            className="font-medium"
          />{" "}
          will not be paid.
        </p>
        <Field
          label="Why"
          required
          help={`${row.name} reads this.`}
          error={refused ?? undefined}
        >
          <Textarea
            value={reason}
            autoFocus
            rows={3}
            maxLength={500}
            placeholder="Forgot to clock out: was not on site after 17:30."
            onChange={(event) => {
              setReason(event.target.value);
              setRefused(null);
            }}
          />
        </Field>
      </div>
    </Modal>
  );
}

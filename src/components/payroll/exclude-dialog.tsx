"use client";

import { useState } from "react";
import { Button, Field, Modal, Textarea } from "@/components/ui";

/**
 * Leaving somebody off one payroll, and why.
 *
 * The reason is kept with a name and a date, so "why was Grace not paid in
 * August?" has an answer a year later. It may be left blank.
 */
export function ExcludeFromPayrollDialog({
  open,
  name,
  periodLabel,
  onClose,
  onConfirm,
  loading = false,
  error,
}: {
  open: boolean;
  /** Whose payroll this is about. Named throughout, never "this employee". */
  name: string;
  /** "August 2026". An exclusion belongs to exactly one period. */
  periodLabel: string;
  onClose: () => void;
  onConfirm: (reason: string) => void;
  loading?: boolean;
  /** A refusal from the API or the store, shown on the field it belongs to. */
  error?: string | null;
}) {
  const [reason, setReason] = useState("");

  /* The same floor the API's schema enforces. Nothing shorter than this is a
     reason, and a `min(1)` would be satisfied by a full stop. */
  /**
   * Blank is allowed. A token answer is not.
   *
   * Optional at the product owner's instruction, matching the tax override
   * one model along — a required paragraph is how a field fills up with full
   * stops, and a coerced sentence is not evidence of anything.
   *
   * The floor survives for anybody who does start typing, because leaving it
   * empty and typing "x" are different acts: the first is choosing not to
   * explain, the second is defeating a dialog, and only the second is worth
   * refusing. Same rule the API applies.
   */
  const typed = reason.trim();
  const tooShort = typed.length > 0 && typed.length < 4;

  function close() {
    setReason("");
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={close}
      title={`Leave ${name} off ${periodLabel} payroll`}
      description="They are back on the next one."
      size="md"
      footer={
        <div className="flex w-full items-center justify-end gap-2">
          <Button variant="secondary" onClick={close} disabled={loading}>
            Cancel
          </Button>
          <Button
            variant="accent"
            onClick={() => onConfirm(typed)}
            disabled={tooShort || loading}
            loading={loading}
          >
            Leave off
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Reason" optional {...(error ? { error } : {})}>
          <Textarea
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="No account number yet: being paid by hand this month."
          />
        </Field>
      </div>
    </Modal>
  );
}

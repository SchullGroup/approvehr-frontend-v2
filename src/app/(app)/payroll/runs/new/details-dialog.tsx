"use client";

import { useState } from "react";
import { Button, Field, Input, Modal } from "@/components/ui";

/** Pay day and name, for this payroll or for an extra one beside it. */
export function DetailsDialog({
  title,
  confirmLabel,
  payDate: startDate,
  name: startName,
  onClose,
  onSave,
}: {
  title: string;
  confirmLabel: string;
  payDate: string;
  name: string;
  onClose: () => void;
  /** Resolves true once saved, and the dialog closes itself. */
  onSave: (input: { payDate: string; label: string }) => Promise<boolean>;
}) {
  const [payDate, setPayDate] = useState(startDate);
  const [label, setLabel] = useState(startName);
  const [saving, setSaving] = useState(false);

  return (
    <Modal
      open
      onClose={() => {
        if (!saving) onClose();
      }}
      title={title}
      size="sm"
      footer={
        <>
          <Button variant="ghost" disabled={saving} onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="accent"
            loading={saving}
            disabled={!payDate}
            onClick={() => {
              setSaving(true);
              void onSave({ payDate, label: label.trim() }).then((saved) => {
                setSaving(false);
                if (saved) onClose();
              });
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Pay day" required>
          <Input
            type="date"
            value={payDate}
            onChange={(event) => setPayDate(event.target.value)}
          />
        </Field>
        <Field label="Name" optional>
          <Input
            value={label}
            onChange={(event) => setLabel(event.target.value)}
          />
        </Field>
      </div>
    </Modal>
  );
}

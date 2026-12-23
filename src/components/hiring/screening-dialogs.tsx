"use client";

import { useState } from "react";
import { Button, Field, Modal, Textarea } from "@/components/ui";

/**
 * Turning an applicant down, from the board or from their own page: the same
 * write, the same question and the same words in both.
 */
export function DeclineDialog({
  open,
  applicantName: applicantNameProp,
  onClose,
  onConfirm,
}: {
  open: boolean;
  applicantName: string;
  onClose: () => void;
  onConfirm: (reason: string) => Promise<void>;
}) {
  /* Holds the last real name, so the title does not empty while it closes. */
  const [applicantName, setApplicantName] = useState(applicantNameProp);
  if (applicantNameProp && applicantNameProp !== applicantName) {
    setApplicantName(applicantNameProp);
  }

  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="md"
      title={`Turn down ${applicantName}?`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            loading={busy}
            onClick={() => {
              setBusy(true);
              void onConfirm(reason).finally(() => setBusy(false));
            }}
          >
            Turn down
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-body-sm text-body">
          They are not told. Write to them yourself if you want them to know.
        </p>
        <Field label="Reason, for your team" optional>
          <Textarea
            rows={3}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Not enough Nigerian payroll experience for this level."
          />
        </Field>
      </div>
    </Modal>
  );
}

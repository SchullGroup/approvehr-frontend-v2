"use client";

import { useState } from "react";
import { Button, Field, Modal, Textarea } from "@/components/ui";
import { actionMessage } from "@/lib/use-action";

/**
 * The candidate pulled out. Kept apart from turning somebody down: the hiring
 * figures count the two differently, and neither may read as the other.
 */
export function WithdrewDialog({
  open,
  name,
  onClose,
  onConfirm,
}: {
  open: boolean;
  name: string;
  onClose: () => void;
  onConfirm: (reason: string | undefined) => Promise<void>;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title={`${name} withdrew?`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="accent"
            loading={busy}
            onClick={() => {
              setBusy(true);
              setRefused(null);
              onConfirm(reason.trim() || undefined)
                .catch((error: unknown) => setRefused(actionMessage(error)))
                .finally(() => setBusy(false));
            }}
          >
            Yes, they withdrew
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Why, for your team" optional>
          <Textarea
            rows={3}
            value={reason}
            onChange={(event) => setReason(event.currentTarget.value)}
          />
        </Field>
        {refused && (
          <p role="alert" className="text-body-sm text-ink">
            {refused}
          </p>
        )}
      </div>
    </Modal>
  );
}

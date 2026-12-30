"use client";

import { useMemo, useState } from "react";
import { Button, Field, Modal, Picker } from "@/components/ui";
import { requisitionClosedNote, type ApiApplication } from "@/lib/api/careers";
import { useRequisitions } from "@/lib/store/recruitment";

/**
 * Which job somebody is going for, asked only when the advert they answered was
 * never tied to one.
 */
export function PlaceDialog({
  who,
  busy,
  refused,
  onClose,
  onConfirm,
}: {
  who: ApiApplication | null;
  busy: boolean;
  refused: string | null;
  onClose: () => void;
  onConfirm: (requisitionId: string) => void;
}) {
  const [last, setLast] = useState(who);
  if (who && who !== last) setLast(who);
  const [job, setJob] = useState("");
  const jobs = useRequisitions({ pageSize: 100 });
  const options = useMemo(
    () =>
      jobs.requisitions
        .filter((one) => requisitionClosedNote(one.status) === null)
        .map((one) => ({ value: one.id, label: one.jobTitle })),
    [jobs.requisitions],
  );

  return (
    <Modal
      open={who !== null}
      onClose={onClose}
      size="sm"
      title={`Which job is ${last?.name ?? "this"} for?`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="accent"
            loading={busy}
            disabled={job === ""}
            onClick={() => onConfirm(job)}
          >
            Move forward
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Job" required>
          <Picker
            value={job}
            onChange={setJob}
            options={options}
            placeholder="Choose a job"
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

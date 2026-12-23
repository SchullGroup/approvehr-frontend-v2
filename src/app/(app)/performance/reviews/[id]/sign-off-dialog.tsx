"use client";

import { useState } from "react";
import {
  Button,
  ButtonLink,
  Field,
  Modal,
  SuccessMoment,
  Textarea,
} from "@/components/ui";
import { useAppraisals } from "@/lib/store/performance";
import { actionMessage } from "@/lib/use-action";

/**
 * Answering a score: the one act the person it is about does for themselves.
 *
 * They record that they were shown it. **Acknowledging is not agreeing**, and
 * this says so, in the open, above the box and the button. An acknowledgement
 * that reads as consent is worth less than nothing to a company defending a
 * decision later, so that sentence is not dropped and not hidden.
 *
 * ## Disputing was here and is deliberately gone
 *
 * This dialog used to offer a second act: a formal "I do not accept this",
 * comment required. It was removed at the product owner's instruction and the
 * whole write path went with it. Two things follow, and neither is an oversight:
 *
 * - **`ApiReview.disputed` is still read, everywhere it was.** Appraisals
 *   disputed before this change exist, and a record of what somebody formally
 *   refused to accept is the last thing this module should stop displaying.
 * - **The API still accepts `POST /performance/reviews/:id/dispute`.** Nothing
 *   in this product calls it, and a frontend cannot close an endpoint. See
 *   `docs/backend/no-employee-dispute.md`.
 *
 * The comment stays optional: somebody with nothing to add should not have to
 * invent something to get past a form.
 *
 * `onConfirm` throws when the server refuses, and the reason is said here.
 */
export function SignOffDialog({
  reviewId,
  periodName,
  onClose,
  onConfirm,
}: {
  reviewId: string;
  periodName: string;
  onClose: () => void;
  onConfirm: (comment?: string) => Promise<void>;
}) {
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const submit = async () => {
    setBusy(true);
    setFailed(null);
    try {
      const trimmed = comment.trim();
      await onConfirm(trimmed.length > 0 ? trimmed : undefined);
      setDone(true);
    } catch (error) {
      setFailed(actionMessage(error, "that"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={done ? periodName : "I have seen my score"}
      size="sm"
      footer={
        done ? undefined : (
          <>
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="primary"
              loading={busy}
              onClick={() => void submit()}
            >
              I have seen it
            </Button>
          </>
        )
      }
    >
      {done ? (
        <SuccessMoment
          headingLevel={3}
          align="center"
          focusHeading
          title={
            comment.trim() ? "Acknowledged, with your comment" : "Acknowledged"
          }
          actions={<NextOne reviewId={reviewId} onClose={onClose} />}
        />
      ) : (
        <div className="flex flex-col gap-4">
          <p className="text-body-sm leading-relaxed text-body">
            This records that you saw it, not that you agree.
          </p>
          <Field label="Anything to add?">
            <Textarea
              rows={3}
              value={comment}
              onChange={(event) => setComment(event.target.value)}
            />
          </Field>
          {failed && (
            <p role="alert" className="text-body-sm text-danger-text">
              {failed}
            </p>
          )}
        </div>
      )}
    </Modal>
  );
}

/** The next thing this person owes, or nothing more to do here. */
function NextOne({
  reviewId,
  onClose,
}: {
  reviewId: string;
  onClose: () => void;
}) {
  const { mine, loading } = useAppraisals();
  if (loading) return null;
  const next = mine.toComplete.find(
    (other) => other.id !== reviewId && !other.submitted,
  );
  return next ? (
    <>
      <ButtonLink
        variant="accent"
        href={`/performance/reviews/${next.id}/answer`}
      >
        {next.kind === "SELF"
          ? "Write your self-appraisal"
          : next.kind === "MANAGER"
            ? `Appraise ${next.subjectName}`
            : `Give feedback on ${next.subjectName}`}
      </ButtonLink>
      <Button variant="ghost" onClick={onClose}>
        Done
      </Button>
    </>
  ) : (
    <Button variant="accent" onClick={onClose}>
      Done
    </Button>
  );
}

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
import { ratingWordsFrom, type ApiReviewDetail } from "@/lib/api/performance";
import { useRatingScale, useReviewsIWrote } from "@/lib/store/performance";
import { actionMessage } from "@/lib/use-action";
import { finalisedCopy, type SignOffCopy } from "./sign-off-copy";

/**
 * Making a score final, behind a question that names what it does, and then what
 * was done and who is next.
 *
 * After it, what the person is told is fixed, so the question names the person
 * and the score rather than asking "are you sure". It says once that it cannot
 * be changed.
 *
 * The end is the same dialog: whose score is final, a line only when somebody
 * has to do something (the person could not be told in the app), and the next
 * person this author has waiting. The caller must not announce it as well.
 *
 * ## HR can add a recommendation here, before the person is told
 *
 * Offered only where the caller says the reader is HR (`canRecommend`, the
 * records permission): the API refuses a recommendation from anybody else and
 * leaves the score not final, so a box that anybody saw would be a box that
 * could cost somebody their finalise. A form is a new form every time the dialog
 * opens, so what was typed and cancelled is not still there.
 *
 * `onConfirm` throws when the server refuses, and the reason is said here, beside
 * the button that was pressed.
 */
export function FinaliseDialog({
  open,
  review,
  scoreNow = null,
  canRecommend = false,
  onClose,
  onConfirm,
}: {
  open: boolean;
  review: ApiReviewDetail;
  /**
   * The period's score of record as it stands now, in words ("Meets Expectations
   * · 3.0"), or null where this reader may not read it or there is none. It is
   * what the person will be told, and it is **not** this author's overall rating.
   */
  scoreNow?: string | null;
  /** Whether to offer HR's recommendation. See the note above. */
  canRecommend?: boolean;
  onClose: () => void;
  onConfirm: (
    recommendation?: string,
  ) => Promise<{ subjectNotified: boolean | undefined }>;
}) {
  const { scale } = useRatingScale();
  const ratingWords = ratingWordsFrom(scale.levels);
  const authorMark = ratingWords(review.rating);
  const authorName = review.authorName ?? "The appraiser";
  const first = firstName(review.subjectName);

  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [made, setMade] = useState<SignOffCopy | null>(null);
  const [recommendation, setRecommendation] = useState("");
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setMade(null);
      setFailed(null);
      setRecommendation("");
    }
  }

  const typed = canRecommend ? recommendation.trim() : "";
  const over = typed.length - RECOMMENDATION_LIMIT;

  const submit = async () => {
    setBusy(true);
    setFailed(null);
    try {
      const outcome = await onConfirm(typed.length > 0 ? typed : undefined);
      setMade(
        finalisedCopy({
          subjectName: review.subjectName,
          subjectNotified: outcome.subjectNotified,
        }),
      );
    } catch (error) {
      setFailed(actionMessage(error, "that"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        made ? review.cycleName : `Make ${review.subjectName}'s score final?`
      }
      size="sm"
      footer={
        made ? undefined : (
          <>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              loading={busy}
              disabled={over > 0}
              onClick={() => void submit()}
            >
              Make it final
            </Button>
          </>
        )
      }
    >
      {made ? (
        <SuccessMoment
          headingLevel={3}
          align="center"
          focusHeading
          title={made.title}
          {...(made.details.length > 0 ? { details: made.details } : {})}
          actions={<NextOne review={review} onClose={onClose} />}
        />
      ) : (
        <div className="flex flex-col gap-4">
          <p className="text-body-sm leading-relaxed text-body">
            {scoreNow
              ? `${first} will be told their score, "${scoreNow}", as it stands now.`
              : authorMark !== null
                ? `${first} will read the score for the period.`
                : `${first} will read the answers.`}{" "}
            {authorMark !== null &&
              `${authorName}'s own overall rating, "${authorMark}", stays with the appraisal. `}
            This cannot be changed.
          </p>

          {canRecommend && (
            <Field
              label="Your recommendation"
              optional
              help={`${first} will read it with their score.`}
              {...(over > 0
                ? {
                    error: `That is ${String(over)} characters over. Keep it to ${RECOMMENDATION_LIMIT.toLocaleString("en-NG")}.`,
                  }
                : {})}
            >
              <Textarea
                rows={3}
                value={recommendation}
                onChange={(event) => setRecommendation(event.target.value)}
              />
            </Field>
          )}
          {failed && (
            <p role="alert" className="text-body-sm text-ink">
              {failed}
            </p>
          )}
        </div>
      )}
    </Modal>
  );
}

/** The next person this author has to make final in the period, or the way back. */
function NextOne({
  review,
  onClose,
}: {
  review: ApiReviewDetail;
  onClose: () => void;
}) {
  const written = useReviewsIWrote(review.cycleId, review.mine);
  const next = written.reviews.find(
    (other) => other.id !== review.id && other.submitted && !other.finalised,
  );
  if (review.mine && written.loading) return null;
  return next ? (
    <>
      <ButtonLink
        variant="accent"
        href={`/performance/reviews/${next.id}`}
        onClick={onClose}
      >
        Next: {next.subjectName}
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

/** The API's own bound on `hrRecommendation`. */
const RECOMMENDATION_LIMIT = 2000;

const firstName = (name: string): string => name.split(" ")[0] ?? name;

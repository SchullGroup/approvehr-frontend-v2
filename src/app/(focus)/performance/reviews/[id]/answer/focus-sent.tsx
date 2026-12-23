"use client";

import { ButtonLink, SuccessMoment, TextLink } from "@/components/ui";
import { ApprovalMark } from "@/components/ui/approval-mark";
import { ratingWordsFrom, type ApiReviewDetail } from "@/lib/api/performance";
import { useAppraisals, useRatingScale } from "@/lib/store/performance";

/**
 * The review has gone.
 *
 * This used to be a popup that simply closed, with a "Sent" badge appearing on a
 * list behind it — the one moment in the whole appraisal flow that is final, and
 * nothing said so. It states what was sent and for whom, says what can no longer
 * happen, and puts the next thing in front of the person if there is one: a
 * manager with six reports has six forms, and finishing one should lead to the
 * next rather than back to a list to find it.
 *
 * The buttons wait for that list. Showing "Back" first and swapping it for
 * "Next: …" a moment later moved the thing somebody was about to press.
 *
 * Every figure here is one the form already held — the number of answers and the
 * mark, if one was given — and the count of what is left comes from the same list
 * the performance page reads, fetched when this appears.
 */
export function SentScreen({
  review,
  answered,
  mark,
}: {
  review: ApiReviewDetail;
  answered: number;
  /** The overall mark that went with it, as the level's number, or null. */
  mark: string | null;
}) {
  const { scale } = useRatingScale();
  const appraisals = useAppraisals();

  /* Not the one just sent, whatever the list says yet. */
  const remaining = appraisals.mine.toComplete.filter(
    (other) => other.id !== review.id && !other.submitted,
  );
  const next = remaining[0];

  const markWords = mark ? ratingWordsFrom(scale.levels)(Number(mark)) : null;
  const answers = `${String(answered)} ${answered === 1 ? "answer" : "answers"}`;

  const title =
    review.kind === "SELF"
      ? "Your self-appraisal is sent"
      : review.anonymous
        ? `Your feedback on ${review.subjectName} is sent`
        : `${review.subjectName}'s appraisal is sent`;
  const left =
    remaining.length > 0
      ? `${String(remaining.length)} more to write`
      : review.kind === "MANAGER" && !appraisals.loading
        ? "That was the last one"
        : null;

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-xl flex-col justify-center px-5 py-12">
      <SuccessMoment
        headingLevel={1}
        focusHeading
        align="center"
        art={<ApprovalMark state="done" size={132} />}
        title={title}
        lead={
          <>
            {answers}
            {markWords ? ` and an overall rating of ${markWords}` : ""}, for{" "}
            {review.cycleName}
            <span className="mt-1 block text-body-sm text-muted">
              {review.anonymous
                ? "It is anonymous. Nobody is told who wrote it."
                : "You can read it again, but not change it."}
            </span>
            {left && (
              <span className="mt-1 block text-body-sm text-muted">{left}</span>
            )}
          </>
        }
        actions={
          appraisals.loading ? undefined : next ? (
            <>
              <ButtonLink
                href={`/performance/reviews/${next.id}/answer`}
                variant="accent"
                size="lg"
              >
                {next.kind === "SELF"
                  ? next.cycleId === review.cycleId
                    ? "Write your self-appraisal"
                    : `Next: yours for ${next.cycleName}`
                  : `Next: ${next.subjectName}`}
              </ButtonLink>
              <TextLink href="/performance">Back to Performance</TextLink>
            </>
          ) : (
            <>
              <ButtonLink href="/performance" variant="accent" size="lg">
                Back to Performance
              </ButtonLink>
              {!review.anonymous && (
                <TextLink href={`/performance/reviews/${review.id}`}>
                  See what you sent
                </TextLink>
              )}
            </>
          )
        }
      />
    </div>
  );
}

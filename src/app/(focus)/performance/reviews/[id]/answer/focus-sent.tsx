"use client";

import {
  ApprovalMark,
  ButtonLink,
  SuccessMoment,
  TextLink,
} from "@/components/ui";
import { ratingWordsFrom, type ApiReviewDetail } from "@/lib/api/performance";
import { useAppraisals, useRatingScale } from "@/lib/store/performance";

/**
 * The review has gone.
 *
 * This used to be a popup that simply closed, with a "Sent" badge appearing on a
 * list behind it — the one moment in the whole appraisal flow that is final, and
 * nothing said so. It states what was sent and for whom, says who reads it next
 * and when anybody hears, and puts the next thing in front of the person: a
 * manager with six reports has six forms, and finishing one should lead to the
 * next rather than back to a list to find it.
 *
 * The buttons wait for that list. Showing "Back" first and swapping it for
 * "Next: …" a moment later moved the thing somebody was about to press. What is
 * offered next is a form that can be answered: one still waiting for the person's
 * own self-appraisal (`sendBlockedBy`) would open on a page that says so. The same
 * period comes first.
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
    (other) =>
      other.id !== review.id && !other.submitted && !other.sendBlockedBy,
  );
  const next =
    remaining.find((other) => other.cycleId === review.cycleId) ?? remaining[0];

  const markWords = mark ? ratingWordsFrom(scale.levels)(Number(mark)) : null;
  const answers = `${String(answered)} ${answered === 1 ? "answer" : "answers"}`;

  const title =
    review.kind === "SELF"
      ? "Your self-appraisal is sent"
      : review.kind === "MANAGER"
        ? `Your appraisal of ${review.subjectName} is sent`
        : `Your feedback for ${review.subjectName} is sent`;

  const firstName = review.subjectName.split(" ")[0] ?? review.subjectName;
  const details: string[] = [
    review.anonymous
      ? "It is anonymous. Nobody is told who wrote it."
      : "You can read it again, but it cannot be changed now.",
    /* What the server does next, and no more: a sent self-appraisal can be read by
       whoever appraises them; a manager's review tells nobody, and the person
       hears when the result is final; a colleague's is pooled with the others',
       with no names, and only after the period is published. */
    ...(review.kind === "SELF"
      ? [
          "Whoever appraises you can read it now.",
          "You are told when your result is ready.",
        ]
      : review.kind === "MANAGER"
        ? [`${firstName} is not told until the result is final.`]
        : [
            `${firstName} only sees it mixed in with other people's answers, once results are out.`,
          ]),
  ];
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-xl flex-col justify-center px-5 py-12">
      <SuccessMoment
        headingLevel={1}
        focusHeading
        art={<ApprovalMark state="done" size={112} />}
        title={title}
        lead={`${answers}${markWords ? ` and an overall rating of ${markWords}` : ""}, for ${review.cycleName}.`}
        details={details}
        actions={
          appraisals.loading ? undefined : next ? (
            <>
              <ButtonLink
                href={`/performance/reviews/${next.id}/answer`}
                variant="accent"
                size="lg"
                /* A person or a period can have a long name: it wraps, since
                   on a phone one line ran off the edge. */
                className="h-auto! min-h-12 max-w-full py-3 text-left whitespace-normal!"
              >
                {next.kind !== "SELF"
                  ? `Next: ${next.subjectName}`
                  : next.cycleId === review.cycleId
                    ? "Next: your self-appraisal"
                    : `Next: your self-appraisal for ${next.cycleName}`}
              </ButtonLink>
              <TextLink href="/performance">Back to performance</TextLink>
              <p className="basis-full text-body-sm text-muted">
                {remaining.length === 1
                  ? "1 more to write"
                  : `${String(remaining.length)} more to write`}
              </p>
            </>
          ) : (
            <>
              <ButtonLink href="/performance" variant="accent" size="lg">
                Back to performance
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

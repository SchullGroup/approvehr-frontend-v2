"use client";

import { FormHeadings } from "@/components/performance/form-headings";
import { pinsOf } from "@/lib/api/work-pins";
import type { ApiFormQuestion, ApiReviewDetail } from "@/lib/api/performance";
import { inGroupOrder, withHeadings } from "@/lib/performance/form-groups";
import { closingNoteLabel } from "@/lib/performance/review-comparison";
import { questionLabel } from "@/lib/performance/section-answer";
import {
  ReadAnswerBody,
  draftFrom,
  filled,
} from "@/app/(app)/performance/review-parts";

/**
 * What the person said of themselves, beside the question their manager is
 * answering.
 *
 * ## Why it is read from the self review and not from the manager's own form
 *
 * The manager's form carries the person's answer only for a directly rated
 * subsection (`selfAnswer`). An ordinary question asked of both (a written one, a
 * rating, a pick) has its answer on the **self review**, so that is where this
 * reads it, matched by the question's id: both forms are written from the same
 * period's questions, so a question put to both is the same row on each. Matching
 * on its words would pair two questions that happen to share a prompt.
 *
 * ## When it draws nothing
 *
 * Only when the person gave an answer to this very question. A question only the
 * manager was asked, a self review that has not been sent (the API lists sent ones
 * only) and a question they left blank are all the same here: no panel, and no
 * "No answer", which would read as a gap somebody left. The manager's own control
 * is then drawn on its own, as it was.
 */
export type SelfBeside = {
  question: ApiFormQuestion;
  selfReviewId: string;
  /** Whose it is, for the work pinned to an answer: "pinned by Ada Obi". */
  name: string;
};

export function selfBesideFor(
  selfReview: ApiReviewDetail | null | undefined,
  questionId: string,
): SelfBeside | null {
  if (!selfReview) return null;
  const question = selfReview.questions.find((one) => one.id === questionId);
  if (!question) return null;
  if (!filled(question, draftFrom(question))) return null;
  return {
    question,
    selfReviewId: selfReview.id,
    name: selfReview.subjectName,
  };
}

/**
 * The person's answer as a panel: read-only, in the same words the record uses
 * (`ReadAnswerBody`, so a level, a pick, a yes or no and a written answer read as
 * they do everywhere else), with the work they pinned to it.
 *
 * Their words are shown in full, with their paragraphs: a manager who can read only
 * the start of what they were told has not read it.
 */
export function SelfAnswerPanel({ beside }: { beside: SelfBeside }) {
  /* The label is above the answer, as "Your answer" is above the manager's control, so the two read
     level side by side. */
  return (
    <section aria-label="Their own answer" className="min-w-0">
      <p className="text-body-sm font-semibold text-ink">
        {`${beside.name.split(" ")[0] ?? beside.name}'s own answer`}
      </p>
      <div className="mt-3">
        <ReadAnswerBody
          question={beside.question}
          held={draftFrom(beside.question)}
          reviewId={beside.selfReviewId}
          pins={pinsOf(beside.question.pins)}
          pinnedBy={beside.name}
        />
      </div>
    </section>
  );
}

/** The whole of what the person sent about themselves, to read in a drawer while answering. */
export function SelfReviewRead({ review }: { review: ApiReviewDetail }) {
  return (
    <ul className="divide-y divide-line">
      {withHeadings(inGroupOrder(review.questions, { subsections: true }), {
        subsections: true,
      }).map(({ item: question, section, subsection: under }) => {
        /* A subsection answered as itself is not named twice. */
        const subsection = under === questionLabel(question) ? null : under;
        return (
          <li key={question.id} className="flex flex-col gap-1 py-4 first:pt-0">
            {(section !== null || subsection !== null) && (
              <div className="pb-2">
                <FormHeadings section={section} subsection={subsection} />
              </div>
            )}
            <p className="text-body-sm text-muted">{questionLabel(question)}</p>
            <ReadAnswerBody
              question={question}
              held={draftFrom(question)}
              reviewId={review.id}
              pins={pinsOf(question.pins)}
              pinnedBy={review.subjectName}
            />
          </li>
        );
      })}
      {review.summary && (
        <li className="flex flex-col gap-1 py-4">
          <p className="text-body-sm text-muted">
            {closingNoteLabel(review.kind)}
          </p>
          <p className="text-body-sm leading-relaxed break-words whitespace-pre-line text-ink">
            {review.summary}
          </p>
        </li>
      )}
    </ul>
  );
}

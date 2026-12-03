"use client";

import { pinsOf } from "@/lib/api/work-pins";
import type { ApiFormQuestion, ApiReviewDetail } from "@/lib/api/performance";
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
  /* The label is above the box, as "Your answer" is above the manager's control, so the two read
     level side by side and the boxes start together. */
  return (
    <section aria-label="Their own answer" className="min-w-0">
      <p className="text-meta font-medium text-muted">Their own answer</p>
      <div className="mt-2 rounded-xl border border-line bg-sunken p-4">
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

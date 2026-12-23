import type {
  ApiFormQuestion,
  ApiPlacement,
  ReviewKind,
} from "@/lib/api/performance";
import {
  isSectionQuestion,
  questionLabel,
} from "@/lib/performance/section-answer";

/**
 * The self review and the manager review of one person, lined up question by
 * question.
 *
 * Pure, and kept apart from the card that draws it, so what is shown beside what
 * is a decision about two lists rather than a thing to find by reading JSX.
 *
 * ## Matched by the question, never by position or by its words
 *
 * Both forms are written from the same period's questions, so a question that is
 * asked of both is **the same row** in each, with the same id. Matching on the
 * prompt would put two questions that happen to share words side by side, and
 * matching on position would shift every row below a question only one of them
 * was asked.
 *
 * A question put to one of them and not the other is still a row, with nothing in
 * the other column. Dropping it would make the comparison look as though the
 * other side had been asked and said nothing.
 *
 * ## One row, two wordings
 *
 * A question can read one way to the employee and another to the manager (a second wording, set on
 * the question). It is still **one row**, matched by its id, and each column carries the wording
 * its own form showed: the server resolves `prompt` per review, so the person's review has the
 * original and the manager's the manager wording. `wordings` is set only when both sides were asked
 * and the two read differently, and then the row has no single label of its own: each column says
 * what it was asked, because one label over both would tell one side the other's words.
 */

export const SELF_REVIEW_LABEL = "Self-appraisal";
export const MANAGER_REVIEW_LABEL = "Manager appraisal";

/**
 * One word for the closing note, by who wrote it: a manager's is their
 * recommendations, anybody else's is a note. It is one field, and it was named
 * "Closing note and recommendations" on the record and three other things in the
 * form. A comparison of two reviews, which is both at once, says "Note".
 */
export function closingNoteLabel(kind: ReviewKind | "BOTH"): string {
  return kind === "MANAGER" ? "Recommendations" : "Note";
}

export type ComparisonRow = {
  id: string;
  /** The same on both forms; the manager's when both have it. */
  prompt: string;
  /**
   * What each side was asked, where both were asked and the two wordings differ: a question with a
   * second wording for the manager. `null` for every other row, which has one label over both columns.
   */
  wordings: { self: string; manager: string } | null;
  self: ApiFormQuestion | null;
  manager: ApiFormQuestion | null;
  /** Where the question sits, the manager's when both have it. Absent from a server that sends none. */
  placement?: ApiPlacement | undefined;
};

export function comparisonRows(
  manager: readonly ApiFormQuestion[],
  self: readonly ApiFormQuestion[],
): ComparisonRow[] {
  const rows = new Map<string, ComparisonRow>();
  for (const question of manager) {
    rows.set(question.id, {
      id: question.id,
      prompt: questionLabel(question),
      wordings: null,
      manager: question,
      self: null,
      ...(question.placement ? { placement: question.placement } : {}),
    });
  }
  for (const question of self) {
    const row = rows.get(question.id);
    if (row) {
      row.self = question;
      /* Only an ordinary question has two wordings: a section's own rating is labelled by its heading,
         and a subsection's own answer by the subsection's name, the same on both sides. */
      const theirs = row.manager;
      if (
        theirs !== null &&
        !isSectionQuestion(question) &&
        !isSectionQuestion(theirs) &&
        question.prompt !== theirs.prompt
      ) {
        row.wordings = { self: question.prompt, manager: theirs.prompt };
      }
      if (!row.placement && question.placement)
        row.placement = question.placement;
    } else {
      rows.set(question.id, {
        id: question.id,
        prompt: questionLabel(question),
        wordings: null,
        manager: null,
        self: question,
        ...(question.placement ? { placement: question.placement } : {}),
      });
    }
  }
  /* By the period's own order, which both forms carry. The sort is stable, so
     questions that share a position stay in the order the manager's form had them
     and the ones only the person was asked follow. */
  const orderOf = (row: ComparisonRow): number =>
    (row.manager ?? row.self)?.order ?? 0;
  return [...rows.values()].sort((a, b) => orderOf(a) - orderOf(b));
}

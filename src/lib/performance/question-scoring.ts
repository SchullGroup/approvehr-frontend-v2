import type {
  ApiQuestion,
  CreateQuestionBody,
  ReviewAudience,
  ReviewQuestionKind,
  ScoredOptionBody,
  UpdateQuestionBody,
} from "@/lib/api/performance";
import {
  GIVE_A_LABEL,
  SCORE_RANGE,
  scoreBp,
  scoreText,
  type ChoiceDraft,
  type ChoiceProblem,
} from "@/lib/performance/answer-kind";
import { MAX_CHOICES } from "@/lib/performance/question-limits";
import { ANSWER_LABEL } from "@/lib/performance/question-groups";

/**
 * Which questions count towards the score, and what each choice of a pick question is worth.
 *
 * Pure: what is offered when, what a form holds while somebody writes it, and the body that is
 * sent. **It works out no score.** What a question comes to, and whose answer wins where several
 * people answered, is the server's, and the sentences about it are drawn as they come.
 *
 * ## The sentences here are the API's, word for word
 *
 * A control that cannot be used says why beside it, so the reasons below are the API's own
 * refusals (`docs/backend/question-scoring-handover.md` on the backend), written out so the form can
 * say them while somebody is still deciding, never instead of the API's check. If the API words
 * one differently, its sentence is what a refused save shows.
 *
 * ## Absent is not zero
 *
 * A score is blank until somebody types it. A blank is `null` in `scoredBody`, never 0%, and so a
 * choice nobody scored cannot be saved at the worth of a choice somebody scored as nothing.
 */

export const COUNTS_LABEL = "Counts towards the score";

export const COUNTS_WRITTEN_OR_FILE =
  "A question answered in words or with a file cannot count towards the score, because those answers have no score.";

/**
 * What to do about that: the answer type is the way out. It is the form's own sentence and the API never
 * says it, so it is shown on a line of its own under the API's reason and never joined to it. It names
 * the options as the Answer type field does, and only a form that still has that field says it (a saved
 * question keeps its kind).
 */
export const COUNTS_CHOOSE_ANSWER = `Under Answer type, choose "${ANSWER_LABEL.RATING}", "${ANSWER_LABEL.BOOLEAN}" or "${ANSWER_LABEL.CHOICE}" to make it count.`;

export const COUNTS_NO_SECTION =
  "A question filed under no section cannot count towards the score. File it under a section first.";

export const COUNTS_STARTED =
  "This period has started, so which questions count towards the score, and what each choice is worth, can no longer change.";

export const COUNTS_TYPED_ANSWER =
  "A question that counts cannot also take a typed answer, because a typed answer has no score.";

export const COUNTS_AUDIENCE =
  "A question that counts has to be asked of the person or of their manager.";

export const COUNTING_PICK_NEEDS_TWO =
  "A pick-one question that counts needs at least two choices, each with a score.";

export const PLAIN_PICK_NEEDS_TWO =
  "A pick-from-a-list question needs at least two choices.";

export const SAME_CHOICE_NAME =
  "Two choices have the same name. Give each choice its own name.";

/** The kinds that may count: a rating, a yes or no, and a pick whose choices have scores. */
export function canCount(kind: ReviewQuestionKind): boolean {
  return kind === "RATING" || kind === "BOOLEAN" || kind === "CHOICE";
}

/**
 * What the form offers for "Counts towards the score".
 *
 * - `hidden`: the question sits in no section, so it is general (asked and read, never scored) and
 *   the Section it is filed under already says so. A box that is always shut says nothing.
 * - `locked`: shown ticked or not as it is saved, shut, with the reason beside it: the period has
 *   started, or the kind is written or a file.
 * - `offered`: a box to tick.
 *
 * The period having started is said before the kind, because it is true of every question and the
 * kind is true of this one only when the period has not.
 */
export type CountsOffer =
  | { state: "hidden" }
  | { state: "offered" }
  | { state: "locked"; reason: string };

export function countsOffer(input: {
  kind: ReviewQuestionKind;
  /** Whether it is filed under a section. A general question is not. */
  filedUnderSection: boolean;
  /** The period has started. */
  started: boolean;
}): CountsOffer {
  if (!input.filedUnderSection) return { state: "hidden" };
  if (input.started) return { state: "locked", reason: COUNTS_STARTED };
  if (!canCount(input.kind))
    return { state: "locked", reason: COUNTS_WRITTEN_OR_FILE };
  return { state: "offered" };
}

/**
 * Why a counting question cannot be asked of only colleagues, or `null`. A question that counts is
 * answered by the person or by their manager: colleagues' feedback is anonymous and is never
 * scored. An empty list is everybody, which includes both.
 */
export function countsAudienceRefusal(
  askedOf: readonly ReviewAudience[],
): string | null {
  if (askedOf.length === 0) return null;
  return askedOf.includes("SELF") || askedOf.includes("MANAGER")
    ? null
    : COUNTS_AUDIENCE;
}

/* -------------------------------------------------------------------------- */
/* The choices, as a form holds them                                           */
/* -------------------------------------------------------------------------- */

let rows = 0;
/** A React key for a row not saved yet. Never sent, and never reused. */
export function newRowKey(): string {
  rows += 1;
  return `choice-row-${String(rows)}`;
}

/** Two blank rows: the least a pick question can have. */
export function blankChoiceRows(): ChoiceDraft[] {
  return [
    { key: newRowKey(), label: "", score: "" },
    { key: newRowKey(), label: "", score: "" },
  ];
}

/**
 * The rows a question opens on.
 *
 * Its scored choices where it has them, each with the id the server gave it (so a save keeps its
 * identity) and its score as text. A pick question that does not count, or has not counted yet, has
 * only its labels, and each row's score is blank: **a score nobody set is not 0%**. Nothing at all
 * is two blank rows.
 */
export function choiceRowsOf(
  question: Pick<ApiQuestion, "options" | "scoredOptions">,
): ChoiceDraft[] {
  const scored = question.scoredOptions;
  if (scored && scored.length > 0) {
    return [...scored]
      .sort((a, b) => a.order - b.order)
      .map((option) => ({
        key: option.id,
        id: option.id,
        label: option.label,
        score: scoreText(option.scoreBp),
      }));
  }
  if (question.options.length > 0) {
    return question.options.map((label) => ({
      key: newRowKey(),
      label,
      score: "",
    }));
  }
  return blankChoiceRows();
}

/** The labels, trimmed, in order, without a blank. What a plain pick question sends as `options`. */
export function choiceLabels(drafts: readonly ChoiceDraft[]): string[] {
  return drafts.map((row) => row.label.trim()).filter((label) => label !== "");
}

/** The body a counting pick question sends, or `null` while any score is not one. */
export function scoredBody(
  drafts: readonly ChoiceDraft[],
): ScoredOptionBody[] | null {
  const out: ScoredOptionBody[] = [];
  for (const draft of drafts) {
    const bp = scoreBp(draft.score);
    if (bp === null) return null;
    out.push({
      ...(draft.id ? { id: draft.id } : {}),
      label: draft.label.trim(),
      scoreBp: bp,
    });
  }
  return out;
}

/**
 * What is wrong with the rows, for the field it is wrong in.
 *
 * `scored` is whether the question counts: a score is asked for only then. The count sentence
 * differs too, because the API's refusal does. A repeated name is refused by the API (unlike a
 * subsection's choices, where it is only a warning) and is caught here, on the second row.
 */
export function choiceRowProblems(
  drafts: readonly ChoiceDraft[],
  scored: boolean,
): ChoiceProblem[] {
  const problems: ChoiceProblem[] = [];
  const filled = drafts.filter((row) => row.label.trim() !== "");
  /* A pick question that does not count has always dropped a blank row quietly. One that counts
     has a score to give each row, so a blank one is a problem with that row. */
  if (filled.length < 2) {
    problems.push({
      field: "count",
      message: scored ? COUNTING_PICK_NEEDS_TWO : PLAIN_PICK_NEEDS_TWO,
    });
  }
  if (drafts.length > MAX_CHOICES) {
    problems.push({
      field: "count",
      message: "Ten is the most a question can have.",
    });
  }
  const seen = new Set<string>();
  for (const draft of drafts) {
    const label = draft.label.trim();
    if (label === "") {
      if (scored)
        problems.push({
          field: "label",
          key: draft.key,
          message: GIVE_A_LABEL,
        });
      continue;
    }
    /* The API refuses a repeated name only where the choices have scores: a plain pick question
       has always allowed it, and a form must not invent a rule the server does not have. */
    const lower = label.toLowerCase();
    if (scored && seen.has(lower)) {
      problems.push({
        field: "label",
        key: draft.key,
        message: SAME_CHOICE_NAME,
      });
    }
    seen.add(lower);
    if (scored && scoreBp(draft.score) === null) {
      problems.push({ field: "score", key: draft.key, message: SCORE_RANGE });
    }
  }
  return problems;
}

/** Whether two sets of rows say the same thing, so a save has nothing to send. Order counts. */
export function sameRows(
  a: readonly ChoiceDraft[],
  b: readonly ChoiceDraft[],
  scored: boolean,
): boolean {
  if (a.length !== b.length) return false;
  return a.every((row, index) => {
    const other = b[index];
    return (
      other !== undefined &&
      row.id === other.id &&
      row.label.trim() === other.label.trim() &&
      (!scored || row.score.trim() === other.score.trim())
    );
  });
}

/* -------------------------------------------------------------------------- */
/* What is sent                                                                */
/* -------------------------------------------------------------------------- */

/**
 * The scoring fields of a new question, and nothing a server that does not know them would be sent
 * for a question that does not use them.
 *
 * - A pick question that counts sends `scoredOptions` and **no** `options`: the server sets
 *   `options` to the labels in order, and sending both is two answers to one question.
 * - A pick question that does not count sends `options`, as it always did.
 * - Any other kind that counts sends the flag alone.
 * - A question that does not count sends no flag at all, never `false`.
 */
export function scoringOfNew(
  answer: string,
  counts: boolean,
  rows: readonly ChoiceDraft[],
): Pick<
  CreateQuestionBody,
  "countsTowardsScore" | "scoredOptions" | "options"
> {
  if (answer === "CHOICE") {
    if (counts) {
      const scored = scoredBody(rows);
      return scored === null
        ? {}
        : { countsTowardsScore: true, scoredOptions: scored };
    }
    return { options: choiceLabels(rows) };
  }
  return counts ? { countsTowardsScore: true } : {};
}

/**
 * What changed about a question's scoring, for a save, and only that.
 *
 * `rows` is `null` for a question that is not a pick. A flag that did not move is not sent, and a
 * counting pick question is sent its choices only when it has just begun to count or a label or a
 * score moved. A pick question that does not count is sent `options` only when its labels moved, and
 * a counting one is told it takes no typed answer (`allowCustom: false`), because it cannot.
 */
export function scoringPatch(input: {
  initial: Pick<
    ApiQuestion,
    "options" | "scoredOptions" | "countsTowardsScore" | "allowCustom"
  >;
  /** What the form now says. Already false for a kind or a place that cannot count. */
  counts: boolean;
  rows: readonly ChoiceDraft[] | null;
}): Pick<
  UpdateQuestionBody,
  "countsTowardsScore" | "scoredOptions" | "options" | "allowCustom"
> {
  const { initial, counts, rows } = input;
  const was = initial.countsTowardsScore === true;
  const out: Pick<
    UpdateQuestionBody,
    "countsTowardsScore" | "scoredOptions" | "options" | "allowCustom"
  > = {};
  if (counts !== was) out.countsTowardsScore = counts;
  if (rows === null) return out;
  const before = choiceRowsOf(initial);
  if (counts) {
    const scored = scoredBody(rows);
    if (scored !== null && (!was || !sameRows(rows, before, true)))
      out.scoredOptions = scored;
    if (initial.allowCustom) out.allowCustom = false;
  } else if (!sameRows(rows, before, false)) {
    out.options = choiceLabels(rows);
  }
  return out;
}

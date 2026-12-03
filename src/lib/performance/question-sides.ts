import type {
  ApiQuestion,
  CreateQuestionBody,
  QuestionSides,
  UpdateQuestionBody,
} from "@/lib/api/performance";
import type { Who } from "@/lib/performance/question-groups";

/**
 * Whose answer counts, and who rates a written answer.
 *
 * Pure: what is offered when, what a form holds while somebody writes a question, and what is sent.
 * **It works out no score.** What a rated written answer comes to, and how a side is left out, is
 * the server's; the sentences that say so are the API's, word for word, and are drawn as they came.
 *
 * ## Two choices, and what each is for
 *
 * - **Counts towards the score**, for a question asked of both the employee and the manager, is one of
 *   three: both (the employee's answer feeds Self appraisal, the manager's Manager appraisal), the manager
 *   only (the employee is asked too and their answer is read and not scored), or not at all. A question
 *   asked of one side keeps the switch it always had.
 * - **Rated by**, for a written answer: nobody (the words are read and never scored), the manager, or
 *   both. A rating on the five rating names then sits beside the words, and **the rating** counts.
 *
 * ## Absent is not off
 *
 * A server that does not send `countsFor` or `ratedBy` draws neither control (`sidesKnown`): "the server
 * did not say" is not "nobody rates it" and is not "counts for both".
 */

export const COUNTS_FOR_LABEL = "Counts towards the score";

/** In the order they are offered. `NONE` is the flag off, which is what "not at all" is. */
export const COUNTS_FOR_CHOICES: readonly {
  value: QuestionSides;
  label: string;
}[] = [
  { value: "BOTH", label: "Both" },
  { value: "MANAGER", label: "Manager only" },
  { value: "NONE", label: "Not at all" },
];

/** What "manager only" means, in the API's words (the preview says the same under the question). */
export const COUNTS_MANAGER_ONLY_WORDS =
  "Only the manager's answer counts. The employee is asked it too, and their answer is read and not scored.";

export const COUNTS_SIDES_STARTED =
  "This period has started, so whose answer counts towards the score can no longer change.";

export const COUNTS_MANAGER_NOT_ASKED =
  "A question that counts for the manager only has to be asked of the manager.";

export const RATED_BY_LABEL = "Rated by";

export const RATED_BY_CHOICES: readonly {
  value: QuestionSides;
  label: string;
}[] = [
  { value: "NONE", label: "Nobody" },
  { value: "MANAGER", label: "The manager" },
  { value: "BOTH", label: "Both" },
];

/** What a rating beside the words means, in the API's words. Said under the field once a rating is chosen. */
export const RATED_BY_WORDS =
  "The words are never scored: the rating is. An answer with no rating is left out, never counted as nought.";

export const RATED_STARTED =
  "This period has started, so who rates a written question can no longer change.";

export const RATED_BOTH_NOT_ASKED =
  "A question rated by both has to be asked of both the employee and the manager.";

export const RATED_MANAGER_NOT_ASKED =
  "A question rated by the manager has to be asked of the manager.";

/**
 * Whether the server speaks of these two choices at all: the period says so (`ApiCycle.questionSides`,
 * which is what lets the first question of a new period be given them), or a question already carries
 * one of them. A server that predates both sends neither, and nothing about them is drawn: "the server did
 * not say" is not "nobody rates it".
 */
export function sidesKnown(
  questions: readonly Pick<ApiQuestion, "countsFor" | "ratedBy">[],
  period?: { questionSides?: boolean } | null,
): boolean {
  if (period?.questionSides === true) return true;
  return questions.some(
    (question) =>
      question.countsFor !== undefined || question.ratedBy !== undefined,
  );
}

/** Whether a question is asked of the manager, so whether its manager's answer can count or be rated. */
export const askedOfManager = (who: Who): boolean => who !== "EMPLOYEE";

/**
 * What a question counts for, as a form holds it. `NONE` while it does not count. A question asked of
 * one side only has no choice to make: it counts or it does not, and what it counts for is that side.
 */
export function countsForOf(
  question: Pick<ApiQuestion, "countsTowardsScore" | "countsFor">,
): QuestionSides {
  if (question.countsFor !== undefined) return question.countsFor;
  return question.countsTowardsScore === true ? "BOTH" : "NONE";
}

/** Who rates a written question, as a form holds it. */
export function ratedByOf(
  question: Pick<ApiQuestion, "ratedBy">,
): QuestionSides {
  return question.ratedBy ?? "NONE";
}

/**
 * What the choice of "Counts towards the score" comes to as the form's own switch: counting at all.
 * The three-way control and the switch say the same thing about whether it counts.
 */
export const countsAtAll = (choice: QuestionSides): boolean =>
  choice !== "NONE";

/**
 * What is offered for "Rated by".
 *
 * - `hidden`: not a written answer, or filed under no section (a general question is never scored), or
 *   asked of the employee alone (nobody it is asked of could rate it), or the server does not speak of it.
 * - `locked`: shown as it is saved, shut, with the API's reason: the period has started.
 * - `offered`: a choice, narrowed by who answers.
 */
export type RatedByOffer =
  | { state: "hidden" }
  | { state: "offered"; choices: readonly QuestionSides[] }
  | { state: "locked"; reason: string };

export function ratedByOffer(input: {
  /** The answer type the form holds: only a written one is rated. */
  written: boolean;
  /** Filed under a section. A general question is not. */
  filedUnderSection: boolean;
  who: Who;
  started: boolean;
  /** The server sends the choice at all: `sidesKnown`. */
  known: boolean;
}): RatedByOffer {
  if (!input.known || !input.written || !input.filedUnderSection)
    return { state: "hidden" };
  if (!askedOfManager(input.who)) return { state: "hidden" };
  if (input.started) return { state: "locked", reason: RATED_STARTED };
  return {
    state: "offered",
    choices:
      input.who === "BOTH" ? ["NONE", "MANAGER", "BOTH"] : ["NONE", "MANAGER"],
  };
}

/**
 * Keeps a chosen "Rated by" where it is still open, and otherwise falls back to the nearest that is: a
 * rating by both needs both asked, so once only the manager is, it is rated by the manager.
 */
export function ratedByWithin(
  value: QuestionSides,
  offer: RatedByOffer,
): QuestionSides {
  if (offer.state !== "offered") return "NONE";
  if (offer.choices.includes(value)) return value;
  return value === "BOTH" && offer.choices.includes("MANAGER")
    ? "MANAGER"
    : "NONE";
}

/**
 * What is offered for the three-way "Counts towards the score".
 *
 * Only a question asked of both has a choice to make, and only where the server speaks of it. Anywhere
 * else the form keeps its switch (`countsOffer`). Shut once the period has started, with the API's reason,
 * showing what is saved.
 */
export type CountsForOffer =
  | { state: "switch" }
  | { state: "offered" }
  | { state: "locked"; reason: string };

export function countsForOffer(input: {
  /** The switch's own offer: hidden means it cannot count at all (a general question, say). */
  switchState: "hidden" | "offered" | "locked";
  who: Who;
  started: boolean;
  known: boolean;
}): CountsForOffer {
  if (!input.known || input.who !== "BOTH") return { state: "switch" };
  if (input.switchState === "hidden") return { state: "switch" };
  if (input.started) return { state: "locked", reason: COUNTS_SIDES_STARTED };
  /* A kind that cannot count (words or a file) is the switch's to say, with its own reason. */
  if (input.switchState === "locked") return { state: "switch" };
  return { state: "offered" };
}

/* -------------------------------------------------------------------------- */
/* What is sent                                                                */
/* -------------------------------------------------------------------------- */

/**
 * The two fields a **new** question sends, beyond what `scoringOfNew` already sends, and nothing a server
 * that does not know them would be sent for a question that does not use them.
 *
 * - `countsFor` is sent only for "manager only", **beside** the flag `scoringOfNew` sends, so a server that
 *   does not know it still hears that the question counts. Both and not at all are what the flag already says.
 * - `ratedBy` is sent only for a written question somebody rates.
 */
export function sidesOfNew(input: {
  answer: string;
  who: Who;
  /** What the three-way control says, or the switch as `BOTH` or `NONE`. */
  countsFor: QuestionSides;
  ratedBy: QuestionSides;
}): Pick<CreateQuestionBody, "countsFor" | "ratedBy"> {
  const out: Pick<CreateQuestionBody, "countsFor" | "ratedBy"> = {};
  if (input.who === "BOTH" && input.countsFor === "MANAGER")
    out.countsFor = "MANAGER";
  if (input.answer === "TEXT" && input.ratedBy !== "NONE")
    out.ratedBy = input.ratedBy;
  return out;
}

/**
 * What changed about whose answer counts and who rates it, for a save, and only that.
 *
 * - `countsFor` is sent when the choice moved among the three, and also to put a stored "manager only"
 *   back to both when the question is no longer asked of the manager (the API refuses the other).
 * - `ratedBy` is sent when it moved, and as `NONE` when the question stops being a written one.
 */
export function sidesPatch(input: {
  initial: Pick<
    ApiQuestion,
    "countsTowardsScore" | "countsFor" | "ratedBy" | "kind"
  >;
  who: Who;
  /** What the form says now: `NONE`, `BOTH` or `MANAGER`. */
  countsFor: QuestionSides;
  ratedBy: QuestionSides;
  /** The kind the question will have after this save. */
  kind: ApiQuestion["kind"];
}): Pick<UpdateQuestionBody, "countsFor" | "ratedBy"> {
  const { initial } = input;
  const out: Pick<UpdateQuestionBody, "countsFor" | "ratedBy"> = {};
  const before = countsForOf(initial);
  if (input.who === "BOTH") {
    if (input.countsFor !== before && initial.countsFor !== undefined)
      out.countsFor = input.countsFor;
  } else if (before === "MANAGER" && input.who === "EMPLOYEE") {
    /* No longer asked of the manager: a stored "manager only" cannot stand. */
    out.countsFor = input.countsFor === "NONE" ? "NONE" : "BOTH";
  }
  const ratedBefore = ratedByOf(initial);
  const ratedAfter = input.kind === "TEXT" ? input.ratedBy : "NONE";
  if (initial.ratedBy !== undefined && ratedAfter !== ratedBefore)
    out.ratedBy = ratedAfter;
  return out;
}

/**
 * The words in a question's row that say whose answer counts and who rates it, or nothing: the
 * flag already has its own words (`COUNTS_FOR_LABEL`).
 */
export function sidesWords(
  question: Pick<ApiQuestion, "countsTowardsScore" | "countsFor" | "ratedBy">,
): string[] {
  const out: string[] = [];
  if (question.countsFor === "MANAGER" && question.countsTowardsScore === true)
    out.push("Manager's answer only");
  if (question.ratedBy === "MANAGER") out.push("Rated by the manager");
  if (question.ratedBy === "BOTH") out.push("Rated by both");
  return out;
}

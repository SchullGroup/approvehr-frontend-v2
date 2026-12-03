import type {
  ApiCycle,
  ApiFormQuestion,
  ApiQuestion,
  ReviewQuestionKind,
} from "@/lib/api/performance";
import type { Draft } from "@/app/(app)/performance/review-parts";

/**
 * Comments with answers, on the screens.
 *
 * A period can let the person and their manager add a short comment beside an answer to a rating, a yes
 * or no, or a pick. **A comment is read by people and never counts towards the score.** The server owns
 * every rule (`commentsAllowed` on each question, the refusals, the lock when the period starts), and this
 * file is only what a screen needs to draw and to send: the limit, the counter, the three choices of a
 * question's own setting, the words, and what goes on the wire.
 *
 * ## Absent is not off
 *
 * Everything here is optional on the wire. A server that sends none of the new fields draws none of the
 * new controls: no box for a comment (`takesComment` is true only where the server said so), no setting on
 * the period, no override on a question. A setting that is not said is neither on nor off, and nothing is
 * claimed for it.
 */

/**
 * The most a comment can be, in characters: the server's number, written here once. The server counts
 * after trimming, in UTF-16 units, as a written answer's 4,000 is, and so does this. The box never cuts a
 * paste: it says when the text is over and holds the page back until it is not.
 */
export const ANSWER_COMMENT_MAX_LENGTH = 1000;

/** The counter appears from here, so it is a quiet figure until somebody is near the end. */
export const ANSWER_COMMENT_COUNTER_FROM = 900;

/** The server's sentence for an over-long comment, word for word. It is said before the request, never after. */
export const ANSWER_COMMENT_TOO_LONG = `Keep it to ${String(ANSWER_COMMENT_MAX_LENGTH)} characters.`;

/** What the reveal under an answer says it is, and the box inside it. */
export const ADD_COMMENT = "Add a comment";
export const COMMENT_LABEL = "Comment";

/**
 * Where a comment is held, said honestly under the box. A comment is saved with the answer it sits on, so
 * the header's "Saved" covers it once the question is answered; until then it is held on this page only,
 * and a page that said "saved" about it would be claiming something the server does not have.
 */
export const COMMENT_WAITS_FOR_ANSWER = "Saved once you answer the question.";

/** The one line that says what a comment is, wherever the setting is chosen. */
export const COMMENT_NEVER_SCORED =
  "A comment is read by people and never counts towards the score.";

/** The setting, as it is named on a period. */
export const COMMENTS_SETTING = "Allow commenting with answers";
export const COMMENTS_SETTING_FIXED = "Fixed when the period started.";

/** Whether the server says a question takes a comment on this form. Absent is not "takes one". */
export function takesComment(
  question: Pick<ApiFormQuestion, "commentsAllowed">,
): boolean {
  return question.commentsAllowed === true;
}

/** The comment as it will be sent: trimmed. */
export const commentText = (held: Pick<Draft, "comment">): string =>
  (held.comment ?? "").trim();

/** Whether a comment is longer than the server takes. */
export function commentTooLong(text: string): boolean {
  return text.trim().length > ANSWER_COMMENT_MAX_LENGTH;
}

/** The sentence for a comment that is over, or null. */
export function commentProblem(text: string): string | null {
  return commentTooLong(text) ? ANSWER_COMMENT_TOO_LONG : null;
}

/**
 * The count under the box, or null while there is no need for one: from 900 characters on, so a comment
 * that is nowhere near the end is not nagged.
 */
export function commentCounter(text: string): string | null {
  const length = text.trim().length;
  if (length < ANSWER_COMMENT_COUNTER_FROM) return null;
  return `${length.toLocaleString("en-GB")} of ${ANSWER_COMMENT_MAX_LENGTH.toLocaleString("en-GB")} characters`;
}

/**
 * What to send for the comment on one answer: `undefined` to send no `comment` key at all, `null` to clear
 * what is saved, or the text.
 *
 * - Only where the question takes a comment. A question the server did not say takes one sends no key, so
 *   a server that predates this is never sent one.
 * - Nothing is sent for a comment the person never touched and that the record does not hold: absent leaves
 *   the saved comment alone, and sending a blank for it would only be noise.
 * - A blank box where a comment was saved is a clear (`null`). The server takes that as "none".
 * - **Never a comment that is over the limit**: the answer still goes, without it, and the page says why and
 *   holds the person back from leaving until it is shortened.
 */
export function commentToSend(
  question: Pick<ApiFormQuestion, "commentsAllowed" | "answer">,
  held: Pick<Draft, "comment">,
): string | null | undefined {
  if (!takesComment(question)) return undefined;
  const text = commentText(held);
  if (commentTooLong(text)) return undefined;
  const saved = (question.answer?.comment ?? "").trim();
  if (held.comment === undefined) return undefined;
  if (text === "") return saved === "" ? undefined : null;
  return text;
}

/* -------------------------------------------------------- a question's own setting */

/** The three things a question's own setting can say. */
export type CommentChoice = "follow" | "allow" | "none";

export const COMMENTS_FIELD = "Comments on this question";

export const COMMENT_CHOICES: readonly {
  value: CommentChoice;
  label: string;
}[] = [
  { value: "follow", label: "Follow the period" },
  { value: "allow", label: "Allow comments" },
  { value: "none", label: "No comments" },
];

/** Which of the three a saved question is on. `null` and absent both follow the period. */
export function commentChoiceOf(
  question: Pick<ApiQuestion, "allowComment">,
): CommentChoice {
  return question.allowComment === true
    ? "allow"
    : question.allowComment === false
      ? "none"
      : "follow";
}

/** What the choice sends: `true` or `false` overrides the period, `null` takes an override off. */
export function commentChoiceBody(choice: CommentChoice): boolean | null {
  return choice === "allow" ? true : choice === "none" ? false : null;
}

/**
 * The kinds that can take a comment, so the control is drawn only for them. A written answer is words
 * already and a file is not words. The server holds the same rule and refuses the rest in its own sentence.
 */
export function kindOffersComments(kind: ReviewQuestionKind): boolean {
  return kind === "RATING" || kind === "BOOLEAN" || kind === "CHOICE";
}

/**
 * Whether the override is drawn on a question form, and what it says if so.
 *
 * - `hidden`: the kind takes none, or the server did not say (the period says nothing and the question
 *   says nothing), so a control would look saved and change nothing.
 * - `locked`: the period has started, so the setting is what the answers were given under. It reads as it
 *   is saved, with the reason beside it.
 * - `offered`: it can be changed.
 */
export type CommentsOffer =
  | { state: "hidden" }
  | { state: "locked"; reason: string }
  | { state: "offered" };

export function commentsOffer(args: {
  kind: ReviewQuestionKind;
  /** The period's setting as the server says it, or undefined when it does not. */
  periodSays: boolean | undefined;
  /** The question's own setting as the server says it: `undefined` when it does not, or for a new question. */
  questionSays: boolean | null | undefined;
  started: boolean;
}): CommentsOffer {
  if (!kindOffersComments(args.kind)) return { state: "hidden" };
  if (args.periodSays === undefined && args.questionSays === undefined) {
    return { state: "hidden" };
  }
  if (args.started) return { state: "locked", reason: COMMENTS_SETTING_FIXED };
  return { state: "offered" };
}

/**
 * The tag a question carries in a list, or null. **Only an override that differs from the period**: a
 * question that follows the period, or that says what the period says, is quiet, because the list would
 * otherwise say the same thing on every row. Nothing where the server did not say what the period is.
 */
export function commentsTag(
  question: Pick<ApiQuestion, "allowComment" | "kind">,
  /** The period's setting as the server says it, or undefined when it does not. */
  periodSays: boolean | undefined,
): string | null {
  if (!kindOffersComments(question.kind)) return null;
  const own = question.allowComment;
  if (own === undefined || own === null) return null;
  if (periodSays === undefined) return null;
  if (own === periodSays) return null;
  return own ? "Comments on" : "No comments";
}

/* ------------------------------------------------------------- the period's setting */

/** The three states of the period's setting. A server that does not say is neither on nor off. */
export type CommentsSetting = "on" | "off" | "not said";

export function commentsSettingOf(
  period: Pick<ApiCycle, "allowAnswerComments">,
): CommentsSetting {
  return period.allowAnswerComments === true
    ? "on"
    : period.allowAnswerComments === false
      ? "off"
      : "not said";
}

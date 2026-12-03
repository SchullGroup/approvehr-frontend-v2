import type { ApiQuestion, ReviewAudience } from "@/lib/api/performance";
import {
  QUESTION_MAX_LENGTH,
  QUESTION_MIN_LENGTH,
} from "@/lib/performance/question-limits";

/**
 * A second wording of a question, shown only to the manager.
 *
 * A question can read one way to the employee and another way to the manager: the original
 * (`prompt`) is what the employee and a colleague read, and `managerPrompt` is what the manager's
 * own form reads in its place. Without one, everybody reads the original. The **server resolves**
 * which a form reads, so a review's `prompt` is already the wording for that form and nothing on
 * this side works it out; what is here is only how HR writes one and how a list says one is set.
 *
 * Pure. It works out **no rule of the product**. The API refuses a wording on a question that
 * cannot carry one, in a sentence that names the question, and the screen shows that sentence as it
 * comes. What is decided here is only which controls are drawn, so nobody is offered a switch whose
 * only outcome is that refusal, and what a save sends.
 *
 * ## Absent is not off
 *
 * `managerPrompt` is optional on a question: a server that predates it sends none. A form then
 * draws no switch, because it would look saved and move nothing (`keepsWording`). And a save that
 * sent a wording and got back a question with no such key says so (`wordingNotKept`) instead of
 * claiming it was kept: an older server drops a field it does not know and still answers 200.
 */

/** The switch. One word per idea: Employee, Manager. */
export const MANAGER_WORDING_SWITCH = "Use different wording for the manager";
/** The first box's name while the second is in use, so the two are told apart. */
export const EMPLOYEE_WORDING_LABEL = "Wording for the employee";
/** The second box. */
export const MANAGER_WORDING_LABEL = "Wording for the manager";

/** The server's sentences for a wording that is too short or too long, in the words of this field. */
export const MANAGER_WORDING_TOO_SHORT = "Write the manager's wording out.";
export const MANAGER_WORDING_TOO_LONG =
  "Keep the manager's wording short enough to read on a phone.";

/**
 * What a save says when the server answered without the field it was sent. The question itself was
 * saved, so it says what was and was not.
 */
export const MANAGER_WORDING_NOT_SAVED =
  "The question was saved, but this server has not been updated to keep a second wording for the manager, so that part was not saved.";

/**
 * What is wrong with a manager wording, in the server's sentence, or `null`. Measured the way the
 * server measures it: trimmed, so spaces around the words are not words.
 */
export function managerWordingProblem(text: string): string | null {
  const length = text.trim().length;
  if (length < QUESTION_MIN_LENGTH) return MANAGER_WORDING_TOO_SHORT;
  if (length > QUESTION_MAX_LENGTH) return MANAGER_WORDING_TOO_LONG;
  return null;
}

/**
 * Whether the server has a place to keep a second wording, read from the questions it sent.
 *
 * With none yet the answer is not known, and the switch is drawn: `wordingNotKept` says so after a
 * save if it was wrong. Once any question carries the key the server keeps one, and once questions
 * have come back without it, it does not.
 */
export function keepsWording(
  questions: readonly Pick<ApiQuestion, "managerPrompt">[],
): boolean {
  return (
    questions.length === 0 ||
    questions.some((question) => question.managerPrompt !== undefined)
  );
}

/**
 * Whether a question asked of these people has two sides, so the switch is drawn: the manager and at
 * least one other. Everybody (no list) is the manager and others, so it qualifies. A question a
 * manager wrote has one wording.
 */
export function wordingOffered(
  askedOf: readonly ReviewAudience[],
  source: ApiQuestion["source"] | undefined = "HR",
): boolean {
  if (source !== "HR") return false;
  if (askedOf.length === 0) return true;
  return (
    askedOf.includes("MANAGER") && askedOf.some((who) => who !== "MANAGER")
  );
}

/** The wording a saved question carries, or `null` for one wording for everybody. */
export function savedManagerWording(
  question: Pick<ApiQuestion, "managerPrompt"> | null | undefined,
): string | null {
  const text = question?.managerPrompt;
  return typeof text === "string" && text.trim() !== "" ? text : null;
}

/** What a new question sends: the wording, only when the switch is offered, on, and has words. */
export function managerPromptOfNew(input: {
  offered: boolean;
  on: boolean;
  text: string;
}): { managerPrompt?: string } {
  return input.offered && input.on && input.text.trim() !== ""
    ? { managerPrompt: input.text.trim() }
    : {};
}

/**
 * What a change to a saved question sends, and only what moved.
 *
 * - A wording that is on and differs from the saved one is sent.
 * - A saved wording that is no longer in use (the switch is off, or who answers no longer has two
 *   sides) is sent as `null`, which is how the server takes one off. Sending nothing there would
 *   leave it on a question the form says has one wording, and the server refuses a change to who is
 *   asked that would leave it.
 * - Anything else sends nothing, so a server that does not know the field is never sent one.
 */
export function managerPromptPatch(input: {
  offered: boolean;
  on: boolean;
  text: string;
  saved: string | null;
}): { managerPrompt?: string | null } {
  if (input.offered && input.on) {
    const text = input.text.trim();
    return text !== "" && text !== input.saved ? { managerPrompt: text } : {};
  }
  return input.saved !== null ? { managerPrompt: null } : {};
}

/**
 * Whether a save that sent a wording (or took one off) came back without the field: the server did
 * not keep it. Silent when there is no reply to read, so nothing is claimed about a reply that was
 * not seen.
 */
export function wordingNotKept(
  sent: { managerPrompt?: string | null },
  reply: unknown,
): boolean {
  if (!("managerPrompt" in sent)) return false;
  if (typeof reply !== "object" || reply === null) return false;
  return !("managerPrompt" in reply);
}

import type { ApiAnswer, ApiFormQuestion } from "@/lib/api/performance";
import { isSubsectionQuestion } from "@/lib/performance/subsection-answer";

/**
 * A pick-one question whose choices have scores, on a review form.
 *
 * Its answer is a figure, so what is held, compared and sent is the choice's **id**, never its text:
 * what a pick is worth belongs to the choice, two choices can share a label, and the label is only
 * ever read for display. Scores themselves never reach a form (`ApiFormQuestion.choices` carries
 * ids and labels), because a person answering decides which description fits, not which figure
 * they want. A pick question that does not count keeps working by its text exactly as it always did.
 *
 * ## What counts as one
 *
 * The question says it counts **and** carries its choices. A flag with no choices behind it falls
 * back to the ordinary pick question it would have been, because a form cannot send an id it was
 * never given (the API refuses that send in its own sentence, and it is shown as it comes).
 * A directly rated subsection is a different thing with its own file and is never read here.
 */

export type ScoredPickQuestion = ApiFormQuestion & {
  kind: "CHOICE";
  countsTowardsScore: true;
  choices: { id: string; label: string }[];
};

export function isScoredPick(
  question: ApiFormQuestion,
): question is ScoredPickQuestion {
  return (
    !isSubsectionQuestion(question) &&
    question.kind === "CHOICE" &&
    question.countsTowardsScore === true &&
    Array.isArray(question.choices) &&
    question.choices.length > 0
  );
}

/**
 * The id of the choice a saved answer picked, whichever name the server used for it. A scored
 * pick's response row carries it as `questionOptionId`; the subsection pick's name for the same
 * thing is `choiceOptionId`, and either is read.
 */
export function savedPickId(answer: ApiAnswer | null): string | undefined {
  if (!answer) return undefined;
  return answer.questionOptionId ?? answer.choiceOptionId ?? undefined;
}

/**
 * Whether a pick is still one of the choices the form offers. One that is not is read as no answer,
 * exactly as a subsection's is: the API would refuse it at send, and a form that called it answered
 * would say a required question is done when it cannot go.
 */
export function isLiveScoredPick(
  question: ScoredPickQuestion,
  id: string | null | undefined,
): boolean {
  return !!id && question.choices.some((choice) => choice.id === id);
}

/**
 * What a pick says, in words, or `null` for no answer. The label the API saved with the pick
 * stands for **that** pick and no other (the record says what was chosen when it was chosen, even
 * if the choice has been renamed since); a pick made in this visit is found by its id.
 */
export function scoredPickLabel(
  question: ScoredPickQuestion,
  id: string | null | undefined,
  savedLabel?: string | null,
): string | null {
  if (!id) return null;
  if (savedLabel) return savedLabel;
  return question.choices.find((choice) => choice.id === id)?.label ?? null;
}

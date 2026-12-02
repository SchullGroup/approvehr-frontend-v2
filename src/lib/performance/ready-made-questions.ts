import type { Answer } from "@/lib/performance/question-groups";

/**
 * Ready-made written questions: Challenges and Recommendations (owner request, 2 Dec 2026).
 *
 * They are **starting points, not a new kind of question**. Choosing one on the Add questions page
 * fills the Question box with the wording below and sets the answer type to a written answer; what is
 * saved is an ordinary question, editable and removable like any other, filed under whichever section
 * the form says, asked of whoever the form says. Nothing about it is stored beyond that, so there is
 * nothing for the server to know and no second way of writing a question to keep in step with the
 * first.
 *
 * A written answer is read by people and never counts towards the score, so neither of these has a
 * score and the form offers no "Counts towards the score" for them.
 *
 * The wording is neutral about who answers ("were handled", "you" meaning whoever is asked), because
 * a ready-made question is offered on every page and the person writing the period chooses who is
 * asked. Who answers is left exactly as the page had it.
 *
 * No em dashes: these sentences are on screen.
 */

export type ReadyMadeId = "challenges" | "recommendations";

export type ReadyMadeQuestion = {
  id: ReadyMadeId;
  /** The button. */
  label: string;
  /** The wording it puts in the Question box. */
  prompt: string;
  /** Always a written answer. */
  answer: Extract<Answer, "TEXT">;
};

export const READY_MADE_QUESTIONS: readonly ReadyMadeQuestion[] = [
  {
    id: "challenges",
    label: "Challenges",
    prompt:
      "What challenges came up in this period, and how were they handled?",
    answer: "TEXT",
  },
  {
    id: "recommendations",
    label: "Recommendations",
    prompt: "What would you recommend for the next period?",
    answer: "TEXT",
  },
];

/** The ready-made question whose wording this is (trimmed), or `null`. */
export function readyMadeWording(prompt: string): ReadyMadeQuestion | null {
  const wording = prompt.trim();
  return READY_MADE_QUESTIONS.find((one) => one.prompt === wording) ?? null;
}

/**
 * Whether to offer the ready-made questions beside a Question box holding `prompt`.
 *
 * Only while the box is empty or still holds one of them. Once somebody has typed their own words a
 * press would replace them without a word, and a button that is greyed instead would be a control with
 * no way to find out why. So the row goes: they have written a question of their own.
 */
export function offersReadyMade(prompt: string): boolean {
  return prompt.trim() === "" || readyMadeWording(prompt) !== null;
}

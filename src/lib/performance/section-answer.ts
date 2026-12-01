import type { ApiFormQuestion, ApiRatingScale } from "@/lib/api/performance";
import { levelWords } from "@/lib/performance/subsection-answer";

/**
 * A section's own overall rating, asked on a review form (Phase 4c).
 *
 * A period can put a section's overall rating on the form (`lib/api/section-rating.ts` is the API's
 * side of it). The form then carries one more question: its prompt is the section's name, its kind is
 * `RATING` on the company's five rating names, and it is answered and held and sent **exactly as any
 * rating question is** (`ratingValue`, 1 to 5). So the answer flow needs no new control; what this
 * file settles is the three things that are different about it, each a decision about a value.
 *
 * ## Which questions these are
 *
 * `answersSection` is optional on the wire and **absent means an ordinary question**, which is what a
 * server that predates 4c sends for every one. Nothing is read from a name or a position.
 *
 * ## What it is called on the form
 *
 * Its `prompt` is the section's own name, and the form already puts the section's name above it as a
 * heading, so the row would say the same words twice ("Behavioural competency", then "Behavioural
 * competency"). Under its heading it is called **Overall rating**; where nothing above it names the
 * section it is called by both ("Behavioural competency, overall rating"). Only the label changes: the
 * server's `prompt` is never edited, sent back or compared.
 *
 * ## The person's own answer, beside the manager's control
 *
 * On a manager's form, once the person has **sent** their review, the server sends their own answer to
 * the same question (`selfAnswer`). It is shown beside the manager's control and moves nothing for the
 * manager's side. Nothing is drawn for none: not "No answer", and never a nought. A level below 1,
 * which the server cannot produce, is read as no answer rather than as a rating of nought.
 */

/** A form question that is a section's own overall rating. */
export type SectionQuestion = ApiFormQuestion & { answersSection: true };

export function isSectionQuestion(
  question: ApiFormQuestion,
): question is SectionQuestion {
  return question.answersSection === true;
}

/** The label of a section's own question under a heading that already names the section. */
export const OVERALL_RATING_LABEL = "Overall rating";

/**
 * What a question is called on a form: its own prompt, except a section's overall rating, which is
 * **Overall rating** under its section's heading and the section's name followed by it where no
 * heading names the section.
 */
export function questionLabel(question: ApiFormQuestion): string {
  if (!isSectionQuestion(question)) return question.prompt;
  const section = (
    question.section?.name ??
    question.placement?.section?.name ??
    question.prompt
  ).trim();
  const heading = question.placement?.section?.name.trim() ?? "";
  if (heading !== "" && heading === section) return OVERALL_RATING_LABEL;
  return section === ""
    ? OVERALL_RATING_LABEL
    : `${section}, ${OVERALL_RATING_LABEL.toLowerCase()}`;
}

/**
 * The person's own answer to a section's overall rating, in the company's words, for the line beside
 * their manager's control. `null` for none: a form shows nothing then.
 */
export function sectionSelfAnswerWords(
  question: SectionQuestion,
  scale: ApiRatingScale,
): string | null {
  const own = question.selfAnswer;
  if (!own) return null;
  const level = own.ratingValue;
  if (typeof level !== "number" || level < 1) return null;
  return levelWords(level, question.section?.scaleMax ?? 5, scale);
}

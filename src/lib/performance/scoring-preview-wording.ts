import { weightLabel } from "@/lib/api/performance";

/**
 * The labels of the "What counts towards the score" preview.
 *
 * Only labels and the plain facts a label can carry (a name, a weight, a kind of answer). Every
 * sentence about a warning or a section with nothing under it is the server's and is drawn as it
 * came (`ApiScoringPreview`). Nothing here says what a figure comes to.
 */

export const PREVIEW_TITLE = "What counts towards the score";

/** What it is, said once under the title. It says what is read, not what it comes to. */
export const PREVIEW_INTRO =
  "Read from the weights as saved, and from the questions that count. It changes when either does.";

export const PREVIEW_SUBJECT = "what counts towards the score";

/** A word for what a Results part is. */
export const PREVIEW_PART_LABEL = {
  OBJECTIVES: "Objectives",
  TASKS: "Tasks done",
} as const;

/** A subsection or a whole appraisal worked out from one rating. */
export const OVERALL_RATING_WORDS = "Worked out from its overall rating.";

/** An appraisal with a weight of 0 is not part of the score. */
export const NOT_COUNTED = "Not counted";

/** A section, or a part of Results, with a weight of 0 under an appraisal is not part of it. */
export const NOT_COUNTED_HERE = "Not counted here";

/** Said when there is no period whose questions the server could read. */
export const PREVIEW_NO_BASIS =
  "No period has been made yet, so no question is read.";

/** Which period's questions were read, in its own name. */
export function basisWords(cycleName: string): string {
  return `Questions are read from ${cycleName}.`;
}

/**
 * A weight on a subsection or a group of other questions. Null where subsections are not weighted:
 * they then count equally, and a figure would claim something that is not so.
 */
export function previewWeight(bp: number | null): string | null {
  return bp === null ? null : weightLabel(bp);
}

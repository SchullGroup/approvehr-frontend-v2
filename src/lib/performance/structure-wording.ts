import { weightLabel } from "@/lib/api/performance";
import { NOT_COUNTED } from "./scoring-preview-wording";
import type { WorkedOutFrom } from "./structure";

/**
 * The words the structure editor uses, written once so a row, its info icon, a toast and a test say
 * the same thing.
 *
 * It says what a **control** does and where a thing sits. It never says how a score comes out, and
 * never repeats a rule the server enforces: the server's own sentence is shown wherever one applies
 * (the check's problems, the conversion notes, a refusal at Save).
 */

export const WORKED_OUT_LABEL = "Worked out from";

export const WORKED_OUT_OPTIONS: readonly {
  value: WorkedOutFrom;
  label: string;
}[] = [
  { value: "QUESTIONS", label: "Its questions" },
  { value: "OVERALL_RATING", label: "Its overall rating" },
];

export function workedOutLabel(value: WorkedOutFrom): string {
  return (
    WORKED_OUT_OPTIONS.find((option) => option.value === value)?.label ?? value
  );
}

/** The weight column's heading. */
export const WEIGHT_LABEL = "Weight";

/** The group of questions that sit in a section but in no subsection. */
export const OTHER_QUESTIONS_NAME = "Other questions";

/**
 * Behind the info icon on the heading of the Worked out from column. It says what each choice
 * means and nothing about how a score comes out of it.
 */
export const WORKED_OUT_NOTE =
  "Its overall rating: one rating decides the figure. Its questions: the scored answers decide. " +
  "What is under a figure that is worked out from an overall rating is still asked, and is not scored.";

/**
 * Behind the info icon on the Other questions row: what the group is. It is a label for a group
 * and makes no claim about a figure.
 */
export const OTHER_QUESTIONS_NOTE =
  "The scored questions that sit in this section but in no subsection. They count as one more group beside the subsections.";

/** A subsection answered in words is read by people and never scored: it has nothing to weigh. */
export const TEXT_NEVER_SCORED = "Answered in words, so it is never scored.";

/** Above the sections while subsections are in use and not weighted. */
export const SUBSECTIONS_EQUAL =
  "Subsections count equally inside their section. Turn on Weight subsections, under Sections, to give each its own weight.";

/** Under the three weights: what the editor does with them. */
export const STRUCTURE_INTRO =
  "Each appraisal's weight is its share of the score. Inside Manager appraisal and Self appraisal, " +
  "each section has its own weight, and the weights inside one add up to 100%.";

/** The one Save. */
export const STRUCTURE_SAVE_LABEL = "Save";
export const STRUCTURE_DISCARD_LABEL = "Discard changes";

/** Beside Save while nothing has changed, so a shut button is never a mystery. */
export const STRUCTURE_NOTHING_CHANGED = "Nothing has changed yet.";

/** Beside Save while the server's check is out, or the box has not settled. */
export const STRUCTURE_CHECKING = "Checking the weights…";

/** Beside Save when a box holds something that is not a weight. */
export const STRUCTURE_FIX_BOXES = "Fix the boxes marked above first.";

/** Beside Save when the check itself did not run: nothing is known, so Save stays shut. */
export const STRUCTURE_CHECK_FAILED =
  "The check did not run, so these weights cannot be saved yet.";

/** The one Results sentence, only where the server sent no Tasks done share. */
export const TASKS_NOT_COUNTED =
  "Tasks done is not counted while Projects is switched off, so Objectives is all of Results.";

/** What a heading's sum is: said to be the plain sum of what is typed, never a result. */
export function asTyped(sumBp: number | null): string | null {
  return sumBp === null ? null : `${weightLabel(sumBp)} as typed`;
}

/** The one button that folds or unfolds every appraisal's card. */
export const EXPAND_ALL_LABEL = "Expand all";
export const COLLAPSE_ALL_LABEL = "Collapse all";

/**
 * The line under an appraisal's name, which stays when its card is closed: what is inside and what
 * the weights in there add up to as typed. "Not counted" only where the appraisal's own typed weight
 * is 0, and then no sum is given, because nothing inside decides anything.
 */
export function appraisalSummary({
  results,
  sections,
  counts,
  sumBp,
}: {
  results: boolean;
  sections: number;
  counts: boolean;
  sumBp: number | null;
}): string | null {
  const inside = results
    ? "Inside Results"
    : sections === 0
      ? null
      : sections === 1
        ? "1 section"
        : `${String(sections)} sections`;
  const parts = [
    counts ? null : NOT_COUNTED,
    inside,
    counts && inside !== null ? asTyped(sumBp) : null,
  ].filter((part): part is string => part !== null);
  return parts.length > 0 ? parts.join(" · ") : null;
}

/** The title and the line of the toast after the whole set is saved. */
export const STRUCTURE_SAVED_TITLE = "Scoring saved";

/** The name a control is announced under: the visible row name first, then what it is. */
export function weightName(rowName: string, under: string | null): string {
  return under ? `${rowName}, weight under ${under}` : `${rowName}, weight`;
}

export function workedOutName(rowName: string): string {
  return `${rowName}, worked out from`;
}

/** The button in a section's reveal that shares 100 evenly over its subsections. */
export const SPLIT_EVENLY_LABEL = "Split evenly";

/**
 * Under a section that is worked out from its overall rating: what is under it is still asked and
 * read, and it is not scored. The reason its subsections' controls are greyed, said once beside the
 * section's own picker and not again on every row.
 */
export const UNDER_OVERALL_RATING =
  "Its questions are still asked and read, and are not scored.";

/**
 * Beside a section's picker while its appraisal is worked out from its overall rating: the higher
 * level decides, so the section's own choice is not used and cannot be changed here.
 */
export function appraisalDecides(appraisalLabel: string): string {
  return `${appraisalLabel} is worked out from its overall rating, so what is under it is not scored.`;
}

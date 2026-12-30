import type {
  ApiCompetency,
  ApiCompetencyRow,
  ApiSection,
} from "@/lib/api/performance";
import type { ApiSectionRow } from "@/lib/api/section-rating";
import type { FrameworkGroup } from "@/lib/store/performance";
import { flatCompetencies } from "@/lib/performance/scored-groups";

/**
 * What Record a level offers, now that a section can be rated as a whole (Phase 4c).
 *
 * Pure: the dropdown's options, built from what the server says about each item for the period being
 * recorded in. **This decides no rule.** What an item is worked out from and whether the period already
 * asks it on the review form are the server's (`ItemFlags` in `lib/api/section-rating.ts`) and are read
 * as they come; the server also refuses a write that would count for nothing, in its own sentence, and
 * that is shown as it comes. What is decided here is only which options are drawn, so a person is not
 * offered one whose only outcome is that refusal.
 *
 * ## Three states for an item, and one of them is "the server did not say"
 *
 * - **Worked out from its questions**: not offered. A rating recorded for it counts towards nothing,
 *   and its figure comes from the questions on the review form.
 * - **Worked out from its overall rating** and the period does not ask it on the form: offered.
 * - **Worked out from its overall rating** and the period asks it on the review form: listed and
 *   greyed, **answered on the review form**. It is one question with one answer, and that answer is
 *   given there. (Decision 6, which the server holds in one place: where it says the flag is false
 *   everywhere, the item is offered again and nothing here changes.)
 * - **The server says nothing** (an older one, or a period the new scoring rules do not apply to):
 *   offered, exactly as before. Absent is not "worked out from its questions".
 *
 * ## A section is offered as its own overall rating
 *
 * By name followed by "overall rating", first under its own heading when the company uses subsections
 * and at the end of the flat list a company that does not use them sees. Its value is prefixed
 * (`section:<id>`) so it can never be taken for a subsection's id.
 */

export const SECTION_VALUE_PREFIX = "section:";

export const sectionValue = (id: string): string =>
  `${SECTION_VALUE_PREFIX}${id}`;

/** The section an option's value names, or `null` for a subsection. */
export function sectionIdOf(value: string): string | null {
  return value.startsWith(SECTION_VALUE_PREFIX)
    ? value.slice(SECTION_VALUE_PREFIX.length)
    : null;
}

/** What a section's own rating is called. */
export const OVERALL_RATING_OPTION = "Overall rating";

/**
 * What a section's own rating is called in the list: the section's name, then overall rating. The
 * heading above it already says the section, but a closed select shows only the chosen option, and
 * "Overall rating" alone would not say whose.
 */
export const sectionOptionLabel = (section: Pick<ApiSection, "name">): string =>
  `${section.name}, ${OVERALL_RATING_OPTION.toLowerCase()}`;

/** Added to an item the period already asks on its review form. */
export const ANSWERED_ON_FORM = "Answered on the appraisal form";

/**
 * **Decision 6, and the one place the web holds it**: whether an item the period already asks on its
 * review form is listed greyed instead of offered. The plan recommends yes (the form and Record a level
 * are two doors to one judgement, and whichever wrote last used to win without a word), and the owner
 * has been asked and has not answered. The server holds the same decision in one function of its own and
 * says it per item (`answeredOnForm`), and it refuses the write in its own sentence, so to go back to
 * "last write wins" the server's flag reads false everywhere and nothing here changes. This function is
 * the web's half: make it `return false` and the item is offered whatever the flag says.
 */
export function blockedByReviewForm(
  answeredOnForm: boolean | undefined,
): boolean {
  return answeredOnForm === true;
}

export type PickerOption = {
  value: string;
  label: string;
  /** Listed and greyed: answered on the review form, so nothing is recorded here. */
  disabled: boolean;
};

export type PickerGroup = {
  /** The section's id, or its name where it has none. */
  key: string;
  label: string;
  options: PickerOption[];
};

export type RecordablePicker = {
  /** One group for each section, when the company uses subsections. */
  groups: PickerGroup[];
  /** The same options as one list, when it does not. */
  flat: PickerOption[];
  /** True when there is not one option, greyed or not. */
  empty: boolean;
};

const withForm = (label: string): string => `${label}, ${ANSWERED_ON_FORM}`;

/**
 * The options, from the groups of competencies the dialog already offers, the sections the server
 * lists for the period, and the competencies it lists for the same period.
 *
 * `null` for a list means the server did not say, and then that kind of item is neither dropped nor
 * flagged. `sections` is also `null`, and no section is offered, when the caller cannot save one.
 */
export function recordablePicker({
  groups,
  sections,
  competencies,
  grouped,
}: {
  groups: FrameworkGroup[];
  sections: readonly ApiSection[] | null;
  competencies: readonly ApiCompetency[] | null;
  grouped: boolean;
}): RecordablePicker {
  const flagOf = new Map(
    (competencies ?? []).map((one) => [
      one.id,
      { from: one.workedOutFrom, onForm: one.answeredOnForm },
    ]),
  );
  /* What is left of each group once the server's say is applied. */
  const kept: FrameworkGroup[] = groups
    .map((group) => ({
      ...group,
      competencies: group.competencies.filter(
        (one) => flagOf.get(one.id)?.from !== "QUESTIONS",
      ),
    }))
    .filter((group) => group.competencies.length > 0);

  const optionOf = (one: ApiCompetency, label: string): PickerOption => {
    const onForm = blockedByReviewForm(flagOf.get(one.id)?.onForm);
    return {
      value: one.id,
      label: onForm ? withForm(label) : label,
      disabled: onForm,
    };
  };

  /* The sections that are worked out from their own overall rating. */
  const own = (sections ?? []).filter(
    (one) => one.workedOutFrom === "OVERALL_RATING",
  );
  const sectionOption = (one: ApiSection, label: string): PickerOption => {
    const onForm = blockedByReviewForm(one.answeredOnForm);
    return {
      value: sectionValue(one.id),
      label: onForm ? withForm(label) : label,
      disabled: onForm,
    };
  };

  /* Grouped: a section's own rating leads its heading, then its competencies. */
  const byKey = new Map<string, PickerGroup>();
  const order: string[] = [];
  const groupFor = (key: string, label: string): PickerGroup => {
    let found = byKey.get(key);
    if (!found) {
      found = { key, label, options: [] };
      byKey.set(key, found);
      order.push(key);
    }
    return found;
  };
  for (const group of kept) {
    const key = group.sectionId ?? group.sectionName;
    const target = groupFor(key, group.sectionName);
    for (const one of group.competencies) {
      target.options.push(optionOf(one, one.name));
    }
  }
  for (const one of own) {
    const target = groupFor(one.id, one.name);
    target.options.unshift(sectionOption(one, sectionOptionLabel(one)));
  }
  const byGroup = order.flatMap((key) => byKey.get(key) ?? []);

  /* Flat: the competencies as they were listed, then each section by name. */
  const flat: PickerOption[] = [
    ...flatCompetencies(kept).flatMap((entry) => {
      const one = kept
        .flatMap((group) => group.competencies)
        .find((candidate) => candidate.id === entry.id);
      return one ? [optionOf(one, entry.label)] : [];
    }),
    ...own.map((one) => sectionOption(one, sectionOptionLabel(one))),
  ];

  const empty = grouped ? byGroup.length === 0 : flat.length === 0;
  return { groups: byGroup, flat, empty };
}

/** For one period whose appraisal form already asks every item. */
export const ALL_ON_FORM =
  "This period asks all of these on the appraisal form, so there is nothing to record here.";

/**
 * Said under the picker when every item is worked out from its questions, so a rating recorded here
 * would count towards nothing. A label for an empty list, not a rule: what each item is worked out
 * from is set in Settings, under Sections.
 */
export function nothingToRecordWords(canEdit: boolean): string {
  return canEdit
    ? "Every score here comes from the questions on the appraisal form, so there is nothing to record. A section can be scored by an overall rating instead, under Sections in Settings."
    : "Every score here comes from the questions on the appraisal form, so there is nothing to record.";
}

/**
 * A section's own recorded rating as a row of the person's own list, under its section's name.
 *
 * Only a row somebody has recorded is drawn, as for every other row (`ratedAt` is null only when
 * nothing has been), and the caller filters on that. A section rating has no target, so it has no gap.
 */
export function sectionRowAsRow(row: ApiSectionRow): ApiCompetencyRow {
  return {
    competencyId: sectionValue(row.sectionId),
    name: OVERALL_RATING_OPTION,
    sectionId: row.sectionId,
    sectionName: row.name,
    isCore: false,
    scaleMax: row.scaleMax,
    answerKind: "RATING",
    level: row.level,
    target: null,
    gap: null,
    note: row.note,
    ratedAt: row.ratedAt,
  };
}

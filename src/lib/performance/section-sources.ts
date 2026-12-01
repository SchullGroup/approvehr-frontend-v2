import { weightLabel } from "@/lib/api/performance";
import type {
  ApiScoringWeights,
  ApiSection,
  ScoreComponent,
} from "@/lib/api/performance";

/**
 * Which parts of the score a section can feed, and what to say about a section's place in it.
 *
 * Pure, and it works out no score. What a section is worth is the server's (`ApiSection.weightBp`,
 * its share of the whole score), and which parts exist is the company's own list from Settings, under
 * Appraisal scoring. This only reads those two and puts a section's figure in words.
 */

/**
 * The parts a rating filed under a section can reach: the competency and leadership parts are made of
 * the manager's ratings on the sections filed under them, and a Self-assessment part of the person's own
 * answers. The others are **not listed**: Tasks done comes from graded tasks, Delivery against objectives
 * from the objectives themselves and Manager appraisal from the appraisers' overall mark, so a section
 * filed under one could not reach it, and an option that can only be refused is absent rather than greyed.
 */
export const SECTION_SOURCES: readonly ScoreComponent[] = [
  "CORE_COMPETENCY",
  "BEHAVIOURAL_COMPETENCY",
  "LEADERSHIP",
  "SELF_ASSESSMENT",
];

export type SectionSource = {
  component: ScoreComponent;
  /** The company's own name for the part. */
  label: string;
};

/**
 * The parts a section can be filed under, by the names the company gave them. A source the company has
 * no part for is left out: a section filed under it would count for nothing. `null` while the parts are
 * still on their way.
 */
export function sectionSourcesOf(
  settings: ApiScoringWeights | null,
): SectionSource[] | null {
  if (settings === null) return null;
  return settings.rows
    .filter(
      (row) => row.isPart !== false && SECTION_SOURCES.includes(row.component),
    )
    .map((row) => ({ component: row.component, label: row.label }));
}

/**
 * The sections worth suggesting: one for each part that no section feeds yet, named as the part is, so a
 * company that has none starts with the ones its score is made of. Nothing for a part that already has a
 * section: a second one is the company's choice, made by adding it.
 */
export function suggestedSections(
  sources: readonly SectionSource[],
  sections: readonly Pick<ApiSection, "component">[],
): SectionSource[] {
  const fed = new Set(sections.map((section) => section.component));
  return sources.filter((source) => !fed.has(source.component));
}

/**
 * What a section is worth, in words: its share of the whole score, or that it is not in it. Null is
 * "not in the score", never 0%: its ratings are recorded and simply do not enter the mark, and 0% would
 * read as a weight somebody chose.
 */
export function scoreShareWords(weightBp: number | null | undefined): string {
  if (weightBp === null || weightBp === undefined || weightBp <= 0)
    return "Not in the score";
  return `${weightLabel(weightBp)} of the score`;
}

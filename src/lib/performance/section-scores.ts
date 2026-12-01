import type {
  ApiSectionScore,
  ApiSubsectionScore,
} from "@/lib/api/performance";

/**
 * The lines of a person's score by section, as data.
 *
 * ## Display only, and the server's words
 *
 * A section's figure is the server's (`scoreBp`), and a section with no figure
 * says why in the server's own sentence (`note`). This works out no score and
 * writes no reason: **a figure of null is never drawn as 0%**, a section that is
 * not asked is a line of text with no figure, and a written subsection is a
 * line of text that says it is read and never counts. Nothing here moves a part
 * of the mark.
 *
 * Every section is listed in the order the server gives, asked or not, so the
 * list needs no rule about what to leave out. A line with neither a figure nor a
 * note is the server saying nothing, and it is drawn as its name alone.
 */

export type SectionLine = {
  key: string;
  name: string;
  /** 0 to 10000, or null: never 0 for an absence. */
  scoreBp: number | null;
  /** "3 answers", only where there is a figure and a count to say it of. */
  counted: string | null;
  /** The server's sentence, only where there is no figure. */
  note: string | null;
  /** Null where the company does not use subsections. */
  subsections: SubsectionLine[] | null;
};

export type SubsectionLine = {
  key: string;
  name: string;
  scoreBp: number | null;
  counted: string | null;
  note: string | null;
};

const answers = (count: number): string | null =>
  count > 0 ? `${String(count)} ${count === 1 ? "answer" : "answers"}` : null;

const subsectionLine = (one: ApiSubsectionScore): SubsectionLine => ({
  key: one.competencyId,
  name: one.name,
  scoreBp: one.scoreBp,
  counted: one.scoreBp === null ? null : answers(one.evidenceCount),
  note: one.scoreBp === null ? one.note : null,
});

/** One side's sections as the lines to draw, in the server's order. */
export function sectionLinesOf(
  sections: readonly ApiSectionScore[],
): SectionLine[] {
  return sections.map((one) => ({
    key: one.sectionId,
    name: one.name,
    scoreBp: one.scoreBp,
    counted: one.scoreBp === null ? null : answers(one.evidenceCount),
    note: one.scoreBp === null ? one.note : null,
    subsections: one.subsections ? one.subsections.map(subsectionLine) : null,
  }));
}

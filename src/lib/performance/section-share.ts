import { weightLabel } from "@/lib/api/performance";

/**
 * What a section is worth, in words: its share of the whole score, or that it is not in it.
 *
 * Pure, and it works out no score. The figure is the server's (`ApiSection.weightBp`, the section's share
 * of the whole score), set under Parts of the score. Null is "not in the score", never 0%: its ratings
 * are recorded and simply do not enter the score, and 0% would read as a weight somebody chose.
 */
export function scoreShareWords(weightBp: number | null | undefined): string {
  if (weightBp === null || weightBp === undefined || weightBp <= 0)
    return "Not in the score";
  return `${weightLabel(weightBp)} of the score`;
}

/**
 * The sections that carry a share of the score, as the slices of a pie, and the
 * ones that do not, by name.
 *
 * Pure, and it works out no score: each slice is a section's own `weightBp`, the
 * share of the **whole** score the server gives it. A section with no weight is not
 * a slice of nought, it is simply not in the score, so it is named apart and never
 * drawn. When the sections add up to less than the whole, what is left belongs to
 * parts that are not sections (an objective's results, say) and is said as such
 * rather than stretched over the sections; the pie then still closes, and nothing
 * is inflated.
 */
export type SectionSlices = {
  /** Largest first, so the pie reads from its biggest share. */
  slices: { label: string; bp: number }[];
  /** The rest of the whole score, in basis points, held by parts that are not sections. 0 when none. */
  elsewhereBp: number;
  /** Sections that are not in the score, in the order the page lists them. */
  outside: string[];
  /** What the sections add up to. */
  totalBp: number;
};

export function sectionSlices(
  sections: readonly { name: string; weightBp: number | null | undefined }[],
): SectionSlices {
  const weighted = sections
    .filter(
      (section): section is { name: string; weightBp: number } =>
        typeof section.weightBp === "number" && section.weightBp > 0,
    )
    .map((section) => ({ label: section.name, bp: section.weightBp }));
  const totalBp = weighted.reduce((sum, slice) => sum + slice.bp, 0);
  return {
    slices: [...weighted].sort(
      (a, b) => b.bp - a.bp || a.label.localeCompare(b.label),
    ),
    elsewhereBp: totalBp < 10_000 ? 10_000 - totalBp : 0,
    outside: sections
      .filter(
        (section) =>
          typeof section.weightBp !== "number" || section.weightBp <= 0,
      )
      .map((section) => section.name),
    totalBp,
  };
}

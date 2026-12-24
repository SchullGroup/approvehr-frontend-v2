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

import type { ApiQuestion, ApiScoringPreview } from "@/lib/api/performance";

/**
 * Which sections have a weight and nothing counting towards it, read off the server's preview.
 *
 * Pure, and it works out nothing: whether a section is scored from its questions, its subsections or
 * its own rating is the server's, and it says so by leaving `mark` on a section only when the
 * section has a weight and nothing is scored under it. This only gathers those sentences by section,
 * so the Add questions step can say them beside the section they are about. A section can carry one
 * under each appraisal that lists it (Manager appraisal and Self appraisal), so it is a list.
 *
 * **Absent is not "nothing to warn about" and is not a warning.** No preview (a manager who may not
 * read it, a server that predates it, a read that failed) gives an empty map, which draws nothing.
 */
export function nothingCountsBySection(
  preview: ApiScoringPreview | null,
): ReadonlyMap<string, readonly string[]> {
  const out = new Map<string, string[]>();
  for (const appraisal of preview?.appraisals ?? []) {
    for (const section of appraisal.sections) {
      if (section.mark === null || section.mark.trim() === "") continue;
      out.set(section.sectionId, [
        ...(out.get(section.sectionId) ?? []),
        section.mark,
      ]);
    }
  }
  return out;
}

/** Whether two sets of sentences say the same thing, so a held answer can settle. */
export function sameNothingCounts(
  a: ReadonlyMap<string, readonly string[]>,
  b: ReadonlyMap<string, readonly string[]>,
): boolean {
  if (a.size !== b.size) return false;
  for (const [key, lines] of a) {
    const other = b.get(key);
    if (!other || other.length !== lines.length) return false;
    if (lines.some((line, at) => line !== other[at])) return false;
  }
  return true;
}

/**
 * A short stamp of what the questions say about counting. It changes whenever a question is added,
 * removed, filed under another section, has its "Counts towards the score" switch moved, or has whose
 * answer counts or who rates it changed (a rated written question counts through its rating), and not
 * for anything else (not for their order, not for their wording), so the preview is read again exactly then.
 */
export function countingStamp(
  questions: readonly Pick<
    ApiQuestion,
    "id" | "sectionId" | "countsTowardsScore" | "countsFor" | "ratedBy"
  >[],
): string {
  /* FNV-1a over the three facts that decide it: a 32-bit stamp is plenty to tell one list from the next. */
  let hash = 0x811c9dc5;
  /* Sorted, so putting the questions in another order (which moves nothing that counts) asks nothing again. */
  const text = questions
    .map(
      (one) =>
        `${one.id}:${typeof one.sectionId === "string" ? one.sectionId : "-"}:${
          one.countsTowardsScore === true ? "1" : "0"
        }:${one.countsFor ?? "-"}:${one.ratedBy ?? "-"}`,
    )
    .sort()
    .join("|");
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${String(questions.length)}-${(hash >>> 0).toString(16)}`;
}

/**
 * What to do about it, said once. The server's sentence says what is wrong (the section has a weight
 * and nothing counts towards it, so it is left out and the others share its weight); this says where
 * the way out is, on the page the person is looking at.
 */
export const NOTHING_COUNTS_WAY_OUT =
  "Switch on Counts towards the score for one of its questions to bring it back.";

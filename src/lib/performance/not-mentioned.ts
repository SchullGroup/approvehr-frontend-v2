/**
 * Which of somebody's objectives their self-appraisal says nothing about.
 *
 * Plain word matching, on the page: it is a reminder, not a judgement, so it leans towards
 * saying nothing. An objective counts as mentioned once two of the words that carry its meaning
 * turn up anywhere in what they wrote, half of them where it has fewer than four, or one long
 * word: nobody writes "reconciliation" about something else.
 */

const FILLER = new Set(
  "with from that this their your into over under than then each every more less least most have been will year quarter month week objective goal target ensure increase reduce improve deliver complete achieve".split(
    " ",
  ),
);

/** "closed", "closing" and "closes" are the same word here. */
const stem = (word: string) => word.replace(/(?:ing|ed|es|s|e)$/u, "");

const meaningful = (text: string): string[] =>
  (text.toLowerCase().match(/[\p{L}\p{M}]{4,}/gu) ?? [])
    .filter((word) => !FILLER.has(word))
    .map(stem);

export function objectivesNotMentioned(
  objectives: readonly string[],
  written: readonly string[],
): string[] {
  const said = new Set(written.flatMap(meaningful));
  if (said.size === 0) return [];
  return objectives.filter((title) => {
    const words = [...new Set(meaningful(title))];
    const found = words
      .filter((word) => said.has(word))
      .reduce((sum, word) => sum + (word.length >= 8 ? 2 : 1), 0);
    return words.length > 0 && found < Math.min(2, words.length / 2);
  });
}

import {
  changeOutOf5Label,
  outOf5FromBp,
  outOf5Label,
} from "@/lib/api/performance";

/**
 * The fairness check in the words the rest of the module uses: a score is a
 * figure from 1.0 to 5.0, and a gap is the difference between two of them.
 *
 * The API sends basis points here. These only change the unit; nothing works a
 * score out, and a score's own word ("Meets Expectations") is always the
 * server's.
 */

/** "2.6", from basis points. */
export const outOf5 = (bp: number): string => outOf5Label(outOf5FromBp(bp));

/**
 * How far one score sits from another, signed.
 *
 * It is the difference of the two figures as printed, so a reader who takes
 * 2.6 from 3.7 gets the number that is written beside them.
 */
export const gapOutOf5 = (scoreBp: number, againstBp: number): number =>
  Math.round((outOf5FromBp(scoreBp) - outOf5FromBp(againstBp)) * 10) / 10;

/** "1.1 below the evidence", "0.4 above it", "Level with the evidence". */
export function gapWords(
  scoreBp: number,
  againstBp: number,
  against = "the evidence",
): string {
  const gap = gapOutOf5(scoreBp, againstBp);
  if (gap === 0) return `Level with ${against}`;
  return `${outOf5Label(Math.abs(gap))} ${gap < 0 ? "below" : "above"} ${against}`;
}

/**
 * What somebody typed as a score, in the unit the API keeps, or null when it is
 * not a figure from 1.0 to 5.0 with at most one decimal.
 */
export function bpFromOutOf5(typed: string): number | null {
  if (!/^\d(?:[.,]\d)?$/.test(typed.trim())) return null;
  const value = Number(typed.trim().replace(",", "."));
  if (value < 1 || value > 5) return null;
  return Math.round(((value - 1) / 4) * 10_000);
}

/** A distance on the scale with no direction: "0.3", never "0.0". */
export function sizeOutOf5(bp: number): string {
  const size = Math.round(((4 * Math.abs(bp)) / 10_000) * 10) / 10;
  return size === 0 ? "less than 0.1" : outOf5Label(size);
}

/** "-0.3", "+0.1" or "0.0": the figure at the end of a comparison. */
export const signedOutOf5 = (bp: number): string => {
  const words = changeOutOf5Label(bp);
  return /[1-9]/.test(words) ? words : "0.0";
};

/**
 * "from 3.3 to 3.1". A move too small for one decimal is written with two:
 * "from 3.1 to 3.1" would say nothing happened.
 */
export function movedWords(fromBp: number, toBp: number): string {
  const from = outOf5(fromBp);
  const to = outOf5(toBp);
  if (from !== to || fromBp === toBp) return `from ${from} to ${to}`;
  const fine = (bp: number) => (1 + (4 * bp) / 10_000).toFixed(2);
  return `from ${fine(fromBp)} to ${fine(toBp)}`;
}

/**
 * A sentence the API wrote, on the same scale as the figures around it.
 *
 * It words gaps as "8.4 points" and scores as "48.25%". Only what is certainly
 * a score is changed: "gave 60% of their team the same band" is a share of
 * people, and "80% achieved" is progress.
 */
export function onOutOf5(text: string): string {
  const score = (percent: string) => outOf5(Number(percent) * 100);
  return text
    .replace(/(\d+(?:\.\d+)?) points?\b/g, (_, n: string) =>
      sizeOutOf5(Number(n) * 100),
    )
    .replace(
      /\b((?:mark|score)(?: this period)? (?:is|was|averaged|of)|averag(?:ing|ed)|evidence (?:suggests|supports|points to)) (\d+(?:\.\d+)?)%/gi,
      (_, before: string, n: string) => `${before} ${score(n)}`,
    )
    .replace(/(\d+(?:\.\d+)?)%(?= (?:that )?the evidence\b)/g, (_, n: string) =>
      score(n),
    );
}

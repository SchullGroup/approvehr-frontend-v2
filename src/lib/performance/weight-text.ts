import { FULL_WEIGHT_BP } from "@/lib/api/performance";

/**
 * A weight as the person types it, and the basis points the API holds.
 *
 * The one place a typed percent becomes an integer. Never a float in a payload: `12.345` is held as
 * 1235 basis points (a weight is two decimals at most, and the field's step says so), and an empty
 * or non-numeric box is **a problem to be fixed, not a zero**. A weight of 0 is a choice somebody
 * made; a box left empty is nothing, and reading it as 0 would put a figure into a payload that
 * nobody typed (ADR 0003).
 */

/** One basis point, the smallest weight the API holds, as a percent step. */
export const WEIGHT_STEP = "0.01";

/** Percent text to integer basis points, clamped to 0 to 10,000. Only meaningful when `weightTextProblem` is null. */
export function toBp(text: string): number {
  const value = Number(text);
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(FULL_WEIGHT_BP, Math.round(value * 100)));
}

/** What is wrong with a typed weight, in a short sentence, or null. */
export function weightTextProblem(text: string): string | null {
  const value = Number(text);
  if (text.trim() === "" || !Number.isFinite(value)) return "Enter a weight.";
  if (value < 0 || value > 100) return "A number between 0 and 100.";
  return null;
}

/** A saved weight as the text its box starts with: `2500` is `"25"`, `5833` is `"58.33"`. */
export function bpToText(bp: number): string {
  return String(bp / 100);
}

/**
 * The plain sum of typed weights, or null while any of them is not a usable number. Said to be the
 * plain sum of what is typed: the server's own sums are for a saved set, and no figure is claimed
 * over a half-typed box.
 */
export function typedSum(texts: readonly string[]): number | null {
  let sum = 0;
  for (const text of texts) {
    if (weightTextProblem(text) !== null) return null;
    sum += toBp(text);
  }
  return sum;
}

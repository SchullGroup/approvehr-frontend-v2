/**
 * A rough cost, shown before anybody applies, and nothing more.
 *
 * The lender's offer is the only real figure: the API rebuilds it, compares it
 * kobo for kobo and works out the yearly rate itself. This is the range a
 * person can expect from the lender's published terms, so they are not asked to
 * apply blind. It is always worded "about", and it never reaches an offer card.
 *
 * Integer kobo throughout, and the same rounding as the API: half up.
 */

/** Basis points in a whole. */
const BP = 10_000;

/** `kobo` x `bp` / 10 000, to whole kobo, half up. Mirrors `shareOf` in the API's `maths.ts`. */
export function shareOf(kobo: number, bp: number): number {
  return Math.floor((kobo * bp * 2 + BP) / (BP * 2));
}

export type LenderTerms = {
  minMonthlyRateBp?: number;
  maxMonthlyRateBp?: number;
  maxLoanFeeBp?: number;
};

export type Estimate = {
  /** The lowest and highest monthly repayment the published rates allow. */
  fromKobo: number;
  toKobo: number;
  /** The most the fee can be, taken from the loan before it reaches the bank. */
  feeUpToKobo: number;
  /** What is paid back in all, at the highest rate. */
  totalUpToKobo: number;
};

/** The monthly repayment of a flat-rate loan: interest on the original amount, spread evenly. */
export function instalmentKobo(
  principalKobo: number,
  termMonths: number,
  monthlyRateBp: number,
): number {
  const interest = shareOf(principalKobo, monthlyRateBp) * termMonths;
  return Math.floor((principalKobo + interest) / termMonths);
}

/**
 * Null when the lender has published no rate to estimate from: a screen with
 * nothing honest to say says nothing, rather than a figure it made up.
 */
export function estimateFor(
  principalKobo: number,
  termMonths: number,
  terms: LenderTerms,
): Estimate | null {
  if (principalKobo <= 0 || termMonths < 1) return null;
  const high = terms.maxMonthlyRateBp ?? terms.minMonthlyRateBp;
  const low = terms.minMonthlyRateBp ?? terms.maxMonthlyRateBp;
  if (high === undefined || low === undefined) return null;
  const interestHigh = shareOf(principalKobo, high) * termMonths;
  return {
    fromKobo: instalmentKobo(principalKobo, termMonths, low),
    toKobo: instalmentKobo(principalKobo, termMonths, high),
    feeUpToKobo: shareOf(principalKobo, terms.maxLoanFeeBp ?? 0),
    totalUpToKobo: principalKobo + interestHigh,
  };
}

/** `0.597` is `59.7%`. The API sends the rate as a fraction. */
export function yearlyRateLabel(apr: number): string {
  return `${(apr * 100).toFixed(1)}%`;
}

/** `300` is `3%` and `350` is `3.5%`. */
export function monthlyRateLabel(bp: number): string {
  const percent = bp / 100;
  return `${Number.isInteger(percent) ? String(percent) : percent.toFixed(2).replace(/0$/, "")}%`;
}

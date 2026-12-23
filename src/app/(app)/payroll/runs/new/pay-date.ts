/**
 * A payroll's pay day before anybody has chosen one.
 *
 * Companies pay near the end of the month, on a day that moves (Kene, 22 Dec
 * 2026). So this is only where the date starts: the last working day of the
 * month. It is changed on the payroll's own card, and the day the bank actually
 * paid replaces it when the payroll is marked as paid. Public holidays are not
 * counted here.
 *
 * Dates are `YYYY-MM-DD` and worked in UTC, so no timezone can move a day.
 */

function lastDayOf(period: string): number {
  return new Date(
    Date.UTC(Number(period.slice(0, 4)), Number(period.slice(5, 7)), 0),
  ).getUTCDate();
}

function dateIn(period: string, day: number): string {
  return `${period}-${String(day).padStart(2, "0")}`;
}

/** The last day of the month, or the Friday before it when that is a weekend. */
export function defaultPayDate(period: string): string {
  let day = lastDayOf(period);
  for (;;) {
    const weekday = new Date(`${dateIn(period, day)}T00:00:00Z`).getUTCDay();
    if (weekday !== 0 && weekday !== 6) return dateIn(period, day);
    day -= 1;
  }
}

/**
 * The pay date after moving from one month to another.
 *
 * A date left at its default gets the new month's default, so stepping on from
 * November does not carry its Monday the 30th into December. A day somebody
 * chose is kept, clamped to the new month's length, so the 31st becomes the
 * 30th in September rather than rolling into October.
 */
export function payDateForMonth(
  payDate: string,
  fromPeriod: string,
  toPeriod: string,
): string {
  if (payDate === defaultPayDate(fromPeriod)) return defaultPayDate(toPeriod);
  const chosen = Number(payDate.slice(8, 10)) || lastDayOf(toPeriod);
  return dateIn(toPeriod, Math.min(chosen, lastDayOf(toPeriod)));
}

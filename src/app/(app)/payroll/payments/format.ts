import { formatDate } from "@/lib/time";

/**
 * Dates, written out: `28/07/26` is ambiguous in a country that reads both
 * orders.
 *
 * Always UTC, on purpose: every caller has a day and no time (`payDate`, a
 * `YYYY-MM` period), so there is no moment for the company's zone to move, and
 * moving it could only land on the wrong day.
 */

/** `2026-07-28` → `28 July 2026`. Date-only: always UTC, see header comment. */
export function longDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return formatDate(iso, "UTC");
}

/**
 * `2026-08-01` → `August 2026`. The pay period, as a person says it.
 * Date-only: always UTC, see header comment.
 */
export function monthLabel(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const [, month, year] = formatDate(iso, "UTC").split(" ");
  return `${month} ${year}`;
}

/** `7` → `7 people`, `1` → `1 person`. Used in button labels, so it is exact. */
export function people(count: number): string {
  return `${count} ${count === 1 ? "person" : "people"}`;
}

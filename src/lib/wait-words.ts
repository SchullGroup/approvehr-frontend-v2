/**
 * How long to wait, in words a person can use.
 *
 * Pure, and the one place this sentence's number is written, so a refused read and a refused save
 * cannot give two different waits for the same refusal.
 *
 * It rounds **up** to the minute and says "about". The API's figure is the seconds left in a fixed
 * window, and a person who is told "12 minutes" and comes back at 11 gets refused again, which is
 * worse than being told 13. Under a minute it does not count seconds: a countdown on a refusal
 * invites somebody to press the button on the last tick, and the answer is the same either side of
 * it.
 *
 * Anything that is not a usable wait (not a number, zero or less) returns `null`, because "try
 * again in about 0 minutes" is a claim, and the caller then says the sentence it said before it
 * knew.
 */
export function waitWords(seconds: number | null | undefined): string | null {
  if (
    typeof seconds !== "number" ||
    !Number.isFinite(seconds) ||
    seconds <= 0
  ) {
    return null;
  }
  if (seconds < 60) return "less than a minute";
  const minutes = Math.ceil(seconds / 60);
  if (minutes >= 60) return "more than an hour";
  return minutes === 1 ? "about a minute" : `about ${String(minutes)} minutes`;
}

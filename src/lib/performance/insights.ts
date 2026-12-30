import type { ApiSnapshot } from "@/lib/api/performance-insights";
import { outOf5FromBp } from "@/lib/api/performance";

/** A gap on the scale people read, so what is said is the difference between what is shown. */
function between(from: number, to: number): number {
  return Math.round((outOf5FromBp(to) - outOf5FromBp(from)) * 10) / 10;
}

/** "Up 0.2 since H1 2026", or null when there is nothing to compare with. */
export function sinceWords(
  before: ApiSnapshot["before"],
  people: number,
): string | null {
  if (!before) return null;
  const gap = between(before.thenBp, before.nowBp);
  const moved =
    gap === 0
      ? `Same as ${before.cycleName}`
      : `${gap > 0 ? "Up" : "Down"} ${Math.abs(gap).toFixed(1)} since ${before.cycleName}`;
  /* Fewer people than are here: the comparison is about them, and says so. */
  return before.people < people
    ? `${moved}, for the ${String(before.people)} scored in both`
    : moved;
}

/** How somebody, or a group, saw themselves beside how they were rated. Null when alike. */
export function selfGapWords(
  one: ApiSnapshot["selfAndManager"],
  who: "person" | "group",
): string | null {
  if (!one) return null;
  const gap = between(one.managerBp, one.selfBp);
  if (gap === 0) {
    return who === "person"
      ? "On average, they rate themselves the same as their manager does"
      : "On average, staff rate themselves the same as managers do";
  }
  const by = `${Math.abs(gap).toFixed(1)} ${gap > 0 ? "higher" : "lower"}`;
  return who === "person"
    ? `They rate themselves ${by} than their manager does`
    : `Staff rate themselves ${by} than managers do`;
}

/** "0.2 above the company", "In line with the company". */
export function besideCompany(
  bp: number | null,
  companyBp: number | null,
): string | null {
  if (bp === null || companyBp === null) return null;
  const gap = between(companyBp, bp);
  if (gap === 0) return "In line with the company";
  return `${Math.abs(gap).toFixed(1)} ${gap > 0 ? "above" : "below"} the company`;
}

/** The change in one person's score, "+0.3", or null when it cannot be told. */
export function changeWords(
  now: number | null,
  then: number | undefined,
): string | null {
  if (now === null || then === undefined) return null;
  const gap = between(then, now);
  return gap === 0
    ? "No change"
    : `${gap > 0 ? "+" : "−"}${Math.abs(gap).toFixed(1)}`;
}

import type { ApiCycle } from "@/lib/api/performance";

/**
 * Which period the Results page opens on, and the words it says when it cannot show one.
 *
 * ## The period it opens on
 *
 * A draft has no scores, so it is not offered. Of the rest the page opens on the **latest period whose
 * results have been shared**, because that is the one a company has settled on, and on the newest
 * running one when none has been. That is different from the fairness check, which opens on the period
 * in play: the question here is how the company came out, and an unfinished period is only a
 * provisional answer to it. Either way the picker reaches every other, and a link that names a period
 * (`?period=`) opens on it.
 */
export function resultsPeriods(cycles: readonly ApiCycle[]): ApiCycle[] {
  return cycles.filter(hasResults);
}

/** A draft has no scores, so the page has nothing to show for it. Every other stage has something. */
function hasResults(cycle: Pick<ApiCycle, "stage">): boolean {
  return cycle.stage !== "DRAFT";
}

/**
 * The way to the Results page for one period, or null where it would not open on that period.
 *
 * The page opens on a period named by `?period=` only if it is one of `resultsPeriods`, and otherwise
 * quietly opens on another, so a link to a draft, or to a period that has been put away (the list the
 * page reads leaves those out), would show somebody another period's figures under this period's name.
 * Where the page cannot open on the period there is no link, rather than a link that goes somewhere else.
 */
export function resultsHrefFor(
  cycle: Pick<ApiCycle, "id" | "stage">,
  archived: boolean,
): string | null {
  if (archived || !hasResults(cycle)) return null;
  return `/performance/results?period=${encodeURIComponent(cycle.id)}`;
}

/** The id to show: the one asked for if it is on offer, else the default above, or null for none. */
export function chooseResultsPeriod(
  choices: readonly ApiCycle[],
  picked: string | null,
): string | null {
  if (picked !== null && choices.some((cycle) => cycle.id === picked)) {
    return picked;
  }
  return (
    (choices.find((cycle) => cycle.stage === "PUBLISHED") ?? choices[0])?.id ??
    null
  );
}

export const NO_RESULTS_PERIOD = {
  title: "No results yet",
  description:
    "Results appear here once an appraisal period has started and people have scores.",
} as const;

/** Said once, under the figures, for a period whose results have not been shared. */
export const RESULTS_PERIOD_RUNNING =
  "This period is still running, so these averages move as reviews are sent and made final.";

/** For a reader who may not see everybody's scores. Word for word the report's own. */
export const RESULTS_RESTRICTED = {
  title: "This page covers the whole company",
  description:
    "It shows everyone's scores together, so it is only open to people who can see every employee's record.",
} as const;

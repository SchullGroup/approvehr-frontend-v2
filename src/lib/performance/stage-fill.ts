import type { ApiCycleReport, ApiProgressCount } from "@/lib/api/performance";

/**
 * How full each of a period's four stages is, from the work that has actually
 * been done.
 *
 * The period's bar used to be drawn from the stage alone: Self was a quarter,
 * Manager a half. So it moved only when somebody pressed the button that moves
 * the stage, and stood still while the forms came in (UAT, 7 Dec 2026: "I have to
 * move it to Manager appraisal before it moves"). The stage is a decision HR
 * makes; the work is something people do. The bar shows the second, and the
 * stage stays as the word under it.
 *
 * Each stage is a quarter of the bar and fills by its own "done of how many":
 * self-reviews in out of the forms there are, manager reviews in out of the
 * manager reviews there are, scores made final out of the people in the period,
 * scores answered out of the ones made final. A stage with nothing to measure yet
 * (no form, nothing made final) is empty and is never drawn full: "0 of 0" is not
 * a finished stage.
 */

export type StageCounts = {
  self: ApiProgressCount;
  manager: ApiProgressCount;
  finalised: ApiProgressCount;
  acknowledged: ApiProgressCount;
};

/**
 * The four counts out of a period's report: the API's own set where it sends one,
 * so every screen says the same "x of y", and the older fields where it does not.
 * Null when there is no report, which is "not known" and never "nothing done".
 */
export function countsFromReport(
  report: ApiCycleReport | null,
): StageCounts | null {
  if (!report) return null;
  if (report.progress) return report.progress;
  return {
    self: { done: report.forms.selfIn, of: report.forms.people },
    /* Reviews, not people: somebody with two appraisers is two reviews. */
    manager: {
      done: report.forms.managerIn,
      of: report.forms.managerIn + report.forms.managerOutstanding,
    },
    finalised: { done: report.marks.finalised, of: report.marks.people },
    /* You can only answer a score you have been told, so the denominator is
       what has been made final, not the headcount. */
    acknowledged: {
      done: report.marks.acknowledged,
      of: report.marks.finalised,
    },
  };
}

/** One stage's fullness, 0 to 1. Nothing to measure, or a figure that is not a number, is empty. */
export function fillOf(count: ApiProgressCount): number {
  if (!Number.isFinite(count.done) || !Number.isFinite(count.of)) return 0;
  if (count.of <= 0 || count.done <= 0) return 0;
  return Math.min(1, count.done / count.of);
}

/** The four stages' fullness, in the bar's order: Self, Manager, Final, Acknowledged. */
export function stageFills(
  counts: StageCounts,
): [number, number, number, number] {
  return [
    fillOf(counts.self),
    fillOf(counts.manager),
    fillOf(counts.finalised),
    fillOf(counts.acknowledged),
  ];
}

/** The share of the whole way through, 0 to 1: each stage is a quarter. */
export function overallShare(counts: StageCounts): number {
  return stageFills(counts).reduce((sum, fill) => sum + fill, 0) / 4;
}

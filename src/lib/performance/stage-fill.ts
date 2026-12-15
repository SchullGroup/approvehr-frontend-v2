import type {
  ApiCycleReport,
  ApiProgressCount,
  ApiProgressStep,
  ReviewCycleStage,
} from "@/lib/api/performance";
import { answeredIn } from "@/lib/performance/progress-words";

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

/**
 * One person's own bar while the period is in its self stage.
 *
 * The period's stage is HR's decision and does not change when somebody sends their form, so a bar drawn
 * from it alone stood still: an employee who had answered everything and pressed Send saw the same quarter
 * they saw before they began. For the reader's **own** appraisal the bar follows their own work. Self fills
 * as questions are answered and is full once the form is sent, and the current stage becomes Manager, which
 * is where their appraisal now is. The three stages after it are not theirs to measure (their manager's
 * form is not shown to them until it is final), so they stay empty, never full.
 *
 * `mine` is null for somebody with no form in the period, and then there is no bar of their own to draw.
 */
export type OwnProgress = {
  submitted: boolean;
  steps: readonly ApiProgressStep[];
};

export function ownCounts(mine: OwnProgress): StageCounts {
  const { answered, total } = answeredIn(mine.steps);
  const nothing: ApiProgressCount = { done: 0, of: 0 };
  return {
    self: mine.submitted ? { done: 1, of: 1 } : { done: answered, of: total },
    manager: nothing,
    finalised: nothing,
    acknowledged: nothing,
  };
}

/** The stage a person's own appraisal is at: Manager once their self form is sent. */
export function ownStage(
  stage: ReviewCycleStage,
  mine: Pick<OwnProgress, "submitted">,
): ReviewCycleStage {
  return stage === "SELF" && mine.submitted ? "MANAGER" : stage;
}

/**
 * What Settings, Notifications calls each of Performance's notices.
 *
 * The API's rules are event keys with no description of their own, so the screen prettifies whatever arrives. For
 * Performance that gave "Performance objective to agree" and "Review reminder", which are the developer's words and
 * not the company's. These are the plain-words names, one per event the API writes a rule for
 * (`NOTICES` in `approvehr-backend/src/modules/performance/notices.ts`).
 *
 * One word per idea, as everywhere in Performance: Objective, Target, Rating, Score. There is no "round" and no
 * "KPI" or "goal" here, and a test fails if a label uses one.
 *
 * A key that is not here is not an error: the screen falls back to the prettified key, so a rule a newer API writes
 * is listed and switchable the day it ships. `tests/notice-labels.test.ts` reads the API's file, where there is one
 * beside this repo, and fails for a key it has no label for.
 */
export const PERFORMANCE_NOTICE_LABELS: Readonly<Record<string, string>> = {
  /* Objectives */
  "performance.objective.assigned": "Objective given to a person",
  "performance.objective.added": "Draft objective added for a person",
  "performance.objective.shared": "Objective shared",
  "performance.objective.to_agree": "Objective sent to be agreed",
  "performance.objective.agreed": "Objective agreed",
  "performance.objective.declined": "Objective declined",
  "performance.objective.not_agreed": "Objective not agreed",
  "performance.objective.reopened": "Objective reopened",
  "performance.target.met": "Target met",
  "performance.target.confirmed": "Target confirmed done",
  "performance.objective.done": "Objective marked done",
  "performance.objective.stopped": "Objective stopped",
  "performance.task.graded": "Task graded",
  /* Periods and forms */
  "performance.self_review.open": "Self-appraisal opens",
  "performance.reviews.to_write": "Reviews to write",
  "performance.self_review.nudge": "Reminder to send a self-appraisal",
  "performance.forms.reminder": "Forms still to send",
  "review.reminder": "Reminder before the due date",
  "performance.self_review.sent": "Self-appraisal sent",
  "performance.peer.asked": "Feedback asked from a colleague",
  "performance.review.sent_back": "Review sent back",
  "performance.appraiser.added": "Appraiser added",
  "performance.appraisals.to_write": "Appraisals to write",
  "performance.appraiser.removed": "Appraiser removed",
  "performance.period.overdue": "Forms past the due date",
  /* After the manager sends */
  "review.finalised": "Rating made final",
  "performance.rating.awaiting_sign_off": "Rating waiting for sign-off",
  "performance.reviews.all_sent": "All appraisers have sent",
  "performance.rating.acknowledged": "Rating seen",
  "performance.rating.disputed": "Rating disputed",
  "performance.period.published": "Review ready to read",
  /* Sending an appraisal to the person it is about, and what comes back */
  "performance.round.sent": "Appraisal sent to the employee",
  "performance.round.returned": "Employee replied",
  "performance.round.forwarded": "Reply forwarded to the manager",
  "performance.round.closed": "Request closed",
};

/** The plain name of a Performance notice, or null for an event that is not one of them. */
export function performanceNoticeLabel(event: string): string | null {
  return PERFORMANCE_NOTICE_LABELS[event] ?? null;
}

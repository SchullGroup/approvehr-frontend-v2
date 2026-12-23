/**
 * Holding any one of these is what makes "waiting on you" a question that can
 * ever have an answer. Used here and by the sidebar's count, so the two cannot
 * drift apart: a plain employee's badge once showed the whole company's.
 */
export const APPROVE_PERMISSIONS = [
  "APPROVE_LEAVE",
  "APPROVE_LEAVE_ALL",
  "APPROVE_PAYROLL",
  "APPROVE_LOANS",
  "REVIEW_LOAN_APPLICATIONS",
  "APPROVE_EXPENSES",
] as const;

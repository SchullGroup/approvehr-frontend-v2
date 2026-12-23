import type { StatusTone } from "@/components/ui";
import type { OvertimeStatus } from "@/lib/overtime/derive";

/**
 * The dot beside each status, in one place so the list, the entry sheet and
 * your own page cannot drift. Always next to its word, `STATUS_LABEL`.
 *
 * `PAID` is not green: green here means somebody approved something, and "on a
 * payslip" is a fact about a run.
 */
export const STATUS_TONE: Record<OvertimeStatus, StatusTone> = {
  PENDING: "waiting",
  APPROVED: "good",
  DECLINED: "quiet",
  PAID: "moving",
};

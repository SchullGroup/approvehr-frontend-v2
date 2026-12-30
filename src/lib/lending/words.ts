import type {
  ApiApplication,
  ApiApplicationStatus,
  ApiInstalment,
  ApiLoan,
  ApiLoanStatus,
} from "@/lib/api/lending";
import { dayIn, formatDateShort, formatMonth } from "@/lib/time";

/**
 * The words the Borrow screen uses, one name per state. `WITH_LENDER` and `IN_REVIEW` are the
 * same thing to a person ("With {lender}"), so they have one word; no enum is ever printed.
 * These replace `APPLICATION_LABELS` and `LOAN_LABELS` on screen.
 */

export function applicationWord(
  status: ApiApplicationStatus,
  lender: string,
): string {
  switch (status) {
    case "SUBMITTED":
    case "IN_REVIEW":
    case "WITH_LENDER":
      return `With ${lender}`;
    case "OFFERED":
      return "Offer to read";
    case "ACCEPTED":
      return "Accepted";
    case "DECLINED":
      return "Not approved";
    case "WITHDRAWN":
      return "Withdrawn";
    case "EXPIRED":
      return "Offer expired";
    case "FAILED":
      return "Could not be sent";
  }
}

export const LOAN_WORD: Record<ApiLoanStatus, string> = {
  AWAITING_PAYOUT: "Waiting to be paid out",
  ACTIVE: "Repaying",
  IN_ARREARS: "Behind",
  SETTLED: "Repaid",
  OFF_PAYROLL: "No longer repaid from payroll",
  WRITTEN_OFF: "Written off",
  CANCELLED: "Cancelled",
};

export function instalmentWord(
  status: ApiInstalment["status"],
  lender: string,
): string {
  switch (status) {
    case "SCHEDULED":
      return "To come";
    case "DEDUCTED":
      return "Taken from your payslip";
    case "REMITTED":
      return `Paid to ${lender}`;
    case "PARTIAL":
      return "Part taken";
    case "MISSED":
      return "Not taken this month";
    case "WAIVED":
      return "Waived";
  }
}

/** The dot beside an instalment: a missed one is the only one to look at. */
export function instalmentTone(
  status: ApiInstalment["status"],
): "waiting" | "good" | "quiet" {
  if (status === "MISSED" || status === "PARTIAL") return "waiting";
  if (status === "DEDUCTED" || status === "REMITTED") return "good";
  return "quiet";
}

/** The dot beside a loan or an application. */
export function stateTone(
  application: ApiApplication | null,
  loan: ApiLoan | null,
): "waiting" | "moving" | "good" | "quiet" {
  if (loan) {
    if (loan.status === "IN_ARREARS") return "waiting";
    if (loan.status === "SETTLED") return "good";
    return loan.status === "ACTIVE" || loan.status === "AWAITING_PAYOUT"
      ? "moving"
      : "quiet";
  }
  switch (application?.status) {
    case "OFFERED":
      return "waiting";
    case "SUBMITTED":
    case "IN_REVIEW":
    case "WITH_LENDER":
    case "ACCEPTED":
      return "moving";
    default:
      return "quiet";
  }
}

/** The one phrase for a history row: the loan's word once there is a loan. */
export function stateWord(
  application: ApiApplication | null,
  loan: ApiLoan | null,
): string {
  if (loan) return LOAN_WORD[loan.status];
  if (application) {
    return applicationWord(application.status, application.lender);
  }
  return "";
}

export function monthsText(count: number): string {
  return count === 1 ? "1 month" : `${count} months`;
}

/** Kobo to a naira string for a sentence. A figure on its own uses `Money`. */
export function nairaText(kobo: number): string {
  return `₦${(kobo / 100).toLocaleString("en-NG", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

/** Lenders and their dates are Nigerian; an instant is read in Lagos. */
const LAGOS = "Africa/Lagos";

export function dateText(iso: string): string {
  return formatDateShort(iso, LAGOS);
}

export function monthText(iso: string): string {
  return formatMonth(dayIn(iso, LAGOS)?.slice(0, 7));
}

/** A rate in basis points as a percentage with two decimals: 450 is "4.50%". */
export function ratePercent(bp: number): string {
  return `${(bp / 100).toFixed(2)}%`;
}

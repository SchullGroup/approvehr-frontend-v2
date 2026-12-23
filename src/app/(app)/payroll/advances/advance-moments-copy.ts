import type { StatusTone } from "@/components/ui";
import { formatMoney } from "@/components/ui/money-format";
import type { ApiAdvance, ApiAdvanceStatus } from "@/lib/api/advances";

/**
 * What is said about pay drawn early, kept apart from the screens so it can be
 * tested without drawing anything.
 *
 * The thing it is most careful about is the one the API is most careful about:
 * **approved is not paid.** Approving signs a request off; the money moves when
 * somebody sends it, and payroll takes it back only once it has been marked as
 * paid. So nobody is told a deduction is coming before then, and an approval
 * always says the money has not been sent.
 */

/** Naira, in full, from the API's kobo. */
export const money = (amountKobo: number): string =>
  formatMoney(Math.round(amountKobo) / 100, "NGN", { decimals: true });

/** What comes off a payslip: what was drawn, and the fee if there is one. */
const offPayslip = (advance: { amountKobo: number; feeKobo: number }) =>
  `${money(advance.amountKobo + advance.feeKobo)} comes off your next payslip${
    advance.feeKobo > 0 ? `, with the ${money(advance.feeKobo)} fee` : ""
  }`;

/** While somebody is typing an amount, before they send it. */
export const askLine = (amountKobo: number, feeKobo: number): string =>
  offPayslip({ amountKobo, feeKobo });

/** A request that has just been sent, as the person sending it sees it. */
export function advanceSentCopy(advance: {
  amountKobo: number;
  feeKobo: number;
}): { title: string; line: string } {
  return {
    title: "Your request is sent for approval",
    line: `Once it is paid, ${offPayslip(advance)}`,
  };
}

/** Signed off, which is not the same as sent. */
export const advanceApprovedTitle = (advance: {
  employeeName: string;
}): string => `${advance.employeeName}'s request is approved, not sent yet`;

/** One word or two beside the dot. */
export const ADVANCE_STATUS: Record<ApiAdvanceStatus, [StatusTone, string]> = {
  REQUESTED: ["waiting", "Waiting"],
  APPROVED: ["moving", "Approved, not sent yet"],
  PAID: ["good", "Paid"],
  DECLINED: ["quiet", "Declined"],
  CANCELLED: ["quiet", "Withdrawn"],
  RECOVERED: ["good", "Taken back"],
};

/**
 * What comes off a payslip, and when. The API gives an outstanding figure for a
 * request nobody has approved too, which is not owed by anybody, and one that is
 * approved but not sent is not owed yet either.
 */
export function owedLine(
  advance: Pick<ApiAdvance, "status" | "outstandingKobo">,
): { term: string; kobo: number } | null {
  if (advance.outstandingKobo <= 0) return null;
  if (advance.status === "APPROVED") {
    return {
      term: "Comes off payslip once paid",
      kobo: advance.outstandingKobo,
    };
  }
  if (advance.status === "PAID") {
    return { term: "Still to come off payslip", kobo: advance.outstandingKobo };
  }
  return null;
}

/** "50", "12.5": a percentage without a trailing `.0`. */
function percent(value: number): string {
  return String(Math.round(value * 100) / 100);
}

/**
 * Said when the settings are saved: what they now are, so somebody who changed
 * one can see all of them, and a fee is never saved silently.
 */
export function policySavedToast(policy: {
  enabled: boolean;
  /** A percentage, e.g. 50. */
  maxPercent: number;
  minNaira: number;
  feeNaira: number;
}): { title: string; detail?: string } {
  if (!policy.enabled) return { title: "Pay early is off for staff" };
  const naira = (amount: number) =>
    formatMoney(amount, "NGN", { decimals: true });
  return {
    title: "Pay early is on for staff",
    detail: `Up to ${percent(policy.maxPercent)}% of what they have earned, from ${naira(policy.minNaira)}${
      policy.feeNaira > 0 ? `, with a ${naira(policy.feeNaira)} fee` : ""
    }.`,
  };
}

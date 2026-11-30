import type {
  ApiEnrolment,
  ApiLendingPolicy,
  ApiRateCard,
  ApiRemittance,
  ApiRemittanceStatus,
} from "@/lib/api/lending";
import { formatMoney } from "@/components/ui/money-format";
import { monthlyRateLabel } from "@/lib/lending/estimate";

/**
 * The words on the company's side of lender loans, kept apart so they can be
 * tested and so a lawyer has one place to read them.
 */

/**
 * What accepting a lender's agreement means, in how it works day to day.
 *
 * This is the working summary shown beside the agreement's version. The text
 * the company is actually bound by is the lender agreement itself, and counsel's
 * wording replaces this summary before any real lender goes live.
 */
export const AGREEMENT_POINTS = (lender: string): string[] => [
  "Payroll takes each instalment from the borrower's payslip, after tax, in the same run as their pay.",
  `After each payroll is approved you are given a remittance: how much to send ${lender}, where to send it and the reference to use.`,
  "Send it within three working days of payday. If it is late, the payroll approvers are reminded.",
  `If somebody leaves, ${lender} is told straight away and what is left is taken from their final pay, up to what the law allows.`,
  "You see the amount taken and who it goes to. You never see who applied, what they were offered or why a lender said no.",
];

const percent = (bp: number): string => {
  const value = bp / 100;
  return `${Number.isInteger(value) ? String(value) : value.toFixed(1)}%`;
};

export const policyPercent = percent;

/** `₦10,000 to ₦500,000, 1 to 6 months, 2.5% to 3.5% a month, fee up to 1%`. */
export function termsLine(terms: ApiRateCard): string {
  const parts: string[] = [];
  if (terms.minAmountKobo !== undefined || terms.maxAmountKobo !== undefined) {
    parts.push(
      [
        terms.minAmountKobo !== undefined
          ? formatMoney(terms.minAmountKobo / 100)
          : null,
        terms.maxAmountKobo !== undefined
          ? formatMoney(terms.maxAmountKobo / 100)
          : null,
      ]
        .filter((p): p is string => p !== null)
        .join(" to "),
    );
  }
  if (terms.minTermMonths !== undefined || terms.maxTermMonths !== undefined) {
    parts.push(
      `${String(terms.minTermMonths ?? 1)} to ${String(terms.maxTermMonths ?? terms.minTermMonths ?? 1)} months`,
    );
  }
  if (
    terms.minMonthlyRateBp !== undefined &&
    terms.maxMonthlyRateBp !== undefined
  ) {
    parts.push(
      `${monthlyRateLabel(terms.minMonthlyRateBp)} to ${monthlyRateLabel(terms.maxMonthlyRateBp)} a month`,
    );
  } else if (terms.maxMonthlyRateBp !== undefined) {
    parts.push(`up to ${monthlyRateLabel(terms.maxMonthlyRateBp)} a month`);
  }
  if (terms.maxLoanFeeBp !== undefined && terms.maxLoanFeeBp > 0) {
    parts.push(`fee up to ${percent(terms.maxLoanFeeBp)}`);
  }
  return parts.join(", ");
}

export function enrolmentCopy(
  e: Pick<ApiEnrolment, "status" | "lenderStatus">,
): {
  label: string;
  tone: "neutral" | "success" | "warning" | "danger" | "info";
} {
  if (e.lenderStatus === "SUSPENDED" || e.status === "SUSPENDED")
    return { label: "Paused", tone: "danger" };
  if (e.status === "ENDED") return { label: "Ended", tone: "neutral" };
  if (e.status === "ACTIVE") return { label: "Accepted", tone: "success" };
  return { label: "Waiting for you", tone: "warning" };
}

/** A sandbox lender moves no real money, and every screen that shows one says so. */
export const isTestLender = (e: Pick<ApiEnrolment, "lenderStatus">): boolean =>
  e.lenderStatus === "SANDBOX";

/** The sentence under the switch, which depends on what is in the way. */
export function switchHelp(
  policy: ApiLendingPolicy | null,
  hasAccepted: boolean,
): string {
  if (!hasAccepted) return "Accept a lender's agreement first.";
  return policy?.enabled
    ? "Staff who qualify can borrow."
    : "Nobody can borrow until you switch this on.";
}

export function remittanceCopy(r: Pick<ApiRemittance, "status" | "late">): {
  label: string;
  tone: "neutral" | "success" | "warning" | "danger" | "info";
} {
  const base: Record<
    ApiRemittanceStatus,
    {
      label: string;
      tone: "neutral" | "success" | "warning" | "danger" | "info";
    }
  > = {
    EXPECTED: { label: "To pay", tone: "warning" },
    PART_RECEIVED: { label: "Part paid", tone: "warning" },
    RECEIVED: { label: "Paid", tone: "success" },
    SETTLED: { label: "Paid", tone: "success" },
    DISPUTED: { label: "Disputed", tone: "danger" },
  };
  const copy = base[r.status];
  return r.late && (r.status === "EXPECTED" || r.status === "PART_RECEIVED")
    ? { label: `${copy.label}, late`, tone: "danger" }
    : copy;
}

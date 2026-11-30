import type {
  ApiApplication,
  ApiApplicationStatus,
  ApiInstalmentStatus,
  ApiLoan,
  ApiLoanStatus,
} from "@/lib/api/lending";
import { formatMoney } from "@/components/ui/money-format";

/**
 * Every sentence the Borrow screen says about where somebody's money is.
 *
 * Here and not in the screen so the words can be tested, and so the one thing
 * they must never do is checked in one place: **say a loan is paid before the
 * lender has paid it.** "Accepted" is a signature; "paid out" is money in a
 * bank account. The two are different statuses and different sentences.
 *
 * Plain and short. Somebody reading this is deciding about their own money.
 */

export type Tone =
  "neutral" | "accent" | "success" | "warning" | "danger" | "info";

export type StatusCopy = { label: string; tone: Tone; lead: string };

/** An application that is not yet a loan. `OFFERED` is drawn as the offer itself. */
export function applicationCopy(
  app: Pick<ApiApplication, "status" | "lender" | "declineReason">,
): StatusCopy {
  const copy: Record<ApiApplicationStatus, StatusCopy> = {
    SUBMITTED: {
      label: "Sent",
      tone: "info",
      lead: `Your application is on its way to ${app.lender}.`,
    },
    IN_REVIEW: {
      label: "Your company is checking it",
      tone: "info",
      lead: `Someone at your company looks at it first, then it goes to ${app.lender}.`,
    },
    WITH_LENDER: {
      label: `With ${app.lender}`,
      tone: "info",
      lead: `${app.lender} is deciding. You will get a message when there is an answer.`,
    },
    OFFERED: {
      label: "Offer ready",
      tone: "success",
      lead: `${app.lender} has made you an offer. Read it, then accept or let it run out.`,
    },
    ACCEPTED: {
      label: "Accepted",
      tone: "success",
      lead: "You accepted the offer.",
    },
    DECLINED: {
      label: "Not approved",
      tone: "danger",
      lead:
        app.declineReason ??
        "This application was not approved. Nothing was taken from you.",
    },
    WITHDRAWN: {
      label: "Withdrawn",
      tone: "neutral",
      lead: "This application was withdrawn. Nothing was taken from you.",
    },
    EXPIRED: {
      label: "Ran out",
      tone: "neutral",
      lead: "The offer ran out before it was accepted. You can apply again.",
    },
    FAILED: {
      label: "Did not go through",
      tone: "danger",
      lead: "We could not finish this application. Nothing was taken from you. You can try again.",
    },
  };
  return copy[app.status];
}

/** Still moving: the screen offers a way to look again. */
export const isWaiting = (status: ApiApplicationStatus): boolean =>
  status === "SUBMITTED" || status === "IN_REVIEW" || status === "WITH_LENDER";

/** The application is not finished, so a second one cannot be started. */
export const isLive = (status: ApiApplicationStatus): boolean =>
  isWaiting(status) || status === "OFFERED" || status === "ACCEPTED";

export function loanCopy(loan: Pick<ApiLoan, "status" | "lender">): StatusCopy {
  const copy: Record<ApiLoanStatus, StatusCopy> = {
    AWAITING_PAYOUT: {
      label: "Waiting for the money",
      tone: "info",
      lead: `${loan.lender} has not paid it out yet. Your first repayment starts once it has.`,
    },
    ACTIVE: {
      label: "Being repaid",
      tone: "success",
      lead: "It is being repaid from your payslip, one instalment a month.",
    },
    IN_ARREARS: {
      label: "Behind",
      tone: "warning",
      lead: "An instalment could not be taken in full. The rest is taken from your next payslip.",
    },
    OFF_PAYROLL: {
      label: "Repaid to the lender direct",
      tone: "warning",
      lead: `You have left the company, so it no longer comes off your pay. ${loan.lender} will tell you how to pay the rest.`,
    },
    SETTLED: {
      label: "Repaid",
      tone: "neutral",
      lead: "This loan is fully repaid.",
    },
    WRITTEN_OFF: {
      label: "Closed by the lender",
      tone: "neutral",
      lead: `${loan.lender} has closed this loan.`,
    },
    CANCELLED: {
      label: "Cancelled",
      tone: "neutral",
      lead: "This loan was cancelled. Nothing is taken from your pay.",
    },
  };
  return copy[loan.status];
}

/** A loan that is over, whichever way it ended. */
export const isClosedLoan = (status: ApiLoanStatus): boolean =>
  status === "SETTLED" || status === "CANCELLED" || status === "WRITTEN_OFF";

export function instalmentCopy(
  status: ApiInstalmentStatus,
  lender: string,
): { label: string; tone: Tone } {
  switch (status) {
    case "SCHEDULED":
      return { label: "Coming up", tone: "neutral" };
    case "DEDUCTED":
      return { label: "Taken from your pay", tone: "info" };
    case "REMITTED":
      return { label: `Paid to ${lender}`, tone: "success" };
    case "PARTIAL":
      return { label: "Part taken", tone: "warning" };
    case "MISSED":
      return { label: "Not taken", tone: "danger" };
    case "WAIVED":
      return { label: "Waived", tone: "neutral" };
  }
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** `2026-12-01` is `December 2026`. Read from the string: a Date would shift it by a time zone. */
export function monthOf(iso: string): string {
  const [year, month] = iso.split("-");
  const name = MONTHS[Number(month) - 1];
  return name ? `${name} ${year ?? ""}`.trim() : iso;
}

/** `2026-12-07T…` is `7 December 2026`. */
export function dayOf(iso: string): string {
  const [year, month, day] = iso.slice(0, 10).split("-");
  const name = MONTHS[Number(month) - 1];
  return name ? `${String(Number(day))} ${name} ${year ?? ""}`.trim() : iso;
}

/** What the person is told the moment they accept. */
export function acceptedCopy(offer: {
  netPayoutKobo: number;
  termMonths: number;
  lender: string;
}): { title: string; lead: string; details: string[] } {
  return {
    title: "You have taken the loan",
    lead: `${offer.lender} will pay ${formatMoney(offer.netPayoutKobo / 100)} into your bank account. You will get a message when it arrives.`,
    details: [
      `You repay it in ${String(offer.termMonths)} instalments, taken from your payslip.`,
      "The first one is taken after the money has reached you, not before.",
    ],
  };
}

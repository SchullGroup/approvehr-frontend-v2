import { describe, expect, it } from "vitest";
import {
  acceptedCopy,
  applicationCopy,
  dayOf,
  instalmentCopy,
  isClosedLoan,
  isLive,
  isWaiting,
  loanCopy,
  monthOf,
} from "@/app/(app)/payroll/borrow/borrow-copy";
import type { ApiApplicationStatus, ApiLoanStatus } from "@/lib/api/lending";

/**
 * What the Borrow screen says about where somebody's money is.
 *
 * The rule under all of it: nothing says money has reached a bank account until
 * the lender has paid it. Accepting an offer is a signature, not a payment.
 */

const ALL_APPLICATION: ApiApplicationStatus[] = [
  "SUBMITTED",
  "IN_REVIEW",
  "WITH_LENDER",
  "OFFERED",
  "ACCEPTED",
  "DECLINED",
  "WITHDRAWN",
  "EXPIRED",
  "FAILED",
];
const ALL_LOAN: ApiLoanStatus[] = [
  "AWAITING_PAYOUT",
  "ACTIVE",
  "IN_ARREARS",
  "OFF_PAYROLL",
  "SETTLED",
  "WRITTEN_OFF",
  "CANCELLED",
];

describe("an application in words", () => {
  it("has a sentence for every status", () => {
    for (const status of ALL_APPLICATION) {
      const copy = applicationCopy({
        status,
        lender: "Acme",
        declineReason: null,
      });
      expect(copy.label.length).toBeGreaterThan(0);
      expect(copy.lead.length).toBeGreaterThan(0);
    }
  });

  it("gives a decline the lender's reason, to the borrower, in the lender's words", () => {
    const copy = applicationCopy({
      status: "DECLINED",
      lender: "Acme",
      declineReason: "Your company did not approve this application.",
    });
    expect(copy.lead).toBe("Your company did not approve this application.");
  });

  it("says nothing was taken when it did not go through", () => {
    expect(
      applicationCopy({ status: "FAILED", lender: "Acme", declineReason: null })
        .lead,
    ).toContain("Nothing was taken");
  });

  it("tells what is still moving from what is finished", () => {
    expect(isWaiting("WITH_LENDER")).toBe(true);
    expect(isWaiting("OFFERED")).toBe(false);
    expect(isLive("OFFERED")).toBe(true);
    expect(isLive("DECLINED")).toBe(false);
    expect(isLive("EXPIRED")).toBe(false);
  });
});

describe("a loan in words", () => {
  it("has a sentence for every status", () => {
    for (const status of ALL_LOAN) {
      const copy = loanCopy({ status, lender: "Acme" });
      expect(copy.label.length).toBeGreaterThan(0);
      expect(copy.lead.length).toBeGreaterThan(0);
    }
  });

  it("does not say it has been paid before the lender has paid it", () => {
    const waiting = loanCopy({ status: "AWAITING_PAYOUT", lender: "Acme" });
    expect(waiting.lead).toContain("has not paid it out yet");
    expect(waiting.label.toLowerCase()).not.toContain("paid");
  });

  it("separates taken from pay from paid to the lender", () => {
    expect(instalmentCopy("DEDUCTED", "Acme").label).toBe(
      "Taken from your pay",
    );
    expect(instalmentCopy("REMITTED", "Acme").label).toBe("Paid to Acme");
  });

  it("knows which loans are over", () => {
    expect(isClosedLoan("SETTLED")).toBe(true);
    expect(isClosedLoan("ACTIVE")).toBe(false);
    expect(isClosedLoan("IN_ARREARS")).toBe(false);
  });
});

describe("dates", () => {
  it("reads a date from its text, so a time zone cannot move it", () => {
    expect(monthOf("2026-12-01")).toBe("December 2026");
    expect(dayOf("2026-12-07T23:30:00.000Z")).toBe("7 December 2026");
  });
});

describe("the moment after accepting", () => {
  it("says the lender will pay, not that it has", () => {
    const copy = acceptedCopy({
      netPayoutKobo: 9_900_000,
      termMonths: 3,
      lender: "Acme",
    });
    expect(copy.lead).toContain("will pay");
    expect(copy.lead).toContain("₦99,000");
    expect(copy.details.join(" ")).toContain("after the money has reached you");
  });
});

import { describe, expect, it } from "vitest";
import type { ApiLoan } from "@/lib/api/loans";
import {
  loanAddedCopy,
  loanApprovedTitle,
  loanRequestedCopy,
} from "@/app/(app)/payroll/loans/loan-moments-copy";

/**
 * What is said when a staff loan is asked for, added, or approved.
 *
 * Tested because each line has to be true of what just happened: a request is
 * not a loan yet, an approval on different terms is not the loan that was
 * applied for, and nobody is said to have been told.
 */

const loan: ApiLoan = {
  id: "loan-1",
  employeeId: "e1",
  employeeName: "Chidi Nwosu",
  employeeNo: "AHR-1",
  jobTitle: "Engineer",
  principalKobo: 30_000_000,
  interestRate: 0,
  interestKobo: 0,
  totalRepayableKobo: 30_000_000,
  termMonths: 6,
  monthlyRepaymentKobo: 5_000_000,
  outstandingKobo: 30_000_000,
  status: "PENDING",
  reason: null,
  startPeriod: null,
  decidedById: null,
  decidedByName: null,
  decidedAt: null,
  declinedReason: null,
  completedAt: null,
  createdAt: "2026-10-01T10:00:00.000Z",
};

describe("a loan that was just asked for", () => {
  const copy = loanRequestedCopy({ loan, startPeriod: "2026-11-01" });

  it("says it is sent for approval, never that it is approved", () => {
    expect(copy.title).toBe("Sent for approval");
  });

  it("carries the monthly figure, the month asked for and the term", () => {
    expect(copy.line).toBe(
      "₦50,000.00 a month from November 2026, for 6 months",
    );
  });

  it("names one month as one month", () => {
    const one = loanRequestedCopy({
      loan: { ...loan, termMonths: 1, monthlyRepaymentKobo: 30_000_000 },
      startPeriod: "2026-11-01",
    });
    expect(one.line).toBe("₦300,000.00 in November 2026");
  });

  it("names the person when it was asked for on their behalf", () => {
    const theirs = loanRequestedCopy({
      loan,
      startPeriod: "2026-11-01",
      forName: "Chidi Nwosu",
    });
    expect(theirs.title).toBe("Chidi Nwosu's loan sent for approval");
  });

  it("never says anybody has been told", () => {
    expect(`${copy.title} ${copy.line}`).not.toMatch(
      /told|notified|informed|alerted|!/i,
    );
  });
});

describe("a loan added by somebody who can approve it", () => {
  const added = { ...loan, employeeName: "Chidi Nwosu" };

  it("names whose, and starts from the month the API settled on", () => {
    expect(
      loanAddedCopy({ ...added, startPeriod: "2027-01-01" }, "2026-12-01"),
    ).toEqual({
      title: "Loan added for Chidi Nwosu",
      line: "₦50,000.00 a month from January 2027, for 6 months",
    });
  });

  it("falls back to the month asked for when the API names none", () => {
    expect(
      loanAddedCopy({ ...added, startPeriod: null }, "2026-12-01").line,
    ).toContain("from December 2026");
  });
});

describe("a loan an approver just approved", () => {
  it("names whose loan, and says approved", () => {
    expect(loanApprovedTitle({ loan })).toBe("Chidi Nwosu's loan is approved");
  });

  it("says so when the approval changed the terms", () => {
    expect(
      loanApprovedTitle({
        loan: { ...loan, principalKobo: 20_000_000 },
        askedFor: { principalKobo: 30_000_000, termMonths: 3 },
      }),
    ).toBe("Chidi Nwosu's loan is approved on different terms");
  });

  it("does not call it different terms when only the start month moved", () => {
    const later: ApiLoan = { ...loan, startPeriod: "2026-12-01" };
    expect(
      loanApprovedTitle({
        loan: later,
        askedFor: { principalKobo: 30_000_000, termMonths: 6 },
      }),
    ).toBe("Chidi Nwosu's loan is approved");
  });
});

describe("somebody who already has a loan", () => {
  /* ₦60,000 still owed, on top of the ₦300,000 asked for. */
  const second: ApiLoan = {
    ...loan,
    combinesWith: { count: 1, owedKobo: 6_000_000 },
  };

  it("is told the whole monthly figure when they ask, not the new loan's alone", () => {
    expect(
      loanRequestedCopy({ loan: second, own: true, startPeriod: "2026-11-01" })
        .line,
    ).toBe(
      "₦60,000.00 a month from November 2026, for 6 months, with the ₦60,000.00 you still owe",
    );
  });

  it("keeps a monthly amount that was chosen, and runs for longer", () => {
    expect(
      loanRequestedCopy({
        loan: { ...second, fixedInstalment: true },
        startPeriod: "2026-11-01",
      }).line,
    ).toBe(
      "₦50,000.00 a month from November 2026, for 8 months, with the ₦60,000.00 they still owe",
    );
  });

  const taken: ApiLoan = {
    ...loan,
    status: "ACTIVE",
    startPeriod: "2026-11-01",
    principalKobo: 36_000_000,
    carriedForwardKobo: 6_000_000,
    monthlyRepaymentKobo: 6_000_000,
  };

  it("is not called different terms only because of what they owed", () => {
    expect(
      loanApprovedTitle({
        loan: taken,
        askedFor: { principalKobo: 30_000_000, termMonths: 6 },
      }),
    ).toBe("Chidi Nwosu's loan is approved");
  });
});

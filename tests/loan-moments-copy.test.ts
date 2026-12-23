import { describe, expect, it } from "vitest";
import type { ApiLoan } from "@/lib/api/loans";
import {
  loanAddedCopy,
  loanApprovedCopy,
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
  const approved = {
    ...loan,
    employeeName: "Chidi Nwosu",
    startPeriod: "2026-11-01",
  };
  const copy = loanApprovedCopy({ loan: approved });

  it("names whose loan, and says approved", () => {
    expect(copy.title).toBe("Chidi Nwosu's loan is approved");
    expect(copy.lead).toBe(
      "₦300,000.00, ₦50,000.00 a month from November 2026, for 6 months",
    );
  });

  it("is one line: nothing to list when it was approved as asked", () => {
    expect(copy.details).toEqual([]);
  });

  it("names no start month when the API has not set one", () => {
    const none = loanApprovedCopy({ loan: { ...approved, startPeriod: null } });
    expect(none.lead).toBe("₦300,000.00 over 6 months");
  });

  it("names interest only when there is some", () => {
    const withInterest = loanApprovedCopy({
      loan: { ...approved, interestKobo: 750_000 },
    });
    expect(withInterest.details).toContain("It includes ₦7,500.00 interest.");
    expect(copy.details.join(" ")).not.toMatch(/interest/i);
  });

  it("says so when the approval changed the terms, and what was asked for", () => {
    const changed = loanApprovedCopy({
      loan: {
        ...approved,
        principalKobo: 20_000_000,
        monthlyRepaymentKobo: 3_333_334,
      },
      askedFor: { principalKobo: 30_000_000, termMonths: 3 },
    });
    expect(changed.title).toBe(
      "Chidi Nwosu's loan is approved on different terms",
    );
    expect(changed.lead).toBe(
      "₦200,000.00, ₦33,333.34 a month from November 2026, for 6 months",
    );
    expect(changed.details).toContain(
      "They asked for ₦300,000.00 over 3 months.",
    );
  });

  it("does not call it different terms when only the start month moved", () => {
    const same = loanApprovedCopy({
      loan: approved,
      askedFor: { principalKobo: 30_000_000, termMonths: 6 },
    });
    expect(same.title).toBe("Chidi Nwosu's loan is approved");
    expect(same.details.join(" ")).not.toMatch(/asked for/);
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

  it("names what was lent this time, and what came with it, once approved", () => {
    const copy = loanApprovedCopy({ loan: taken });
    expect(copy.lead).toBe(
      "₦300,000.00, ₦60,000.00 a month from November 2026, for 6 months",
    );
    expect(copy.details).toEqual([
      "It includes the ₦60,000.00 they still owed.",
    ]);
  });

  it("is not called different terms only because of what they owed", () => {
    expect(
      loanApprovedCopy({
        loan: taken,
        askedFor: { principalKobo: 30_000_000, termMonths: 6 },
      }).title,
    ).toBe("Chidi Nwosu's loan is approved");
  });
});

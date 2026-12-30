import { describe, expect, it } from "vitest";
import type { ApiLoanDetail, ApiRepayment } from "@/lib/api/loans";
import { loanRail, loanStatus, monthSpan } from "@/lib/loans/loan-rail";

/** The steps beside a loan: what each state says, and in what order. */

const month = (sequence: number, over: Partial<ApiRepayment> = {}) =>
  ({
    id: `r${sequence}`,
    sequence,
    dueDate: `2027-0${sequence}-01`,
    amountKobo: 5_000_000,
    paidAmountKobo: 0,
    remainingKobo: 5_000_000,
    status: "SCHEDULED",
    paidAt: null,
    payslipId: null,
    ...over,
  }) as ApiRepayment;
const paid = (sequence: number, payslipId: string | null = "slip") =>
  month(sequence, {
    status: "PAID",
    paidAmountKobo: 5_000_000,
    remainingKobo: 0,
    payslipId,
  });

const loan = (over: Partial<ApiLoanDetail> = {}) =>
  ({
    id: "l1",
    employeeName: "Halima Sani",
    status: "ACTIVE",
    principalKobo: 15_000_000,
    createdAt: "2026-12-23T09:00:00.000Z",
    decidedAt: "2026-12-24T09:00:00.000Z",
    decidedByName: "Tunde Bakare",
    schedule: [month(1), month(2), month(3)],
    ...over,
  }) as ApiLoanDetail;

const labels = (args: Omit<Parameters<typeof loanRail>[0], "timeZone">) => {
  const rail = loanRail({ ...args, timeZone: "Africa/Lagos" });
  return [rail.title, ...rail.steps.map((s) => `${s.state} ${s.label}`)];
};
const priced = {
  lines: [{ dueDate: "2027-01-01" }, { dueDate: "2027-03-01" }],
} as unknown as NonNullable<Parameters<typeof loanRail>[0]["priced"]>;

describe("the steps of a request", () => {
  const request = loan({ status: "PENDING", decidedAt: null, schedule: [] });

  it("puts paying the money out between approval and the first deduction", () => {
    expect(labels({ loan: request, priced, deciding: true })).toEqual([
      "What happens",
      "done Asked",
      "now Approve",
      "next Pay Halima ₦150,000",
      "next First deduction",
      "next Paid off",
    ]);
  });

  it("speaks to the person who asked, and does not ask them to approve", () => {
    expect(labels({ loan: request, priced, own: true })).toEqual([
      "What happens",
      "done Asked",
      "now Approval",
      "next You get ₦150,000",
      "next First deduction",
      "next Paid off",
    ]);
  });

  it("keeps the kobo when there are some", () => {
    expect(
      labels({ loan: { ...request, principalKobo: 15_000_050 }, priced }),
    ).toContain("next Pay Halima ₦150,000.50");
  });
});

describe("the steps of a loan", () => {
  it("is on the first deduction until something is paid", () => {
    const l = loan();
    expect(labels({ loan: l, nextUp: l.schedule[0] })).toEqual([
      "Where this is",
      "done Asked",
      "done Approved",
      "now First deduction",
      "next Paid off",
    ]);
  });

  it("is on the next one after that, and on the last one at the end", () => {
    const some = loan({ schedule: [paid(1), month(2), month(3)] });
    expect(labels({ loan: some, nextUp: some.schedule[1] })).toContain(
      "now Next deduction",
    );
    const nearly = loan({ schedule: [paid(1), paid(2), month(3)] });
    expect(labels({ loan: nearly, nextUp: nearly.schedule[2] })).toEqual([
      "Where this is",
      "done Asked",
      "done Approved",
      "done First deduction",
      "now Last deduction",
      "next Paid off",
    ]);
  });

  it("does not call money handed in a deduction", () => {
    const l = loan({ schedule: [paid(1, null), month(2), month(3)] });
    expect(labels({ loan: l, nextUp: l.schedule[1] })).toContain(
      "done First payment",
    );
  });

  it("ends with what ended it", () => {
    const last = (over: Partial<ApiLoanDetail>) =>
      labels({ loan: loan(over) }).at(-1);
    expect(last({ status: "SETTLED", schedule: [paid(1)] })).toBe(
      "done Paid off",
    );
    expect(last({ status: "DECLINED" })).toBe("done Declined");
    expect(last({ status: "CANCELLED" })).toBe("done Cancelled");
    expect(last({ status: "CONSOLIDATED" })).toBe("done Moved to another loan");
  });
});

describe("the words beside the figure", () => {
  it("says who a request is waiting on", () => {
    expect(loanStatus({ status: "PENDING" }, true).label).toBe(
      "Waiting on you",
    );
    expect(loanStatus({ status: "PENDING" }).label).toBe(
      "Waiting for approval",
    );
  });
});

describe("a run of months", () => {
  it("names the year once when it can", () => {
    expect(monthSpan("2027-01-01", "2027-06-01")).toBe("January to June 2027");
    expect(monthSpan("2026-11-01", "2027-07-01")).toBe("Nov 2026 to Jul 2027");
    expect(monthSpan("2027-01-01", "2027-01-01")).toBe("January 2027");
  });
});

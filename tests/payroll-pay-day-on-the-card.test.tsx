import { describe, expect, it } from "vitest";
import { railFor, statusFor } from "@/lib/payroll/run-rail";
import type { RunStage } from "@/lib/payroll/run-stage";

const run = {
  id: "r1",
  status: "APPROVED",
  payDate: "2027-01-29",
  preparedAt: null,
  paidAt: null,
  employeeCount: 11,
  payeKobo: 0,
  payslips: [],
} as const;

/* Twenty past midnight on 2 February in Lagos, still the 1st in UTC. */
const LAGOS = "Africa/Lagos";
const paid = {
  ...run,
  status: "PAID",
  paidAt: "2027-02-01T23:20:00.000Z",
} as const;

const payStep = (of: typeof run | typeof paid, stage: RunStage) =>
  railFor(of, stage, {
    toFix: 0,
    timeZone: LAGOS,
    canPrepare: true,
    paye: null,
  })[2];

describe("the pay day beside a payroll", () => {
  it("is the plan until somebody is paid, then the real day", () => {
    expect(payStep(run, "pay")).toMatchObject({
      label: "Pay 11 people",
      detail: "29 Jan 2027",
      state: "now",
    });
    expect(payStep(paid, "paid")).toMatchObject({
      label: "Paid 11 people",
      detail: "2 Feb 2027",
      state: "done",
    });
    expect(statusFor(paid, "paid", LAGOS).label).toBe("Paid 2 Feb 2027");
  });

  it("names whoever it is waiting for", () => {
    const approval = {
      approvers: [{ id: "t", name: "Tunde Bakare" }],
    } as never;
    expect(
      statusFor({ ...run, status: "IN_REVIEW", approval }, "waiting", LAGOS)
        .label,
    ).toBe("Waiting for Tunde Bakare");
  });

  it("does not call a payroll with something missing a problem", () => {
    expect(statusFor(run, "fix", LAGOS)).toEqual({
      tone: "waiting",
      label: "Almost ready",
    });
  });
});

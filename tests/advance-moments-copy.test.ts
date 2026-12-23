import { describe, expect, it } from "vitest";
import {
  ADVANCE_STATUS,
  advanceApprovedTitle,
  advanceSentCopy,
  askLine,
  owedLine,
  policySavedToast,
} from "@/app/(app)/payroll/advances/advance-moments-copy";

/**
 * What is said about drawing pay early. The sentence that matters most is the
 * one the API is most careful about: approved is not paid. Nobody is promised a
 * deduction before the money has been paid, and an approval says it has not
 * been sent.
 */

describe("a request that was just sent", () => {
  const plain = advanceSentCopy({ amountKobo: 2_000_000, feeKobo: 0 });

  it("says it needs approving, and that the deduction waits for the payment", () => {
    expect(plain).toEqual({
      title: "Your request is sent for approval",
      line: "Once it is paid, ₦20,000.00 comes off your next payslip",
    });
  });

  it("names a fee, and counts it in what comes off the payslip", () => {
    const fee = advanceSentCopy({ amountKobo: 2_000_000, feeKobo: 50_000 });
    expect(fee.line).toBe(
      "Once it is paid, ₦20,500.00 comes off your next payslip, with the ₦500.00 fee",
    );
    expect(plain.line).not.toMatch(/fee/);
  });

  it("agrees with what was said while the amount was typed", () => {
    expect(askLine(2_000_000, 50_000)).toBe(
      "₦20,500.00 comes off your next payslip, with the ₦500.00 fee",
    );
  });

  it("never says anybody has been told", () => {
    expect(`${plain.title} ${plain.line}`).not.toMatch(
      /told|notified|informed|alerted/i,
    );
  });
});

describe("a request an approver just approved", () => {
  it("names whose, and says the money has not been sent", () => {
    expect(advanceApprovedTitle({ employeeName: "Chidi Nwosu" })).toBe(
      "Chidi Nwosu's request is approved, not sent yet",
    );
    expect(ADVANCE_STATUS.APPROVED).toEqual([
      "moving",
      "Approved, not sent yet",
    ]);
  });
});

describe("what comes off a payslip", () => {
  const owed = (status: Parameters<typeof owedLine>[0]["status"]) =>
    owedLine({ status, outstandingKobo: 2_050_000 });

  it("is only owed once it has been paid", () => {
    expect(owed("PAID")).toEqual({
      term: "Still to come off payslip",
      kobo: 2_050_000,
    });
    expect(owed("APPROVED")?.term).toBe("Comes off payslip once paid");
  });

  it("is nothing for a request nobody approved, whatever the API sends", () => {
    for (const status of ["REQUESTED", "DECLINED", "CANCELLED"] as const) {
      expect(owed(status)).toBeNull();
    }
  });

  it("is nothing once it has all been taken back", () => {
    expect(owedLine({ status: "PAID", outstandingKobo: 0 })).toBeNull();
  });
});

describe("saving how drawing early works", () => {
  const saved = (over: Partial<Parameters<typeof policySavedToast>[0]>) =>
    policySavedToast({
      enabled: true,
      maxPercent: 50,
      minNaira: 1000,
      feeNaira: 0,
      ...over,
    });

  it("says what it now is", () => {
    expect(saved({})).toEqual({
      title: "Pay early is on for staff",
      detail: "Up to 50% of what they have earned, from ₦1,000.00.",
    });
  });

  it("never saves a fee silently", () => {
    expect(saved({ maxPercent: 12.5, minNaira: 5000, feeNaira: 250 })).toEqual({
      title: "Pay early is on for staff",
      detail:
        "Up to 12.5% of what they have earned, from ₦5,000.00, with a ₦250.00 fee.",
    });
  });

  it("does not recite limits nobody can use when it is switched off", () => {
    expect(saved({ enabled: false, feeNaira: 100 })).toEqual({
      title: "Pay early is off for staff",
    });
  });
});

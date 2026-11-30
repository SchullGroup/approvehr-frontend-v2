import { describe, expect, it } from "vitest";
import {
  estimateFor,
  instalmentKobo,
  monthlyRateLabel,
  shareOf,
  yearlyRateLabel,
} from "@/lib/lending/estimate";

/**
 * The range shown before anybody applies. The figures are the ones the API's own
 * tests assert (₦100,000 over three months at 3% flat is ₦109,000), so a drift
 * between this port and the API's `maths.ts` shows up here.
 */

const NAIRA = 100;

describe("the rough cost shown before an application", () => {
  it("prices a flat monthly rate on the original amount", () => {
    expect(instalmentKobo(100_000 * NAIRA, 3, 300)).toBe(3_633_333);
    expect(shareOf(100_000 * NAIRA, 300)).toBe(300_000);
  });

  it("gives the range the published rates allow, and the fee ceiling", () => {
    const e = estimateFor(100_000 * NAIRA, 3, {
      minMonthlyRateBp: 250,
      maxMonthlyRateBp: 350,
      maxLoanFeeBp: 100,
    });
    expect(e).toEqual({
      fromKobo: 3_583_333,
      toKobo: 3_683_333,
      feeUpToKobo: 100_000,
      totalUpToKobo: 11_050_000,
    });
  });

  it("says nothing when the lender has published no rate", () => {
    expect(estimateFor(100_000 * NAIRA, 3, {})).toBeNull();
    expect(estimateFor(0, 3, { maxMonthlyRateBp: 300 })).toBeNull();
  });

  it("falls back to the one rate it has", () => {
    const e = estimateFor(100_000 * NAIRA, 3, { maxMonthlyRateBp: 300 });
    expect(e?.fromKobo).toBe(e?.toKobo);
  });
});

describe("rates in words", () => {
  it("reads the API's fraction as a percentage", () => {
    expect(yearlyRateLabel(0.597)).toBe("59.7%");
    expect(yearlyRateLabel(0.6)).toBe("60.0%");
  });

  it("reads basis points as a monthly rate", () => {
    expect(monthlyRateLabel(300)).toBe("3%");
    expect(monthlyRateLabel(350)).toBe("3.5%");
    expect(monthlyRateLabel(250)).toBe("2.5%");
  });
});

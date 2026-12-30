import { describe, expect, it } from "vitest";
import { workedOutLine } from "@/lib/overtime/worked-out";
import { nairaTyped } from "@/lib/loans/amount-text";

const on = { month: "December 2026", graceMinutes: 30 };

describe("what working overtime out had to leave alone", () => {
  it("says nothing when the list says it all", () => {
    expect(workedOutLine({ found: 4, skippedPaid: 0 }, on)).toBeNull();
  });
  it("names people with no pay, so somebody can set it", () => {
    expect(
      workedOutLine(
        { found: 2, skippedPaid: 1, noPay: ["Ada Obi", "Musa Bello"] },
        on,
      ),
    ).toBe(
      "1 already on a payslip, left as it is. Ada Obi and Musa Bello stayed late but have no pay set. Set it, then work this out again.",
    );
    expect(
      workedOutLine({ found: 0, skippedPaid: 0, noPay: ["Ada Obi"] }, on),
    ).toBe(
      "Ada Obi stayed late but has no pay set. Set it, then work this out again.",
    );
    expect(
      workedOutLine(
        { found: 0, skippedPaid: 0, noPay: ["A", "B", "C", "D", "E"] },
        on,
      ),
    ).toMatch(/^A, B and 3 others stayed late/);
  });
  it("says nobody stayed late only when nobody did", () => {
    expect(workedOutLine({ found: 0, skippedPaid: 0 }, on)).toMatch(/^Nobody/);
  });
});

describe("an amount typed in naira", () => {
  it("keeps the kobo rather than making them naira", () => {
    expect(nairaTyped("₦1,500,000.50")).toBe(1500000.5);
    expect(nairaTyped("250000")).toBe(250000);
    expect(nairaTyped("")).toBe(0);
  });
});

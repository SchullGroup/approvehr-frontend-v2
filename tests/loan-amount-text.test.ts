import { describe, expect, it } from "vitest";
import { groupAmount } from "@/lib/loans/amount-text";

/** ₦300,000 and ₦3,000,000 look alike without commas, so a loan field adds them. */
describe("an amount once somebody has left the field", () => {
  it.each([
    ["300000", "300,000"],
    ["3000000", "3,000,000"],
    ["300,000", "300,000"],
    ["₦ 1 200 000", "1,200,000"],
    ["16666.66", "16,666.66"],
    ["500", "500"],
    ["0050", "50"],
    ["1000.", "1,000"],
  ])("%s reads %s", (typed, shown) => {
    expect(groupAmount(typed)).toBe(shown);
  });

  it.each(["", "abc", "12.345", "1.2.3", "-500"])(
    "leaves %j exactly as it was written",
    (typed) => {
      expect(groupAmount(typed)).toBe(typed);
    },
  );
});

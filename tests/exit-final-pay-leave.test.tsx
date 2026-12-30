import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Final pay named every kind of leave the person had not taken: "3.3 annual, 5
 * compassionate, 84 maternity, 10 sick". Only annual leave is ever paid out, and the
 * rest beside it read as money owed.
 */
describe("the leave line on final pay", () => {
  const page = readFileSync(
    "src/app/(app)/people/offboarding/[id]/exit-detail-screen.tsx",
    "utf8",
  );

  it("is annual leave and what it is worth, not a list of every type", () => {
    expect(page).toContain("of annual leave left");
    expect(page).not.toContain("Leave not taken");
  });
});

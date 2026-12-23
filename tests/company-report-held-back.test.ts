import { describe, expect, it } from "vitest";
import { withheldLine } from "@/app/(app)/reports/company/departments-tab";

/** The API holds a department back at five scores, not five people. */
describe("why a department shows no figures", () => {
  it("does not call a department of 18 small", () => {
    expect(withheldLine({ reason: "small", people: 18 })).toBe(
      "Fewer than 5 people have a score.",
    );
  });

  it("says so when it is small", () => {
    expect(withheldLine({ reason: "small", people: 3 })).toBe(
      "Fewer than 5 people: figures are not shown.",
    );
  });
});

import { describe, expect, it } from "vitest";
import { objectivesNotMentioned } from "@/lib/performance/not-mentioned";

const OBJECTIVES = [
  "Close the monthly books within five days",
  "Reduce customer complaints by 20%",
  "Train two junior accountants",
];

describe("objectives a self-appraisal says nothing about", () => {
  it("names the ones left out, and knows a word in another form", () => {
    expect(
      objectivesNotMentioned(OBJECTIVES, [
        "I closed the books on day four every month.",
        "Both junior accountants finished their training in May.",
      ]),
    ).toEqual(["Reduce customer complaints by 20%"]);
  });

  it("says nothing when all are covered, or when nothing is written", () => {
    expect(
      objectivesNotMentioned(OBJECTIVES.slice(1, 2), [
        "Customers complained less.",
      ]),
    ).toEqual([]);
    expect(objectivesNotMentioned(OBJECTIVES, ["", " "])).toEqual([]);
  });

  it("takes one long word as enough", () => {
    expect(
      objectivesNotMentioned(
        ["Ship the payroll reconciliation gate", "Clear the bug backlog"],
        ["The reconciliation work slipped a fortnight."],
      ),
    ).toEqual(["Clear the bug backlog"]);
  });

  it("leaves out an objective with no word it could look for", () => {
    expect(objectivesNotMentioned(["Q3 OKR 1"], ["Something else"])).toEqual(
      [],
    );
  });
});

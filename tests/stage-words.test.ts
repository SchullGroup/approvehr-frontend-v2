import { describe, expect, it } from "vitest";
import { appraisalWords, stageWords } from "@/lib/performance/stage-words";

/** The stage between manager reviews and publishing is "Score review" in the product (owner, 27 Nov 2026). */
describe("stageWords", () => {
  it("puts the server's calibration labels into the product's words, keeping their case", () => {
    expect(stageWords("calibration")).toBe("score review");
    expect(stageWords("Calibration")).toBe("Score review");
    expect(stageWords("In calibration")).toBe("In score review");
  });

  it("leaves every other label alone", () => {
    for (const label of ["Draft", "Published", "Acknowledged"]) {
      expect(stageWords(label)).toBe(label);
    }
  });

  it("calls a review by the word the product uses for it", () => {
    expect(stageWords("Self-reviews open")).toBe("Self-appraisals open");
    expect(stageWords("Manager reviews open")).toBe("Manager appraisals open");
    expect(stageWords("manager review")).toBe("manager appraisal");
  });
});

/** "Self-appraisal" is the one spelling (owner, 23 Dec 2026); the server sends three. */
describe("appraisalWords", () => {
  it("spells it one way, in a label or in the middle of a sentence", () => {
    expect(appraisalWords("Self appraisal")).toBe("Self-appraisal");
    expect(appraisalWords("Self-review")).toBe("Self-appraisal");
    expect(appraisalWords("Two self reviews are waiting.")).toBe(
      "Two self-appraisals are waiting.",
    );
    expect(appraisalWords("Self-appraisal")).toBe("Self-appraisal");
  });

  it("touches nothing else", () => {
    for (const text of ["Manager appraisal", "Results", "myself, reviewed"]) {
      expect(appraisalWords(text)).toBe(text);
    }
  });
});

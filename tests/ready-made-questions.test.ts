import { describe, expect, it } from "vitest";
import {
  READY_MADE_QUESTIONS,
  offersReadyMade,
  readyMadeWording,
} from "@/lib/performance/ready-made-questions";
import { questionWordingProblem } from "@/lib/performance/question-limits";

/**
 * The ready-made written questions: what they are, and when they are offered.
 * What a person sees on the form is `questions-wizard-ready-made.test.tsx`.
 */

describe("the ready-made questions", () => {
  it("are Challenges and Recommendations, in that order", () => {
    expect(READY_MADE_QUESTIONS.map((one) => one.label)).toEqual([
      "Challenges",
      "Recommendations",
    ]);
  });

  it("are all written answers, which never count towards the score", () => {
    for (const one of READY_MADE_QUESTIONS) expect(one.answer).toBe("TEXT");
  });

  it("every wording is one the server takes", () => {
    for (const one of READY_MADE_QUESTIONS) {
      expect(questionWordingProblem(one.prompt)).toBeNull();
    }
  });

  it("have different wordings, so the box says which was chosen", () => {
    const wordings = READY_MADE_QUESTIONS.map((one) => one.prompt);
    expect(new Set(wordings).size).toBe(wordings.length);
  });

  it("use the product's words and no em dash", () => {
    for (const one of READY_MADE_QUESTIONS) {
      expect(`${one.label} ${one.prompt}`).not.toMatch(
        /\b(KPI|goal|measure|skill|mark)s?\b/i,
      );
      expect(`${one.label} ${one.prompt}`).not.toContain("—");
    }
  });
});

describe("readyMadeWording", () => {
  it("finds the question whose wording is in the box, trimmed", () => {
    const [challenges] = READY_MADE_QUESTIONS;
    expect(readyMadeWording(challenges!.prompt)?.id).toBe("challenges");
    expect(readyMadeWording(`  ${challenges!.prompt}  `)?.id).toBe(
      "challenges",
    );
  });

  it("finds nothing for words somebody wrote or changed", () => {
    expect(readyMadeWording("")).toBeNull();
    expect(readyMadeWording("How did the handover go?")).toBeNull();
    const [challenges] = READY_MADE_QUESTIONS;
    expect(readyMadeWording(`${challenges!.prompt} Be brief.`)).toBeNull();
  });
});

describe("offersReadyMade", () => {
  it("is offered for an empty box, spaces included", () => {
    expect(offersReadyMade("")).toBe(true);
    expect(offersReadyMade("   ")).toBe(true);
  });

  it("is offered while the box still holds a ready-made wording", () => {
    for (const one of READY_MADE_QUESTIONS) {
      expect(offersReadyMade(one.prompt)).toBe(true);
    }
  });

  it("is not offered once somebody has written their own words", () => {
    expect(offersReadyMade("How did the handover go?")).toBe(false);
    expect(offersReadyMade("W")).toBe(false);
  });
});

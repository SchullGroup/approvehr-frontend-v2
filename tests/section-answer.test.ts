import { describe, expect, it } from "vitest";
import type {
  ApiFormQuestion,
  ApiRatingScale,
  ApiSelfAnswer,
} from "@/lib/api/performance";
import {
  OVERALL_RATING_LABEL,
  isSectionQuestion,
  questionLabel,
  sectionSelfAnswerWords,
  type SectionQuestion,
} from "@/lib/performance/section-answer";

/**
 * A section's own overall rating, on a review form (Phase 4c).
 *
 * It is a rating question like any other, so the only things that are different about it are the
 * three decided here: which questions these are, what one is called, and how the person's own answer
 * is read beside their manager's.
 */

const scale: ApiRatingScale = {
  source: "default",
  max: 5,
  levels: [
    { level: 5, label: "Exceptional", meaning: "" },
    { level: 4, label: "Exceeds Expectations", meaning: "" },
    { level: 3, label: "Meets Expectations", meaning: "" },
    { level: 2, label: "Below Expectations", meaning: "" },
    { level: 1, label: "Unsatisfactory", meaning: "" },
  ],
};

const question = (over: Partial<ApiFormQuestion> = {}): ApiFormQuestion => ({
  id: "q",
  competencyId: null,
  prompt: "Behavioural competency",
  kind: "RATING",
  required: true,
  options: [],
  allowCustom: false,
  order: 0,
  answer: null,
  ...over,
});

const section = (over: Partial<ApiFormQuestion> = {}): SectionQuestion =>
  question({
    answersSection: true,
    section: { id: "s-beh", name: "Behavioural competency", scaleMax: 5 },
    placement: {
      section: { id: "s-beh", name: "Behavioural competency", order: 1 },
      subsection: null,
    },
    ...over,
  }) as SectionQuestion;

const own = (over: Partial<ApiSelfAnswer> = {}): ApiSelfAnswer => ({
  ratingValue: null,
  boolValue: null,
  choiceOptionId: null,
  choiceValue: null,
  answeredAt: "2026-10-20T10:00:00Z",
  ...over,
});

describe("which questions are a section's own overall rating", () => {
  it("is the one that says so, and an ordinary question is not", () => {
    expect(isSectionQuestion(section())).toBe(true);
    expect(isSectionQuestion(question())).toBe(false);
  });

  it("reads an absent flag as an ordinary question, which is what an older server sends", () => {
    expect(
      isSectionQuestion(question({ prompt: "Behavioural competency" })),
    ).toBe(false);
  });

  it("reads a flag of false as an ordinary question", () => {
    expect(isSectionQuestion(question({ answersSection: false }))).toBe(false);
  });
});

describe("what it is called on a form", () => {
  it("is Overall rating under the heading that already names its section", () => {
    expect(questionLabel(section())).toBe(OVERALL_RATING_LABEL);
    expect(OVERALL_RATING_LABEL).toBe("Overall rating");
  });

  it("names the section as well where no heading above it does", () => {
    expect(questionLabel(section({ placement: undefined }))).toBe(
      "Behavioural competency, overall rating",
    );
  });

  it("names the section as well where the heading above it is a different one", () => {
    expect(
      questionLabel(
        section({
          placement: {
            section: { id: "s-core", name: "Core competency", order: 0 },
            subsection: null,
          },
        }),
      ),
    ).toBe("Behavioural competency, overall rating");
  });

  it("is the prompt, unchanged, for every ordinary question", () => {
    expect(questionLabel(question({ prompt: "What went well?" }))).toBe(
      "What went well?",
    );
  });

  it("never edits the server's prompt", () => {
    const asked = section();
    questionLabel(asked);
    expect(asked.prompt).toBe("Behavioural competency");
  });
});

describe("the person's own answer, beside their manager's control", () => {
  it("is their level in the company's words", () => {
    expect(
      sectionSelfAnswerWords(
        section({ selfAnswer: own({ ratingValue: 4 }) }),
        scale,
      ),
    ).toBe("Exceeds Expectations");
  });

  it("is nothing when they have not sent theirs, which is null", () => {
    expect(
      sectionSelfAnswerWords(section({ selfAnswer: null }), scale),
    ).toBeNull();
  });

  it("is nothing when the field is not there, which is a server that predates it", () => {
    expect(sectionSelfAnswerWords(section(), scale)).toBeNull();
  });

  it("is nothing for an answer with no level in it, and never a nought", () => {
    expect(
      sectionSelfAnswerWords(
        section({ selfAnswer: own({ ratingValue: null }) }),
        scale,
      ),
    ).toBeNull();
    expect(
      sectionSelfAnswerWords(
        section({ selfAnswer: own({ ratingValue: 0 }) }),
        scale,
      ),
    ).toBeNull();
  });

  it("is said against the section's own ceiling where the company's words do not fit it", () => {
    expect(
      sectionSelfAnswerWords(
        section({
          section: { id: "s-beh", name: "Behavioural competency", scaleMax: 7 },
          selfAnswer: own({ ratingValue: 6 }),
        }),
        scale,
      ),
    ).toBe("6 of 7");
  });
});

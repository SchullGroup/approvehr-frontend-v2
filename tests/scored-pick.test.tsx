import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type {
  ApiAnswer,
  ApiFormQuestion,
  ApiRatingScale,
} from "@/lib/api/performance";
import {
  ReadAnswerBody,
  answerBodyFor,
  draftFrom,
  filled,
} from "@/app/(app)/performance/review-parts";
import {
  draftForPick,
  pickOptions,
  pickedValue,
} from "@/app/(focus)/performance/reviews/[id]/answer/focus-question";
import {
  isLiveScoredPick,
  isScoredPick,
  savedPickId,
  scoredPickLabel,
} from "@/lib/performance/scored-pick";

/**
 * A pick-one question whose choices have scores, answered on a review form.
 *
 * Its answer is a figure, so what is held, compared and sent is the choice's **id**, never its text:
 * both fields are optional strings, every wrong choice between them type-checks, and the API refuses
 * the wrong one by name. A pick question that does not count is answered by its text exactly as it
 * always was, and a form is never shown what a choice is worth.
 */

const scale: ApiRatingScale = {
  source: "default",
  max: 5,
  levels: [
    { level: 1, label: "Unsatisfactory", meaning: "" },
    { level: 2, label: "Below Expectations", meaning: "" },
    { level: 3, label: "Meets Expectations", meaning: "" },
    { level: 4, label: "Exceeds Expectations", meaning: "" },
    { level: 5, label: "Exceptional", meaning: "" },
  ],
};

vi.mock("@/lib/store/performance", () => ({
  useRatingScale: () => ({ scale, editable: true }),
}));

const CHOICES = [
  { id: "o1", label: "Always" },
  { id: "o2", label: "Often" },
  { id: "o3", label: "Often" },
];

const answer = (over: Partial<ApiAnswer> = {}): ApiAnswer => ({
  ratingValue: null,
  textValue: null,
  choiceValue: null,
  boolValue: null,
  attachment: null,
  answeredAt: "2026-10-20T10:00:00Z",
  ...over,
});

const base = (over: Partial<ApiFormQuestion> = {}): ApiFormQuestion => ({
  id: "q1",
  competencyId: null,
  prompt: "How often did they ask for help?",
  kind: "CHOICE",
  required: true,
  options: ["Always", "Often", "Often"],
  allowCustom: false,
  order: 0,
  answer: null,
  ...over,
});

const scored = (over: Partial<ApiFormQuestion> = {}): ApiFormQuestion =>
  base({ countsTowardsScore: true, choices: CHOICES, ...over });

describe("which questions are a scored pick", () => {
  it("a pick that counts and carries its choices", () => {
    expect(isScoredPick(scored())).toBe(true);
  });
  it("not one that does not count, whatever it carries", () => {
    expect(isScoredPick(base({ choices: CHOICES }))).toBe(false);
    expect(
      isScoredPick(base({ countsTowardsScore: false, choices: CHOICES })),
    ).toBe(false);
  });
  it("not one that counts with no choices to send an id for: it falls back to the plain pick it would have been", () => {
    expect(isScoredPick(base({ countsTowardsScore: true }))).toBe(false);
    expect(isScoredPick(base({ countsTowardsScore: true, choices: [] }))).toBe(
      false,
    );
  });
  it("not a rating or a yes or no, however it is marked", () => {
    expect(isScoredPick(scored({ kind: "RATING" }))).toBe(false);
    expect(isScoredPick(scored({ kind: "BOOLEAN" }))).toBe(false);
  });
});

describe("the saved id, whichever name the server used", () => {
  it("reads questionOptionId, and choiceOptionId where that is what came", () => {
    expect(savedPickId(answer({ questionOptionId: "o2" }))).toBe("o2");
    expect(savedPickId(answer({ choiceOptionId: "o3" }))).toBe("o3");
    expect(
      savedPickId(answer({ questionOptionId: "o1", choiceOptionId: "o3" })),
    ).toBe("o1");
  });
  it("is nothing for no answer and for an answer with neither", () => {
    expect(savedPickId(null)).toBeUndefined();
    expect(savedPickId(answer())).toBeUndefined();
    expect(savedPickId(answer({ questionOptionId: null }))).toBeUndefined();
  });
});

describe("what is held, and what is sent", () => {
  it("holds the saved choice's id, never the label saved beside it", () => {
    const q = scored({
      answer: answer({ questionOptionId: "o3", choiceValue: "Often" }),
    });
    expect(draftFrom(q).choice).toBe("o3");
  });
  it("an unscored pick still holds its text", () => {
    const q = base({ answer: answer({ choiceValue: "Often" }) });
    expect(draftFrom(q).choice).toBe("Often");
  });
  it("sends the id as choiceOptionId and never the label", () => {
    expect(answerBodyFor(scored(), { choice: "o2" })).toEqual({
      questionId: "q1",
      choiceOptionId: "o2",
    });
  });
  it("sends an unscored pick by its text, as before", () => {
    expect(answerBodyFor(base(), { choice: "Often" })).toEqual({
      questionId: "q1",
      choiceValue: "Often",
    });
  });
  it("two choices that share a label stay two options", () => {
    const options = pickOptions(scored(), scale);
    expect(options?.map((o) => [o.value, o.label, o.key])).toEqual([
      ["o1", "Always", "A"],
      ["o2", "Often", "B"],
      ["o3", "Often", "C"],
    ]);
    expect(draftForPick(scored(), "o3")).toEqual({ choice: "o3" });
    expect(pickedValue(scored(), { choice: "o3" })).toBe("o3");
  });
  it("offers an unscored pick by its text", () => {
    expect(pickOptions(base(), scale)?.map((o) => o.value)).toEqual([
      "Always",
      "Often",
      "Often",
    ]);
  });
  it("a choice past what one key can name has no key and is still offered", () => {
    const many = Array.from({ length: 28 }, (_, i) => ({
      id: `id-${String(i)}`,
      label: `Choice ${String(i)}`,
    }));
    const options = pickOptions(scored({ choices: many }), scale);
    expect(options).toHaveLength(28);
    expect(options?.[25]?.key).toBe("Z");
    expect(options?.[26]?.key).toBe("");
    expect(options?.[27]?.key).toBe("");
  });
  it("never offers a score: the form is shown labels and ids only", () => {
    const options = pickOptions(
      scored({
        choices: [
          { id: "o1", label: "Always", scoreBp: 10000 } as unknown as {
            id: string;
            label: string;
          },
        ],
      }),
      scale,
    );
    expect(JSON.stringify(options)).not.toContain("10000");
  });
});

describe("whether it is answered", () => {
  it("only while the pick is still one of the choices", () => {
    expect(filled(scored(), { choice: "o2" })).toBe(true);
    expect(filled(scored(), { choice: "gone" })).toBe(false);
    expect(filled(scored(), {})).toBe(false);
  });
  it("an unscored pick is answered by any text", () => {
    expect(filled(base(), { choice: "anything" })).toBe(true);
  });
  it("is decided from the question's choices and nothing else", () => {
    const q = scored();
    if (!isScoredPick(q)) throw new Error("expected a scored pick");
    expect(isLiveScoredPick(q, "o1")).toBe(true);
    expect(isLiveScoredPick(q, "x")).toBe(false);
    expect(isLiveScoredPick(q, null)).toBe(false);
    expect(isLiveScoredPick(q, undefined)).toBe(false);
  });
});

describe("what a pick says, in words", () => {
  const q = scored();
  if (!isScoredPick(q)) throw new Error("expected a scored pick");
  it("is the label saved with it, for the very choice it was saved with", () => {
    expect(scoredPickLabel(q, "o2", "Renamed since")).toBe("Renamed since");
  });
  it("is the choice's own label by id for a pick made in this visit", () => {
    expect(scoredPickLabel(q, "o1")).toBe("Always");
  });
  it("is nothing for no pick and for a pick that is not on the list", () => {
    expect(scoredPickLabel(q, null)).toBeNull();
    expect(scoredPickLabel(q, "gone")).toBeNull();
  });
});

describe("read back", () => {
  it("says the label, not the id", () => {
    const q = scored({
      answer: answer({ questionOptionId: "o1", choiceValue: "Always" }),
    });
    render(<ReadAnswerBody question={q} held={draftFrom(q)} />);
    expect(screen.getByText("Always")).toBeInTheDocument();
    expect(screen.queryByText("o1")).toBeNull();
  });
  it("says the label of a pick made in this visit, by its id", () => {
    render(<ReadAnswerBody question={scored()} held={{ choice: "o2" }} />);
    expect(screen.getByText("Often")).toBeInTheDocument();
    expect(screen.queryByText("o2")).toBeNull();
  });
  it("says Not answered for no pick", () => {
    render(<ReadAnswerBody question={scored()} held={{}} />);
    expect(screen.getByText("Not answered")).toBeInTheDocument();
  });
  it("an unscored pick still reads as its text", () => {
    render(<ReadAnswerBody question={base()} held={{ choice: "Often" }} />);
    expect(screen.getByText("Often")).toBeInTheDocument();
  });
});

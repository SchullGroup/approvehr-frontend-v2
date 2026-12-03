import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  ApiAnswer,
  ApiFormQuestion,
  ApiRatingScale,
  ApiReviewDetail,
} from "@/lib/api/performance";

/**
 * A written answer that somebody rates, on the page-by-page review form.
 *
 * What a person meets: a rating on the company's five rating names under the box they write in, only on a
 * form the server says rates it; the words and the rating sent together as one answer; a required question
 * not finished until it has both; the mark that it counts following the form and not the question; and a
 * written question nobody rates exactly as it always was.
 */

const send = vi.fn(async () => undefined);
const save = vi.fn(async () => undefined);
const push = vi.fn();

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

vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/lib/store/ai", () => ({
  useDevelopmentSuggestions: () => ({
    loading: false,
    ask: vi.fn(),
    clear: vi.fn(),
  }),
}));
vi.mock("@/lib/store/performance", () => ({
  useRatingScale: () => ({ scale, editable: true }),
  useReviewMutations: () => ({ save, send }),
  useAppraisals: () => ({ loading: false, mine: { toComplete: [] } }),
}));
vi.mock("@/app/(app)/performance/self-evidence", () => ({
  SelfEvidence: () => null,
}));

import { FocusForm } from "@/app/(focus)/performance/reviews/[id]/answer/focus-form";
import {
  ReadAnswerBody,
  answerBodyFor,
  draftFrom,
  filled,
  waitingForRating,
  type Draft,
} from "@/app/(app)/performance/review-parts";
import { CheckStep } from "@/app/(focus)/performance/reviews/[id]/answer/focus-steps";

const written = (over: Partial<ApiFormQuestion> = {}): ApiFormQuestion => ({
  id: "q1",
  competencyId: null,
  prompt: "Describe what you delivered",
  kind: "TEXT",
  required: true,
  options: [],
  allowCustom: false,
  order: 0,
  answer: null,
  ratedBy: "BOTH",
  takesRating: true,
  countsHere: true,
  countsTowardsScore: false,
  ...over,
});

const answer = (over: Partial<ApiAnswer> = {}): ApiAnswer => ({
  ratingValue: null,
  textValue: null,
  choiceValue: null,
  boolValue: null,
  attachment: null,
  answeredAt: "2026-10-20T10:00:00Z",
  ...over,
});

const review = (over: Partial<ApiReviewDetail> = {}): ApiReviewDetail =>
  ({
    id: "r1",
    kind: "SELF",
    kindLabel: "Self-review",
    cycleId: "c1",
    cycleName: "H2 2026",
    subjectId: "e1",
    subjectName: "Chidi Nwosu",
    periodStart: null,
    periodEnd: null,
    dueDate: null,
    instructions: null,
    guideUrl: null,
    anonymous: false,
    mine: true,
    submitted: false,
    questions: [],
    ...over,
  }) as unknown as ApiReviewDetail;

const mount = (over: Partial<ApiReviewDetail> = {}) =>
  render(
    <FocusForm review={review(over)} onSent={vi.fn()} onSending={vi.fn()} />,
  );

const press = (name: string | RegExp) =>
  userEvent.click(screen.getByRole("button", { name }));
const rate = (level: number, words: string) =>
  userEvent.click(
    screen.getByRole("radio", { name: `Rating ${String(level)}, ${words}` }),
  );
const group = () =>
  screen.queryByRole("radiogroup", { name: "Your rating of this answer" });

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
});

describe("the rating beside the words", () => {
  it("is drawn under the box, on the company's five rating names, for a form that rates the answer", async () => {
    mount({ questions: [written()] });
    await press("Start");
    expect(screen.getByRole("textbox")).toBeInTheDocument();
    const scaleGroup = group();
    expect(scaleGroup).toBeInTheDocument();
    expect(within(scaleGroup!).getAllByRole("radio")).toHaveLength(5);
    expect(
      screen.getByRole("radio", { name: "Rating 3, Meets Expectations" }),
    ).toBeInTheDocument();
  });

  it("is not drawn where the form does not rate it, or where the server did not say", async () => {
    mount({
      questions: [
        written({ takesRating: false, ratedBy: "MANAGER", countsHere: false }),
      ],
    });
    await press("Start");
    expect(screen.getByRole("textbox")).toBeInTheDocument();
    expect(group()).toBeNull();
  });

  it("is not drawn from a server that sends nothing about it", async () => {
    mount({
      questions: [
        {
          id: "q1",
          competencyId: null,
          prompt: "Describe what you delivered",
          kind: "TEXT",
          required: true,
          options: [],
          allowCustom: false,
          order: 0,
          answer: null,
        } as ApiFormQuestion,
      ],
    });
    await press("Start");
    expect(group()).toBeNull();
  });

  it("is not drawn for a question that is not a written one", async () => {
    mount({
      questions: [written({ kind: "BOOLEAN" })],
    });
    await press("Start");
    expect(group()).toBeNull();
  });

  it("does not move the page on when a rating is picked: the words may still be coming", async () => {
    mount({ questions: [written()] });
    await press("Start");
    await rate(4, "Exceeds Expectations");
    expect(
      screen.getByRole("radio", { name: "Rating 4, Exceeds Expectations" }),
    ).toBeChecked();
    expect(screen.getByRole("textbox")).toBeInTheDocument();
  });

  it("does not take a number typed in the words as a rating", async () => {
    mount({ questions: [written()] });
    await press("Start");
    await userEvent.type(screen.getByRole("textbox"), "I closed 4 deals");
    for (const level of [1, 2, 3, 4, 5]) {
      expect(
        screen.getByRole("radio", {
          name: new RegExp(`^Rating ${String(level)},`),
        }),
      ).not.toBeChecked();
    }
  });
});

describe("saving it", () => {
  it("sends the words and the rating together, as one answer", async () => {
    mount({ questions: [written()] });
    await press("Start");
    await userEvent.type(
      screen.getByRole("textbox"),
      "I shipped the migration",
    );
    await rate(4, "Exceeds Expectations");
    await press("Next");
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save).toHaveBeenCalledWith("r1", [
      {
        questionId: "q1",
        textValue: "I shipped the migration",
        ratingValue: 4,
      },
    ]);
  });

  it("holds the rating until there are words, and says what is left", async () => {
    mount({ questions: [written()] });
    await press("Start");
    await rate(3, "Meets Expectations");
    expect(
      screen.queryByText("Give it a rating as well as your words to go on."),
    ).toBeNull();
    expect(screen.queryByRole("button", { name: "Next" })).toBeNull();
    await userEvent.type(screen.getByRole("textbox"), "Words");
    await press("Next");
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(save).toHaveBeenLastCalledWith("r1", [
      { questionId: "q1", textValue: "Words", ratingValue: 3 },
    ]);
  });

  it("says what is left when there are words and no rating, and does not let a required question go on", async () => {
    mount({ questions: [written()] });
    await press("Start");
    await userEvent.type(screen.getByRole("textbox"), "Words only");
    expect(
      screen.getByText("Give it a rating as well as your words to go on."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Next" })).toBeNull();
    await rate(5, "Exceptional");
    expect(
      screen.queryByText("Give it a rating as well as your words to go on."),
    ).toBeNull();
    expect(screen.getByRole("button", { name: "Next" })).toBeInTheDocument();
  });

  it("lets an optional question go on with words alone", async () => {
    mount({ questions: [written({ required: false })] });
    await press("Start");
    await userEvent.type(screen.getByRole("textbox"), "Words only");
    expect(
      screen.queryByText("Give it a rating as well as your words to go on."),
    ).toBeNull();
    await press("Next");
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save).toHaveBeenCalledWith("r1", [
      { questionId: "q1", textValue: "Words only" },
    ]);
  });

  it("opens on the saved words and the saved rating", async () => {
    mount({
      questions: [
        written({
          answer: answer({ textValue: "Saved words", ratingValue: 2 }),
        }),
      ],
    });
    await press("Back");
    expect(screen.getByRole("textbox")).toHaveValue("Saved words");
    expect(
      screen.getByRole("radio", { name: "Rating 2, Below Expectations" }),
    ).toBeChecked();
  });
});

describe("the mark that it counts", () => {
  it("follows the form: a rated written question counts through its rating", async () => {
    mount({ questions: [written({ countsHere: true })] });
    await press("Start");
    expect(screen.getByText("Counts towards the score")).toBeInTheDocument();
  });

  it("is not drawn where the answer on this form does not count, whatever the question says", async () => {
    mount({
      questions: [
        written({
          kind: "RATING",
          takesRating: false,
          countsTowardsScore: true,
          countsHere: false,
        }),
      ],
    });
    await press("Start");
    expect(screen.queryByText("Counts towards the score")).toBeNull();
  });

  it("falls back to the question's own flag where the server did not say", async () => {
    mount({
      questions: [
        written({
          kind: "RATING",
          takesRating: undefined,
          countsHere: undefined,
          countsTowardsScore: true,
        }),
      ],
    });
    await press("Start");
    expect(screen.getByText("Counts towards the score")).toBeInTheDocument();
  });
});

describe("the preview", () => {
  const preview = (question: ApiFormQuestion, held: Draft) =>
    render(
      <CheckStep
        review={review({ questions: [question] })}
        scale={scale}
        onRecord={() => held}
        withMark={false}
        mark=""
        summary=""
        outstanding={filled(question, held) ? [] : [question]}
        onEdit={vi.fn()}
      />,
    );

  it("reads the words and the rating back", () => {
    preview(written(), { text: "Saved words", rating: "4" });
    expect(screen.getByText("Saved words")).toBeInTheDocument();
    expect(screen.getByText("Exceeds Expectations")).toBeInTheDocument();
    expect(screen.queryByText("Needs a rating")).toBeNull();
  });

  it("says a required question is waiting for its rating, and not that it is simply needed", () => {
    preview(written(), { text: "Saved words" });
    expect(screen.getByText("Needs a rating")).toBeInTheDocument();
    expect(screen.queryByText("Needed")).toBeNull();
    expect(screen.getByText("Not rated")).toBeInTheDocument();
  });

  it("says needed, as it always did, for a question with no words at all", () => {
    preview(written(), {});
    expect(screen.getByText("Needed")).toBeInTheDocument();
    expect(screen.queryByText("Needs a rating")).toBeNull();
  });
});

describe("a saved answer that is waiting for its rating", () => {
  it("opens on its words and says what is left", async () => {
    mount({
      questions: [
        written({
          answer: answer({ textValue: "Saved words", ratingValue: null }),
        }),
      ],
    });
    await press("Start");
    expect(screen.getByRole("textbox")).toHaveValue("Saved words");
    expect(
      screen.getByText("Give it a rating as well as your words to go on."),
    ).toBeInTheDocument();
  });
});

describe("the helpers", () => {
  it("counts a required written question as answered only with its rating", () => {
    const q = written();
    expect(filled(q, { text: "Words" })).toBe(false);
    expect(filled(q, { text: "Words", rating: "3" })).toBe(true);
    expect(filled(q, { rating: "3" })).toBe(false);
  });

  it("counts an optional one, or one this form does not rate, as answered with words alone", () => {
    expect(filled(written({ required: false }), { text: "Words" })).toBe(true);
    expect(filled(written({ takesRating: false }), { text: "Words" })).toBe(
      true,
    );
    expect(filled(written({ takesRating: undefined }), { text: "Words" })).toBe(
      true,
    );
  });

  it("says a question is waiting for its rating only once there are words", () => {
    expect(waitingForRating(written(), { text: "Words" })).toBe(true);
    expect(waitingForRating(written(), { text: "Words", rating: "2" })).toBe(
      false,
    );
    expect(waitingForRating(written(), { rating: "2" })).toBe(false);
    expect(waitingForRating(written(), {})).toBe(false);
    expect(
      waitingForRating(written({ takesRating: false }), { text: "Words" }),
    ).toBe(false);
  });

  it("sends the rating with the words only for a question this form rates, and never alone", () => {
    expect(answerBodyFor(written(), { text: " Words ", rating: "4" })).toEqual({
      questionId: "q1",
      textValue: "Words",
      ratingValue: 4,
    });
    expect(answerBodyFor(written(), { text: "Words" })).toEqual({
      questionId: "q1",
      textValue: "Words",
    });
    expect(answerBodyFor(written(), { rating: "4" })).toBeNull();
    expect(
      answerBodyFor(written({ takesRating: false }), {
        text: "Words",
        rating: "4",
      }),
    ).toEqual({ questionId: "q1", textValue: "Words" });
  });

  it("holds the saved rating of a written answer beside its words", () => {
    expect(
      draftFrom(
        written({ answer: answer({ textValue: "Words", ratingValue: 3 }) }),
      ),
    ).toMatchObject({ text: "Words", rating: "3" });
  });
});

describe("reading it back", () => {
  it("says the rating in the company's words under the words", () => {
    render(
      <ReadAnswerBody
        question={written()}
        held={{ text: "Saved words", rating: "5" }}
      />,
    );
    expect(screen.getByText("Saved words")).toBeInTheDocument();
    expect(screen.getByText("Rating:")).toBeInTheDocument();
    expect(screen.getByText("Exceptional")).toBeInTheDocument();
  });

  it("says not rated while the words stand alone, and never a level nobody gave", () => {
    render(
      <ReadAnswerBody question={written()} held={{ text: "Saved words" }} />,
    );
    expect(screen.getByText("Not rated")).toBeInTheDocument();
  });

  it("says nothing about a rating for a question this form does not rate", () => {
    render(
      <ReadAnswerBody
        question={written({ takesRating: false })}
        held={{ text: "Saved words" }}
      />,
    );
    expect(screen.queryByText("Rating:")).toBeNull();
    expect(screen.queryByText("Not rated")).toBeNull();
  });

  it("says not answered, and no rating, where there are no words", () => {
    render(<ReadAnswerBody question={written()} held={{}} />);
    expect(screen.getByText("Not answered")).toBeInTheDocument();
    expect(screen.queryByText("Not rated")).toBeNull();
  });
});

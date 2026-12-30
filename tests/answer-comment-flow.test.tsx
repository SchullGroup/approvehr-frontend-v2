import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  ApiAnswer,
  ApiFormQuestion,
  ApiRatingScale,
  ApiReviewDetail,
} from "@/lib/api/performance";

/**
 * A comment beside an answer, on the page-by-page review form.
 *
 * What a person meets: a plain reveal under the answer, drawn only where the server says the question
 * takes one; a box that keeps the page's keys out of the way of typing; a comment saved in the same
 * request as the answer it sits on (and never alone, with an honest line about that); a count from 900 and
 * the server's sentence past 1,000, with the paste kept and the page held back; the comment read back in
 * full on the preview; a manager reading the person's comment beside their own answer; and a manager's
 * own comment read by the same language check as their written answers, and the person's never.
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
  useAssistantAvailable: () => ({
    available: false,
    loading: false,
    assistant: null,
    reason: null,
  }),
}));
vi.mock("@/lib/store/performance", () => ({
  useRatingScale: () => ({ scale, editable: true }),
  useKpis: () => ({ goals: [] }),
  useReviewMutations: () => ({ save, send }),
  useAppraisals: () => ({ loading: false, mine: { toComplete: [] } }),
}));
vi.mock("@/app/(app)/performance/self-evidence", () => ({
  SelfEvidence: () => null,
}));

import { FocusForm } from "@/app/(focus)/performance/reviews/[id]/answer/focus-form";

const answer = (over: Partial<ApiAnswer> = {}): ApiAnswer => ({
  ratingValue: null,
  textValue: null,
  choiceValue: null,
  boolValue: null,
  attachment: null,
  answeredAt: "2026-12-01T10:00:00Z",
  ...over,
});

const rating = (over: Partial<ApiFormQuestion> = {}): ApiFormQuestion => ({
  id: "q1",
  competencyId: null,
  prompt: "How did the quarter go?",
  kind: "RATING",
  required: false,
  options: [],
  allowCustom: false,
  order: 0,
  answer: null,
  commentsAllowed: true,
  ...over,
});

const written = (over: Partial<ApiFormQuestion> = {}): ApiFormQuestion =>
  rating({
    id: "q-text",
    prompt: "What are you proudest of?",
    kind: "TEXT",
    commentsAllowed: false,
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
    authorName: "Chidi Nwosu",
    periodStart: null,
    periodEnd: null,
    dueDate: null,
    instructions: null,
    guideUrl: null,
    anonymous: false,
    mine: true,
    submitted: false,
    questions: [rating()],
    summary: null,
    rating: null,
    askPotential: false,
    ...over,
  }) as unknown as ApiReviewDetail;

const mount = (
  over: Partial<ApiReviewDetail> = {},
  selfReview: ApiReviewDetail | null = null,
) =>
  render(
    <FocusForm
      review={review(over)}
      selfReview={selfReview}
      onSent={vi.fn()}
      onSending={vi.fn()}
    />,
  );

const next = (name: string | RegExp) =>
  userEvent.click(screen.getByRole("button", { name }));
const toFirstQuestion = () => next("Start");
const reveal = () => screen.queryByRole("button", { name: "Add a comment" });
const box = () => screen.queryByRole("textbox", { name: "Comment" });
const pick4 = () =>
  userEvent.click(screen.getByRole("radio", { name: /Exceeds Expectations/ }));

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
});

describe("where the reveal is drawn", () => {
  it("is under the answer of a question the server says takes a comment", async () => {
    mount();
    await toFirstQuestion();
    expect(reveal()).toBeInTheDocument();
    expect(box()).toBeNull();
  });

  it("is not drawn for a written answer, which is words already", async () => {
    mount({ questions: [written()] });
    await toFirstQuestion();
    expect(reveal()).toBeNull();
  });

  it("is not drawn where the server did not say, and that is not 'takes one'", async () => {
    mount({ questions: [rating({ commentsAllowed: undefined })] });
    await toFirstQuestion();
    expect(reveal()).toBeNull();
  });

  it("is not drawn where the server says the question takes none, whatever its kind", async () => {
    mount({ questions: [rating({ commentsAllowed: false })] });
    await toFirstQuestion();
    expect(reveal()).toBeNull();
  });
});

describe("the box", () => {
  it("opens on a press, with the cursor in it", async () => {
    mount();
    await toFirstQuestion();
    await userEvent.click(reveal()!);
    expect(box()).toHaveFocus();
    expect(reveal()).toBeNull();
  });

  it("is open already where a comment is saved, and shows it", async () => {
    mount({
      questions: [
        rating({
          answer: answer({ ratingValue: 4, comment: "A steady quarter." }),
        }),
      ],
    });
    await next("Back");
    expect(box()).toHaveValue("A steady quarter.");
  });

  it("is plain typing: a letter that picks an option elsewhere does not pick one here", async () => {
    mount({
      questions: [
        rating({
          id: "q-yn",
          kind: "BOOLEAN",
          prompt: "Did they hit the deadline?",
        }),
      ],
    });
    await toFirstQuestion();
    await userEvent.click(reveal()!);
    await userEvent.keyboard("yes, on time");
    expect(box()).toHaveValue("yes, on time");
    expect(screen.getByRole("radio", { name: "Yes" })).not.toBeChecked();
    expect(screen.getByRole("radio", { name: "No" })).not.toBeChecked();
  });

  it("is plain typing for a rating too: a digit is a digit", async () => {
    mount();
    await toFirstQuestion();
    await userEvent.click(reveal()!);
    await userEvent.keyboard("4");
    expect(box()).toHaveValue("4");
    expect(
      screen.getByRole("radio", { name: /Exceeds Expectations/ }),
    ).not.toBeChecked();
  });

  it("says honestly where it is held: it is saved once the question is answered", async () => {
    mount();
    await toFirstQuestion();
    await userEvent.click(reveal()!);
    expect(
      screen.getByText("Saved once you answer the question."),
    ).toBeInTheDocument();
    await pick4();
    expect(
      screen.queryByText("Saved once you answer the question."),
    ).toBeNull();
  });

  it("does not claim 'Saved' about itself", async () => {
    mount();
    await toFirstQuestion();
    await userEvent.click(reveal()!);
    await userEvent.type(box()!, "Hello");
    expect(screen.queryByText(/^Saved$/)).toBeNull();
  });
});

describe("saving", () => {
  it("sends the comment in the same request as the answer", async () => {
    mount();
    await toFirstQuestion();
    await userEvent.click(reveal()!);
    await userEvent.type(box()!, "  A good quarter.  ");
    await pick4();
    await next("Next");
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save).toHaveBeenCalledWith("r1", [
      { questionId: "q1", ratingValue: 4, comment: "A good quarter." },
    ]);
  });

  it("sends no comment key for an answer with no comment, so an older server is never sent one", async () => {
    mount();
    await toFirstQuestion();
    await pick4();
    await next("Next");
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save).toHaveBeenCalledWith("r1", [
      { questionId: "q1", ratingValue: 4 },
    ]);
  });

  it("keeps the comment when the answer is changed, and the answer when the comment is", async () => {
    mount({
      questions: [
        rating({
          answer: answer({ ratingValue: 4, comment: "A steady quarter." }),
        }),
      ],
    });
    await next("Back");
    /* re-pick a different rating: the comment is still there and goes with it */
    await userEvent.click(
      screen.getByRole("radio", { name: /Meets Expectations/ }),
    );
    expect(box()).toHaveValue("A steady quarter.");
    await next("Next");
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save).toHaveBeenCalledWith("r1", [
      { questionId: "q1", ratingValue: 3, comment: "A steady quarter." },
    ]);
  });

  it("changes only the comment of a saved answer without hiding the answer", async () => {
    mount({
      questions: [
        rating({
          answer: answer({ ratingValue: 4, comment: "A steady quarter." }),
        }),
      ],
    });
    await next("Back");
    await userEvent.type(box()!, " Mostly.");
    /* the saved rating is still the one picked */
    expect(
      screen.getByRole("radio", { name: /Exceeds Expectations/ }),
    ).toBeChecked();
    await next("Next");
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save).toHaveBeenCalledWith("r1", [
      {
        questionId: "q1",
        ratingValue: 4,
        comment: "A steady quarter. Mostly.",
      },
    ]);
  });

  it("clears a saved comment when the box is emptied, with null", async () => {
    mount({
      questions: [
        rating({
          answer: answer({ ratingValue: 4, comment: "A steady quarter." }),
        }),
      ],
    });
    await next("Back");
    await userEvent.clear(box()!);
    await next("Next");
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save).toHaveBeenCalledWith("r1", [
      { questionId: "q1", ratingValue: 4, comment: null },
    ]);
  });

  it("holds a comment typed before the answer, and sends it with the answer when there is one", async () => {
    mount();
    await toFirstQuestion();
    await userEvent.click(reveal()!);
    await userEvent.type(box()!, "Thinking about it.");
    expect(save).not.toHaveBeenCalled();
    await pick4();
    await next("Next");
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save).toHaveBeenCalledWith("r1", [
      { questionId: "q1", ratingValue: 4, comment: "Thinking about it." },
    ]);
  });
});

describe("going on", () => {
  it("does not move on by itself after a pick where the question takes a comment", async () => {
    mount({ questions: [rating(), rating({ id: "q2", prompt: "Second?" })] });
    await toFirstQuestion();
    await pick4();
    await new Promise((resolve) => setTimeout(resolve, 650));
    expect(
      screen.getByRole("heading", { name: "How did the quarter go?" }),
    ).toBeInTheDocument();
    expect(box() ?? reveal()).toBeInTheDocument();
  });

  it("still moves on by itself where the question takes none: that is how it always went", async () => {
    mount({
      questions: [
        rating({ commentsAllowed: false }),
        rating({ id: "q2", prompt: "Second?", commentsAllowed: false }),
      ],
    });
    await toFirstQuestion();
    await pick4();
    await waitFor(
      () =>
        expect(
          screen.getByRole("heading", { name: "Second?" }),
        ).toBeInTheDocument(),
      { timeout: 2000 },
    );
  });
});

describe("the limit", () => {
  const paste = (text: string) =>
    fireEvent.change(box()!, { target: { value: text } });

  it("says nothing about the count until nine hundred characters", async () => {
    mount();
    await toFirstQuestion();
    await userEvent.click(reveal()!);
    paste("a".repeat(899));
    expect(screen.queryByText(/of 1,000 characters/)).toBeNull();
    paste("a".repeat(900));
    expect(screen.getByText("900 of 1,000 characters")).toBeInTheDocument();
  });

  it("keeps a paste that is too long, says so in the server's sentence, and holds the page back", async () => {
    mount();
    await toFirstQuestion();
    await userEvent.click(reveal()!);
    await pick4();
    paste("b".repeat(1012));
    /* never cut */
    expect((box() as HTMLTextAreaElement).value).toHaveLength(1012);
    expect(box()).not.toHaveAttribute("maxlength");
    expect(screen.getByText("1,012 of 1,000 characters")).toBeInTheDocument();
    expect(screen.getByText("Keep it to 1000 characters.")).toBeInTheDocument();
    expect(box()).toHaveAttribute("aria-invalid", "true");
    /* no Skip, and Next stays and says why */
    expect(screen.queryByRole("button", { name: "Skip" })).toBeNull();
    await next("Next");
    expect(box()).toHaveFocus();
    expect(
      screen.getByText("Shorten your comment to go on."),
    ).toBeInTheDocument();
  });

  it("saves the answer without the comment that is too long", async () => {
    mount();
    await toFirstQuestion();
    await userEvent.click(reveal()!);
    await pick4();
    paste("b".repeat(1012));
    await userEvent.click(
      screen.getByRole("button", { name: "Save and close" }),
    );
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save).toHaveBeenCalledWith("r1", [
      { questionId: "q1", ratingValue: 4 },
    ]);
  });

  it("goes on again once it is shortened, and sends it", async () => {
    mount();
    await toFirstQuestion();
    await userEvent.click(reveal()!);
    await pick4();
    paste("b".repeat(1012));
    paste("b".repeat(1000));
    expect(screen.queryByText("Keep it to 1000 characters.")).toBeNull();
    await next("Next");
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    const body = (
      save.mock.calls[0] as unknown as [string, { comment?: string }[]]
    )[1][0];
    expect(body?.comment).toHaveLength(1000);
  });
});

describe("the preview", () => {
  it("reads the comment back in full, with its paragraphs, under the answer", async () => {
    mount({
      questions: [
        rating({
          answer: answer({
            ratingValue: 4,
            comment: "Shipped the retry.\n\nLed the migration.",
          }),
        }),
      ],
    });
    /* answered already, so the form opens past the questions: on the closing note, then the preview */
    expect(
      screen.getByRole("heading", { name: "Anything to add?" }),
    ).toBeInTheDocument();
    await next("Skip");
    expect(
      screen.getByRole("heading", { name: "Check your answers" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Exceeds Expectations")).toBeInTheDocument();
    const comment = screen.getByText(/Shipped the retry\./);
    expect(comment).toHaveClass("whitespace-pre-line");
    expect(screen.getByText(/Led the migration\./)).toBeInTheDocument();
    expect(screen.getByText("Comment")).toBeInTheDocument();
  });

  it("says nothing about a comment where there is none: never 'No comment'", async () => {
    mount({ questions: [rating({ answer: answer({ ratingValue: 4 }) })] });
    await next("Skip");
    expect(
      screen.getByRole("heading", { name: "Check your answers" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Comment")).toBeNull();
    expect(screen.queryByText(/No comment/i)).toBeNull();
  });
});

describe("a manager reads the person's comment", () => {
  const managerForm = (): ApiReviewDetail =>
    review({
      id: "r-mgr",
      kind: "MANAGER",
      kindLabel: "Manager review",
      mine: true,
      questions: [rating()],
    });
  const selfWith = (comment: string | null): ApiReviewDetail =>
    review({
      id: "r-self",
      kind: "SELF",
      kindLabel: "Self-review",
      mine: false,
      submitted: true,
      submittedAt: "2026-12-01T10:00:00Z",
      questions: [
        rating({
          answer: answer({
            ratingValue: 4,
            ...(comment === null ? {} : { comment }),
          }),
        }),
      ],
    });

  it("shows it beside the person's own answer, in full, above the manager's own box", async () => {
    mount(
      { ...managerForm() },
      selfWith("I led the migration.\n\nIt shipped on time."),
    );
    await toFirstQuestion();
    const panel = screen.getByRole("region", { name: "Their own answer" });
    expect(within(panel).getByText("Exceeds Expectations")).toBeInTheDocument();
    expect(
      within(panel).getByText(/I led the migration\./),
    ).toBeInTheDocument();
    expect(within(panel).getByText(/It shipped on time\./)).toBeInTheDocument();
    /* and the manager has a box of their own */
    expect(reveal()).toBeInTheDocument();
  });

  it("draws no comment where the person wrote none", async () => {
    mount({ ...managerForm() }, selfWith(null));
    await toFirstQuestion();
    const panel = screen.getByRole("region", { name: "Their own answer" });
    expect(within(panel).queryByText("Comment")).toBeNull();
  });

  it("shows the manager their own saved comment, and carries it", async () => {
    mount({
      ...managerForm(),
      questions: [
        rating({
          answer: answer({
            ratingValue: 2,
            comment: "Needs to plan further out.",
          }),
        }),
      ],
    });
    await next("Back");
    expect(box()).toHaveValue("Needs to plan further out.");
  });
});

describe("the language check", () => {
  const PHRASE = "Chidi is quite disorganised";
  const headline = "One phrase here is worth a second look";

  it("reads a manager's comment the way it reads their written answers", async () => {
    mount({
      kind: "MANAGER",
      kindLabel: "Manager review",
      questions: [rating()],
    });
    await toFirstQuestion();
    await userEvent.click(reveal()!);
    await userEvent.type(box()!, `${PHRASE}.`);
    await pick4();
    await next("Next");
    expect(screen.getByText(headline)).toBeInTheDocument();
    await next("See");
    expect(screen.getByText(PHRASE, { selector: "q" })).toBeInTheDocument();
  });

  it("never reads the person's own comment on their own form", async () => {
    mount({ questions: [rating()] });
    await toFirstQuestion();
    await userEvent.click(reveal()!);
    await userEvent.type(box()!, `${PHRASE}.`);
    await pick4();
    await next("Next");
    expect(screen.queryByText(headline)).toBeNull();
  });
});

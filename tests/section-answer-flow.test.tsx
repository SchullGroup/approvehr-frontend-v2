import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  ApiAnswer,
  ApiFormQuestion,
  ApiRatingScale,
  ApiReviewDetail,
  ApiSelfAnswer,
} from "@/lib/api/performance";

/**
 * A section's own overall rating, answered on the page-by-page review form (Phase 4c).
 *
 * The server sends it as a rating question on the company's five rating names with the section's name
 * as its prompt, so the form draws and sends it exactly as any rating question: `ratingValue`, 1 to 5.
 * What a person meets is different in three ways, and those are what is asserted: it is called **Overall
 * rating** under its section's heading, a manager sees what the person said of themselves beside it and
 * nothing at all where they have said nothing, and a form from a server that sends none of the new fields
 * draws every question as it always did.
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
  useKpis: () => ({ goals: [] }),
  useReviewMutations: () => ({ save, send }),
  useAppraisals: () => ({ loading: false, mine: { toComplete: [] } }),
}));
vi.mock("@/app/(app)/performance/self-evidence", () => ({
  SelfEvidence: () => null,
}));

import { FocusForm } from "@/app/(focus)/performance/reviews/[id]/answer/focus-form";

const ordinary = (over: Partial<ApiFormQuestion> = {}): ApiFormQuestion => ({
  id: "q-plain",
  competencyId: null,
  prompt: "What went well?",
  kind: "TEXT",
  required: false,
  options: [],
  allowCustom: false,
  order: 0,
  answer: null,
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

/** The question a period has when it asks a section's overall rating on the form. */
const overall = (over: Partial<ApiFormQuestion> = {}): ApiFormQuestion =>
  ordinary({
    id: "q-beh",
    prompt: "Behavioural competency",
    kind: "RATING",
    required: true,
    answersSection: true,
    section: { id: "s-beh", name: "Behavioural competency", scaleMax: 5 },
    placement: {
      section: { id: "s-beh", name: "Behavioural competency", order: 1 },
      subsection: null,
    },
    ...over,
  });

const own = (over: Partial<ApiSelfAnswer> = {}): ApiSelfAnswer => ({
  ratingValue: null,
  boolValue: null,
  choiceOptionId: null,
  choiceValue: null,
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

const next = (name: string | RegExp) =>
  userEvent.click(screen.getByRole("button", { name }));

const radio = (name: string) => {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return (
    screen.queryByRole("radio", {
      name: new RegExp(`^Rating \\d+, ${escaped}$`),
    }) ?? screen.getByRole("radio", { name })
  );
};

const toTheQuestion = async () => {
  await next("Start");
};

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
});

describe("what a person meets on the page", () => {
  it("is called Overall rating, with the section's name above it as the heading", async () => {
    mount({ questions: [overall()] });
    await toTheQuestion();

    expect(
      screen.getByRole("heading", { name: "Overall rating" }),
    ).toBeInTheDocument();
    /* The section's name sits above it, once, and the title is not the same words again. */
    expect(
      screen.getByText("Question 1 of 1 · Behavioural competency"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Behavioural competency" }),
    ).toBeNull();
  });

  it("names the section in the title where the server sends no placement", async () => {
    mount({ questions: [overall({ placement: undefined })] });
    await toTheQuestion();
    expect(
      screen.getByRole("heading", {
        name: "Behavioural competency, overall rating",
      }),
    ).toBeInTheDocument();
  });

  it("offers the company's five rating names, as any rating question does", async () => {
    mount({ questions: [overall()] });
    await toTheQuestion();
    expect(screen.getAllByRole("radio")).toHaveLength(5);
    expect(radio("Exceptional")).toBeInTheDocument();
    expect(radio("Unsatisfactory")).toBeInTheDocument();
  });

  it("asks for it when Next is pressed without one, because the server says it is required", async () => {
    mount({ questions: [overall()] });
    await toTheQuestion();
    await next("Next");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Pick an answer to go on.",
    );
  });

  it("shows no target, no score and no figure for what the rating is worth", async () => {
    mount({ questions: [overall()] });
    await toTheQuestion();
    expect(screen.queryByText(/%/)).toBeNull();
    expect(screen.queryByText(/target/i)).toBeNull();
  });
});

describe("holding and sending it", () => {
  it("sends the level that was picked as a number, in `ratingValue`, and nothing else", async () => {
    mount({ questions: [overall()] });
    await toTheQuestion();
    await userEvent.click(radio("Meets Expectations"));
    await next("Next");
    await next("Skip");
    await next(/^Send your/);

    await waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    expect(save).toHaveBeenCalledWith("r1", [
      { questionId: "q-beh", ratingValue: 3 },
    ]);
  });

  it("can be picked with its number", async () => {
    mount({ questions: [overall()] });
    await toTheQuestion();
    await userEvent.keyboard("4");
    expect(radio("Exceeds Expectations")).toBeChecked();
  });

  it("shows the saved rating already chosen when the form is opened again", async () => {
    mount({
      questions: [overall({ answer: answer({ ratingValue: 5 }) })],
    });
    /* Every required question has its answer, so the form opens after the questions. */
    expect(
      screen.getByRole("heading", { name: "Anything to add?" }),
    ).toBeInTheDocument();
    await next("Back");
    expect(radio("Exceptional")).toBeChecked();
  });

  it("is held to like any other required question: no answer, no going on", async () => {
    mount({ questions: [overall()] });
    await toTheQuestion();
    await next("Next");
    expect(screen.getAllByRole("radio")).toHaveLength(5);
    expect(save).not.toHaveBeenCalled();
  });
});

describe("the preview", () => {
  it("reads it back as Overall rating, with the rating in the company's words", async () => {
    mount({ questions: [overall()] });
    await toTheQuestion();
    await userEvent.click(radio("Exceeds Expectations"));
    await next("Next");
    await next("Skip");

    expect(
      screen.getByRole("heading", { name: "Check your answers" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Overall rating")).toBeInTheDocument();
    expect(screen.getByText("Exceeds Expectations")).toBeInTheDocument();
  });

  it("says it needs an answer, for one nobody answered, and never a nought", async () => {
    window.localStorage.setItem(
      "ahr:review-draft:r1",
      JSON.stringify({ mark: "", summary: "", step: 99 }),
    );
    mount({ questions: [overall()] });

    expect(
      screen.getByRole("heading", { name: "Check your answers" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Needs an answer")).toBeInTheDocument();
    expect(screen.queryByText("0")).not.toBeInTheDocument();
  });
});

describe("on a manager's form: what the person said of themselves", () => {
  const manager = (question: ApiFormQuestion) =>
    mount({
      kind: "MANAGER",
      kindLabel: "Manager review",
      questions: [question],
    });

  it("shows their rating, in the company's words, beside the manager's own control", async () => {
    manager(overall({ selfAnswer: own({ ratingValue: 4 }) }));
    await toTheQuestion();
    expect(
      screen.getByText("Their own answer: Exceeds Expectations"),
    ).toBeInTheDocument();
  });

  it("shows nothing at all when they have not sent theirs: not No answer, and not 0", async () => {
    manager(overall({ selfAnswer: null }));
    await toTheQuestion();
    expect(screen.queryByText(/Their own answer/)).toBeNull();
    expect(screen.queryByText(/No answer/)).toBeNull();
  });

  it("shows nothing when the field is not there, which is a server that predates it", async () => {
    manager(overall());
    await toTheQuestion();
    expect(screen.queryByText(/Their own answer/)).toBeNull();
  });

  it("does not choose for the manager: what the person said is not picked on their behalf", async () => {
    manager(overall({ selfAnswer: own({ ratingValue: 4 }) }));
    await toTheQuestion();
    for (const one of screen.getAllByRole("radio")) {
      expect(one).not.toBeChecked();
    }
  });

  it("is not on the person's own form, which carries no such field", async () => {
    mount({ questions: [overall()] });
    await toTheQuestion();
    expect(screen.queryByText(/Their own answer/)).toBeNull();
  });
});

describe("a server that sends none of the new fields", () => {
  it("draws a rating question named after a section as the ordinary question it is, with its own prompt", async () => {
    const plain = ordinary({
      id: "q-r",
      prompt: "Behavioural competency",
      kind: "RATING",
      required: true,
      placement: {
        section: { id: "s-beh", name: "Behavioural competency", order: 1 },
        subsection: null,
      },
    });
    mount({ questions: [plain] });
    await toTheQuestion();
    expect(
      screen.queryByRole("heading", { name: "Overall rating" }),
    ).toBeNull();
    expect(
      screen.getByRole("heading", { name: "Behavioural competency" }),
    ).toBeInTheDocument();
  });

  it("sends an ordinary rating question's level in `ratingValue`, as before", async () => {
    mount({
      questions: [
        ordinary({
          id: "q-r",
          prompt: "Delivery",
          kind: "RATING",
          required: true,
        }),
      ],
    });
    await toTheQuestion();
    await userEvent.click(radio("Meets Expectations"));
    await next("Next");
    await next("Skip");
    await next(/^Send your/);
    await waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    expect(save).toHaveBeenCalledWith("r1", [
      { questionId: "q-r", ratingValue: 3 },
    ]);
  });
});

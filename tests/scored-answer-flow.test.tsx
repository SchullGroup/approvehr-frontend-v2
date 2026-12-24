import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  ApiAnswer,
  ApiFormQuestion,
  ApiRatingScale,
  ApiReviewDetail,
} from "@/lib/api/performance";

/**
 * A question that counts towards the score, answered on the page-by-page review form.
 *
 * What a person meets: the choices of a scored pick offered by their labels and never their scores, the
 * id of the one picked sent (two choices can share a label and the choice carries what it is worth),
 * a saved pick found by its id, a plain mark that the question counts, and the server's own sentence
 * about whose answer counts. A question that does not count is answered exactly as it always was.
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

const CHOICES = [
  { id: "o1", label: "Always" },
  { id: "o2", label: "Often" },
  { id: "o3", label: "Often" },
];

const plain = (over: Partial<ApiFormQuestion> = {}): ApiFormQuestion => ({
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

const scoredQ = (over: Partial<ApiFormQuestion> = {}): ApiFormQuestion =>
  plain({ countsTowardsScore: true, choices: CHOICES, ...over });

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

const next = (name: string | RegExp) =>
  userEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
});

describe("the introduction", () => {
  const LINE =
    "3 people appraise Chidi. Their answers to the questions that count are combined in proportion to their shares, and yours counts for 60%.";

  it("says whose answer counts, in the server's own sentence", () => {
    mount({
      scoredAnswers: { count: 2, line: LINE },
      questions: [scoredQ()],
    });
    expect(screen.getByText(LINE)).toBeInTheDocument();
  });

  it("says nothing about it where the server sends nothing: that is not 'nothing counts'", () => {
    mount({ questions: [scoredQ()] });
    expect(screen.queryByText(/combined in proportion/)).toBeNull();
    expect(screen.queryByText(/counts for/)).toBeNull();
  });
});

describe("a plain mark that the question counts", () => {
  it("says so, and never what a choice is worth", async () => {
    mount({ questions: [scoredQ()] });
    await next("Start");
    expect(screen.getByText("Counts towards the score")).toBeInTheDocument();
    expect(screen.queryByText(/%/)).toBeNull();
  });

  it("is not drawn for a question that does not count", async () => {
    mount({ questions: [plain()] });
    await next("Start");
    expect(screen.queryByText("Counts towards the score")).toBeNull();
  });

  it("is not drawn where the server did not say", async () => {
    mount({ questions: [plain({ countsTowardsScore: undefined })] });
    await next("Start");
    expect(screen.queryByText("Counts towards the score")).toBeNull();
  });
});

describe("a pick question that counts", () => {
  it("offers its choices by their labels, two that share one as two", async () => {
    mount({ questions: [scoredQ()] });
    await next("Start");
    expect(screen.getAllByRole("radio")).toHaveLength(3);
    expect(screen.getAllByRole("radio", { name: "Often" })).toHaveLength(2);
    expect(screen.getByRole("radio", { name: "Always" })).toBeInTheDocument();
  });

  it("sends the id of the one that was picked in choiceOptionId, and no label", async () => {
    mount({ questions: [scoredQ()] });
    await next("Start");
    await userEvent.click(screen.getAllByRole("radio", { name: "Often" })[1]!);
    await next("Next");
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save).toHaveBeenCalledWith("r1", [
      { questionId: "q1", choiceOptionId: "o3" },
    ]);
    const body = (save.mock.calls[0] as unknown as [string, object[]])[1][0]!;
    expect(body).not.toHaveProperty("choiceValue");
  });

  it("can be picked with its letter", async () => {
    mount({ questions: [scoredQ()] });
    await next("Start");
    await userEvent.keyboard("a");
    expect(screen.getByRole("radio", { name: "Always" })).toBeChecked();
  });

  it("shows the saved pick already chosen, found by its id", async () => {
    mount({
      questions: [
        scoredQ({
          answer: answer({ questionOptionId: "o3", choiceValue: "Often" }),
        }),
      ],
    });
    /* Every required question is answered, so the form opens past the questions. */
    await next("Back");
    const both = screen.getAllByRole("radio", { name: "Often" });
    expect(both[0]).not.toBeChecked();
    expect(both[1]).toBeChecked();
  });

  it("treats a saved pick that is no longer one of the choices as not answered", async () => {
    mount({
      questions: [
        scoredQ({
          answer: answer({
            questionOptionId: "gone",
            choiceValue: "Sometimes",
          }),
        }),
      ],
    });
    /* Not answered, so the form opens on the introduction and Send is not offered as done. */
    expect(screen.getByRole("button", { name: "Start" })).toBeInTheDocument();
  });
});

describe("a pick question that does not count", () => {
  it("is offered and sent by its text, as it always was", async () => {
    mount({ questions: [plain({ options: ["Smoothly", "With problems"] })] });
    await next("Start");
    await userEvent.click(screen.getByRole("radio", { name: "With problems" }));
    await next("Next");
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save).toHaveBeenCalledWith("r1", [
      { questionId: "q1", choiceValue: "With problems" },
    ]);
  });

  it("falls back to its text when it says it counts but carries no choices to send an id for", async () => {
    mount({
      questions: [
        plain({ countsTowardsScore: true, options: ["Smoothly", "Badly"] }),
      ],
    });
    await next("Start");
    await userEvent.click(screen.getByRole("radio", { name: "Badly" }));
    await next("Next");
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save).toHaveBeenCalledWith("r1", [
      { questionId: "q1", choiceValue: "Badly" },
    ]);
  });
});

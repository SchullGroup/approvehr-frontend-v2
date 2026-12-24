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
 * A manager writing an appraisal reads what the person wrote of themselves.
 *
 * Beside each question both were asked the person's own answer is shown, in the same
 * words the record uses, with the manager's control next to it. Their whole self
 * review is one link away from the first page, read only, in a drawer. Everything is
 * quiet where there is nothing to show: a self review that has not been sent, a
 * question only the manager was asked and a question the person left blank draw no
 * panel and no "No answer".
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
import { selfBesideFor } from "@/app/(focus)/performance/reviews/[id]/answer/self-beside";

const question = (over: Partial<ApiFormQuestion> = {}): ApiFormQuestion => ({
  id: "q-went-well",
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

const detail = (over: Partial<ApiReviewDetail> = {}): ApiReviewDetail =>
  ({
    id: "r-mgr",
    kind: "MANAGER",
    kindLabel: "Manager review",
    cycleId: "c1",
    cycleName: "H2 2026",
    subjectId: "e1",
    subjectName: "Chidi Nwosu",
    authorName: "Adaeze Okonkwo",
    periodStart: null,
    periodEnd: null,
    dueDate: null,
    instructions: null,
    guideUrl: null,
    anonymous: false,
    mine: true,
    submitted: false,
    questions: [question()],
    summary: null,
    rating: null,
    askPotential: false,
    ...over,
  }) as unknown as ApiReviewDetail;

const selfOf = (
  questions: ApiFormQuestion[],
  over: Partial<ApiReviewDetail> = {},
) =>
  detail({
    id: "r-self",
    kind: "SELF",
    kindLabel: "Self-review",
    mine: false,
    submitted: true,
    submittedAt: "2026-10-20T10:00:00Z",
    authorName: "Chidi Nwosu",
    questions,
    ...over,
  });

const mount = (review: ApiReviewDetail, selfReview: ApiReviewDetail | null) =>
  render(
    <FocusForm
      review={review}
      selfReview={selfReview}
      onSent={vi.fn()}
      onSending={vi.fn()}
    />,
  );

/** Past the introduction, onto the first question. */
const toFirstQuestion = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(
    screen.getByRole("button", { name: /start|begin|next|continue/i }),
  );
};

beforeEach(() => {
  vi.clearAllMocks();
  /* The form remembers which page you were on, in this browser. */
  window.localStorage.clear();
});

describe("what the person answered, read beside the question", () => {
  it("shows their answer in full, with its paragraphs, beside the manager's own box", async () => {
    const user = userEvent.setup();
    mount(
      detail(),
      selfOf([
        question({
          answer: answer({
            textValue: "Shipped the retry.\n\nLed the migration.",
          }),
        }),
      ]),
    );
    await toFirstQuestion(user);
    const panel = screen.getByRole("region", { name: "Their own answer" });
    expect(within(panel).getByText(/Shipped the retry\./)).toHaveClass(
      "whitespace-pre-line",
    );
    expect(within(panel).getByText(/Led the migration\./)).toBeInTheDocument();
    expect(screen.getByText("Your answer")).toBeInTheDocument();
    /* The manager's control is still there to write in. */
    expect(screen.getByRole("textbox")).toBeInTheDocument();
  });

  it("reads a rating in the company's own words", async () => {
    const user = userEvent.setup();
    const rating = question({
      id: "q-rate",
      prompt: "How was the quarter?",
      kind: "RATING",
    });
    mount(
      detail({ questions: [rating] }),
      selfOf([{ ...rating, answer: answer({ ratingValue: 4 }) }]),
    );
    await toFirstQuestion(user);
    const panel = screen.getByRole("region", { name: "Their own answer" });
    expect(within(panel).getByText("Exceeds Expectations")).toBeInTheDocument();
  });

  it("draws nothing beside a question the person left blank, and no 'No answer'", async () => {
    const user = userEvent.setup();
    mount(detail(), selfOf([question({ answer: null })]));
    await toFirstQuestion(user);
    expect(
      screen.queryByRole("region", { name: "Their own answer" }),
    ).toBeNull();
    expect(screen.queryByText("Your answer")).toBeNull();
    expect(screen.queryByText(/No answer|Not answered/)).toBeNull();
  });

  it("draws nothing for a question only the manager was asked", async () => {
    const user = userEvent.setup();
    mount(
      detail(),
      selfOf([
        question({
          id: "q-other",
          prompt: "Something else",
          answer: answer({ textValue: "x" }),
        }),
      ]),
    );
    await toFirstQuestion(user);
    expect(
      screen.queryByRole("region", { name: "Their own answer" }),
    ).toBeNull();
  });

  it("pairs by the question and never by its words", async () => {
    const user = userEvent.setup();
    mount(
      detail(),
      selfOf([
        question({
          id: "q-different",
          prompt: "What went well?",
          answer: answer({ textValue: "WRONG PAIR" }),
        }),
      ]),
    );
    await toFirstQuestion(user);
    expect(screen.queryByText("WRONG PAIR")).toBeNull();
  });

  it("is a manager's form as it was when the self review has not been sent", async () => {
    const user = userEvent.setup();
    mount(detail(), null);
    expect(
      screen.queryByRole("button", { name: /self-appraisal/i }),
    ).toBeNull();
    await toFirstQuestion(user);
    expect(
      screen.queryByRole("region", { name: "Their own answer" }),
    ).toBeNull();
    expect(screen.getByRole("textbox")).toBeInTheDocument();
  });

  it("replaces the one-line 'Their own answer:' with the panel, so it is said once", async () => {
    const user = userEvent.setup();
    const sub = question({
      id: "q-comm",
      competencyId: "c-comm",
      prompt: "Communication",
      kind: "TEXT",
      answersSubsection: true,
      subsection: {
        name: "Communication",
        answerKind: "TEXT",
        scaleMax: 5,
        choices: [],
      },
      selfAnswer: {
        ratingValue: null,
        boolValue: null,
        choiceOptionId: null,
        choiceValue: null,
        textValue: "Clear and kind.",
        answeredAt: "2026-10-20T10:00:00Z",
      },
    });
    mount(
      detail({ questions: [sub] }),
      selfOf([
        {
          ...sub,
          selfAnswer: undefined,
          answer: answer({ textValue: "Clear and kind." }),
        },
      ]),
    );
    await toFirstQuestion(user);
    expect(screen.queryByText(/^Their own answer:/)).toBeNull();
    expect(
      within(
        screen.getByRole("region", { name: "Their own answer" }),
      ).getByText("Clear and kind."),
    ).toBeInTheDocument();
  });

  it("keeps the one-line version for a subsection when there is no self review to read it from", async () => {
    const user = userEvent.setup();
    const sub = question({
      id: "q-comm",
      competencyId: "c-comm",
      prompt: "Communication",
      kind: "TEXT",
      answersSubsection: true,
      subsection: {
        name: "Communication",
        answerKind: "TEXT",
        scaleMax: 5,
        choices: [],
      },
      selfAnswer: {
        ratingValue: null,
        boolValue: null,
        choiceOptionId: null,
        choiceValue: null,
        textValue: "Clear and kind.",
        answeredAt: "2026-10-20T10:00:00Z",
      },
    });
    mount(detail({ questions: [sub] }), null);
    await toFirstQuestion(user);
    expect(
      screen.getByText(/Their own answer: .*Clear and kind\./),
    ).toBeInTheDocument();
  });
});

describe("their whole self review", () => {
  it("is one link on the first page, named for them", () => {
    mount(
      detail(),
      selfOf([
        question({ answer: answer({ textValue: "A year of shipping." }) }),
      ]),
    );
    expect(
      screen.getByRole("button", { name: "Chidi's self-appraisal" }),
    ).toBeInTheDocument();
  });

  it("opens read only in a drawer with every answer and their closing note", async () => {
    const user = userEvent.setup();
    mount(
      detail(),
      selfOf(
        [
          question({ answer: answer({ textValue: "A year of shipping." }) }),
          question({
            id: "q-hard",
            prompt: "What was hard?",
            answer: answer({ textValue: "Hiring." }),
          }),
        ],
        { summary: "Thanks for a good year." },
      ),
    );
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "Chidi's self-appraisal" }));
    const drawer = await screen.findByRole("dialog");
    expect(within(drawer).getByText("A year of shipping.")).toBeInTheDocument();
    expect(within(drawer).getByText("Hiring.")).toBeInTheDocument();
    expect(
      within(drawer).getByText("Thanks for a good year."),
    ).toBeInTheDocument();
    expect(within(drawer).queryByRole("textbox")).toBeNull();
    void user;
  });

  it("closes on Escape without closing the form behind it", async () => {
    const user = userEvent.setup();
    mount(
      detail(),
      selfOf([
        question({ answer: answer({ textValue: "A year of shipping." }) }),
      ]),
    );
    await user.click(
      screen.getByRole("button", { name: "Chidi's self-appraisal" }),
    );
    await screen.findByRole("dialog");
    await user.keyboard("{Escape}");
    /* The drawer takes a moment to leave. */
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(push).not.toHaveBeenCalled();
  });
});

describe("the helper", () => {
  const self = selfOf([
    question({ answer: answer({ textValue: "Words." }) }),
    question({ id: "q-spaces", answer: answer({ textValue: "   " }) }),
  ]);

  it("finds an answered question by its id", () => {
    expect(selfBesideFor(self, "q-went-well")).toMatchObject({
      selfReviewId: "r-self",
      name: "Chidi Nwosu",
    });
  });

  it("is null for a blank answer, an unknown question and no self review", () => {
    expect(selfBesideFor(self, "q-spaces")).toBeNull();
    expect(selfBesideFor(self, "nope")).toBeNull();
    expect(selfBesideFor(null, "q-went-well")).toBeNull();
    expect(selfBesideFor(undefined, "q-went-well")).toBeNull();
  });
});

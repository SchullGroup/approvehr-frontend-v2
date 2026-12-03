import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiQuestion } from "@/lib/api/performance";

/**
 * Add questions: the answer type of the next question, and how a person opens "Counts towards the score".
 *
 * A tester reported the switch worked for the first question and then "would not switch" for the next. It
 * was never broken: a written answer cannot count (those answers have no score), so the switch is shut
 * for one, and **every new question started on "Written answer"**, even right after the person had
 * changed the last one to a rating. So each new question opened with a shut switch and nothing to say
 * what to do about it.
 *
 * What is asserted is what a person sees: the next question starts on the type of the last one added
 * (not of one that was cancelled or refused), that follows them to the next section's page, and a shut
 * switch says how to open it, in a line of its own that leaves the API's reason as it is.
 */

const state = vi.hoisted(() => ({
  nothingCounts: new Map<string, string[]>(),
  canManage: true,
  stage: "DRAFT" as string,
  loading: false,
  push: vi.fn(),
  replace: vi.fn(),
  questions: [] as unknown[],
  sections: [] as unknown[],
  addQuestion: vi.fn(),
  updateQuestion: vi.fn(),
  reorderQuestions: vi.fn(),
  reload: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: state.push, replace: state.replace }),
}));
vi.mock("@/lib/permissions", () => ({
  useCan: () => state.canManage,
}));
vi.mock("@/lib/store/features", () => ({
  useShowsSubsections: () => false,
}));
vi.mock("@/lib/store/departments", () => ({
  useDepartments: () => ({ flat: [], loading: false, error: null }),
}));
vi.mock("@/lib/store/performance", () => ({
  useAppraisals: () => ({
    cycles: [{ id: "c1", name: "H2", stage: state.stage }],
  }),
  useCycleQuestions: () => ({
    questions: state.questions,
    loading: state.loading,
    error: null,
    reload: state.reload,
  }),
  useFramework: () => ({ competencies: [] }),
  useNothingCounts: (
    _cycleId: string,
    enabled: boolean,
  ): ReadonlyMap<string, readonly string[]> =>
    enabled ? state.nothingCounts : new Map(),
  useSections: () => ({ loading: false, sections: state.sections }),
  useCycleMutations: () => ({
    addQuestion: state.addQuestion,
    updateQuestion: state.updateQuestion,
    removeQuestion: vi.fn(),
    reorderQuestions: state.reorderQuestions,
  }),
}));

const q = (over: Partial<ApiQuestion> & { id: string }): ApiQuestion =>
  ({
    reviewCycleId: "c1",
    competencyId: null,
    sectionId: null,
    prompt: over.id,
    kind: "TEXT",
    askedOf: ["SELF"],
    required: true,
    options: [],
    allowCustom: false,
    order: 0,
    source: "HR",
    departmentIds: [],
    ...over,
  }) as ApiQuestion;

const section = (id: string, name: string, order: number) => ({
  id,
  name,
  order,
  component: "CORE_COMPETENCY",
  askedOf: ["SELF", "MANAGER"],
  managersOnly: false,
});

const { QuestionsWizard } =
  await import("@/app/(app)/performance/periods/[id]/questions/questions-wizard");

type User = ReturnType<typeof userEvent.setup>;
const next = (user: User) =>
  user.click(screen.getByRole("button", { name: "Continue" }));
const openForm = (user: User) =>
  user.click(screen.getByRole("button", { name: "Add a question" }));
const write = (user: User, text: string) =>
  user.type(screen.getByLabelText("Question"), text);
const chooseAnswer = (user: User, value: string) =>
  user.selectOptions(screen.getByLabelText("Answer type"), value);
const answerType = () => screen.getByLabelText("Answer type");
const counts = () =>
  screen.queryByRole("switch", { name: /Counts towards the score/ });
const add = (user: User) =>
  user.click(screen.getByRole("button", { name: "Add question" }));
const cancel = (user: User) =>
  user.click(screen.getByRole("button", { name: "Cancel" }));

/** The first section's page: one Continue past the page for general questions. */
const toFirstSection = (user: User) => next(user);

/** A question, written and added, of the given answer type. */
const addOne = async (user: User, answer: string, prompt: string) => {
  await openForm(user);
  await write(user, prompt);
  await chooseAnswer(user, answer);
  await add(user);
};

const WRITTEN =
  "A question answered in words or with a file cannot count towards the score, because those answers have no score.";
const WAY_OUT =
  'Under Answer type, choose "A rating from 1 to 5", "Yes or no" or "Pick from a list" to make it count.';

beforeEach(() => {
  state.nothingCounts = new Map();
  state.canManage = true;
  state.stage = "DRAFT";
  state.loading = false;
  state.questions = [];
  state.sections = [
    section("s-core", "Core competencies", 0),
    section("s-behaviour", "Behavioural competencies", 1),
  ];
  state.addQuestion = vi.fn().mockResolvedValue({});
  state.updateQuestion = vi.fn().mockResolvedValue({});
  state.reorderQuestions = vi.fn().mockResolvedValue({});
  state.reload = vi.fn();
  state.push = vi.fn();
  state.replace = vi.fn();
});

describe("what the tester saw", () => {
  it("the first question can be switched, once the answer type can count", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toFirstSection(user);
    await openForm(user);
    expect(answerType()).toHaveValue("TEXT");
    expect(counts()).toBeDisabled();
    await chooseAnswer(user, "RATING");
    expect(counts()).toBeEnabled();
    expect(counts()).toBeChecked();
    await user.click(counts()!);
    expect(counts()).not.toBeChecked();
    await user.click(counts()!);
    expect(counts()).toBeChecked();
  });

  it("the next question does not fall back to a written answer, so its switch is not shut", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toFirstSection(user);
    await addOne(user, "RATING", "How was the quality of the work?");
    expect(state.addQuestion).toHaveBeenCalledTimes(1);

    await openForm(user);
    expect(answerType()).toHaveValue("RATING");
    expect(counts()).toBeEnabled();
    expect(counts()).toBeChecked();
    await user.click(counts()!);
    expect(counts()).not.toBeChecked();
  });
});

describe("the answer type a new question starts on", () => {
  it("is a written answer the first time, as it always was", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toFirstSection(user);
    await openForm(user);
    expect(answerType()).toHaveValue("TEXT");
  });

  it("is the type of the last question added: a yes or no", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toFirstSection(user);
    await addOne(user, "BOOLEAN", "Did they meet the deadline?");
    await openForm(user);
    expect(answerType()).toHaveValue("BOOLEAN");
    expect(counts()).toBeEnabled();
  });

  it("goes back to a written answer when the last question added was written", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toFirstSection(user);
    await addOne(user, "RATING", "How was the quality of the work?");
    await addOne(user, "TEXT", "What went well this half?");
    await openForm(user);
    expect(answerType()).toHaveValue("TEXT");
  });

  it("follows the person to the next section's page", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toFirstSection(user);
    await addOne(user, "RATING", "How was the quality of the work?");
    await next(user);
    expect(
      screen.getByRole("heading", { name: /Behavioural competencies/ }),
    ).toBeInTheDocument();
    await openForm(user);
    expect(answerType()).toHaveValue("RATING");
    expect(counts()).toBeEnabled();
  });

  it("is not changed by choosing a type and cancelling the form", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toFirstSection(user);
    await openForm(user);
    await chooseAnswer(user, "RATING");
    await cancel(user);
    await openForm(user);
    expect(answerType()).toHaveValue("TEXT");
  });

  it("is not changed by a question the server refused", async () => {
    const user = userEvent.setup();
    state.addQuestion = vi.fn().mockRejectedValue(new Error("refused"));
    render(<QuestionsWizard cycleId="c1" />);
    await toFirstSection(user);
    await openForm(user);
    await write(user, "How was the quality of the work?");
    await chooseAnswer(user, "RATING");
    await add(user);
    expect(state.addQuestion).toHaveBeenCalledTimes(1);
    await cancel(user);
    await openForm(user);
    expect(answerType()).toHaveValue("TEXT");
  });

  it("is not taken from a question that was only changed, never added", async () => {
    const user = userEvent.setup();
    state.questions = [
      q({
        id: "How did the work go?",
        sectionId: "s-core",
        kind: "RATING",
        askedOf: ["SELF", "MANAGER"],
      }),
    ];
    render(<QuestionsWizard cycleId="c1" />);
    await toFirstSection(user);
    const row = screen
      .getByText("How did the work go?")
      .closest("li") as HTMLElement;
    await user.click(within(row).getByRole("button", { name: "Edit" }));
    await user.click(screen.getByRole("button", { name: "Save question" }));
    expect(state.updateQuestion).toHaveBeenCalledTimes(1);
    await openForm(user);
    expect(answerType()).toHaveValue("TEXT");
  });
});

describe("how a shut switch says to open it", () => {
  it("is a line of its own beside the shut switch of a new question, and the API's reason is untouched", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toFirstSection(user);
    await openForm(user);
    expect(counts()).toBeDisabled();
    const reason = screen.getByText(WRITTEN);
    const wayOut = screen.getByText(WAY_OUT);
    expect(reason).not.toBe(wayOut);
    /* The reason's own text is the API's sentence, word for word; the way out is a line inside it, not joined to it. */
    expect(reason.firstChild?.textContent).toBe(WRITTEN);
    expect(reason).toContainElement(wayOut);
  });

  it("is read with the switch, so a screen reader hears why and what to do", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toFirstSection(user);
    await openForm(user);
    expect(counts()).toHaveAccessibleDescription(
      expect.stringContaining(WAY_OUT),
    );
    expect(counts()).toHaveAccessibleDescription(
      expect.stringContaining(WRITTEN),
    );
  });

  it("is gone as soon as the answer type is one that can count", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toFirstSection(user);
    await openForm(user);
    await chooseAnswer(user, "BOOLEAN");
    expect(screen.queryByText(WAY_OUT)).toBeNull();
    expect(screen.queryByText(WRITTEN)).toBeNull();
  });

  it("is not said for a saved question, whose answer type cannot change", async () => {
    const user = userEvent.setup();
    state.questions = [
      q({
        id: "How did the work go?",
        sectionId: "s-core",
        kind: "TEXT",
        askedOf: ["SELF", "MANAGER"],
      }),
    ];
    render(<QuestionsWizard cycleId="c1" />);
    await toFirstSection(user);
    const row = screen
      .getByText("How did the work go?")
      .closest("li") as HTMLElement;
    await user.click(within(row).getByRole("button", { name: "Edit" }));
    expect(screen.queryByLabelText("Answer type")).toBeNull();
    expect(counts()).toBeDisabled();
    expect(screen.getByText(WRITTEN)).toBeInTheDocument();
    expect(screen.queryByText(WAY_OUT)).toBeNull();
  });

  it("is not said for a general question: it has no switch at all", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await openForm(user);
    expect(counts()).toBeNull();
    expect(screen.queryByText(WAY_OUT)).toBeNull();
  });
});

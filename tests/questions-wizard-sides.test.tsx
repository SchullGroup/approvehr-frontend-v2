import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiQuestion } from "@/lib/api/performance";

/**
 * Add questions: whose answer counts, and who rates a written answer.
 *
 * What is asserted is what a person sees and what is sent: when each control is drawn, that a server which
 * speaks of neither draws neither, that the manager only is sent **beside** the flag a server that does not
 * know it still reads, that a rating is only ever for a written answer, and what a save sends of an edit.
 */

const state = vi.hoisted(() => ({
  /** The period says this server keeps the two choices. */
  sides: true,
  push: vi.fn(),
  replace: vi.fn(),
  questions: [] as unknown[],
  addQuestion: vi.fn(),
  updateQuestion: vi.fn(),
  reorderQuestions: vi.fn(),
  reload: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: state.push, replace: state.replace }),
}));
vi.mock("@/lib/permissions", () => ({ useCan: () => true }));
vi.mock("@/lib/store/features", () => ({ useShowsSubsections: () => false }));
vi.mock("@/lib/store/departments", () => ({
  useDepartments: () => ({ flat: [], loading: false, error: null }),
}));
vi.mock("@/lib/store/performance", () => ({
  useAppraisals: () => ({
    cycles: [
      {
        id: "c1",
        name: "H2",
        stage: "DRAFT",
        ...(state.sides ? { questionSides: true } : {}),
      },
    ],
  }),
  useCycleQuestions: () => ({
    questions: state.questions,
    loading: false,
    error: null,
    reload: state.reload,
  }),
  useFramework: () => ({ competencies: [] }),
  useNothingCounts: (): ReadonlyMap<string, readonly string[]> => new Map(),
  useSections: () => ({
    loading: false,
    sections: [
      {
        id: "s-core",
        name: "Core competencies",
        order: 0,
        component: "CORE_COMPETENCY",
        askedOf: ["SELF", "MANAGER"],
        managersOnly: false,
      },
    ],
  }),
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
    sectionId: "s-core",
    prompt: over.id,
    kind: "TEXT",
    askedOf: ["SELF", "MANAGER"],
    required: true,
    options: [],
    allowCustom: false,
    order: 0,
    source: "HR",
    departmentIds: [],
    ...over,
  }) as ApiQuestion;

const { QuestionsWizard } =
  await import("@/app/(app)/performance/periods/[id]/questions/questions-wizard");

type User = ReturnType<typeof userEvent.setup>;
const toCorePage = (user: User) =>
  user.click(screen.getByRole("button", { name: "Continue" }));
const openForm = (user: User) =>
  user.click(screen.getByRole("button", { name: "Add a question" }));
const write = (user: User, text: string) =>
  user.type(screen.getByLabelText("Question"), text);
const chooseAnswer = (user: User, value: string) =>
  user.selectOptions(screen.getByLabelText("Answer type"), value);
const countsSelect = () =>
  screen.queryByRole("combobox", { name: /Counts towards the score/ });
const countsSwitch = () =>
  screen.queryByRole("switch", { name: /Counts towards the score/ });
const ratedBy = () => screen.queryByRole("combobox", { name: "Rated by" });
const bodyOf = () =>
  state.addQuestion.mock.calls[0]![1] as Record<string, unknown>;

beforeEach(() => {
  state.sides = true;
  state.questions = [];
  state.addQuestion = vi.fn().mockResolvedValue({});
  state.updateQuestion = vi.fn().mockResolvedValue({});
  state.reorderQuestions = vi.fn().mockResolvedValue({});
  state.reload = vi.fn();
  state.push = vi.fn();
  state.replace = vi.fn();
});

describe("whose answer counts, for a question asked of both", () => {
  it("is three choices where the server speaks of them, in place of the switch, before any question exists", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    await openForm(user);
    await chooseAnswer(user, "RATING");
    const select = countsSelect();
    expect(select).toBeInTheDocument();
    expect(countsSwitch()).toBeNull();
    expect(select).toHaveValue("BOTH");
    expect(
      Array.from((select as HTMLSelectElement).options).map((o) => o.text),
    ).toEqual(["Both", "Manager only", "Not at all"]);
  });

  it("sends the manager only beside the flag, and says in the API's words what it means", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    await openForm(user);
    await write(user, "How was the quality of the work?");
    await chooseAnswer(user, "RATING");
    await user.selectOptions(countsSelect()!, "MANAGER");
    expect(
      screen.getByText(
        "Only the manager's answer counts. The employee is asked it too, and their answer is read and not scored.",
      ),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Add question" }));
    expect(bodyOf()).toMatchObject({
      kind: "RATING",
      countsTowardsScore: true,
      countsFor: "MANAGER",
    });
  });

  it("sends nothing new for both, and no flag at all for not at all", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    await openForm(user);
    await write(user, "How was the quality of the work?");
    await chooseAnswer(user, "RATING");
    await user.click(screen.getByRole("button", { name: "Add question" }));
    expect(bodyOf()).toMatchObject({ countsTowardsScore: true });
    expect(bodyOf()).not.toHaveProperty("countsFor");

    state.addQuestion.mockClear();
    await openForm(user);
    await write(user, "Was the deadline met?");
    await chooseAnswer(user, "BOOLEAN");
    await user.selectOptions(countsSelect()!, "NONE");
    await user.click(screen.getByRole("button", { name: "Add question" }));
    expect(bodyOf()).not.toHaveProperty("countsTowardsScore");
    expect(bodyOf()).not.toHaveProperty("countsFor");
  });

  it("is the switch it always was for a question asked of one side only", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    await openForm(user);
    await chooseAnswer(user, "RATING");
    await user.selectOptions(screen.getByLabelText("Who answers"), "EMPLOYEE");
    expect(countsSelect()).toBeNull();
    expect(countsSwitch()).toBeInTheDocument();
  });

  it("is the switch, with no new field in the way, where the server does not speak of the choices", async () => {
    state.sides = false;
    state.questions = [q({ id: "old", countsTowardsScore: true })];
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    await openForm(user);
    await chooseAnswer(user, "RATING");
    expect(countsSelect()).toBeNull();
    expect(countsSwitch()).toBeInTheDocument();
    expect(ratedBy()).toBeNull();
  });
});

describe("who rates a written answer", () => {
  it("has no locked switch beside it: its reason would say the words have no score, which is not the point", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    await openForm(user);
    expect(ratedBy()).toBeInTheDocument();
    expect(countsSwitch()).toBeNull();
    expect(countsSelect()).toBeNull();
    expect(
      screen.queryByText(/cannot count towards the score, because/),
    ).toBeNull();
  });

  it("keeps the locked switch and its reason for a written answer nobody can rate (asked of the employee alone)", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    await openForm(user);
    await user.selectOptions(screen.getByLabelText("Who answers"), "EMPLOYEE");
    expect(ratedBy()).toBeNull();
    expect(countsSwitch()).toBeDisabled();
    expect(
      screen.getByText(/cannot count towards the score, because/),
    ).toBeInTheDocument();
  });

  it("is offered for a written answer filed under a section, nobody to start with", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    await openForm(user);
    const select = ratedBy();
    expect(select).toBeInTheDocument();
    expect(select).toHaveValue("NONE");
    expect(
      Array.from((select as HTMLSelectElement).options).map((o) => o.text),
    ).toEqual(["Nobody", "The manager", "Both"]);
  });

  it("says in the API's words what a rating beside the words means, once somebody rates it", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    await openForm(user);
    const words =
      "The words are never scored: the rating is. An answer with no rating is left out, never counted as nought.";
    expect(screen.queryByText(words)).toBeNull();
    await user.selectOptions(ratedBy()!, "BOTH");
    expect(screen.getByText(words)).toBeInTheDocument();
  });

  it("sends who rates it, and no flag: the words are never scored", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    await openForm(user);
    await write(user, "Describe what you delivered");
    await user.selectOptions(ratedBy()!, "MANAGER");
    await user.click(screen.getByRole("button", { name: "Add question" }));
    expect(bodyOf()).toMatchObject({ kind: "TEXT", ratedBy: "MANAGER" });
    expect(bodyOf()).not.toHaveProperty("countsTowardsScore");
    expect(bodyOf()).not.toHaveProperty("countsFor");
  });

  it("sends nothing about rating when nobody rates it", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    await openForm(user);
    await write(user, "Describe what you delivered");
    await user.click(screen.getByRole("button", { name: "Add question" }));
    expect(bodyOf()).not.toHaveProperty("ratedBy");
  });

  it("is not drawn for any other answer type, for a general question, or for one asked of the employee alone", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    await openForm(user);
    expect(ratedBy()).toBeInTheDocument();
    await chooseAnswer(user, "RATING");
    expect(ratedBy()).toBeNull();
    await chooseAnswer(user, "TEXT");
    expect(ratedBy()).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Who answers"), "EMPLOYEE");
    expect(ratedBy()).toBeNull();
    await user.selectOptions(screen.getByLabelText("Who answers"), "BOTH");
    await user.selectOptions(screen.getByLabelText("Section"), "general");
    expect(ratedBy()).toBeNull();
  });

  it("offers nobody or the manager when only the manager answers, and falls back from a choice that is no longer open", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    await openForm(user);
    await write(user, "Describe what you delivered");
    await user.selectOptions(ratedBy()!, "BOTH");
    await user.selectOptions(screen.getByLabelText("Who answers"), "MANAGER");
    const select = ratedBy() as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.text)).toEqual([
      "Nobody",
      "The manager",
    ]);
    expect(select).toHaveValue("MANAGER");
    await user.click(screen.getByRole("button", { name: "Add question" }));
    expect(bodyOf()).toMatchObject({
      askedOf: ["MANAGER"],
      ratedBy: "MANAGER",
    });
  });
});

describe("a question already written", () => {
  it("says who rates it and whose answer counts in its row", async () => {
    state.questions = [
      q({
        id: "a",
        prompt: "Quality",
        countsTowardsScore: true,
        countsFor: "MANAGER",
        kind: "RATING",
      }),
      q({ id: "b", prompt: "Delivery", ratedBy: "MANAGER", countsFor: "NONE" }),
      q({ id: "c", prompt: "Teamwork", ratedBy: "BOTH", countsFor: "NONE" }),
      q({
        id: "d",
        prompt: "Pace",
        kind: "RATING",
        countsTowardsScore: true,
        countsFor: "BOTH",
      }),
    ];
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    expect(
      screen.getByText(/Counts towards the score · Manager's answer only/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Rated by the manager/)).toBeInTheDocument();
    expect(screen.getByText(/Rated by both/)).toBeInTheDocument();
    /* counting for both says only that it counts, as it always did */
    expect(screen.getAllByText(/Counts towards the score/)).toHaveLength(2);
  });

  it("reads its choices from the server, and sends only what moved", async () => {
    state.questions = [
      q({
        id: "rated",
        prompt: "Describe the quarter",
        ratedBy: "NONE",
        countsFor: "NONE",
        countsTowardsScore: false,
      }),
    ];
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    await user.click(screen.getByRole("button", { name: "Edit" }));
    expect(ratedBy()).toHaveValue("NONE");
    await user.selectOptions(ratedBy()!, "BOTH");
    await user.click(screen.getByRole("button", { name: "Save question" }));
    expect(state.updateQuestion).toHaveBeenCalledTimes(1);
    const body = state.updateQuestion.mock.calls[0]![1] as Record<
      string,
      unknown
    >;
    expect(body).toMatchObject({ ratedBy: "BOTH" });
    expect(body).not.toHaveProperty("countsFor");
    expect(body).not.toHaveProperty("countsTowardsScore");
  });

  it("sends the choice among the three when it moved, and not when it did not", async () => {
    state.questions = [
      q({
        id: "counts",
        prompt: "How good was the work?",
        kind: "RATING",
        countsTowardsScore: true,
        countsFor: "BOTH",
        ratedBy: "NONE",
      }),
    ];
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    await user.click(screen.getByRole("button", { name: "Edit" }));
    expect(countsSelect()).toHaveValue("BOTH");
    await user.click(screen.getByRole("button", { name: "Save question" }));
    const unchanged = state.updateQuestion.mock.calls[0]![1] as Record<
      string,
      unknown
    >;
    expect(unchanged).not.toHaveProperty("countsFor");
    expect(unchanged).not.toHaveProperty("ratedBy");

    state.updateQuestion.mockClear();
    await user.click(screen.getByRole("button", { name: "Edit" }));
    await user.selectOptions(countsSelect()!, "MANAGER");
    await user.click(screen.getByRole("button", { name: "Save question" }));
    expect(state.updateQuestion.mock.calls[0]![1]).toMatchObject({
      countsFor: "MANAGER",
    });
  });
});

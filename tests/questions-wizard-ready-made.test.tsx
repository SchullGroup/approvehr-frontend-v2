import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiQuestion } from "@/lib/api/performance";
import { READY_MADE_QUESTIONS } from "@/lib/performance/ready-made-questions";

/**
 * Add questions: the ready-made written questions, Challenges and Recommendations.
 *
 * A press only fills the Question box and sets a written answer: nothing is saved until the person adds
 * the question, who answers is left as the page had it, and what is saved is an ordinary written
 * question that never counts towards the score.
 */

const state = vi.hoisted(() => ({
  nothingCounts: new Map<string, string[]>(),
  /** Whether each render asked for the server's preview: the hook's own `enabled`. */
  asked: [] as boolean[],
  canManage: true,
  stage: "DRAFT" as string,
  loading: false,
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
  ): ReadonlyMap<string, readonly string[]> => {
    state.asked.push(enabled);
    return enabled ? state.nothingCounts : new Map();
  },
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
const counts = () =>
  screen.queryByRole("switch", { name: /Counts towards the score/ });



const [CHALLENGES, RECOMMENDATIONS] = READY_MADE_QUESTIONS;
const ready = (name: string) => screen.getByRole("button", { name });
const readyRow = () =>
  screen.queryByRole("group", { name: "Start from a ready-made question" });
const answerSelect = () => screen.getByLabelText("Answer type");
const whoSelect = () => screen.getByLabelText("Who answers");

beforeEach(() => {
  state.nothingCounts = new Map();
  state.asked = [];
  state.canManage = true;
  state.stage = "DRAFT";
  state.loading = false;
  state.questions = [];
  state.addQuestion = vi.fn().mockResolvedValue({});
  state.updateQuestion = vi.fn().mockResolvedValue({});
  state.reorderQuestions = vi.fn().mockResolvedValue({});
  state.reload = vi.fn();
  state.push = vi.fn();
  state.replace = vi.fn();
});

describe("the row of ready-made questions", () => {
  it("offers Challenges and Recommendations on a new question, in a labelled group", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    expect(readyRow()).toBeNull();
    await openForm(user);
    const row = readyRow();
    expect(row).toBeInTheDocument();
    expect(
      within(row as HTMLElement)
        .getAllByRole("button")
        .map((one) => one.textContent),
    ).toEqual(["Challenges", "Recommendations"]);
  });

  it("is drawn on every section's page, not only the first", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    await openForm(user);
    expect(readyRow()).toBeInTheDocument();
  });

  it("is not drawn when an existing question is changed", async () => {
    state.questions = [q({ id: "x", prompt: "What went well?" })];
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    const row = screen
      .getByText("What went well?")
      .closest("li") as HTMLElement;
    await user.click(within(row).getByRole("button", { name: "Edit" }));
    expect(screen.getByLabelText("Question")).toHaveValue("What went well?");
    expect(readyRow()).toBeNull();
  });
});

describe("pressing one", () => {
  it("fills the Question box with its wording and sets a written answer", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await openForm(user);
    await chooseAnswer(user, "RATING");
    await user.click(ready("Challenges"));
    expect(screen.getByLabelText("Question")).toHaveValue(CHALLENGES!.prompt);
    expect(answerSelect()).toHaveValue("TEXT");
  });

  it("saves nothing, and puts the cursor in the Question box to read or change it", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await openForm(user);
    await user.click(ready("Recommendations"));
    expect(state.addQuestion).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Question")).toHaveFocus();
  });

  it("marks the chosen one, and the other replaces it", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await openForm(user);
    await user.click(ready("Challenges"));
    expect(ready("Challenges")).toHaveAttribute("aria-pressed", "true");
    expect(ready("Recommendations")).toHaveAttribute("aria-pressed", "false");
    await user.click(ready("Recommendations"));
    expect(screen.getByLabelText("Question")).toHaveValue(
      RECOMMENDATIONS!.prompt,
    );
    expect(ready("Recommendations")).toHaveAttribute("aria-pressed", "true");
    expect(ready("Challenges")).toHaveAttribute("aria-pressed", "false");
  });

  it("leaves who answers exactly as it was", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await openForm(user);
    await user.selectOptions(whoSelect(), "MANAGER");
    await user.click(ready("Challenges"));
    expect(whoSelect()).toHaveValue("MANAGER");
  });

  it("never offers a score for it, because a written answer has none", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    await openForm(user);
    await chooseAnswer(user, "RATING");
    expect(
      screen.getByRole("switch", { name: /Counts towards the score/ }),
    ).toBeEnabled();
    await user.click(ready("Challenges"));
    expect(
      screen.getByRole("switch", { name: /Counts towards the score/ }),
    ).toBeDisabled();
  });

  it("clears a refusal about the wording that was there before", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await openForm(user);
    await write(user, "Hi");
    await user.click(screen.getByRole("button", { name: "Add question" }));
    expect(screen.getByText("Write the question out.")).toBeInTheDocument();
    await user.clear(screen.getByLabelText("Question"));
    await user.click(ready("Challenges"));
    expect(screen.queryByText("Write the question out.")).toBeNull();
  });
});

describe("adding it", () => {
  it("sends an ordinary written question and nothing about a score", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await openForm(user);
    await user.click(ready("Challenges"));
    await user.click(screen.getByRole("button", { name: "Add question" }));
    expect(state.addQuestion).toHaveBeenCalledWith("c1", {
      prompt: CHALLENGES!.prompt,
      kind: "TEXT",
      askedOf: ["SELF", "MANAGER"],
      required: true,
    });
  });

  it("files it under the section of the page it was added on", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    await openForm(user);
    await user.click(ready("Recommendations"));
    await user.click(screen.getByRole("button", { name: "Add question" }));
    expect(state.addQuestion).toHaveBeenCalledWith(
      "c1",
      expect.objectContaining({
        prompt: RECOMMENDATIONS!.prompt,
        kind: "TEXT",
        sectionId: "s-core",
      }),
    );
    const body = state.addQuestion.mock.calls[0]![1] as Record<string, unknown>;
    expect(body["countsTowardsScore"]).not.toBe(true);
    expect(body).not.toHaveProperty("scoredOptions");
  });

  it("sends the wording as it stands when somebody has changed it", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await openForm(user);
    await user.click(ready("Challenges"));
    await user.type(screen.getByLabelText("Question"), " Name one.");
    await user.click(screen.getByRole("button", { name: "Add question" }));
    expect(state.addQuestion).toHaveBeenCalledWith(
      "c1",
      expect.objectContaining({
        prompt: `${CHALLENGES!.prompt} Name one.`,
        kind: "TEXT",
      }),
    );
  });
});

describe("when the row goes", () => {
  it("is gone once somebody writes a question of their own, so no press can replace it", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await openForm(user);
    await write(user, "How did the handover go?");
    expect(readyRow()).toBeNull();
    expect(screen.getByLabelText("Question")).toHaveValue(
      "How did the handover go?",
    );
  });

  it("is gone once the wording of a ready-made one is changed, and back when the box is emptied", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await openForm(user);
    await user.click(ready("Challenges"));
    await user.type(screen.getByLabelText("Question"), " Name one.");
    expect(readyRow()).toBeNull();
    await user.clear(screen.getByLabelText("Question"));
    expect(readyRow()).toBeInTheDocument();
  });
});

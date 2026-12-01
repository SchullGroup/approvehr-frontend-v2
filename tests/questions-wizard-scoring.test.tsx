import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiQuestion } from "@/lib/api/performance";

/**
 * Add questions: "Counts towards the score" and the scores of a pick question's choices.
 *
 * What is asserted is what a person sees and what is sent: when the box exists, when it is shut and
 * why (in the API's words), what a counting pick question sends (its choices with scores, never
 * `options`), and that a question which does not count sends exactly what it always did.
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

const WRITTEN =
  "A question answered in words or with a file cannot count towards the score, because those answers have no score.";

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

describe("where the box is offered", () => {
  it("is not drawn for a general question: it sits in no section, so it is never scored", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await openForm(user);
    await chooseAnswer(user, "RATING");
    expect(counts()).toBeNull();
  });

  it("is a switch that starts on for a rating filed under a section", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    await openForm(user);
    await chooseAnswer(user, "RATING");
    expect(counts()).toBeEnabled();
    expect(counts()).toBeChecked();
  });

  it("is shut for a written answer, with the API's reason beside it", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    await openForm(user);
    expect(counts()).toBeDisabled();
    expect(screen.getByText(WRITTEN)).toBeInTheDocument();
  });

  it("opens again when the answer type changes to one that can count", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    await openForm(user);
    await chooseAnswer(user, "BOOLEAN");
    expect(counts()).toBeEnabled();
    expect(screen.queryByText(WRITTEN)).toBeNull();
  });

  it("is not drawn once the question is moved to no section", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    await openForm(user);
    await chooseAnswer(user, "RATING");
    expect(counts()).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Section"), "general");
    expect(counts()).toBeNull();
  });
});

describe("a rating or a yes or no that counts", () => {
  it("sends the flag, and nothing else about scoring", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    await openForm(user);
    await write(user, "How was the quality of the work?");
    await chooseAnswer(user, "RATING");
    await user.click(screen.getByRole("button", { name: "Add question" }));
    expect(state.addQuestion).toHaveBeenCalledWith(
      "c1",
      expect.objectContaining({
        kind: "RATING",
        sectionId: "s-core",
        countsTowardsScore: true,
      }),
    );
    const body = state.addQuestion.mock.calls[0]![1] as Record<string, unknown>;
    expect(body).not.toHaveProperty("scoredOptions");
    expect(body).not.toHaveProperty("options");
  });

  it("sends no flag at all when the switch is turned off", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    await openForm(user);
    await write(user, "How was the quality of the work?");
    await chooseAnswer(user, "RATING");
    await user.click(counts()!);
    expect(counts()).not.toBeChecked();
    await user.click(screen.getByRole("button", { name: "Add question" }));
    const body = state.addQuestion.mock.calls[0]![1] as Record<string, unknown>;
    expect(body).not.toHaveProperty("countsTowardsScore");
  });

  it("forgets the default when the answer becomes words, and sends nothing for it", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    await openForm(user);
    await write(user, "How was the quality of the work?");
    await chooseAnswer(user, "RATING");
    await chooseAnswer(user, "TEXT");
    expect(counts()).not.toBeChecked();
    await user.click(screen.getByRole("button", { name: "Add question" }));
    const body = state.addQuestion.mock.calls[0]![1] as Record<string, unknown>;
    expect(body).not.toHaveProperty("countsTowardsScore");
  });
});

describe("a pick question", () => {
  const fill = async (user: User, labels: string[], scores?: string[]) => {
    for (const [i, label] of labels.entries()) {
      const box = screen.getByLabelText(`Choice ${String(i + 1)}`);
      await user.clear(box);
      await user.type(box, label);
      if (scores) {
        const score = screen.getByLabelText(
          `Score for choice ${String(i + 1)}, as a percentage`,
        );
        await user.clear(score);
        if (scores[i]) await user.type(score, scores[i]!);
      }
    }
  };

  it("is offered as an answer type, with its choices to write", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await openForm(user);
    await chooseAnswer(user, "CHOICE");
    expect(screen.getByLabelText("Choice 1")).toBeInTheDocument();
    expect(screen.getByLabelText("Choice 2")).toBeInTheDocument();
    /* No score fields while it does not count. */
    expect(screen.queryByLabelText(/Score for choice/)).toBeNull();
  });

  it("sends its choices as options when it does not count, as a pick question always did", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await openForm(user);
    await write(user, "How did the handover go?");
    await chooseAnswer(user, "CHOICE");
    await fill(user, ["Smoothly", "With problems"]);
    await user.click(screen.getByRole("button", { name: "Add question" }));
    expect(state.addQuestion).toHaveBeenCalledWith("c1", {
      prompt: "How did the handover go?",
      kind: "CHOICE",
      askedOf: ["SELF", "MANAGER"],
      required: true,
      options: ["Smoothly", "With problems"],
    });
  });

  it("shows a score beside each choice once it counts, and says people never see them", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    await openForm(user);
    await chooseAnswer(user, "CHOICE");
    expect(
      screen.getByLabelText("Score for choice 1, as a percentage"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/People answering see the choices and never the scores/),
    ).toBeInTheDocument();
  });

  it("sends scoredOptions in basis points and no options when it counts", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    await openForm(user);
    await write(user, "How often did they ask for help?");
    await chooseAnswer(user, "CHOICE");
    await fill(user, ["Rarely", "Often"], ["100", "33.33"]);
    await user.click(screen.getByRole("button", { name: "Add question" }));
    const body = state.addQuestion.mock.calls[0]![1] as Record<string, unknown>;
    expect(body["countsTowardsScore"]).toBe(true);
    expect(body["scoredOptions"]).toEqual([
      { label: "Rarely", scoreBp: 10000 },
      { label: "Often", scoreBp: 3333 },
    ]);
    expect(body).not.toHaveProperty("options");
  });

  it("refuses a score that is not one, on its row, and does not ask the server", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    await openForm(user);
    await write(user, "How often did they ask for help?");
    await chooseAnswer(user, "CHOICE");
    await fill(user, ["Rarely", "Often"], ["150", ""]);
    await user.click(screen.getByRole("button", { name: "Add question" }));
    expect(state.addQuestion).not.toHaveBeenCalled();
    expect(
      screen.getAllByText(
        "Give it a score from 0% to 100%, with up to two decimals.",
      ),
    ).toHaveLength(2);
  });

  it("refuses a repeated name when the choices have scores, with the API's sentence", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    await openForm(user);
    await write(user, "How often did they ask for help?");
    await chooseAnswer(user, "CHOICE");
    await fill(user, ["Often", "often"], ["50", "60"]);
    await user.click(screen.getByRole("button", { name: "Add question" }));
    expect(state.addQuestion).not.toHaveBeenCalled();
    expect(
      screen.getByText(
        "Two choices have the same name. Give each choice its own name.",
      ),
    ).toBeInTheDocument();
  });

  it("refuses fewer than two named choices with the API's own sentence for a counting pick", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    await openForm(user);
    await write(user, "How often did they ask for help?");
    await chooseAnswer(user, "CHOICE");
    await user.click(screen.getByRole("button", { name: "Add question" }));
    expect(state.addQuestion).not.toHaveBeenCalled();
    expect(
      screen.getByText(
        "A pick-one question that counts needs at least two choices, each with a score.",
      ),
    ).toBeInTheDocument();
  });

  it("lets the person add a choice up to ten, and take one away beyond two", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await openForm(user);
    await chooseAnswer(user, "CHOICE");
    expect(screen.queryByRole("button", { name: /Remove choice/ })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Add a choice" }));
    expect(
      screen.getByRole("button", { name: "Remove choice 3" }),
    ).toBeInTheDocument();
    for (let i = 0; i < 7; i += 1)
      await user.click(screen.getByRole("button", { name: "Add a choice" }));
    expect(screen.getByRole("button", { name: "Add a choice" })).toBeDisabled();
    expect(
      screen.getByText("Ten is the most a question can have."),
    ).toBeInTheDocument();
  });
});

describe("changing a question that is already there", () => {
  const scoredQuestion = () =>
    q({
      id: "How often did they ask for help?",
      sectionId: "s-core",
      kind: "CHOICE",
      askedOf: ["SELF", "MANAGER"],
      options: ["Rarely", "Often"],
      countsTowardsScore: true,
      scoredOptions: [
        { id: "o1", label: "Rarely", scoreBp: 10000, order: 0 },
        { id: "o2", label: "Often", scoreBp: 3333, order: 1 },
      ],
    });

  const edit = async (user: User, name: string) => {
    await toCorePage(user);
    const row = screen.getByText(name).closest("li") as HTMLElement;
    await user.click(within(row).getByRole("button", { name: "Edit" }));
  };

  it("says in the list that it counts", async () => {
    const user = userEvent.setup();
    state.questions = [scoredQuestion()];
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    expect(screen.getByText(/Counts towards the score/)).toBeInTheDocument();
  });

  it("opens with the box ticked and each choice's score as it is saved", async () => {
    const user = userEvent.setup();
    state.questions = [scoredQuestion()];
    render(<QuestionsWizard cycleId="c1" />);
    await edit(user, "How often did they ask for help?");
    expect(counts()).toBeChecked();
    expect(
      (
        screen.getByLabelText(
          "Score for choice 1, as a percentage",
        ) as HTMLInputElement
      ).value,
    ).toBe("100");
    expect(
      (
        screen.getByLabelText(
          "Score for choice 2, as a percentage",
        ) as HTMLInputElement
      ).value,
    ).toBe("33.33");
  });

  it("sends nothing about scoring when it was not touched", async () => {
    const user = userEvent.setup();
    state.questions = [scoredQuestion()];
    render(<QuestionsWizard cycleId="c1" />);
    await edit(user, "How often did they ask for help?");
    await user.click(screen.getByRole("button", { name: "Save question" }));
    const body = state.updateQuestion.mock.calls[0]![1] as Record<
      string,
      unknown
    >;
    expect(body).not.toHaveProperty("countsTowardsScore");
    expect(body).not.toHaveProperty("scoredOptions");
    expect(body).not.toHaveProperty("options");
  });

  it("sends the choices with their ids kept when a score moved", async () => {
    const user = userEvent.setup();
    state.questions = [scoredQuestion()];
    render(<QuestionsWizard cycleId="c1" />);
    await edit(user, "How often did they ask for help?");
    const score = screen.getByLabelText("Score for choice 2, as a percentage");
    await user.clear(score);
    await user.type(score, "50");
    await user.click(screen.getByRole("button", { name: "Save question" }));
    const body = state.updateQuestion.mock.calls[0]![1] as Record<
      string,
      unknown
    >;
    expect(body["scoredOptions"]).toEqual([
      { id: "o1", label: "Rarely", scoreBp: 10000 },
      { id: "o2", label: "Often", scoreBp: 5000 },
    ]);
    expect(body).not.toHaveProperty("countsTowardsScore");
  });

  it("sends the flag when a rating is made to count", async () => {
    const user = userEvent.setup();
    state.questions = [
      q({
        id: "How good was the work?",
        sectionId: "s-core",
        kind: "RATING",
        askedOf: ["SELF", "MANAGER"],
      }),
    ];
    render(<QuestionsWizard cycleId="c1" />);
    await edit(user, "How good was the work?");
    await user.click(counts()!);
    await user.click(screen.getByRole("button", { name: "Save question" }));
    const body = state.updateQuestion.mock.calls[0]![1] as Record<
      string,
      unknown
    >;
    expect(body["countsTowardsScore"]).toBe(true);
  });

  it("turns the flag off when the question is moved out of every section", async () => {
    const user = userEvent.setup();
    state.questions = [
      q({
        id: "How good was the work?",
        sectionId: "s-core",
        kind: "RATING",
        askedOf: ["SELF", "MANAGER"],
        countsTowardsScore: true,
      }),
    ];
    render(<QuestionsWizard cycleId="c1" />);
    await edit(user, "How good was the work?");
    await user.selectOptions(screen.getByLabelText("Section"), "general");
    await user.click(screen.getByRole("button", { name: "Save question" }));
    const body = state.updateQuestion.mock.calls[0]![1] as Record<
      string,
      unknown
    >;
    expect(body["countsTowardsScore"]).toBe(false);
    expect(body["sectionId"]).toBeNull();
  });
});

describe("a section with a weight and nothing counting towards it", () => {
  const SERVER =
    "Core competencies has a weight under Manager appraisal and nothing counts towards it, so it is left out of the score and the other sections share its weight.";
  const WAY_OUT =
    "Switch on Counts towards the score for one of its questions to bring it back.";

  const written = () =>
    q({
      id: "How did the work go?",
      sectionId: "s-core",
      kind: "TEXT",
      askedOf: ["SELF", "MANAGER"],
    });

  it("is said on the section's own page, in the server's words, with the way out", async () => {
    const user = userEvent.setup();
    state.questions = [written()];
    state.nothingCounts = new Map([["s-core", [SERVER]]]);
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    expect(screen.getByText(new RegExp(SERVER))).toBeInTheDocument();
    expect(screen.getByText(new RegExp(WAY_OUT))).toBeInTheDocument();
  });

  it("is said once for each appraisal that lists the section, each on its own line, then the way out", async () => {
    const user = userEvent.setup();
    const self = SERVER.replace("Manager appraisal", "Self appraisal");
    state.questions = [written()];
    state.nothingCounts = new Map([["s-core", [SERVER, self]]]);
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    const spans = [
      screen.getByText(SERVER),
      screen.getByText(self),
      screen.getByText(WAY_OUT),
    ];
    expect(spans.map((one) => one.tagName)).toEqual(["SPAN", "SPAN", "SPAN"]);
    expect(new Set(spans.map((one) => one.parentElement)).size).toBe(1);
  });

  it("says nothing for a section with no question yet: somebody about to write one", async () => {
    const user = userEvent.setup();
    state.nothingCounts = new Map([["s-core", [SERVER]]]);
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    expect(screen.queryByText(new RegExp(WAY_OUT))).toBeNull();
  });

  it("says nothing on the general page, which is never scored", async () => {
    state.nothingCounts = new Map([["s-core", [SERVER]]]);
    render(<QuestionsWizard cycleId="c1" />);
    expect(screen.queryByText(new RegExp(WAY_OUT))).toBeNull();
  });

  it("says nothing where the server has nothing to say", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    expect(screen.queryByText(new RegExp(WAY_OUT))).toBeNull();
  });

  it("says nothing to somebody who may not read the preview", async () => {
    const user = userEvent.setup();
    state.canManage = false;
    /* A question on the page, so the permission is the only thing that withholds the sentence: a page
       with none says nothing to anybody. */
    state.questions = [written()];
    state.nothingCounts = new Map([["s-core", [SERVER]]]);
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    expect(screen.getByText("How did the work go?")).toBeInTheDocument();
    expect(screen.queryByText(new RegExp(SERVER))).toBeNull();
    expect(screen.queryByText(new RegExp(WAY_OUT))).toBeNull();
  });
});

describe("a question's row on a narrow screen", () => {
  it("puts its controls under the words below sm, so four buttons do not squeeze the question into a third of the row", async () => {
    /* Measured at 375px with a touch pointer: the four controls are 44px each and took about 200px of
       the row's 311px, and the question was left a column some 90px wide. jsdom cannot lay a page out,
       so what is held is the structure that fixes it: a column below `sm`, a row from `sm` up. */
    const user = userEvent.setup();
    state.questions = [
      q({
        id: "How well did they work with others?",
        sectionId: "s-core",
        kind: "RATING",
        askedOf: ["SELF", "MANAGER"],
      }),
    ];
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    const row = screen
      .getByText("How well did they work with others?")
      .closest("li") as HTMLElement;
    expect(Array.from(row.classList)).toEqual(
      expect.arrayContaining(["flex-col", "sm:flex-row", "sm:justify-between"]),
    );
    expect(Array.from(row.classList)).not.toContain("justify-between");
    const controls = within(row).getByRole("button", { name: "Edit" })
      .parentElement as HTMLElement;
    expect(Array.from(controls.classList)).toEqual(
      expect.arrayContaining(["self-end", "sm:self-auto", "shrink-0"]),
    );
  });
});

describe("when the server's preview is asked for", () => {
  /* The preview route is for people who manage settings, and what it says can only be acted on while a
     question can still be switched on. Anywhere else it is a request whose answer nobody may read or use. */
  const everyAsk = () => {
    expect(state.asked.length).toBeGreaterThan(0);
    return state.asked;
  };

  it("is asked for by somebody who may manage settings, on a draft whose questions are in", () => {
    render(<QuestionsWizard cycleId="c1" />);
    expect(everyAsk().every((enabled) => enabled)).toBe(true);
  });

  it("is not asked for by somebody who may not manage settings: the server would refuse them", () => {
    state.canManage = false;
    render(<QuestionsWizard cycleId="c1" />);
    expect(everyAsk().some((enabled) => enabled)).toBe(false);
  });

  it("is not asked for once the period has started: nothing can be switched on any more", () => {
    state.stage = "SELF";
    render(<QuestionsWizard cycleId="c1" />);
    expect(everyAsk().some((enabled) => enabled)).toBe(false);
  });

  it("is not asked for while the questions are still on their way: it would be read for an empty list", () => {
    state.loading = true;
    render(<QuestionsWizard cycleId="c1" />);
    expect(everyAsk().some((enabled) => enabled)).toBe(false);
  });
});

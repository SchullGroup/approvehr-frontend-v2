import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiQuestion } from "@/lib/api/performance";

/**
 * Add questions: a second wording of a question, shown only to the manager.
 *
 * What is asserted is what a person sees and what is sent: when the switch is drawn (the manager and
 * another side answer), what the two boxes are called, that changing who answers so the question no
 * longer has two sides hides the second box and takes a saved wording off, that a save sends the
 * wording only when one is typed, that a server which did not keep it is said to have not, and that a
 * server which sends none of the new field draws none of the new controls.
 */

const state = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  questions: [] as unknown[],
  addQuestion: vi.fn(),
  updateQuestion: vi.fn(),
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
  useAppraisals: () => ({ cycles: [{ id: "c1", name: "H2", stage: "DRAFT" }] }),
  useCycleQuestions: () => ({
    questions: state.questions,
    loading: false,
    error: null,
    reload: state.reload,
  }),
  useFramework: () => ({ competencies: [] }),
  useNothingCounts: () => new Map(),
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
    reorderQuestions: vi.fn(),
  }),
}));

const q = (over: Partial<ApiQuestion> & { id: string }): ApiQuestion =>
  ({
    reviewCycleId: "c1",
    competencyId: null,
    sectionId: null,
    prompt: over.id,
    kind: "TEXT",
    askedOf: ["SELF", "MANAGER"],
    required: true,
    options: [],
    allowCustom: false,
    order: 0,
    source: "HR",
    departmentIds: [],
    managerPrompt: null,
    ...over,
  }) as ApiQuestion;

/** One deploy behind: the question comes back without the key at all. */
const oldQuestion = (
  over: Partial<ApiQuestion> & { id: string },
): ApiQuestion =>
  Object.fromEntries(
    Object.entries(q(over)).filter(([key]) => key !== "managerPrompt"),
  ) as unknown as ApiQuestion;

const { QuestionsWizard } =
  await import("@/app/(app)/performance/periods/[id]/questions/questions-wizard");

type User = ReturnType<typeof userEvent.setup>;

const EMPLOYEE = "How well did you deliver this period?";
const MANAGER = "How well did they deliver this period?";
const NOT_SAVED =
  "The question was saved, but this server has not been updated to keep a second wording for the manager, so that part was not saved.";

const openForm = (user: User) =>
  user.click(screen.getByRole("button", { name: "Add a question" }));
const switchBox = () =>
  screen.queryByRole("switch", {
    name: "Use different wording for the manager",
  });
const firstBox = () =>
  screen.getByLabelText(/^(Question|Wording for the employee)$/);
const managerBox = () => screen.queryByLabelText("Wording for the manager");
const chooseWho = (user: User, name: string) =>
  user.selectOptions(screen.getByLabelText("Who answers"), name);
const save = (user: User, name = "Add question") =>
  user.click(screen.getByRole("button", { name }));
const addedBody = () =>
  state.addQuestion.mock.calls[0]![1] as Record<string, unknown>;
const patchedBody = () =>
  state.updateQuestion.mock.calls[0]![1] as Record<string, unknown>;

beforeEach(() => {
  state.questions = [];
  state.addQuestion = vi.fn().mockResolvedValue({ managerPrompt: null });
  state.updateQuestion = vi.fn().mockResolvedValue({ managerPrompt: null });
  state.reload = vi.fn();
  state.push = vi.fn();
  state.replace = vi.fn();
});

describe("when the switch is drawn", () => {
  it("is offered for a question the employee and the manager both answer, and starts off with one box", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await openForm(user);
    expect(switchBox()).toBeInTheDocument();
    expect(switchBox()).not.toBeChecked();
    expect(managerBox()).toBeNull();
    expect(screen.getByLabelText("Question")).toBeInTheDocument();
  });

  it.each([["The employee"], ["The manager"]])(
    "is not offered when only %s answers, which has one wording",
    async (who) => {
      const user = userEvent.setup();
      render(<QuestionsWizard cycleId="c1" />);
      await openForm(user);
      await chooseWho(user, who);
      expect(switchBox()).toBeNull();
    },
  );

  it("comes back when both answer again", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await openForm(user);
    await chooseWho(user, "The manager");
    expect(switchBox()).toBeNull();
    await chooseWho(user, "Both");
    expect(switchBox()).toBeInTheDocument();
  });
});

describe("the two boxes", () => {
  it("adds a second box when it is switched on, and calls the first the employee's", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await openForm(user);
    await user.click(switchBox()!);
    expect(switchBox()).toBeChecked();
    expect(managerBox()).toBeInTheDocument();
    expect(
      screen.getByLabelText("Wording for the employee"),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Question")).toBeNull();
  });

  it("goes back to one box called Question when it is switched off", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await openForm(user);
    await user.click(switchBox()!);
    await user.click(switchBox()!);
    expect(managerBox()).toBeNull();
    expect(screen.getByLabelText("Question")).toBeInTheDocument();
  });

  it("hides the second box when who answers no longer has two sides, and keeps what was typed for when it does again", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await openForm(user);
    await user.click(switchBox()!);
    await user.type(managerBox()!, MANAGER);
    await chooseWho(user, "The manager");
    expect(managerBox()).toBeNull();
    expect(screen.getByLabelText("Question")).toBeInTheDocument();
    await chooseWho(user, "Both");
    expect(managerBox()).toHaveValue(MANAGER);
  });
});

describe("what a new question sends", () => {
  it("sends the manager's wording, trimmed, beside the employee's, and everything else as before", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await openForm(user);
    await user.type(firstBox(), EMPLOYEE);
    await user.click(switchBox()!);
    await user.type(managerBox()!, `  ${MANAGER}  `);
    await save(user);
    expect(state.addQuestion).toHaveBeenCalledWith("c1", {
      prompt: EMPLOYEE,
      kind: "TEXT",
      askedOf: ["SELF", "MANAGER"],
      required: true,
      managerPrompt: MANAGER,
    });
  });

  it("sends nothing about it when the switch is off", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await openForm(user);
    await user.type(firstBox(), EMPLOYEE);
    await save(user);
    expect(addedBody()).not.toHaveProperty("managerPrompt");
  });

  it("sends nothing about it when who answers has one side, even after something was typed", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await openForm(user);
    await user.type(firstBox(), EMPLOYEE);
    await user.click(switchBox()!);
    await user.type(managerBox()!, MANAGER);
    await chooseWho(user, "The employee");
    await save(user);
    expect(addedBody()).not.toHaveProperty("managerPrompt");
    expect(addedBody()["askedOf"]).toEqual(["SELF"]);
  });

  it("refuses an empty second wording with the server's sentence and sends nothing", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await openForm(user);
    await user.type(firstBox(), EMPLOYEE);
    await user.click(switchBox()!);
    await save(user);
    expect(state.addQuestion).not.toHaveBeenCalled();
    expect(
      screen.getByText("Write the manager's wording out."),
    ).toBeInTheDocument();
  });

  it("refuses one over 300 characters with the server's sentence", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await openForm(user);
    await user.type(firstBox(), EMPLOYEE);
    await user.click(switchBox()!);
    await user.click(managerBox()!);
    await user.paste("x".repeat(301));
    await save(user);
    expect(state.addQuestion).not.toHaveBeenCalled();
    expect(
      screen.getByText(
        "Keep the manager's wording short enough to read on a phone.",
      ),
    ).toBeInTheDocument();
  });

  it("does not ask the server for a wording the form refused, and does not close", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await openForm(user);
    await user.type(firstBox(), EMPLOYEE);
    await user.click(switchBox()!);
    await save(user);
    expect(
      screen.getByRole("button", { name: "Add question" }),
    ).toBeInTheDocument();
    expect(state.reload).not.toHaveBeenCalled();
  });
});

describe("a saved question with a second wording", () => {
  const saved = () =>
    q({ id: "q-1", prompt: EMPLOYEE, managerPrompt: MANAGER });

  const edit = async (user: User) => {
    state.questions = [saved()];
    render(<QuestionsWizard cycleId="c1" />);
    await user.click(screen.getByRole("button", { name: "Edit" }));
  };

  it("opens with the switch on and the second wording in its box", async () => {
    const user = userEvent.setup();
    await edit(user);
    expect(switchBox()).toBeChecked();
    expect(managerBox()).toHaveValue(MANAGER);
    expect(screen.getByLabelText("Wording for the employee")).toHaveValue(
      EMPLOYEE,
    );
  });

  it("sends nothing about the wording when it is left as it is", async () => {
    const user = userEvent.setup();
    await edit(user);
    await save(user, "Save question");
    expect(patchedBody()).not.toHaveProperty("managerPrompt");
  });

  it("sends the new wording only, when it is changed", async () => {
    const user = userEvent.setup();
    await edit(user);
    await user.clear(managerBox()!);
    await user.type(managerBox()!, "How did you find their delivery?");
    await save(user, "Save question");
    expect(patchedBody()["managerPrompt"]).toBe(
      "How did you find their delivery?",
    );
  });

  it("takes it off with null when the switch is turned off", async () => {
    const user = userEvent.setup();
    await edit(user);
    await user.click(switchBox()!);
    await save(user, "Save question");
    expect(patchedBody()["managerPrompt"]).toBeNull();
    expect(patchedBody()["askedOf"]).toEqual(["SELF", "MANAGER"]);
  });

  it("takes it off with null in the same save when who answers no longer has two sides", async () => {
    const user = userEvent.setup();
    await edit(user);
    await chooseWho(user, "The employee");
    expect(managerBox()).toBeNull();
    await save(user, "Save question");
    expect(patchedBody()["managerPrompt"]).toBeNull();
    expect(patchedBody()["askedOf"]).toEqual(["SELF"]);
  });

  it("shows it under the question in the list as a quiet line, and nothing under one with a single wording", () => {
    state.questions = [
      saved(),
      q({ id: "q-2", prompt: "Plain question here", managerPrompt: null }),
    ];
    render(<QuestionsWizard cycleId="c1" />);
    expect(screen.getByText(`For the manager: ${MANAGER}`)).toBeInTheDocument();
    expect(screen.getAllByText(/For the manager:/)).toHaveLength(1);
  });
});

describe("a question a manager wrote", () => {
  it("has no switch, whoever it is asked of: it has one wording", async () => {
    const user = userEvent.setup();
    state.questions = [
      q({ id: "q-m", prompt: "A manager's own question", source: "MANAGER" }),
    ];
    render(<QuestionsWizard cycleId="c1" />);
    await user.click(screen.getByRole("button", { name: "Edit" }));
    expect(switchBox()).toBeNull();
  });
});

describe("a server that did not keep what it was sent", () => {
  it("says the question was saved and the wording was not, when the new question comes back without the field", async () => {
    const user = userEvent.setup();
    state.addQuestion = vi.fn().mockResolvedValue({ id: "q-new" });
    render(<QuestionsWizard cycleId="c1" />);
    await openForm(user);
    await user.type(firstBox(), EMPLOYEE);
    await user.click(switchBox()!);
    await user.type(managerBox()!, MANAGER);
    await save(user);
    expect(state.addQuestion).toHaveBeenCalled();
    expect(await screen.findByText(NOT_SAVED)).toBeInTheDocument();
    expect(state.reload).toHaveBeenCalled();
  });

  it("is quiet when the question comes back carrying the wording", async () => {
    const user = userEvent.setup();
    state.addQuestion = vi
      .fn()
      .mockResolvedValue({ id: "q-new", managerPrompt: MANAGER });
    render(<QuestionsWizard cycleId="c1" />);
    await openForm(user);
    await user.type(firstBox(), EMPLOYEE);
    await user.click(switchBox()!);
    await user.type(managerBox()!, MANAGER);
    await save(user);
    expect(state.addQuestion).toHaveBeenCalled();
    expect(screen.queryByText(NOT_SAVED)).toBeNull();
  });

  it("says the same after a change that sent a wording", async () => {
    const user = userEvent.setup();
    state.questions = [q({ id: "q-1", prompt: EMPLOYEE, managerPrompt: null })];
    state.updateQuestion = vi.fn().mockResolvedValue({ id: "q-1" });
    render(<QuestionsWizard cycleId="c1" />);
    await user.click(screen.getByRole("button", { name: "Edit" }));
    await user.click(switchBox()!);
    await user.type(managerBox()!, MANAGER);
    await save(user, "Save question");
    expect(await screen.findByText(NOT_SAVED)).toBeInTheDocument();
  });

  it("says nothing when no wording was sent, however bare the answer is", async () => {
    const user = userEvent.setup();
    state.addQuestion = vi.fn().mockResolvedValue({});
    render(<QuestionsWizard cycleId="c1" />);
    await openForm(user);
    await user.type(firstBox(), EMPLOYEE);
    await save(user);
    expect(state.addQuestion).toHaveBeenCalled();
    expect(screen.queryByText(NOT_SAVED)).toBeNull();
  });
});

describe("a server that sends none of the new field", () => {
  it("draws no switch when the questions came back without it, not for a new question and not for an edit", async () => {
    const user = userEvent.setup();
    state.questions = [
      oldQuestion({ id: "q-1", prompt: "q-1" }),
      oldQuestion({ id: "q-2", prompt: "q-2" }),
    ];
    render(<QuestionsWizard cycleId="c1" />);
    await openForm(user);
    expect(switchBox()).toBeNull();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.click(screen.getAllByRole("button", { name: "Edit" })[0]!);
    expect(switchBox()).toBeNull();
    expect(screen.queryByText(/For the manager:/)).toBeNull();
  });

  it("sends nothing about the wording from such a form", async () => {
    const user = userEvent.setup();
    state.questions = [oldQuestion({ id: "q-1", prompt: "Existing one" })];
    render(<QuestionsWizard cycleId="c1" />);
    await openForm(user);
    await user.type(firstBox(), EMPLOYEE);
    await save(user);
    expect(addedBody()).not.toHaveProperty("managerPrompt");
  });
});

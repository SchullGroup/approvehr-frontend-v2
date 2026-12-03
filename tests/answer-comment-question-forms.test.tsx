import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiQuestion } from "@/lib/api/performance";

/**
 * Add questions: "Comments on this question", the question's own say beside the period's.
 *
 * Follow the period, Allow comments, No comments. Drawn only for a kind that can take a comment and only
 * where the server says what the period is; nothing is sent for "follow the period"; an edit sends only a
 * change; and the list tags only an override that differs from the period, so a list is quiet.
 */

const state = vi.hoisted(() => ({
  periodSays: false as boolean | undefined,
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
vi.mock("@/lib/store/features", () => ({
  useShowsSubsections: () => false,
}));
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
        ...(state.periodSays === undefined
          ? {}
          : { allowAnswerComments: state.periodSays }),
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
    reorderQuestions: state.reorderQuestions,
  }),
}));

const q = (over: Partial<ApiQuestion> & { id: string }): ApiQuestion =>
  ({
    reviewCycleId: "c1",
    competencyId: null,
    sectionId: "s-core",
    prompt: over.id,
    kind: "RATING",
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
const field = () => screen.queryByLabelText("Comments on this question");
const chooseComments = (user: User, label: string) =>
  user.selectOptions(field() as HTMLElement, label);
const add = (user: User) =>
  user.click(screen.getByRole("button", { name: "Add question" }));
const bodyOfAdd = () =>
  state.addQuestion.mock.calls[0]![1] as Record<string, unknown>;

beforeEach(() => {
  state.periodSays = false;
  state.questions = [];
  state.addQuestion = vi.fn().mockResolvedValue({});
  state.updateQuestion = vi.fn().mockResolvedValue({});
  state.reorderQuestions = vi.fn().mockResolvedValue({});
  state.reload = vi.fn();
  state.push = vi.fn();
  state.replace = vi.fn();
});

describe("where the control is drawn", () => {
  it("is drawn for a rating, a yes or no and a pick, and never for words", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    await openForm(user);
    for (const kind of ["RATING", "BOOLEAN", "CHOICE"]) {
      await chooseAnswer(user, kind);
      expect(field(), kind).toBeInTheDocument();
    }
    await chooseAnswer(user, "TEXT");
    expect(field()).toBeNull();
  });

  it("offers the three choices, and follows the period to begin with", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    await openForm(user);
    await chooseAnswer(user, "RATING");
    const select = field() as HTMLSelectElement;
    expect(select).toHaveValue("follow");
    expect(
      within(select)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["Follow the period", "Allow comments", "No comments"]);
  });

  it("is not drawn where the server did not say what the period is", async () => {
    state.periodSays = undefined;
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    await openForm(user);
    await chooseAnswer(user, "RATING");
    expect(field()).toBeNull();
  });

  it("says what following the period means right now", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    await openForm(user);
    await chooseAnswer(user, "RATING");
    expect(
      screen.getByText("Following the period means comments are off."),
    ).toBeInTheDocument();
  });

  it("says it is on where the period says so", async () => {
    state.periodSays = true;
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    await openForm(user);
    await chooseAnswer(user, "RATING");
    expect(
      screen.getByText("Following the period means comments are on."),
    ).toBeInTheDocument();
  });
});

describe("what is sent for a new question", () => {
  it("sends allowComment true for Allow comments", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    await openForm(user);
    await write(user, "How was the quality of the work?");
    await chooseAnswer(user, "RATING");
    await chooseComments(user, "allow");
    await add(user);
    expect(state.addQuestion).toHaveBeenCalledWith(
      "c1",
      expect.objectContaining({ kind: "RATING", allowComment: true }),
    );
  });

  it("sends allowComment false for No comments", async () => {
    state.periodSays = true;
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    await openForm(user);
    await write(user, "How was the quality of the work?");
    await chooseAnswer(user, "BOOLEAN");
    await chooseComments(user, "none");
    await add(user);
    expect(bodyOfAdd()["allowComment"]).toBe(false);
  });

  it("sends nothing for Follow the period: it is the server's own default", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    await openForm(user);
    await write(user, "How was the quality of the work?");
    await chooseAnswer(user, "RATING");
    await add(user);
    expect(bodyOfAdd()).not.toHaveProperty("allowComment");
  });

  it("forgets the choice when the answer becomes words: a written answer takes none, and is sent none", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    await openForm(user);
    await write(user, "How was the quality of the work?");
    await chooseAnswer(user, "RATING");
    await chooseComments(user, "allow");
    await chooseAnswer(user, "TEXT");
    await add(user);
    expect(bodyOfAdd()).not.toHaveProperty("allowComment");
  });

  it("sends nothing where the server did not say, even for a rating", async () => {
    state.periodSays = undefined;
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    await openForm(user);
    await write(user, "How was the quality of the work?");
    await chooseAnswer(user, "RATING");
    await add(user);
    expect(bodyOfAdd()).not.toHaveProperty("allowComment");
  });
});

describe("changing a question", () => {
  const edit = (user: User) =>
    user.click(screen.getByRole("button", { name: "Edit" }));
  const save = (user: User) =>
    user.click(screen.getByRole("button", { name: "Save question" }));

  it("shows the question's own setting as saved", async () => {
    state.questions = [
      q({ id: "q-on", prompt: "How was the pace?", allowComment: true }),
    ];
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    await edit(user);
    expect(field()).toHaveValue("allow");
  });

  it("sends only a change: taking an override off sends null", async () => {
    state.questions = [
      q({ id: "q-on", prompt: "How was the pace?", allowComment: true }),
    ];
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    await edit(user);
    await chooseComments(user, "follow");
    await save(user);
    expect(state.updateQuestion).toHaveBeenCalledWith(
      "q-on",
      expect.objectContaining({ allowComment: null }),
    );
  });

  it("sends no allowComment for a change to something else", async () => {
    state.questions = [
      q({ id: "q-on", prompt: "How was the pace?", allowComment: true }),
    ];
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    await edit(user);
    await user.click(screen.getByLabelText("Must be answered"));
    await save(user);
    const body = state.updateQuestion.mock.calls[0]![1] as Record<
      string,
      unknown
    >;
    expect(body).not.toHaveProperty("allowComment");
  });

  it("is not drawn for a written question", async () => {
    state.questions = [
      q({ id: "q-text", prompt: "What went well?", kind: "TEXT" }),
    ];
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    await edit(user);
    expect(field()).toBeNull();
  });
});

describe("the list", () => {
  const listed = () =>
    screen.getAllByRole("listitem").map((item) => item.textContent ?? "");

  it("tags an override that differs from the period", async () => {
    state.periodSays = false;
    state.questions = [
      q({ id: "q-on", prompt: "How was the pace?", allowComment: true }),
    ];
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    expect(listed().join("|")).toContain("Comments on");
  });

  it("tags No comments where the period has them on", async () => {
    state.periodSays = true;
    state.questions = [
      q({ id: "q-off", prompt: "How was the pace?", allowComment: false }),
    ];
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    expect(listed().join("|")).toContain("No comments");
  });

  it("is quiet for a question that follows the period, and for one that says what the period says", async () => {
    state.periodSays = true;
    state.questions = [
      q({ id: "q-follow", prompt: "How was the pace?", allowComment: null }),
      q({ id: "q-same", prompt: "How was the quality?", allowComment: true }),
      q({ id: "q-none", prompt: "How was the plan?" }),
    ];
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await toCorePage(user);
    const text = listed().join("|");
    expect(text).not.toContain("Comments on");
    expect(text).not.toContain("No comments");
  });
});

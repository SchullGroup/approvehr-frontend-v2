import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/client";
import type { ApiQuestion } from "@/lib/api/performance";
import {
  answerOf,
  audienceOf,
  createBody,
  groupsOf,
  whoOf,
} from "@/lib/performance/question-groups";

/**
 * Add questions: the step after a period is created. One page for each of the company's sections behind
 * a general one, a final count, and a started period is read only.
 */

const state = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  stage: "DRAFT" as string,
  questions: [] as unknown[],
  subsections: true,
  withDepartments: true,
  noSections: false,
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
  useShowsSubsections: () => state.subsections,
}));
vi.mock("@/lib/store/departments", () => ({
  useDepartments: () => ({
    flat: [
      { id: "d-sales", name: "Sales" },
      { id: "d-eng", name: "Engineering" },
    ],
    loading: false,
    error: null,
  }),
}));
vi.mock("@/lib/store/performance", () => ({
  useAppraisals: () => ({
    cycles: [{ id: "c1", name: "H2", stage: state.stage }],
  }),
  useCycleQuestions: () => ({
    questions: state.questions,
    loading: false,
    error: null,
    reload: state.reload,
  }),
  useNothingCounts: () => new Map(),
  useFramework: () => ({
    competencies: [
      {
        id: "k1",
        name: "Teamwork",
        sectionId: "s-core",
        active: true,
        archived: false,
        askedOf: ["SELF", "MANAGER"],
        managersOnly: false,
        ...(state.withDepartments ? { departmentIds: [] } : {}),
      },
    ],
  }),
  useSections: () => ({
    loading: false,
    sections: state.noSections
      ? []
      : [
          {
            id: "s-sales",
            name: "Sales targets",
            order: 2,
            component: null,
            askedOf: ["SELF", "MANAGER"],
            managersOnly: false,
            ...(state.withDepartments ? { departmentIds: ["d-sales"] } : {}),
          },
          {
            id: "s-core",
            name: "Core competencies",
            order: 0,
            component: "CORE_COMPETENCY",
            askedOf: ["SELF", "MANAGER"],
            managersOnly: false,
            ...(state.withDepartments ? { departmentIds: [] } : {}),
          },
          {
            id: "s-lead",
            name: "Leadership",
            order: 1,
            component: "LEADERSHIP",
            askedOf: ["MANAGER"],
            managersOnly: true,
            ...(state.withDepartments ? { departmentIds: [] } : {}),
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

const heading = (name: string) => screen.getByRole("heading", { name });
const continueTo = async (user: ReturnType<typeof userEvent.setup>, n = 1) => {
  for (let i = 0; i < n; i += 1)
    await user.click(screen.getByRole("button", { name: "Continue" }));
};
/** A row keeps Edit; moving and removing are in its menu. */
const fromMenu = async (
  user: ReturnType<typeof userEvent.setup>,
  row: HTMLElement,
  name: string,
) => {
  await user.click(within(row).getByRole("button", { name: /^More for/ }));
  await user.click(screen.getByRole("menuitem", { name }));
};
const openForm = async (user: ReturnType<typeof userEvent.setup>) =>
  user.click(screen.getByRole("button", { name: "Add a question" }));
const write = async (user: ReturnType<typeof userEvent.setup>, text: string) =>
  user.type(screen.getByLabelText("Question"), text);

beforeEach(() => {
  state.stage = "DRAFT";
  state.subsections = true;
  state.withDepartments = true;
  state.noSections = false;
  state.questions = [
    q({ id: "What went well?" }),
    q({ id: "Who did you lead?", sectionId: "s-lead", askedOf: ["MANAGER"] }),
    q({ id: "How was the teamwork?", competencyId: "k1" }),
  ];
  state.addQuestion = vi.fn().mockResolvedValue({});
  state.updateQuestion = vi.fn().mockResolvedValue({});
  state.reorderQuestions = vi.fn().mockResolvedValue({});
  state.push = vi.fn();
  state.replace = vi.fn();
  state.reload = vi.fn();
});

describe("the rules, as data", () => {
  it("keeps the old groups readable: by subsection's section, else by who is asked", () => {
    const map = new Map([["k1", "core" as const]]);
    expect(groupsOf({ competencyId: "k1", askedOf: ["SELF"] }, map)).toEqual([
      "core",
    ]);
    expect(groupsOf({ competencyId: null, askedOf: ["SELF"] }, map)).toEqual([
      "self",
    ]);
  });
  it("sends the type, who and required, trimmed", () => {
    expect(
      createBody({
        prompt: "  How did it go?  ",
        answer: "BOOLEAN",
        who: "BOTH",
        required: false,
        competencyId: "k1",
      }),
    ).toEqual({
      prompt: "How did it go?",
      kind: "BOOLEAN",
      askedOf: ["SELF", "MANAGER"],
      required: false,
      competencyId: "k1",
    });
    expect(whoOf(audienceOf("MANAGER"))).toBe("MANAGER");
    /* A pick question is an answer type of its own in this step now (its choices can have scores). */
    expect(answerOf("CHOICE")).toBe("CHOICE");
    /* A file is its own answer type: read as a written one it was listed as "Written answer" and a save
       from this step would have had nothing to say it was evidence. */
    expect(answerOf("FILE")).toBe("FILE");
    expect(answerOf("TEXT")).toBe("TEXT");
  });
});

describe("one page for each section", () => {
  it("opens on the general questions, with what is in no section, and continues the progress bar", () => {
    render(<QuestionsWizard cycleId="c1" />);
    expect(heading("General questions")).toBeInTheDocument();
    expect(screen.getByText("What went well?")).toBeInTheDocument();
    expect(screen.queryByText("Who did you lead?")).toBeNull();
    expect(screen.getByRole("progressbar")).toHaveAttribute(
      "aria-valuenow",
      expect.any(String),
    );
  });

  it("walks the sections in their own order, a question on the page of its section or its subsection's, and Finish lands on the period", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await continueTo(user);
    expect(heading("Core competencies")).toBeInTheDocument();
    /* Filed under a subsection of Core, so it is on Core's page. */
    expect(screen.getByText("How was the teamwork?")).toBeInTheDocument();
    await continueTo(user);
    expect(heading("Leadership")).toBeInTheDocument();
    expect(screen.getByText("Who did you lead?")).toBeInTheDocument();
    await continueTo(user);
    expect(heading("Sales targets")).toBeInTheDocument();
    await continueTo(user);
    const review = heading("Review and finish");
    expect(review).toBeInTheDocument();
    const list = screen.getByRole("list");
    expect(within(list).getByText("General questions")).toBeVisible();
    expect(within(list).getByText("Sales targets")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Finish" }));
    expect(state.push).toHaveBeenCalledWith("/performance/periods/c1");
  });

  it("says what a section asks at the top of its page, from what the server says", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await continueTo(user, 2);
    expect(
      screen.getByText(
        "Asked of the manager only. Only people who lead others are asked.",
      ),
    ).toBeInTheDocument();
  });

  it("starts empty when a draft has no questions: nothing is put in for them", () => {
    state.questions = [];
    render(<QuestionsWizard cycleId="c1" />);
    expect(state.addQuestion).not.toHaveBeenCalled();
    expect(screen.getByText("No questions here yet.")).toBeInTheDocument();
  });

  it("keeps Use the defaults and finish as a link under the buttons", () => {
    render(<QuestionsWizard cycleId="c1" />);
    const skip = screen.getByRole("button", {
      name: "Use the defaults and finish",
    });
    expect(skip.className).toMatch(/underline/);
    expect(skip.className).not.toMatch(/bg-accent/);
  });

  it("sends a started period to its Questions tab instead of a dead end", () => {
    state.stage = "SELF";
    const { container } = render(<QuestionsWizard cycleId="c1" />);
    expect(state.replace).toHaveBeenCalledWith(
      "/performance/periods/c1?tab=questions",
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("does not advance the page when a row's Edit, Move or Remove is pressed", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    const row = screen
      .getByText("What went well?")
      .closest("li") as HTMLElement;
    await user.click(within(row).getByRole("button", { name: "Edit" }));
    expect(heading("General questions")).toBeInTheDocument();
    await fromMenu(user, row, "Remove");
    expect(heading("General questions")).toBeInTheDocument();
  });

  it("moves a question past its neighbour on the page, not past one on another page", async () => {
    const user = userEvent.setup();
    state.questions = [
      q({ id: "General one", order: 0 }),
      q({ id: "Core one", sectionId: "s-core", order: 1 }),
      q({ id: "General two", order: 2 }),
    ];
    render(<QuestionsWizard cycleId="c1" />);
    const row = screen.getByText("General one").closest("li") as HTMLElement;
    await fromMenu(user, row, "Move down");
    expect(state.reorderQuestions).toHaveBeenCalledWith("c1", [
      "General two",
      "Core one",
      "General one",
    ]);
  });
});

describe("adding a question", () => {
  it("adds a general question with its type, who answers and required, and files it under nothing", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await openForm(user);
    await write(user, "What did you learn?");
    await user.click(screen.getByRole("button", { name: "Add question" }));
    expect(state.addQuestion).toHaveBeenCalledWith("c1", {
      prompt: "What did you learn?",
      kind: "TEXT",
      askedOf: ["SELF", "MANAGER"],
      required: true,
    });
  });

  it("refuses a too-short question without asking the server", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await openForm(user);
    await write(user, "Hi");
    await user.click(screen.getByRole("button", { name: "Add question" }));
    expect(state.addQuestion).not.toHaveBeenCalled();
    expect(screen.getByText("Write the question out.")).toBeInTheDocument();
  });

  it("files it under the page's section, and offers a managers-only section only its own audience, ticked and fixed", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await continueTo(user, 2);
    await openForm(user);
    const who = screen.getByLabelText("Who answers");
    expect(
      within(who)
        .getAllByRole("option")
        .map((o) => o.textContent),
    ).toEqual(["The manager"]);
    const only = screen.getByRole("checkbox", { name: "Managers only" });
    expect(only).toBeChecked();
    expect(only).toBeDisabled();
    expect(
      screen.getByText("Its section is for managers only, so this one is too."),
    ).toBeInTheDocument();
    await write(user, "How do you coach?");
    await user.click(screen.getByRole("button", { name: "Add question" }));
    expect(state.addQuestion).toHaveBeenCalledWith("c1", {
      prompt: "How do you coach?",
      kind: "TEXT",
      askedOf: ["MANAGER"],
      required: true,
      sectionId: "s-lead",
      managersOnly: true,
    });
  });

  it("files it under a subsection too while the company uses subsections, and says so", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await continueTo(user);
    await openForm(user);
    await user.selectOptions(screen.getByLabelText("Subsection"), "k1");
    await write(user, "How do you share work?");
    await user.click(screen.getByRole("checkbox", { name: "Managers only" }));
    await user.click(screen.getByRole("button", { name: "Add question" }));
    expect(state.addQuestion).toHaveBeenCalledWith("c1", {
      prompt: "How do you share work?",
      kind: "TEXT",
      askedOf: ["SELF", "MANAGER"],
      required: true,
      competencyId: "k1",
      sectionId: "s-core",
      managersOnly: true,
    });
  });

  it("lists no competency on a draft while the company does not use subsections, and lists it while it does", async () => {
    const user = userEvent.setup();
    state.questions = [
      q({ id: "What went well?" }),
      q({
        id: "Teamwork asked",
        competencyId: "k1",
        answersSubsection: true,
        competencyName: "Teamwork",
      }),
    ];
    const { unmount } = render(<QuestionsWizard cycleId="c1" />);
    await continueTo(user);
    expect(heading("Core competencies")).toBeInTheDocument();
    expect(screen.getByText("Teamwork asked")).toBeInTheDocument();
    unmount();

    state.subsections = false;
    render(<QuestionsWizard cycleId="c1" />);
    await continueTo(user);
    expect(heading("Core competencies")).toBeInTheDocument();
    expect(screen.queryByText("Teamwork asked")).toBeNull();
    expect(screen.getByText("No questions here yet.")).toBeInTheDocument();
    /* Nothing is deleted by not listing it, and an ordinary question is still there. */
    expect(state.reorderQuestions).not.toHaveBeenCalled();
  });

  it("offers no subsection while the company does not use them", async () => {
    state.subsections = false;
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await continueTo(user);
    await openForm(user);
    expect(screen.queryByLabelText("Subsection")).toBeNull();
  });

  it("can file it under another section, and the page follows it", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await openForm(user);
    await user.selectOptions(screen.getByLabelText("Section"), "s-core");
    await write(user, "What did you build?");
    await user.click(screen.getByRole("button", { name: "Add question" }));
    await waitFor(() =>
      expect(state.addQuestion).toHaveBeenCalledWith(
        "c1",
        expect.objectContaining({ sectionId: "s-core" }),
      ),
    );
    await waitFor(() =>
      expect(heading("Core competencies")).toBeInTheDocument(),
    );
  });

  it("shows the server's own sentence when it refuses, and keeps the form open with what was typed", async () => {
    const user = userEvent.setup();
    state.addQuestion = vi
      .fn()
      .mockRejectedValue(
        new ApiError(
          422,
          "unprocessable",
          '"Leadership" is only for people who lead others.',
        ),
      );
    render(<QuestionsWizard cycleId="c1" />);
    await continueTo(user, 2);
    await openForm(user);
    await write(user, "How do you coach?");
    await user.click(screen.getByRole("button", { name: "Add question" }));
    expect(
      await screen.findByText(/is only for people who lead others/),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Question")).toHaveValue("How do you coach?");
  });

  it("sends only what changed when a question is edited, and follows it to its new section", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    const row = screen
      .getByText("What went well?")
      .closest("li") as HTMLElement;
    await user.click(within(row).getByRole("button", { name: "Edit" }));
    await user.selectOptions(screen.getByLabelText("Section"), "s-core");
    await user.click(screen.getByRole("button", { name: "Save question" }));
    await waitFor(() =>
      expect(state.updateQuestion).toHaveBeenCalledWith("What went well?", {
        prompt: "What went well?",
        required: true,
        askedOf: ["SELF"],
        sectionId: "s-core",
      }),
    );
    await waitFor(() =>
      expect(heading("Core competencies")).toBeInTheDocument(),
    );
  });
});

describe("departments", () => {
  it("draws no department control where the server sends none", async () => {
    state.withDepartments = false;
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await openForm(user);
    expect(screen.queryByText("Departments")).toBeNull();
  });

  it("offers only the section's departments under a narrowed section, and sends the choice", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await continueTo(user, 3);
    expect(heading("Sales targets")).toBeInTheDocument();
    await openForm(user);
    expect(
      screen.getByText("Sales targets is asked of Sales only."),
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", {
        name: "All departments, departments for this question",
      }),
    );
    const dialog = screen.getByRole("dialog", {
      name: "Departments for this question",
    });
    expect(within(dialog).getAllByRole("checkbox")).toHaveLength(2);
    expect(within(dialog).getByLabelText("All departments")).toBeChecked();
    expect(within(dialog).getByLabelText("Sales")).not.toBeChecked();
    expect(within(dialog).queryByLabelText("Engineering")).toBeNull();
    await user.click(within(dialog).getByLabelText("Sales"));
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await write(user, "How did you sell?");
    await user.click(screen.getByRole("button", { name: "Add question" }));
    expect(state.addQuestion).toHaveBeenCalledWith(
      "c1",
      expect.objectContaining({
        sectionId: "s-sales",
        departmentIds: ["d-sales"],
      }),
    );
  });

  it("says which departments a question is asked of on its row, from the company's own list", async () => {
    state.questions = [
      q({
        id: "Sales only?",
        sectionId: "s-sales",
        departmentIds: ["d-sales"],
      }),
    ];
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await continueTo(user, 3);
    expect(screen.getByText(/Asked of Sales/)).toBeInTheDocument();
    expect(user).toBeDefined();
  });
});

describe("the question form's order", () => {
  /** Whether `later` comes after `earlier` in the page, which is the order a person reads and tabs in. */
  const follows = (earlier: HTMLElement, later: HTMLElement) =>
    Boolean(
      earlier.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING,
    );

  it("puts Section first, then Subsection, then the question and everything that depends on them", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await continueTo(user);
    await openForm(user);
    const inOrder = [
      screen.getByLabelText("Section"),
      screen.getByLabelText("Subsection"),
      screen.getByLabelText("Question"),
      screen.getByLabelText("Answer type"),
      screen.getByLabelText("Who answers"),
      screen.getByRole("button", { name: /departments for this question/ }),
      screen.getByRole("checkbox", { name: "Managers only" }),
      screen.getByRole("checkbox", { name: "Must be answered" }),
    ];
    for (let i = 1; i < inOrder.length; i += 1)
      expect(follows(inOrder[i - 1]!, inOrder[i]!)).toBe(true);
  });

  it("still starts the cursor in the Question box, so typing begins at once", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await continueTo(user);
    await openForm(user);
    expect(screen.getByLabelText("Question")).toHaveFocus();
    await user.keyboard("What did you build?");
    expect(screen.getByLabelText("Question")).toHaveValue(
      "What did you build?",
    );
  });

  it("starts the Section on the screen the form was opened from", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await continueTo(user);
    await openForm(user);
    expect(screen.getByLabelText("Section")).toHaveValue("s-core");
  });

  it("opens on the general screen with Section first, on none, and no subsection to choose", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await openForm(user);
    const section = screen.getByLabelText("Section");
    expect(section).toHaveDisplayValue("None, a general question");
    expect(screen.queryByLabelText("Subsection")).toBeNull();
    expect(follows(section, screen.getByLabelText("Question"))).toBe(true);
    expect(screen.getByLabelText("Question")).toHaveFocus();
  });

  it("is the form it was where the company has no sections: no Section field, the question first", async () => {
    state.noSections = true;
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await openForm(user);
    expect(screen.queryByLabelText("Section")).toBeNull();
    expect(screen.queryByLabelText("Subsection")).toBeNull();
    const question = screen.getByLabelText("Question");
    expect(question).toHaveFocus();
    expect(follows(question, screen.getByLabelText("Answer type"))).toBe(true);
    expect(follows(question, screen.getByLabelText("Who answers"))).toBe(true);
  });

  it("drops the subsection when another section is chosen, and Who answers follows the section", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await continueTo(user);
    await openForm(user);
    await user.selectOptions(screen.getByLabelText("Subsection"), "k1");
    await user.selectOptions(screen.getByLabelText("Section"), "s-lead");
    // Leadership has no subsection, and is asked of managers only.
    expect(screen.queryByLabelText("Subsection")).toBeNull();
    expect(
      within(screen.getByLabelText("Who answers"))
        .getAllByRole("option")
        .map((o) => o.textContent),
    ).toEqual(["The manager"]);
    // Back on Core, the subsection is not the one chosen before.
    await user.selectOptions(screen.getByLabelText("Section"), "s-core");
    expect(screen.getByLabelText("Subsection")).toHaveDisplayValue(
      "None, directly under the section",
    );
  });

  it("is the same order when a question is edited, with the cursor in the Question box", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    const row = screen
      .getByText("What went well?")
      .closest("li") as HTMLElement;
    await user.click(within(row).getByRole("button", { name: "Edit" }));
    const section = screen.getByLabelText("Section");
    const question = screen.getByLabelText("Question");
    expect(follows(section, question)).toBe(true);
    expect(question).toHaveFocus();
    expect(screen.queryByLabelText("Answer type")).toBeNull();
  });
});

describe("a question that asks for a file", () => {
  it("is an answer type of its own, with the limits said beside it", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await openForm(user);
    const type = screen.getByLabelText("Answer type");
    expect(
      within(type)
        .getAllByRole("option")
        .map((o) => o.textContent),
    ).toContain("A file as evidence");
    await user.selectOptions(type, "FILE");
    /* The size, the kinds, and why colleagues are never asked: said while it is being chosen. */
    expect(screen.getByText(/up to 10 MB/)).toBeInTheDocument();
    expect(
      screen.getByText(/Colleagues are never asked for a file/),
    ).toBeInTheDocument();
  });

  it("sends the kind, asks the person or their manager and never a colleague, and does not count", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await openForm(user);
    await write(user, "Attach any supporting evidence.");
    await user.selectOptions(screen.getByLabelText("Answer type"), "FILE");
    await user.click(screen.getByRole("button", { name: "Add question" }));
    await waitFor(() => expect(state.addQuestion).toHaveBeenCalledTimes(1));
    const body = state.addQuestion.mock.calls[0]?.[1] as {
      kind: string;
      askedOf: string[];
      required: boolean;
    };
    expect(body.kind).toBe("FILE");
    /* The API refuses an evidence question left open (everybody includes colleagues) and one that names
       them, so what is sent names who is asked and is only the person or their manager. */
    expect(body.askedOf.length).toBeGreaterThan(0);
    expect(body.askedOf).not.toContain("PEER");
    expect(body).not.toHaveProperty("countsTowardsScore");
    expect(body).not.toHaveProperty("scoredOptions");
  });

  it("does not make the next question start as a file", async () => {
    const user = userEvent.setup();
    render(<QuestionsWizard cycleId="c1" />);
    await openForm(user);
    await write(user, "Attach any supporting evidence.");
    await user.selectOptions(screen.getByLabelText("Answer type"), "FILE");
    await user.click(screen.getByRole("button", { name: "Add question" }));
    await waitFor(() => expect(state.addQuestion).toHaveBeenCalled());
    await openForm(user);
    expect(screen.getByLabelText("Answer type")).toHaveDisplayValue(
      "Written answer",
    );
  });

  it("is listed as a file, not as a written answer, and keeps its kind when edited", async () => {
    const user = userEvent.setup();
    state.questions = [
      q({ id: "Attach your best work.", kind: "FILE", askedOf: ["SELF"] }),
    ];
    render(<QuestionsWizard cycleId="c1" />);
    const row = screen
      .getByText("Attach your best work.")
      .closest("li") as HTMLElement;
    expect(within(row).getByText(/A file as evidence/)).toBeInTheDocument();
    expect(within(row).queryByText(/Written answer/)).toBeNull();

    await user.click(within(row).getByRole("button", { name: "Edit" }));
    /* The type cannot be changed on a saved question, and the note says what it asks for. */
    expect(screen.queryByLabelText("Answer type")).toBeNull();
    expect(screen.getByText(/up to 10 MB/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save question" }));
    await waitFor(() => expect(state.updateQuestion).toHaveBeenCalled());
    const patch = state.updateQuestion.mock.calls[0]?.[1] as Record<
      string,
      unknown
    >;
    expect(patch).not.toHaveProperty("kind");
    expect(patch).not.toHaveProperty("countsTowardsScore");
  });
});

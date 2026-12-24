import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiGoal, ApiKeyResult } from "@/lib/api/performance";
import { ApiError } from "@/lib/api/client";
import { ToastProvider } from "@/components/ui";
import type {
  BoardTask,
  LinkedProject,
} from "@/app/(app)/performance/kpis/[id]/board-tasks";

/**
 * An objective's own page.
 *
 * - Its one next step is the button; everything else it offers is in the menu.
 * - Nothing recorded is said as that and never drawn as 0% (F14).
 * - One that was declined takes no reading and cannot be marked done (F13).
 * - The project tasks under it are read, linked and unlinked here.
 */

const state = vi.hoisted(() => ({
  goal: null as unknown as ApiGoal,
  under: [] as ApiGoal[],
  people: [] as { id: string; fullName: string; departmentId: string }[],
  everyone: true,
  projects: true,
  tasks: [] as BoardTask[],
  linkable: [] as LinkedProject[],
  updateProject: vi.fn(),
  finished: [] as Record<string, unknown>[],
  link: vi.fn(),
  submit: vi.fn(),
  revise: vi.fn(),
  completeGoal: vi.fn(),
  reloadTasks: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/performance/kpis/g-1",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/api/performance", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/api/performance")>();
  return {
    ...real,
    performanceApi: {
      ...real.performanceApi,
      goal: async () => state.goal,
      goals: async () => ({ data: state.under }),
    },
  };
});
vi.mock("@/lib/api/projects", async (original) => {
  const real = await original<typeof import("@/lib/api/projects")>();
  return {
    ...real,
    projectsApi: {
      ...real.projectsApi,
      update: (id: string, patch: unknown) => state.updateProject(id, patch),
    },
  };
});
vi.mock("@/lib/permissions", () => ({
  useCan: (permission: string) =>
    permission === "EDIT_RECORDS" ? state.everyone : false,
}));
vi.mock("@/lib/store/session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/store/session")>()),
  useSession: () => ({
    employeeId: "emp-head",
    actingId: "emp-head",
    isConnected: true,
  }),
  useOrgTimezone: () => "Africa/Lagos",
}));
vi.mock("@/lib/store/departments", () => ({
  useDepartments: () => ({ flat: [] }),
  useHeadedDepartmentIds: () => new Set<string>(),
}));
vi.mock("@/lib/store/employees-api", () => ({
  useEmployeeDirectory: () => ({
    employees: [],
    people: state.people,
    loading: false,
  }),
}));
vi.mock("@/lib/store/features", () => ({
  useFeatures: () => ({ projects: state.projects, loading: false }),
}));
vi.mock("@/lib/store/ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/store/ai")>()),
  useAssistantAvailable: () => ({ available: false, loading: false }),
}));
vi.mock("@/lib/store/completions", () => ({
  useBulkLink: () => state.link,
  useCompletedWork: () => ({
    data: {
      total: state.finished.length,
      capped: false,
      groups: [{ personId: "p", personName: "Ada", items: state.finished }],
    },
    loading: false,
    error: null,
    reload: vi.fn(),
  }),
}));
vi.mock("@/app/(app)/performance/kpis/[id]/board-tasks", async (original) => ({
  ...(await original<
    typeof import("@/app/(app)/performance/kpis/[id]/board-tasks")
  >()),
  useBoardTasks: () => ({
    tasks: state.tasks,
    projects: state.linkable,
    loading: false,
    reload: state.reloadTasks,
  }),
}));
vi.mock("@/lib/store/performance", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/store/performance")>()),
  useKpiMutations: () => ({
    editable: true,
    completeGoal: state.completeGoal,
  }),
  useObjectiveMutations: () => ({
    submit: state.submit,
    revise: state.revise,
  }),
  useDemoObjectives: () => [],
  useAppraisals: () => ({ cycles: [], loading: false }),
}));

const { ObjectiveScreen } =
  await import("@/app/(app)/performance/kpis/[id]/objective-screen");

const target = (over: Partial<ApiKeyResult> = {}): ApiKeyResult =>
  ({
    id: "kr-1",
    goalId: "g-1",
    label: "Offers accepted",
    kind: "NUMBER",
    unit: "offers",
    startValue: "0",
    targetValue: "10",
    currentValue: "4",
    percent: 40,
    met: false,
    lowerIsBetter: false,
    lastReadAt: "2026-11-02T09:00:00.000Z",
    confirmedAt: null,
    ...over,
  }) as ApiKeyResult;

const goal = (over: Partial<ApiGoal> = {}): ApiGoal =>
  ({
    id: "g-1",
    title: "Grow the team",
    description: null,
    level: "personal",
    status: "ON_TRACK",
    approval: "AGREED",
    approvalLabel: "Agreed",
    approvalNote: null,
    ownerId: "ada",
    ownerName: "Ada Eze",
    companyWide: false,
    departmentId: null,
    departmentName: null,
    dueQuarter: "2026-Q4",
    reviewCycleId: "c-1",
    reviewCycleName: "Q4 Appraisal",
    parentId: null,
    parentTitle: null,
    progress: 0,
    measuredProgress: 40,
    targetFrozen: true,
    childCount: 0,
    revisionCount: 0,
    keyResults: [target()],
    createdAt: "2026-10-21T09:00:00.000Z",
    updatedAt: "2026-10-21T09:00:00.000Z",
    ...over,
  }) as ApiGoal;

const DRAFT = {
  approval: "DRAFT" as const,
  approvalLabel: "Draft",
  targetFrozen: false,
};

beforeEach(() => {
  state.goal = goal();
  state.under = [];
  state.people = [];
  state.everyone = true;
  state.projects = true;
  state.tasks = [];
  state.linkable = [];
  state.updateProject = vi.fn().mockResolvedValue({});
  state.finished = [];
  state.link = vi.fn().mockResolvedValue({ changed: 1, failed: [] });
  state.submit = vi.fn().mockResolvedValue({});
  state.revise = vi.fn().mockResolvedValue({});
  state.completeGoal = vi.fn().mockResolvedValue({});
  state.reloadTasks = vi.fn();
});

const show = async (over?: Partial<ApiGoal>) => {
  if (over) state.goal = goal(over);
  const user = userEvent.setup();
  render(
    <ToastProvider>
      <ObjectiveScreen id="g-1" />
    </ToastProvider>,
  );
  await screen.findByRole("heading", { level: 1, name: state.goal.title });
  return { user };
};
const menu = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(
    screen.getByRole("button", { name: "More for this objective" }),
  );
  return screen.getAllByRole("menuitem").map((item) => item.textContent);
};

describe("how it is going", () => {
  it("says one target in its own words", async () => {
    await show();
    expect(screen.getByText("Offers accepted")).toBeInTheDocument();
    expect(screen.getByText("4 offers")).toBeInTheDocument();
    expect(screen.getByText("Target 10 offers")).toBeInTheDocument();
    expect(screen.getByText("On track")).toBeInTheDocument();
  });

  it("says nothing is recorded, with no figure, no bar and no On track", async () => {
    await show({
      keyResults: [target({ lastReadAt: null, currentValue: "0", percent: 0 })],
    });
    expect(screen.getByText("Nothing recorded yet")).toBeInTheDocument();
    expect(screen.queryByText(/%/)).not.toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.queryByText("On track")).not.toBeInTheDocument();
  });

  it("puts several targets in a table, and marks the one nobody has read", async () => {
    await show({
      keyResults: [
        target(),
        target({ id: "kr-2", label: "Days to hire", lastReadAt: null }),
      ],
    });
    expect(screen.getByText("40%", { selector: "p" })).toBeInTheDocument();
    const table = screen.getByRole("table", {
      name: "Targets of Grow the team",
    });
    expect(within(table).getByText("Not recorded")).toBeInTheDocument();
  });
});

describe("the one next step, and the rest in the menu", () => {
  it("is Update progress while there is a number to give", async () => {
    const { user } = await show();
    expect(
      screen.getByRole("button", { name: "Update progress" }),
    ).toBeInTheDocument();
    const items = await menu(user);
    expect(items).not.toContain("Update progress");
    expect(items).toEqual(
      expect.arrayContaining([
        "Mark done",
        "Reopen the objective",
        "Add objectives under this",
        "Stop this objective",
      ]),
    );
  });

  it("is Mark done once every target is met", async () => {
    const { user } = await show({ keyResults: [target({ met: true })] });
    await user.click(screen.getByRole("button", { name: "Mark done" }));
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Mark done",
      }),
    );
    expect(state.completeGoal).toHaveBeenCalledWith("g-1");
  });

  it("is Send to be agreed for a draft, with what is missing on one line", async () => {
    const { user } = await show({ ...DRAFT, keyResults: [] });
    expect(
      screen.getByRole("button", { name: "Send to be agreed" }),
    ).toBeInTheDocument();
    expect(screen.getByText("No target yet.")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Add a target" }),
    ).toBeInTheDocument();
    expect(await menu(user)).toContain("Delete");
  });

  it("offers a period, and no Send, to one with no period and no quarter", async () => {
    await show({
      ...DRAFT,
      dueQuarter: null,
      reviewCycleId: null,
      reviewCycleName: null,
    });
    expect(
      screen.queryByRole("button", { name: "Send to be agreed" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Add a period" }),
    ).toBeInTheDocument();
  });

  it("needs a reason to reopen, and says a refusal beside the button", async () => {
    state.revise = vi.fn().mockRejectedValue(new Error("Already published."));
    const { user } = await show();
    await menu(user);
    await user.click(
      screen.getByRole("menuitem", { name: "Reopen the objective" }),
    );
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByRole("textbox"), "The plan changed.");
    await user.click(
      within(dialog)
        .getAllByRole("button", { name: /reopen/i })
        .at(-1)!,
    );
    expect(state.revise).toHaveBeenCalledWith("g-1", "The plan changed.");
    expect(within(dialog).getByRole("textbox")).toHaveValue(
      "The plan changed.",
    );
  });
});

describe("one that was declined", () => {
  const declined = {
    approval: "NEEDS_REVISION" as const,
    approvalLabel: "Sent back",
    approvalNote: "Two is too few.",
    targetFrozen: false,
  };

  it("shows the feedback and Edit and resend, on the same page as a new one", async () => {
    await show(declined);
    expect(screen.getByText("Declined")).toBeInTheDocument();
    expect(screen.getByText("Two is too few.")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Edit and resend" }),
    ).toHaveAttribute("href", "/performance/kpis/new?edit=g-1");
  });

  it("takes no reading and cannot be marked done (F13)", async () => {
    const { user } = await show(declined);
    const items = await menu(user);
    expect(items).not.toContain("Update progress");
    expect(items).not.toContain("Mark done");
  });
});

describe("giving it to people", () => {
  const shared = { ownerId: null, ownerName: null, companyWide: true };

  it("is offered on a shared one when there is somebody to give it to", async () => {
    state.people = [{ id: "p-1", fullName: "Tunde", departmentId: "eng" }];
    const { user } = await show({ ...shared, level: "company" });
    expect(await menu(user)).toContain("Give an objective to people");
  });

  it("is not there when nobody is eligible, nor on a person's own", async () => {
    state.everyone = false;
    const { user } = await show({ ...shared, level: "company" });
    expect(await menu(user)).not.toContain("Give an objective to people");
  });
});

describe("the project tasks under it", () => {
  const task = (id: string, over: Partial<BoardTask> = {}): BoardTask => ({
    id,
    key: `PAY-${id}`,
    title: `Task ${id}`,
    projectId: "p-1",
    projectName: "Payroll",
    personIds: ["ada"],
    statusName: "To do",
    category: "TODO",
    dueDate: null,
    goalId: null,
    projectGoalId: null,
    mayLink: true,
    ...over,
  });

  const project = (
    id: string,
    over: Partial<LinkedProject> = {},
  ): LinkedProject => ({
    id,
    name: `Project ${id}`,
    goalId: null,
    done: 0,
    of: 4,
    mayLink: true,
    ...over,
  });

  it("lists the open ones and the finished ones, each opening its own task", async () => {
    state.tasks = [task("1", { goalId: "g-1" }), task("2")];
    state.finished = [
      {
        id: "9",
        key: "PAY-9",
        title: "Task 9",
        projectId: "p-1",
        projectName: "Payroll",
        personName: "Ada Eze",
        doneDay: "2026-11-20",
        linkedAt: "personal",
      },
    ];
    await show();
    const table = screen.getByRole("table", {
      name: "Tasks linked to Grow the team",
    });
    expect(within(table).getByRole("link", { name: "Task 1" })).toHaveAttribute(
      "href",
      expect.stringContaining("PAY-1"),
    );
    expect(within(table).getByText(/^Finished/)).toBeInTheDocument();
    expect(within(table).queryByText("Task 2")).not.toBeInTheDocument();
  });

  it("links several at once, and shows them", async () => {
    state.tasks = [task("1"), task("2"), task("3", { mayLink: false })];
    const { user } = await show();
    await user.click(screen.getByRole("button", { name: "Link tasks" }));
    const dialog = screen.getByRole("dialog", { name: "Link tasks" });
    expect(within(dialog).queryByText("Task 3")).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole("checkbox", { name: /Task 1/ }));
    await user.click(within(dialog).getByRole("checkbox", { name: /Task 2/ }));
    await user.click(
      within(dialog).getByRole("button", { name: "Link 2 tasks" }),
    );
    expect(state.link).toHaveBeenCalledWith(
      [
        { id: "1", key: "PAY-1", personId: "ada" },
        { id: "2", key: "PAY-2", personId: "ada" },
      ],
      { goalId: "g-1", keyResultId: null },
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(state.reloadTasks).toHaveBeenCalled();
  });

  it("keeps the dialog open on the one that was refused, with why", async () => {
    state.link = vi.fn().mockResolvedValue({
      changed: 0,
      failed: [
        { id: "1", key: "PAY-1", reason: "It belongs to somebody else." },
      ],
    });
    state.tasks = [task("1")];
    const { user } = await show();
    await user.click(screen.getByRole("button", { name: "Link tasks" }));
    await user.click(screen.getByRole("checkbox", { name: /Task 1/ }));
    await user.click(screen.getByRole("button", { name: "Link 1 task" }));
    expect(
      await screen.findByText("It belongs to somebody else."),
    ).toBeInTheDocument();
  });

  it("removes a link from here too", async () => {
    state.tasks = [task("1", { goalId: "g-1" })];
    const { user } = await show();
    await user.click(screen.getByRole("button", { name: "More for PAY-1" }));
    await user.click(screen.getByRole("menuitem", { name: "Remove the link" }));
    expect(state.link).toHaveBeenCalledWith(
      [expect.objectContaining({ id: "1" })],
      null,
    );
  });

  it("counts a task under its project's objective, until it has one of its own", async () => {
    state.linkable = [project("p-1", { goalId: "g-1", done: 3, of: 8 })];
    state.tasks = [
      task("1", { projectGoalId: "g-1" }),
      task("2", { projectGoalId: "g-1", goalId: "g-9" }),
    ];
    await show();
    expect(screen.getByRole("link", { name: "Project p-1" })).toHaveAttribute(
      "href",
      "/projects/p-1",
    );
    expect(screen.getByText("3 of 8 tasks done")).toBeInTheDocument();
    const table = screen.getByRole("table", {
      name: "Tasks linked to Grow the team",
    });
    expect(within(table).getByText("Task 1")).toBeInTheDocument();
    expect(within(table).queryByText("Task 2")).not.toBeInTheDocument();
    /* It is here through its project, so its own link is not there to remove. */
    expect(
      screen.queryByRole("button", { name: "More for PAY-1" }),
    ).not.toBeInTheDocument();
  });

  it("links a whole project, from the ones this reader runs", async () => {
    state.tasks = [task("1")];
    state.linkable = [
      project("p-1"),
      project("p-2", { goalId: "g-9" }),
      project("p-3", { mayLink: false }),
    ];
    const { user } = await show();
    await user.click(
      screen.getByRole("button", { name: "Link a project or tasks" }),
    );
    await user.click(screen.getByRole("menuitem", { name: "Link a project" }));
    const dialog = screen.getByRole("dialog", { name: "Link a project" });
    expect(within(dialog).getAllByRole("radio")).toHaveLength(2);
    expect(
      within(dialog).getByText("On another objective now"),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole("radio", { name: /p-1/ }));
    await user.click(
      within(dialog).getByRole("button", { name: "Link project" }),
    );
    expect(state.updateProject).toHaveBeenCalledWith("p-1", { goalId: "g-1" });
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(state.reloadTasks).toHaveBeenCalled();
  });

  it("says why beside the button when a project will not be linked", async () => {
    state.updateProject = vi
      .fn()
      .mockRejectedValue(
        new ApiError(422, "unprocessable", "That objective is finished."),
      );
    state.linkable = [project("p-1")];
    const { user } = await show();
    await user.click(screen.getByRole("button", { name: "Link a project" }));
    await user.click(screen.getByRole("radio", { name: /p-1/ }));
    await user.click(screen.getByRole("button", { name: "Link project" }));
    expect(
      await screen.findByText("That objective is finished."),
    ).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("lets a project go again", async () => {
    state.linkable = [project("p-1", { goalId: "g-1" })];
    const { user } = await show();
    await user.click(
      screen.getByRole("button", { name: "More for Project p-1" }),
    );
    await user.click(screen.getByRole("menuitem", { name: "Remove the link" }));
    expect(state.updateProject).toHaveBeenCalledWith("p-1", { goalId: null });
  });

  it("is not there while Projects is off", async () => {
    state.projects = false;
    await show();
    expect(
      screen.queryByRole("heading", { name: "Projects and tasks" }),
    ).not.toBeInTheDocument();
  });
});

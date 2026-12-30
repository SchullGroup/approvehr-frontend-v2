import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiGoal } from "@/lib/api/performance";
import type { DirectoryPerson } from "@/lib/types";
import {
  BLANK_OBJECTIVE,
  draftIsBlank,
  goalBodyOf,
  keyResultBodyOf,
  levelsOffered,
  newObjectiveHref,
  periodsTakingObjectives,
  safeBack,
  stepProblems,
  type ObjectiveDraft,
} from "@/lib/performance/objective-wizard";

/**
 * Add objectives: one line each, and what they share asked once.
 *
 * What each test pins, because a type cannot:
 *
 * - **The rules are kept.** A title of three characters, a personal objective
 *   filed in a period when one is open, who may be offered whose, Due starting on
 *   today's quarter.
 * - **Nothing is written twice.** Each objective, its target and the send are
 *   separate requests; one failing leaves the earlier ones written and a second
 *   press carries on from there.
 * - **What was typed is kept if they leave**, and thrown away once it is written.
 */

const state = vi.hoisted(() => ({
  permissions: new Set<string>(),
  employeeId: "emp-head" as string | null,
  departments: [] as {
    id: string;
    name: string;
    headId: string | null;
    archived?: boolean;
  }[],
  people: [] as DirectoryPerson[],
  cycles: [] as { id: string; name: string; stage: string }[],
  periodsLoading: false,
  goals: [] as ApiGoal[],
  push: vi.fn(),
  createGoal: vi.fn(),
  addKeyResult: vi.fn(),
  updateGoal: vi.fn(),
  updateKeyResult: vi.fn(),
  submit: vi.fn(),
  fetchGoal: vi.fn(),
}));

vi.mock("@/lib/api/performance", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/api/performance")>();
  return {
    ...real,
    performanceApi: {
      ...real.performanceApi,
      goal: (id: string) => state.fetchGoal(id),
    },
  };
});

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: state.push, replace: vi.fn() }),
  usePathname: () => "/performance/kpis/new",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/permissions", () => ({
  useCan: (permission: string) => state.permissions.has(permission),
}));
vi.mock("@/lib/store/session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/store/session")>()),
  useSession: () => ({
    employeeId: state.employeeId,
    actingId: state.employeeId ?? "",
    user: { id: `user-${state.employeeId ?? "none"}` },
    isConnected: true,
  }),
  useOrgTimezone: () => "Africa/Lagos",
}));
vi.mock("@/lib/store/departments", () => ({
  useDepartments: () => ({ flat: state.departments }),
  useHeadedDepartmentIds: () =>
    new Set(
      state.departments
        .filter((department) => department.headId === state.employeeId)
        .map((department) => department.id),
    ),
}));
vi.mock("@/lib/store/employees-api", () => ({
  useEmployeeDirectory: () => ({ employees: [], people: state.people }),
}));
vi.mock("@/lib/store/performance", () => ({
  useAppraisals: () => ({
    cycles: state.cycles,
    loading: state.periodsLoading,
  }),
  useKpis: () => ({ goals: state.goals, loading: false }),
  useKpiMutations: () => ({
    editable: true,
    createGoal: state.createGoal,
    addKeyResult: state.addKeyResult,
    updateGoal: state.updateGoal,
    updateKeyResult: state.updateKeyResult,
  }),
  useObjectiveMutations: () => ({ submit: state.submit }),
}));
vi.mock("@/lib/store/ai", () => ({
  useAssistantAvailable: () => ({ available: false, loading: false }),
  useObjectiveSuggestions: () => ({
    loading: false,
    ask: vi.fn(),
    clear: vi.fn(),
  }),
}));

const { AddObjectives, countsLine, sentCopy } =
  await import("@/app/(app)/performance/kpis/new/add-objectives");
const { ChangeObjective } =
  await import("@/app/(app)/performance/kpis/new/change-objective");
const { listOf } =
  await import("@/app/(app)/performance/kpis/new/objective-line");
const { resetObjectiveDrafts } = await import("@/lib/store/objective-draft");

const person = (
  id: string,
  fullName: string,
  over: Partial<DirectoryPerson> = {},
): DirectoryPerson =>
  ({
    id,
    fullName,
    jobTitle: "Analyst",
    department: "Engineering",
    departmentId: "d-eng",
    managerId: null,
    ...over,
  }) as DirectoryPerson;

const madeGoal = (over: Partial<ApiGoal> = {}): ApiGoal =>
  ({
    id: "g-new",
    title: "Fill the two Lagos roles",
    description: null,
    ownerId: "emp-head",
    ownerName: "Adaeze Okonkwo",
    departmentId: null,
    departmentName: null,
    level: "personal",
    companyWide: false,
    parentId: null,
    parentTitle: null,
    status: "ON_TRACK",
    progress: 0,
    measuredProgress: null,
    keyResults: [],
    approval: "DRAFT",
    approvalLabel: "Draft",
    reviewCycleId: "c-h2",
    reviewCycleName: "H2 2026 Appraisal",
    dueQuarter: "2026-Q4",
    createdAt: "2026-10-21T09:00:00.000Z",
    updatedAt: "2026-10-21T09:00:00.000Z",
    ...over,
  }) as ApiGoal;

const H2 = { id: "c-h2", name: "H2 2026 Appraisal", stage: "SELF" };
const Q1 = { id: "c-q1", name: "Q1 2027 Appraisal", stage: "DRAFT" };
const LATE = { id: "c-mgr", name: "H1 2026 Appraisal", stage: "MANAGER" };
const DONE = { id: "c-old", name: "H2 2025 Appraisal", stage: "PUBLISHED" };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-21T09:00:00Z"));
  window.localStorage.clear();
  resetObjectiveDrafts();
  state.permissions = new Set();
  state.employeeId = "emp-head";
  state.departments = [
    { id: "d-eng", name: "Engineering", headId: "emp-head" },
    { id: "d-fin", name: "Finance", headId: "emp-other" },
  ];
  state.people = [
    person("emp-head", "Adaeze Okonkwo"),
    person("eng-1", "Tunde Bello"),
    person("fin-1", "Segun Ojo", {
      department: "Finance",
      departmentId: "d-fin",
    }),
  ];
  state.cycles = [DONE, LATE, H2];
  state.periodsLoading = false;
  state.goals = [];
  state.push = vi.fn();
  state.createGoal = vi.fn().mockResolvedValue(madeGoal());
  state.addKeyResult = vi.fn().mockResolvedValue({});
  state.updateGoal = vi.fn().mockResolvedValue({});
  state.updateKeyResult = vi.fn().mockResolvedValue({});
  state.fetchGoal = vi.fn();
  state.submit = vi.fn().mockResolvedValue({
    ...madeGoal(),
    approval: "AWAITING_APPROVAL",
    sentTo: ["m-1"],
  });
});
afterEach(() => vi.useRealTimers());

const BACK = "/performance/kpis?scope=mine";
const page = (over: Partial<Parameters<typeof AddObjectives>[0]> = {}) => (
  <AddObjectives
    parent={null}
    period={null}
    department={null}
    back={BACK}
    {...over}
  />
);
const open = (over: Partial<Parameters<typeof AddObjectives>[0]> = {}) => {
  const user = userEvent.setup();
  return { user, ...render(page(over)) };
};
const line = (name = "Objective") =>
  screen.getByRole("textbox", { name, exact: true } as { name: string });
const send = (name = "Send to be agreed") =>
  screen.getByRole("button", { name });
const options = (label: string) =>
  within(screen.getByLabelText(label))
    .getAllByRole("option")
    .map((option) => option.textContent);

describe("one objective", () => {
  it("is a title and one button, with whose, when and which appraisal already filled", async () => {
    const { user } = open();
    expect(screen.getByLabelText("Whose")).toHaveValue("me");
    expect(screen.getByLabelText("Counts in")).toHaveValue("c-h2");
    expect(screen.getByLabelText("Due")).toHaveValue("2026-Q4");
    await user.type(line(), "Fill the two Lagos roles");
    await user.click(send());
    expect(state.createGoal).toHaveBeenCalledTimes(1);
    expect(state.createGoal.mock.calls[0]?.[0]).toEqual({
      title: "Fill the two Lagos roles",
      dueQuarter: "2026-Q4",
      reviewCycleId: "c-h2",
    });
    expect(state.addKeyResult).not.toHaveBeenCalled();
    expect(state.submit).toHaveBeenCalledWith("g-new");
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: '"Fill the two Lagos roles" is waiting to be agreed',
      }),
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: "Back to objectives" }),
    );
    expect(state.push).toHaveBeenCalledWith(BACK);
  });

  it("is refused without a title, beside the box", async () => {
    const { user } = open();
    await user.click(send());
    expect(
      screen.getByText("Give it a title of at least three characters."),
    ).toBeInTheDocument();
    expect(state.createGoal).not.toHaveBeenCalled();
  });

  it("takes a target, and reads which way it goes from the two numbers", async () => {
    const { user } = open();
    await user.type(line(), "Cut the cost of hiring");
    await user.click(screen.getByRole("button", { name: "Add a target" }));
    await user.click(send());
    expect(screen.getByText("Name what is being measured.")).toBeVisible();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Set the number you are aiming at.",
    );
    expect(state.createGoal).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText("What is counted?"), "Cost per hire");
    await user.clear(screen.getByLabelText("From"));
    await user.type(screen.getByLabelText("From"), "500");
    await user.type(screen.getByLabelText("To"), "300");
    await user.click(send());
    expect(state.addKeyResult).toHaveBeenCalledWith("g-new", {
      label: "Cost per hire",
      startValue: "500",
      targetValue: "300",
      lowerIsBetter: true,
    });
  });

  it("can be done or not done instead of a number", async () => {
    const { user } = open();
    await user.type(line(), "Write the on-call guide");
    await user.click(screen.getByRole("button", { name: "Add a target" }));
    await user.selectOptions(screen.getByLabelText("Target"), "DONE");
    await user.type(
      screen.getByLabelText("What does done mean?"),
      "Agreed by the team",
    );
    await user.click(send());
    expect(state.addKeyResult).toHaveBeenCalledWith("g-new", {
      kind: "DONE",
      label: "Agreed by the team",
    });
  });

  it("is kept as a draft without being sent", async () => {
    const { user } = open();
    await user.type(line(), "Fill the two Lagos roles");
    await user.click(screen.getByRole("button", { name: "Save as a draft" }));
    expect(state.createGoal).toHaveBeenCalledTimes(1);
    expect(state.submit).not.toHaveBeenCalled();
    expect(
      screen.getByRole("heading", {
        name: '"Fill the two Lagos roles" is saved as a draft',
      }),
    ).toBeInTheDocument();
  });

  it("starts under the objective it was opened from", async () => {
    state.goals = [
      madeGoal({
        id: "g-company",
        title: "Grow the business",
        level: "company",
        ownerId: null,
        ownerName: null,
        approval: "AGREED",
      }),
    ];
    const { user } = open({ parent: "g-company" });
    expect(screen.getByLabelText("Supports")).toHaveValue("g-company");
    await user.type(line(), "Open the Abuja office");
    await user.click(send());
    expect(state.createGoal.mock.calls[0]?.[0]).toMatchObject({
      parentId: "g-company",
    });
  });
});

describe("several in one go", () => {
  it("adds a line on Enter, and sends them all with what they share", async () => {
    const { user } = open();
    await user.type(line(), "Fill the two Lagos roles{Enter}");
    expect(line("Objective 2")).toHaveFocus();
    await user.keyboard("Cut hiring time to 30 days");
    expect(
      screen.getByRole("heading", { name: "For all of them" }),
    ).toBeInTheDocument();
    await user.click(send("Send 2 to be agreed"));
    expect(state.createGoal.mock.calls.map(([body]) => body)).toEqual([
      {
        title: "Fill the two Lagos roles",
        dueQuarter: "2026-Q4",
        reviewCycleId: "c-h2",
      },
      {
        title: "Cut hiring time to 30 days",
        dueQuarter: "2026-Q4",
        reviewCycleId: "c-h2",
      },
    ]);
    expect(state.submit).toHaveBeenCalledTimes(2);
    expect(
      screen.getByRole("heading", { name: "2 objectives sent to be agreed" }),
    ).toBeInTheDocument();
  });

  it("turns a pasted list into one line each", async () => {
    const { user } = open();
    await user.click(line());
    await user.paste("- One thing\n- Another thing\n\n3. A third thing");
    expect(
      ["Objective 1", "Objective 2", "Objective 3"].map(
        (name) => (line(name) as HTMLInputElement).value,
      ),
    ).toEqual(["One thing", "Another thing", "A third thing"]);
    expect(listOf("a plain title")).toEqual(["a plain title"]);
  });

  it("leaves an empty line out, and a removed one", async () => {
    const { user } = open();
    await user.click(line());
    await user.paste("First thing\nSecond thing\nThird thing");
    await user.click(screen.getByRole("button", { name: "Add another" }));
    await user.click(
      screen.getByRole("button", { name: "Remove objective 2" }),
    );
    await user.click(send("Send 2 to be agreed"));
    expect(state.createGoal.mock.calls.map(([body]) => body.title)).toEqual([
      "First thing",
      "Third thing",
    ]);
  });

  it("does not write one twice when something further down is refused", async () => {
    state.createGoal = vi
      .fn()
      .mockResolvedValueOnce(madeGoal({ id: "g-1", title: "First thing" }))
      .mockRejectedValueOnce(new Error("Network down"))
      .mockResolvedValueOnce(madeGoal({ id: "g-2", title: "Second thing" }));
    const { user } = open();
    await user.click(line());
    await user.paste("First thing\nSecond thing");
    await user.click(send("Send 2 to be agreed"));
    expect(screen.getByRole("alert")).toBeInTheDocument();
    /* Written, so there is nothing left to change on that line. */
    expect(line("Objective 1")).toBeDisabled();
    expect(line("Objective 2")).toBeEnabled();
    await user.click(send("Send 2 to be agreed"));
    expect(state.createGoal).toHaveBeenCalledTimes(3);
    expect(state.submit.mock.calls).toEqual([["g-1"], ["g-2"]]);
  });

  it("does not make the objective twice when its target failed", async () => {
    state.addKeyResult = vi
      .fn()
      .mockRejectedValueOnce(new Error("Network down"))
      .mockResolvedValueOnce({});
    const { user } = open();
    await user.type(line(), "Fill the two Lagos roles");
    await user.click(screen.getByRole("button", { name: "Add a target" }));
    await user.type(screen.getByLabelText("What is counted?"), "Offers");
    await user.type(screen.getByLabelText("To"), "2");
    await user.click(send());
    expect(screen.getByRole("alert")).toHaveTextContent(
      /The objective is saved as a draft, but its target is not/,
    );
    expect(state.submit).not.toHaveBeenCalled();
    await user.click(send());
    expect(state.createGoal).toHaveBeenCalledTimes(1);
    expect(state.addKeyResult).toHaveBeenCalledTimes(2);
    expect(state.submit).toHaveBeenCalledTimes(1);
  });
});

describe("whose it is", () => {
  it("offers HR everybody it can be, starting on their own", () => {
    state.permissions = new Set(["EDIT_RECORDS"]);
    state.employeeId = "emp-hr";
    open();
    expect(options("Whose")).toEqual(
      expect.arrayContaining([
        "Mine",
        "The whole company",
        "Engineering",
        "Finance",
      ]),
    );
    expect(screen.getByLabelText("Whose")).toHaveValue("me");
  });

  it("offers a department head their department and their people, and nobody else's", async () => {
    const { user } = open();
    expect(options("Whose")).toEqual([
      "Mine",
      "Engineering",
      "Tunde Bello · Analyst",
    ]);
    await user.selectOptions(screen.getByLabelText("Whose"), "person:eng-1");
    await user.type(line(), "Ship the payments rebuild");
    await user.click(send());
    expect(state.createGoal.mock.calls[0]?.[0]).toMatchObject({
      ownerId: "eng-1",
    });
  });

  it("asks a plain employee nothing about whose it is", () => {
    state.employeeId = "emp-plain";
    state.departments = [];
    state.people = [];
    open();
    expect(screen.queryByLabelText("Whose")).not.toBeInTheDocument();
  });

  it("starts on the department it was opened from", async () => {
    const { user } = open({ department: "d-eng" });
    expect(screen.getByLabelText("Whose")).toHaveValue("dept:d-eng");
    /* A shared one may be in no appraisal. */
    expect(screen.getByLabelText("Counts in")).toHaveValue("");
    await user.type(line(), "Hold availability at 99.9%");
    await user.click(send());
    expect(state.createGoal.mock.calls[0]?.[0]).toMatchObject({
      ownerId: null,
      departmentId: "d-eng",
    });
  });
});

describe("the appraisal it counts in", () => {
  it("offers only the ones still taking objectives", () => {
    open();
    expect(options("Counts in")).toEqual(["H2 2026 Appraisal"]);
  });

  it("starts on the one asked for in the address, and ignores one that is closed", () => {
    state.cycles = [Q1, { ...Q1, id: "c-q2", name: "Q2 2027 Appraisal" }];
    const first = open({ period: "c-q2" });
    expect(screen.getByLabelText("Counts in")).toHaveValue("c-q2");
    first.unmount();
    open({ period: "gone" });
    expect(screen.getByLabelText("Counts in")).toHaveValue("");
  });

  it("holds a personal objective to one when several are open", async () => {
    state.cycles = [Q1, { ...Q1, id: "c-q2", name: "Q2 2027 Appraisal" }];
    const { user } = open();
    await user.type(line(), "Fill the two Lagos roles");
    await user.click(send());
    expect(
      screen.getByText("Choose the appraisal it counts in."),
    ).toBeInTheDocument();
    expect(state.createGoal).not.toHaveBeenCalled();
  });

  it("says so when none is open, and still sends", async () => {
    state.cycles = [DONE];
    const { user } = open();
    expect(screen.queryByLabelText("Counts in")).not.toBeInTheDocument();
    expect(
      screen.getByText(/No appraisal is taking objectives yet/),
    ).toBeInTheDocument();
    await user.type(line(), "Fill the two Lagos roles");
    await user.click(send());
    expect(state.submit).toHaveBeenCalledTimes(1);
  });

  it("waits for the periods before writing, so it is not filed in none", () => {
    state.cycles = [];
    state.periodsLoading = true;
    const { rerender } = open();
    expect(send()).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Save as a draft" }),
    ).toBeDisabled();
    state.cycles = [H2];
    state.periodsLoading = false;
    rerender(page());
    expect(send()).toBeEnabled();
  });
});

describe("what was typed, kept if they leave", () => {
  it("carries on with every line, and Start again clears them", async () => {
    const first = open();
    await first.user.click(line());
    await first.user.paste("First thing\nSecond thing");
    first.unmount();

    const second = open();
    await act(async () => {});
    expect(line("Objective 1")).toHaveValue("First thing");
    expect(line("Objective 2")).toHaveValue("Second thing");
    await second.user.click(
      screen.getByRole("button", { name: "Start again" }),
    );
    expect(line()).toHaveValue("");
    second.unmount();

    open();
    await act(async () => {});
    expect(line()).toHaveValue("");
  });

  it("lets go of a period that has closed since", async () => {
    state.cycles = [Q1, { ...Q1, id: "c-q2", name: "Q2 2027 Appraisal" }];
    const first = open();
    await first.user.type(line(), "First thing");
    await first.user.selectOptions(screen.getByLabelText("Counts in"), "c-q1");
    first.unmount();

    state.cycles = [H2];
    open();
    await act(async () => {});
    expect(screen.getByLabelText("Counts in")).toHaveValue("c-h2");
  });

  it("is thrown away once it is written", async () => {
    const first = open();
    await first.user.type(line(), "First thing");
    await first.user.click(send());
    first.unmount();
    open();
    await act(async () => {});
    expect(line()).toHaveValue("");
    expect(screen.queryByText(/Carried on/)).not.toBeInTheDocument();
  });
});

describe("the one line under the buttons", () => {
  it("counts what has no target", () => {
    const facts = { many: 3, untargeted: 0, uncounted: false };
    expect(countsLine(facts)).toBe("");
    expect(countsLine({ ...facts, untargeted: 1 })).toBe(
      "1 has no target yet.",
    );
    expect(countsLine({ ...facts, untargeted: 3 })).toBe(
      "None has a target yet.",
    );
  });

  it("names who has it now, and says when nobody was asked", () => {
    const people = [{ id: "m-1", fullName: "Ada Obi" }];
    expect(
      sentCopy([{ title: "One" }], [{ sentTo: ["m-1"] }], people).lead,
    ).toBe("Sent to Ada Obi to agree.");
    expect(sentCopy([{ title: "One" }], [{ sentTo: [] }], people).lead).toMatch(
      /Nobody else was asked/,
    );
  });
});

describe("changing one that was declined", () => {
  const declined = () =>
    madeGoal({
      id: "g-declined",
      title: "Fill the two Lagos roles",
      approval: "NEEDS_REVISION",
      approvalLabel: "Sent back",
      approvalNote: "Two is too few; the plan says three.",
      keyResults: [
        {
          id: "kr-1",
          label: "Offers accepted",
          kind: "NUMBER",
          unit: null,
          startValue: "0",
          targetValue: "2",
          currentValue: "0",
          lowerIsBetter: false,
        } as unknown as ApiGoal["keyResults"][number],
      ],
    });
  const openEdit = () => {
    const user = userEvent.setup();
    return { user, ...render(<ChangeObjective id="g-declined" back={BACK} />) };
  };

  it("opens on what was sent, with the feedback above it", async () => {
    state.fetchGoal = vi.fn().mockResolvedValue(declined());
    openEdit();
    await waitFor(() => expect(line()).toHaveValue("Fill the two Lagos roles"));
    expect(
      screen.getByText("Two is too few; the plan says three."),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Whose")).not.toBeInTheDocument();
  });

  it("sends only what changed, then sends it to be agreed again", async () => {
    state.fetchGoal = vi.fn().mockResolvedValue(declined());
    const { user } = openEdit();
    const target = await screen.findByLabelText("To");
    await user.clear(target);
    await user.type(target, "3");
    await user.click(send());
    expect(state.createGoal).not.toHaveBeenCalled();
    expect(state.updateGoal).not.toHaveBeenCalled();
    expect(state.updateKeyResult).toHaveBeenCalledWith("kr-1", {
      targetValue: "3",
    });
    expect(state.submit).toHaveBeenCalledWith("g-declined");
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: '"Fill the two Lagos roles" is waiting to be agreed',
      }),
    ).toBeInTheDocument();
  });

  it("saves the change without sending it, and says it stays declined", async () => {
    state.fetchGoal = vi.fn().mockResolvedValue(declined());
    const { user } = openEdit();
    await screen.findByLabelText("To");
    await user.clear(line());
    await user.type(line(), "Fill the three Lagos roles");
    await user.click(
      screen.getByRole("button", { name: "Save without sending" }),
    );
    expect(state.updateGoal).toHaveBeenCalledWith("g-declined", {
      title: "Fill the three Lagos roles",
    });
    expect(state.submit).not.toHaveBeenCalled();
    expect(
      screen.getByText("It stays declined until it is sent again."),
    ).toBeInTheDocument();
  });

  it("does not offer to change one that is agreed", async () => {
    state.fetchGoal = vi.fn().mockResolvedValue(
      madeGoal({
        id: "g-declined",
        approval: "AGREED",
        approvalLabel: "Agreed",
        targetFrozen: true,
      }),
    );
    openEdit();
    expect(
      await screen.findByText("This objective cannot be changed here"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });
});

describe("the rules, as data", () => {
  const draft = (over: Partial<ObjectiveDraft> = {}): ObjectiveDraft => ({
    ...BLANK_OBJECTIVE,
    title: "Ship the payments rebuild",
    level: "person",
    ...over,
  });
  const context = { reviewCycleId: "", openPeriods: 1 };

  it("files a company objective as nobody's, a department's under the department, and one's own with no owner", () => {
    const where = { reviewCycleId: "", quarter: "2026-Q4" };
    expect(goalBodyOf(draft({ level: "company" }), where)).toEqual({
      title: "Ship the payments rebuild",
      dueQuarter: "2026-Q4",
      ownerId: null,
    });
    expect(
      goalBodyOf(draft({ level: "department", departmentId: "d-eng" }), where),
    ).toMatchObject({ ownerId: null, departmentId: "d-eng" });
    expect(goalBodyOf(draft({ personId: "me" }), where)).not.toHaveProperty(
      "ownerId",
    );
    expect(goalBodyOf(draft({ personId: "eng-1" }), where)).toMatchObject({
      ownerId: "eng-1",
    });
  });

  it("asks a personal objective for a period and leaves a shared one free", () => {
    expect(stepProblems("period", draft(), context).period).toBeDefined();
    expect(
      stepProblems("period", draft({ level: "department" }), context).period,
    ).toBeUndefined();
    expect(
      stepProblems("period", draft(), { ...context, openPeriods: 0 }).period,
    ).toBeUndefined();
  });

  it("sends a done-or-not target as its words alone, and none for later", () => {
    expect(
      keyResultBodyOf(draft({ target: "DONE", label: "Both hired" })),
    ).toEqual({ kind: "DONE", label: "Both hired" });
    expect(keyResultBodyOf(draft({ target: "LATER" }))).toBeNull();
  });

  it("offers only the rungs the API accepts", () => {
    expect(
      levelsOffered({
        canSetCompanyWide: false,
        departments: [],
        hasStaffRecord: true,
        leadsAnybody: false,
      }),
    ).toEqual(["person"]);
    expect(
      periodsTakingObjectives([DONE, LATE, H2, Q1]).map((one) => one.id),
    ).toEqual(["c-h2", "c-q1"]);
  });

  it("goes back only to an Objectives address", () => {
    expect(safeBack("/performance/kpis?scope=team")).toBe(
      "/performance/kpis?scope=team",
    );
    expect(safeBack("https://evil.example")).toBe("/performance/kpis");
    expect(safeBack("//evil.example/performance/kpis")).toBe(
      "/performance/kpis",
    );
    expect(safeBack("/performance/kpis/new")).toBe("/performance/kpis");
    expect(newObjectiveHref({ parent: "g-1", back: "/performance/kpis" })).toBe(
      "/performance/kpis/new?parent=g-1&back=%2Fperformance%2Fkpis",
    );
    expect(draftIsBlank(BLANK_OBJECTIVE)).toBe(true);
  });
});

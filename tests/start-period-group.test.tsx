import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Making a period can limit who it is for to a group: only the people who lead others, chosen job roles,
 * chosen teams, beside the departments. It is asked only where the server has already shown it supports it
 * (a server that sends the group on any period), because a choice a server may drop would look saved and
 * change nothing. Nothing is sent for a choice that was not made.
 */

const createCycle = vi.fn<(...args: unknown[]) => Promise<unknown>>(
  async () => ({
    id: "new",
    name: "Q1 2026",
  }),
);
const state = vi.hoisted(() => ({
  cycles: [] as {
    id: string;
    name: string;
    questionCount: number;
    appraiseManagersOnly?: boolean;
    jobRoleIds?: string[];
    teamIds?: string[];
  }[],
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/permissions", () => ({ useCan: () => true }));
vi.mock("@/lib/store/features", () => ({
  useFeatures: () => ({ loading: false, appraisals: true }),
}));
vi.mock("@/lib/store/departments", () => ({
  useDepartments: () => ({
    flat: [{ id: "d1", name: "Engineering" }],
    loading: false,
    error: null,
  }),
}));
vi.mock("@/lib/store/ai", () => ({
  useAssistantAvailable: () => ({ available: false, loading: false }),
}));
vi.mock("@/lib/store/session", () => ({
  useOrgTimezone: () => "Africa/Lagos",
}));
vi.mock("@/lib/store/job-roles", () => ({
  useJobRoles: () => ({
    roles: [
      { id: "r1", title: "Engineer", archived: false },
      { id: "r2", title: "Retired role", archived: true },
    ],
  }),
}));
vi.mock("@/lib/store/teams", () => ({
  useTeams: () => ({
    teams: [
      { id: "t1", name: "Platform", archived: false },
      { id: "t2", name: "Closed team", archived: true },
    ],
  }),
}));
vi.mock("@/lib/store/performance", () => ({
  useAppraisals: () => ({ cycles: state.cycles }),
  useCycleMutations: () => ({
    createCycle,
    copyQuestions: vi.fn(),
    addStandardQuestions: vi.fn(),
  }),
}));

const { StartPeriodDialog } =
  await import("@/app/(app)/performance/start-period");

const mount = () =>
  render(<StartPeriodDialog open onClose={vi.fn()} onCreated={vi.fn()} />);
const press = (name: string | RegExp) =>
  userEvent.click(screen.getByRole("button", { name }));
const tick = (name: string | RegExp) =>
  userEvent.click(screen.getByRole("checkbox", { name }));

/** To the scope step: a quarter, the due date, then "Is this for the whole company?". */
const toTheScope = async () => {
  await press("Q1");
  await press("Continue");
  await press("Continue");
};

const lastOptions = (): Record<string, unknown> =>
  (createCycle.mock.calls.at(-1) as unknown[])[2] as Record<string, unknown>;

/** From the scope step to the end: remind, managers, then create. */
const finish = async () => {
  await press("Continue");
  await press("No");
  await press("No");
  await press("Create period");
  await waitFor(() => expect(createCycle).toHaveBeenCalledTimes(1));
};

beforeEach(() => {
  createCycle.mockClear();
  state.cycles = [];
});

describe("where the server sends the group", () => {
  beforeEach(() => {
    state.cycles = [
      {
        id: "e1",
        name: "Earlier",
        questionCount: 0,
        appraiseManagersOnly: false,
        jobRoleIds: [],
        teamIds: [],
      },
    ];
  });

  it("offers 'only some people' and the three choices under it, live job roles and teams only", async () => {
    mount();
    await toTheScope();
    await press("No, only some people");
    expect(
      screen.getByRole("checkbox", { name: /Only people who lead others/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("checkbox", { name: "Engineer" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("checkbox", { name: "Platform" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: "Retired role" })).toBeNull();
    expect(screen.queryByRole("checkbox", { name: "Closed team" })).toBeNull();
  });

  it("says in words what 'leads others' means, and how the choices combine", async () => {
    mount();
    await toTheScope();
    await press("No, only some people");
    expect(
      screen.getByText(
        /anybody somebody reports to, who leads a team, or who heads a department/,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Each choice narrows the others/),
    ).toBeInTheDocument();
  });

  it("will not go on with 'only some people' and nothing chosen, and says why", async () => {
    mount();
    await toTheScope();
    await press("No, only some people");
    await press("Continue");
    expect(
      screen.getByText(/Choose who it is for, or switch to the whole company/),
    ).toBeInTheDocument();
  });

  it("sends each choice that was made, and nothing for one that was not", async () => {
    mount();
    await toTheScope();
    await press("No, only some people");
    await tick(/Only people who lead others/);
    await tick("Platform");
    await finish();
    expect(lastOptions()).toMatchObject({
      appraiseManagersOnly: true,
      teamIds: ["t1"],
    });
    expect(lastOptions()).not.toHaveProperty("jobRoleIds");
    expect(lastOptions()).not.toHaveProperty("departmentIds");
  });

  it("sends the job roles and the departments together when both are chosen", async () => {
    mount();
    await toTheScope();
    await press("No, only some people");
    await tick("Engineering");
    await tick("Engineer");
    await finish();
    expect(lastOptions()).toMatchObject({
      departmentIds: ["d1"],
      jobRoleIds: ["r1"],
    });
    expect(lastOptions()).not.toHaveProperty("appraiseManagersOnly");
  });

  it("sends none of it when the answer goes back to the whole company", async () => {
    mount();
    await toTheScope();
    await press("No, only some people");
    await tick(/Only people who lead others/);
    await press("Yes"); // the whole company, which moves on by itself
    await press("No");
    await press("No");
    await press("Create period");
    await waitFor(() => expect(createCycle).toHaveBeenCalledTimes(1));
    expect(lastOptions()).not.toHaveProperty("appraiseManagersOnly");
    expect(lastOptions()).not.toHaveProperty("jobRoleIds");
    expect(lastOptions()).not.toHaveProperty("teamIds");
  });
});

describe("where the server does not say", () => {
  it("is asked only about departments, exactly as before, and sends none of the three", async () => {
    state.cycles = [{ id: "e1", name: "Earlier", questionCount: 0 }];
    mount();
    await toTheScope();
    await press("No, some departments");
    expect(
      screen.queryByRole("checkbox", { name: /Only people who lead others/ }),
    ).toBeNull();
    expect(screen.queryByRole("checkbox", { name: "Engineer" })).toBeNull();
    await tick("Engineering");
    await finish();
    expect(lastOptions()).toMatchObject({ departmentIds: ["d1"] });
    expect(lastOptions()).not.toHaveProperty("appraiseManagersOnly");
  });
});

describe("the HR manager and the Owner, who a period leaves out unless told otherwise", () => {
  beforeEach(() => {
    state.cycles = [
      {
        id: "e1",
        name: "Earlier",
        questionCount: 0,
        appraiseManagersOnly: false,
        jobRoleIds: [],
        teamIds: [],
      },
    ];
  });

  it("offers both, off, wherever the dialog narrows the period, with the reason they are left out", async () => {
    mount();
    await toTheScope();
    await press("No, only some people");
    expect(
      screen.getByRole("checkbox", {
        name: "Appraise the HR manager in this period",
      }),
    ).not.toBeChecked();
    expect(
      screen.getByRole("checkbox", {
        name: "Appraise the Owner in this period",
      }),
    ).not.toBeChecked();
    expect(
      screen.getByText(/Whoever is left out still appraises their own team/),
    ).toBeInTheDocument();
  });

  it("does not offer them for the whole company", async () => {
    mount();
    await toTheScope();
    expect(
      screen.queryByRole("checkbox", { name: /Appraise the HR manager/ }),
    ).toBeNull();
  });

  it("offers them for departments only too, where the server sends no group", async () => {
    state.cycles = [{ id: "e1", name: "Earlier", questionCount: 0 }];
    mount();
    await toTheScope();
    await press("No, some departments");
    expect(
      screen.getByRole("checkbox", { name: /Appraise the HR manager/ }),
    ).toBeInTheDocument();
  });

  it("makes an HR round: the job role and the HR manager are sent together", async () => {
    mount();
    await toTheScope();
    await press("No, only some people");
    await tick("Engineer");
    await tick("Appraise the HR manager in this period");
    await finish();
    expect(lastOptions()).toMatchObject({
      jobRoleIds: ["r1"],
      appraiseHrManager: true,
    });
    expect(lastOptions()).not.toHaveProperty("appraiseOwner");
  });

  it("sends the Owner on its own, and never a false", async () => {
    mount();
    await toTheScope();
    await press("No, only some people");
    await tick("Engineer");
    await tick("Appraise the Owner in this period");
    await finish();
    expect(lastOptions()).toMatchObject({ appraiseOwner: true });
    expect(lastOptions()).not.toHaveProperty("appraiseHrManager");
  });

  it("is not a limit of its own: with only a switch ticked, Continue goes nowhere", async () => {
    mount();
    await toTheScope();
    await press("No, only some people");
    await tick("Appraise the HR manager in this period");
    await press("Continue");
    expect(screen.getByRole("alert")).toHaveTextContent(/Choose who it is for/);
    expect(
      screen.getByRole("heading", { name: "Is this for the whole company?" }),
    ).toBeInTheDocument();
  });

  it("starts from nothing again when 'No' is chosen after the whole company was", async () => {
    mount();
    await toTheScope();
    await press("No, only some people");
    await tick("Appraise the HR manager in this period");
    await press("Yes"); // moves on to the reminders
    await press("Back");
    await press("No, only some people");
    expect(
      screen.getByRole("checkbox", {
        name: "Appraise the HR manager in this period",
      }),
    ).not.toBeChecked();
  });

  it("sends neither when the answer goes back to the whole company", async () => {
    mount();
    await toTheScope();
    await press("No, only some people");
    await tick("Appraise the HR manager in this period");
    await press("Yes");
    await press("No");
    await press("No");
    await press("Create period");
    await waitFor(() => expect(createCycle).toHaveBeenCalledTimes(1));
    expect(lastOptions()).not.toHaveProperty("appraiseHrManager");
    expect(lastOptions()).not.toHaveProperty("appraiseOwner");
  });
});

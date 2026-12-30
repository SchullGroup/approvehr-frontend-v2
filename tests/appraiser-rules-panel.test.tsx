import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import type { ApiAppraiserRule } from "@/lib/api/performance";
import { AppraiserRulesPanel } from "@/components/performance/appraiser-rules-panel";

/**
 * Rules for groups: who appraises everybody in a team, a job role or a department.
 *
 * The server decides who a rule reaches, whether two disagree and who may change one; this card draws what it
 * says and offers a button only to somebody who may press it. What is under test is what a reader is told
 * and what a press sends: the group and the whole set, an empty set to remove, and nothing at all for a
 * server that has no rules yet (which is not the same as having none).
 */

const state = vi.hoisted(() => ({
  available: true,
  rules: [] as unknown[] | null,
  canManage: true,
  setRule: vi.fn(),
  reload: vi.fn(),
}));

vi.mock("@/lib/store/performance", () => ({
  useStandingAppraiserMutations: () => ({
    editable: true,
    refusal: "",
    setStanding: vi.fn(),
    setRule: state.setRule,
  }),
}));
vi.mock("@/lib/permissions", () => ({
  useCan: () => state.canManage,
}));
vi.mock("@/lib/store/teams", () => ({
  useTeams: () => ({
    teams: [
      { id: "t1", name: "Platform", archived: false },
      { id: "t2", name: "Payments", archived: false },
      { id: "t3", name: "Old", archived: true },
    ],
  }),
}));
vi.mock("@/lib/store/job-roles", () => ({
  useJobRoles: () => ({
    roles: [{ id: "r1", title: "Engineer", archived: false }],
  }),
}));
vi.mock("@/lib/store/departments", () => ({
  useDepartments: () => ({ flat: [{ id: "d1", name: "Sales" }] }),
}));
const people = [
  { id: "ngozi", firstName: "Ngozi", lastName: "Eze", jobTitle: "Lead" },
  { id: "cleo", firstName: "Cleo", lastName: "Ade", jobTitle: "Head" },
];
vi.mock("@/lib/store/employees-api", () => ({
  useEmployeeDirectory: () => ({ employees: people, people, loading: false }),
}));
vi.mock("@/lib/store/features", async (original) => ({
  ...(await original<typeof import("@/lib/store/features")>()),
  useFeatureSettings: () => ({ workInAnswers: false }),
}));
vi.mock("@/lib/store/shared-projects", () => ({
  useSharedProjects: () => ({ colleagues: null, loading: false }),
}));

const rule = (over: Partial<ApiAppraiserRule> = {}): ApiAppraiserRule => ({
  kind: "TEAM",
  scopeId: "t1",
  scopeName: "Platform",
  label: "the Platform team",
  archived: false,
  appraisers: [
    {
      appraiserId: "ngozi",
      appraiserName: "Ngozi Eze",
      jobTitle: "Lead",
      role: "LINE_MANAGER",
      roleLabel: "Line manager",
      weightBp: 10_000,
      note: null,
      unavailable: false,
    },
  ],
  members: 5,
  usedFor: 3,
  conflicts: 0,
  ...over,
});

beforeEach(() => {
  state.available = true;
  state.rules = [rule()];
  state.canManage = true;
  state.setRule = vi.fn().mockResolvedValue({});
  state.reload = vi.fn();
});

const open = () =>
  render(
    <ToastProvider>
      <AppraiserRulesPanel
        read={{
          rules: state.rules as ApiAppraiserRule[] | null,
          loading: false,
          error: null,
          available: state.available,
          reload: state.reload,
        }}
      />
    </ToastProvider>,
  );

/** One of the two things in a rule's own menu. */
const choose = async (name: "Change" | "Remove") => {
  await userEvent.click(
    screen.getByRole("button", { name: "More actions for Platform" }),
  );
  await userEvent.click(await screen.findByRole("menuitem", { name }));
};

describe("what it says", () => {
  it("draws nothing for a server with no rules: that is not the same as none", () => {
    state.available = false;
    state.rules = null;
    const { container } = open();
    expect(container.textContent).toBe("");
  });

  it("says there are no rules, once the server has said so", () => {
    state.rules = [];
    open();
    expect(screen.getByText(/No rules yet/)).toBeTruthy();
  });

  it("lists a rule with its kind, its group, its appraiser and who it is the rule for", () => {
    open();
    expect(screen.getByText("Team")).toBeTruthy();
    expect(screen.getByText("Platform")).toBeTruthy();
    expect(screen.getByText("Ngozi Eze")).toBeTruthy();
    expect(screen.getByText("3 of 5")).toBeTruthy();
  });

  it("says the share of each when several appraisers share the mark", () => {
    state.rules = [
      rule({
        appraisers: [
          { ...rule().appraisers[0]!, weightBp: 6_000 },
          {
            ...rule().appraisers[0]!,
            appraiserId: "cleo",
            appraiserName: "Cleo Ade",
            weightBp: 4_000,
          },
        ],
      }),
    ];
    open();
    expect(screen.getByText("Ngozi Eze 60%, Cleo Ade 40%")).toBeTruthy();
  });

  it("does not say 'of' when the rule is the one for everybody it reaches", () => {
    state.rules = [rule({ members: 1, usedFor: 1 })];
    open();
    expect(screen.getByRole("cell", { name: "1" })).toBeTruthy();
  });

  it("marks two rules that disagree about somebody, in words", () => {
    state.rules = [rule({ conflicts: 2 })];
    open();
    expect(
      screen.getByRole("button", {
        name: /2 people in it are also covered by a rule that names different appraisers/,
      }),
    ).toBeTruthy();
  });

  it("marks a rule whose group was archived and one that names somebody who has left", () => {
    state.rules = [
      rule({
        archived: true,
        appraisers: [{ ...rule().appraisers[0]!, unavailable: true }],
      }),
    ];
    open();
    const mark = screen.getByRole("button", { name: /has been archived/ });
    expect(mark.getAttribute("aria-label") ?? mark.textContent).toContain(
      "Ngozi Eze has left",
    );
  });

  it("marks nothing on a rule with nothing wrong", () => {
    open();
    expect(
      screen.queryByRole("button", { name: /archived|has left|also covered/ }),
    ).toBeNull();
  });
});

describe("who may press", () => {
  it("offers nothing to change to somebody without the settings permission", () => {
    state.canManage = false;
    open();
    expect(screen.queryByRole("button", { name: "Add a rule" })).toBeNull();
    expect(screen.queryByRole("button", { name: /More actions/ })).toBeNull();
    expect(screen.getByText("Platform")).toBeTruthy();
  });
});

describe("changing and removing", () => {
  it("removes a rule only after asking, by sending an empty set for that group", async () => {
    open();
    await choose("Remove");
    expect(state.setRule).not.toHaveBeenCalled();
    expect(
      await screen.findByText(/Remove the rule for Platform\?/),
    ).toBeTruthy();
    await userEvent.click(
      screen.getByRole("button", { name: "Remove the rule" }),
    );
    await waitFor(() =>
      expect(state.setRule).toHaveBeenCalledWith("TEAM", "t1", []),
    );
    await waitFor(() => expect(state.reload).toHaveBeenCalled());
  });

  it("changes a rule from what it has now and sends the whole set for that group", async () => {
    open();
    await choose("Change");
    expect(
      await screen.findByText("Who appraises the Platform team"),
    ).toBeTruthy();
    await userEvent.click(
      screen.getByRole("button", { name: "Save the rule" }),
    );
    await waitFor(() =>
      expect(state.setRule).toHaveBeenCalledWith("TEAM", "t1", [
        { appraiserId: "ngozi", role: "LINE_MANAGER", weightBp: 10_000 },
      ]),
    );
    await waitFor(() => expect(state.reload).toHaveBeenCalled());
  });
});

describe("adding", () => {
  it("sends nothing until a group is chosen, and says which when Save is pressed", async () => {
    state.rules = [];
    open();
    await userEvent.click(screen.getByRole("button", { name: "Add a rule" }));
    await userEvent.click(
      await screen.findByRole("button", { name: "Add the rule" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Choose the team this rule is for.",
    );
    expect(state.setRule).not.toHaveBeenCalled();
  });

  it("offers only groups in use that have no rule yet", async () => {
    open();
    await userEvent.click(screen.getByRole("button", { name: "Add a rule" }));
    const group = await screen.findByLabelText(/^Team/);
    const names = within(group)
      .getAllByRole("option")
      .map((option) => option.textContent);
    expect(names).toContain("Payments");
    expect(names).not.toContain("Platform");
    expect(names).not.toContain("Old");
  });

  it("changes the groups on offer with the kind, and clears the one chosen", async () => {
    state.rules = [];
    open();
    await userEvent.click(screen.getByRole("button", { name: "Add a rule" }));
    await userEvent.selectOptions(await screen.findByLabelText(/^Team/), "t1");
    await userEvent.selectOptions(
      screen.getByLabelText(/Kind of group/),
      "JOB_ROLE",
    );
    await userEvent.click(screen.getByRole("button", { name: "Add the rule" }));
    expect(
      screen.getByText("Choose the job role this rule is for."),
    ).toBeTruthy();
    const group = screen.getByLabelText(/^Job role/);
    expect(
      within(group)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toContain("Engineer");
  });

  it("sends the group, the kind and the whole set", async () => {
    state.rules = [];
    open();
    await userEvent.click(screen.getByRole("button", { name: "Add a rule" }));
    await userEvent.selectOptions(await screen.findByLabelText(/^Team/), "t2");
    await userEvent.selectOptions(
      screen.getByRole("combobox", { name: /Appraiser/ }),
      "ngozi",
    );
    await userEvent.click(screen.getByRole("button", { name: "Add the rule" }));
    await waitFor(() =>
      expect(state.setRule).toHaveBeenCalledWith("TEAM", "t2", [
        { appraiserId: "ngozi", role: "LINE_MANAGER", weightBp: 10_000 },
      ]),
    );
  });
});

describe("the pointer to where the two choices about rules are made", () => {
  it("says where, with a link, to somebody who can change settings", () => {
    open();
    expect(
      screen.getByText(
        /Whether a department's rule covers the departments below it/,
      ),
    ).toBeTruthy();
    const link = screen.getByRole("link", { name: "Appraisal scoring" });
    expect(link).toHaveAttribute(
      "href",
      "/settings/performance?tab=appraisers",
    );
  });

  it("is not drawn for somebody who cannot change settings: a link to a page they cannot use is a dead control", () => {
    state.canManage = false;
    open();
    expect(
      screen.queryByRole("link", { name: "Appraisal scoring" }),
    ).toBeNull();
    expect(
      screen.queryByText(
        /Whether a department's rule covers the departments below it/,
      ),
    ).toBeNull();
  });

  it("is drawn with no rules too, because the choices decide what the first rule will do", () => {
    state.rules = [];
    open();
    expect(
      screen.getByRole("link", { name: "Appraisal scoring" }),
    ).toBeTruthy();
  });
});

import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiGoal } from "@/lib/api/performance";
import { ApiError } from "@/lib/api/client";
import { ToastProvider } from "@/components/ui";

/**
 * Objectives: one line of facts, then large cards (the owner's design), then the
 * same objectives as a table that is searched and sorted inside a department as
 * well as across them. Who sees which list, the way to add some, asking
 * everyone, and the queue of the ones to agree.
 */

const state = vi.hoisted(() => ({
  goals: [] as ApiGoal[],
  departments: [] as { id: string; name: string }[],
  queue: [] as ApiGoal[],
  could: true,
  editable: true,
  canUpload: true,
  permissions: new Set<string>(),
  isManager: false,
  cycles: [] as { id: string; name: string; stage: string }[],
  appraisals: true,
  notify: vi.fn(),
  redirect: vi.fn(),
  listeners: new Set<() => void>(),
}));

vi.mock("next/navigation", async () => {
  const { useSyncExternalStore } = await import("react");
  const push = vi.fn();
  return {
    redirect: state.redirect,
    useRouter: () => ({ push, replace: vi.fn() }),
    usePathname: () => "/performance/kpis",
    useSearchParams: () =>
      new URLSearchParams(
        useSyncExternalStore(
          (listener) => {
            state.listeners.add(listener);
            return () => state.listeners.delete(listener);
          },
          () => window.location.search,
        ),
      ),
  };
});
vi.mock("@/lib/permissions", () => ({
  useCan: (permission: string) => state.permissions.has(permission),
  useIsManager: () => state.isManager,
}));
vi.mock("@/lib/store/session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/store/session")>()),
  useSession: () => ({
    employeeId: "ada",
    actingId: "ada",
    isConnected: true,
  }),
  useOrgTimezone: () => "Africa/Lagos",
}));
vi.mock("@/lib/store/departments", () => ({
  useDepartments: () => ({
    flat: state.departments,
  }),
  useHeadedDepartmentIds: () => new Set<string>(),
}));
vi.mock("@/lib/store/employees-api", () => ({
  useEmployeeDirectory: () => ({
    employees: [],
    people: [
      { id: "ada", fullName: "Ada Eze", departmentId: "fin" },
      { id: "tunde", fullName: "Tunde Bello", departmentId: "eng" },
    ],
    loading: false,
  }),
}));
vi.mock("@/lib/store/features", () => ({
  useFeatures: () => ({
    projects: false,
    appraisals: state.appraisals,
    loading: false,
  }),
}));
vi.mock("@/app/(app)/performance/kpis/import/access", () => ({
  useCanUploadObjectives: () => state.canUpload,
}));
vi.mock("@/components/performance/completed-work", () => ({
  CompletedWork: () => null,
}));
vi.mock("@/lib/store/performance", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/store/performance")>()),
  useKpis: () => ({
    goals: state.goals,
    loading: false,
    error: null,
    source: "api",
    reload: vi.fn(),
  }),
  useKpiMutations: () => ({ editable: state.editable }),
  useObjectiveMutations: () => ({}),
  useObjectiveApprovals: () => ({
    queue: state.queue,
    loading: false,
    error: null,
    source: "api",
    couldHaveQueue: state.could,
    reload: vi.fn(),
  }),
  useAppraisals: () => ({ cycles: state.cycles, loading: false }),
  useCycleMutations: () => ({ notifyObjectives: state.notify }),
}));

const { KpisScreen, agreeLabel } =
  await import("@/app/(app)/performance/kpis/kpis-screen");

const goal = (id: string, over: Partial<ApiGoal> = {}): ApiGoal =>
  ({
    id,
    title: id,
    description: null,
    ownerId: "ada",
    ownerName: "Ada Eze",
    departmentId: null,
    departmentName: null,
    level: "personal",
    companyWide: false,
    parentId: null,
    parentTitle: null,
    status: "ON_TRACK",
    progress: 40,
    measuredProgress: 40,
    keyResults: [],
    approval: "AGREED",
    approvalLabel: "Agreed",
    revisionCount: 0,
    reviewCycleId: "c-1",
    reviewCycleName: "Q4 Appraisal",
    dueQuarter: "2026-Q4",
    createdAt: "2026-10-21T09:00:00.000Z",
    updatedAt: "2026-10-21T09:00:00.000Z",
    ...over,
  }) as ApiGoal;

const LIST = [
  goal("Close the books"),
  goal("Reconcile the bank", { progress: 10, measuredProgress: 10 }),
  goal("Ship the rebuild", {
    ownerId: "tunde",
    ownerName: "Tunde Bello",
    status: "AT_RISK",
  }),
];

beforeEach(() => {
  /* The browser's own `replaceState`, and Next telling the page about it. */
  const replace = History.prototype.replaceState;
  vi.spyOn(window.history, "replaceState").mockImplementation((...args) => {
    replace.apply(window.history, args);
    act(() => state.listeners.forEach((listener) => listener()));
  });
  window.history.replaceState(null, "", "/performance/kpis");
  state.goals = LIST;
  state.departments = [
    { id: "eng", name: "Engineering" },
    { id: "fin", name: "Finance" },
  ];
  state.queue = [];
  state.could = true;
  state.editable = true;
  state.canUpload = true;
  state.permissions = new Set(["EDIT_RECORDS", "MANAGE_SETTINGS"]);
  state.isManager = true;
  state.cycles = [];
  state.appraisals = true;
  state.notify = vi.fn();
});

const show = (query = "") => {
  window.history.replaceState(null, "", `/performance/kpis${query}`);
  const user = userEvent.setup();
  render(
    <ToastProvider>
      <KpisScreen />
    </ToastProvider>,
  );
  return { user };
};
const titles = () =>
  screen
    .getAllByRole("link")
    .filter((link) =>
      /^\/performance\/kpis\/(?!new|import)/.test(
        link.getAttribute("href") ?? "",
      ),
    )
    .map((link) => link.textContent);
const views = () =>
  within(screen.getByRole("radiogroup", { name: "Whose objectives" }))
    .getAllByRole("radio")
    .map((one) => one.textContent);

describe("the cards", () => {
  it("opens on a card for each department, the company's first", () => {
    show();
    expect(screen.getByText("3 objectives")).toBeInTheDocument();
    expect(
      screen
        .getAllByRole("listitem")
        .map((one) => one.textContent)
        .filter((words) => /objective/.test(words ?? "")),
    ).toEqual([
      expect.stringContaining("Whole companyNo objectives yet"),
      expect.stringContaining("Engineering1 objective"),
      expect.stringContaining("Finance2 objectives"),
    ]);
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("opens a department on its own page, and the browser's Back can close it", async () => {
    state.goals = [
      ...LIST,
      goal("Close the month in three days", {
        ownerId: null,
        ownerName: null,
        level: "department",
        departmentId: "fin",
        departmentName: "Finance",
      }),
    ];
    const pushed = vi.spyOn(window.history, "pushState");
    const { user } = show();
    await user.click(screen.getByRole("button", { name: /Finance/ }));
    expect(pushed).toHaveBeenCalled();
    act(() => state.listeners.forEach((listener) => listener()));
    expect(window.location.search).toBe("?department=fin");
    expect(
      screen.getByRole("heading", { level: 1, name: "Finance" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Department objectives" }),
    ).toBeInTheDocument();
    /* Its people's are a table that still sorts. */
    const people = screen.getByRole("table", {
      name: "Team members' objectives",
    });
    expect(
      within(people)
        .getAllByRole("link")
        .map((one) => one.textContent),
    ).toEqual(["Close the books", "Reconcile the bank"]);
    await user.click(within(people).getByRole("button", { name: /^Progress/ }));
    expect(window.location.search).toContain("sort=progress");
    await user.click(screen.getByRole("button", { name: "All departments" }));
    expect(
      screen.getByRole("heading", { level: 1, name: "Objectives" }),
    ).toBeInTheDocument();
  });

  it("shows the ones a reading counts across every department, as cards", async () => {
    const { user } = show();
    await user.click(screen.getByRole("button", { name: "1 behind" }));
    expect(
      screen.getByRole("link", { name: /Ship the rebuild/ }),
    ).toHaveTextContent("At risk");
    expect(screen.queryByRole("link", { name: /Close the books/ })).toBeNull();
  });

  it("gives somebody who sees no departments their objectives, one card each", async () => {
    state.permissions = new Set();
    state.isManager = false;
    state.could = false;
    state.goals = [
      goal("Close the books"),
      goal("Say what went well", {
        approval: "NEEDS_REVISION",
        approvalLabel: "Declined",
        approvalNote: "Give it a number.",
      }),
    ];
    const { user } = show();
    const card = screen.getByRole("link", { name: /Close the books/ });
    expect(card).toHaveTextContent("40%");
    expect(card).toHaveTextContent("Ada Eze");
    expect(card).toHaveAttribute("href", "/performance/kpis/Close the books");
    expect(
      screen.getByRole("link", { name: /Say what went well/ }),
    ).toHaveTextContent("Give it a number.");
    await user.type(screen.getByPlaceholderText("Find an objective"), "books");
    await waitFor(() =>
      expect(screen.queryByRole("link", { name: /went well/ })).toBeNull(),
    );
    await user.click(screen.getByRole("radio", { name: "Table" }));
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(window.location.search).toContain("view=table");
  });

  it("says one nobody has measured has no reading, rather than 0%", () => {
    state.permissions = new Set();
    state.isManager = false;
    state.goals = [
      goal("Hire two engineers", {
        progress: 0,
        measuredProgress: 0,
        keyResults: [{ id: "k", lastReadAt: null }] as never,
      }),
    ];
    show();
    expect(
      screen.getByRole("link", { name: /Hire two engineers/ }),
    ).toHaveTextContent("No reading yet");
  });

  it("has nothing to group by in a company with no departments", () => {
    state.departments = [];
    show();
    expect(
      screen.getByRole("link", { name: /Ship the rebuild/ }),
    ).toBeInTheDocument();
  });
});

describe("the table", () => {
  it("has every objective under its department", () => {
    show("?view=table");
    expect(screen.getByText("3 objectives")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "2 on track" }),
    ).toBeInTheDocument();
    expect(titles()).toEqual([
      "Ship the rebuild",
      "Close the books",
      "Reconcile the bank",
    ]);
  });

  it("shows the ones a reading counts when it is pressed, and all of them again", async () => {
    const { user } = show("?view=table");
    await user.click(screen.getByRole("button", { name: "1 behind" }));
    expect(titles()).toEqual(["Ship the rebuild"]);
    expect(window.location.search).toBe("?view=table&status=behind");
    await user.click(screen.getByRole("button", { name: "1 behind" }));
    expect(titles()).toHaveLength(3);
  });

  it("searches and sorts inside a department, and counts that department", async () => {
    const { user } = show("?view=table&department=fin");
    expect(screen.getByText("2 objectives")).toBeInTheDocument();
    expect(titles()).toEqual(["Close the books", "Reconcile the bank"]);
    await user.click(screen.getByRole("button", { name: /^Progress/ }));
    expect(window.location.search).toContain("department=fin");
    expect(titles()[0]).toBe(
      window.location.search.includes("progress.asc")
        ? "Reconcile the bank"
        : "Close the books",
    );
    await user.type(screen.getByPlaceholderText("Find an objective"), "bank");
    await waitFor(() => expect(titles()).toEqual(["Reconcile the bank"]));
  });

  it("adds for the department being looked at, and comes back to it", () => {
    show("?department=eng");
    const href = new URL(
      screen
        .getByRole("link", { name: "Add objectives" })
        .getAttribute("href") ?? "",
      "http://x",
    );
    expect(href.pathname).toBe("/performance/kpis/new");
    expect(href.searchParams.get("department")).toBe("eng");
    expect(href.searchParams.get("back")).toBe(
      "/performance/kpis?department=eng",
    );
  });
});

describe("whose", () => {
  it("offers each reader only the lists they have", () => {
    show();
    expect(views()).toEqual(["Everyone", "My team", "Mine", "To agree"]);
  });

  it("offers a manager no Everyone, and somebody with one list no switch", () => {
    state.permissions = new Set();
    state.could = false;
    show("?scope=company");
    expect(views()).toEqual(["My team", "Mine"]);
  });

  it("gives an employee their own list and nothing to switch", () => {
    state.permissions = new Set();
    state.isManager = false;
    state.could = false;
    state.canUpload = false;
    show();
    expect(
      screen.queryByRole("radiogroup", { name: "Whose objectives" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "More for objectives" }),
    ).not.toBeInTheDocument();
  });
});

describe("to agree", () => {
  it("says the count only when something waits", () => {
    expect(agreeLabel(0)).toBe("To agree");
    expect(agreeLabel(4)).toBe("To agree (4)");
  });

  it("is a view of this page, at its own address", async () => {
    state.queue = [
      goal("Call twenty customers", {
        approval: "AWAITING_APPROVAL",
        approvalLabel: "Waiting to be agreed",
      }),
    ];
    const { user } = show();
    await user.click(screen.getByRole("radio", { name: "To agree (1)" }));
    expect(window.location.search).toBe("?tab=agree");
    expect(screen.getByRole("button", { name: /^Agree/ })).toBeInTheDocument();
  });

  it("is not offered to somebody who agrees nobody's, nor while appraisals are off", () => {
    state.could = false;
    show("?tab=agree&view=table");
    expect(views()).toEqual(["Everyone", "My team", "Mine"]);
    expect(titles()).toHaveLength(3);
  });

  it("is where the old page lands, and the sidebar has no row for it", async () => {
    const { default: Page } =
      await import("@/app/(app)/performance/approvals/page");
    Page();
    expect(state.redirect).toHaveBeenCalledWith("/performance/kpis?tab=agree");
    const { NAV } = await import("@/components/portal/nav");
    expect(
      NAV.flatMap((group) => group.items.map((item) => item.href)),
    ).not.toContain("/performance/approvals");
  });
});

describe("with nothing in it", () => {
  beforeEach(() => {
    state.goals = [];
  });

  it("is one empty state with the way to start, and no filters", () => {
    show();
    expect(
      screen.getByRole("heading", { name: "No objectives yet" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByPlaceholderText("Find an objective"),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Upload objectives" }),
    ).toHaveAttribute("href", "/performance/kpis/import");
  });

  it("offers nothing to write to somebody who cannot", () => {
    state.editable = false;
    show();
    expect(
      screen.queryByRole("link", { name: "Add objectives" }),
    ).not.toBeInTheDocument();
  });

  it("offers to ask everyone only once there is a period to ask them in, to somebody who may", () => {
    show();
    expect(
      screen.queryByRole("button", { name: "Ask everyone to set theirs" }),
    ).not.toBeInTheDocument();
  });
});

describe("asking everyone", () => {
  beforeEach(() => {
    state.cycles = [{ id: "c1", name: "Q4 Appraisal", stage: "SELF" }];
  });
  const ask = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(
      screen.getByRole("button", { name: "More for objectives" }),
    );
    await user.click(
      screen.getByRole("menuitem", { name: "Ask everyone to set theirs" }),
    );
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Ask everyone",
      }),
    );
  };

  it("asks first, then says who was asked, who has some and who has no sign-in", async () => {
    state.notify = vi.fn().mockResolvedValue({
      notified: 4,
      alreadyHad: 2,
      noAccount: 1,
      askedAt: "2026-11-25T10:00:00.000Z",
    });
    const { user } = show();
    await ask(user);
    expect(state.notify).toHaveBeenCalledWith("c1");
    expect(
      await screen.findByText("Everyone has been asked"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Asked 4 people. 2 already have objectives. 1 has no sign-in, so could not be asked in the app.",
      ),
    ).toBeInTheDocument();
  });

  it("is not offered to somebody the route would refuse", async () => {
    state.permissions = new Set(["EDIT_RECORDS"]);
    const { user } = show();
    await user.click(
      screen.getByRole("button", { name: "More for objectives" }),
    );
    expect(
      screen.getAllByRole("menuitem").map((item) => item.textContent),
    ).toEqual(["Upload objectives"]);
  });

  it("goes away, without the address it tried, when the server cannot do it", async () => {
    state.notify = vi
      .fn()
      .mockRejectedValue(
        new ApiError(
          404,
          "not_found",
          "POST /api/v1/performance/cycles/c1/notify-objectives could not be found.",
        ),
      );
    const { user } = show();
    await ask(user);
    expect(
      await screen.findByText("Asking everyone is not available yet"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/notify-objectives/)).not.toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: "More for objectives" }),
    );
    expect(
      screen.queryByRole("menuitem", { name: "Ask everyone to set theirs" }),
    ).not.toBeInTheDocument();
  });

  it("keeps the server's own sentence for any other refusal", async () => {
    state.notify = vi
      .fn()
      .mockRejectedValue(
        new ApiError(409, "conflict", "The period has been published."),
      );
    const { user } = show();
    await ask(user);
    expect(await screen.findByText("Not sent")).toBeInTheDocument();
    expect(
      screen.getByText("The period has been published."),
    ).toBeInTheDocument();
  });
});

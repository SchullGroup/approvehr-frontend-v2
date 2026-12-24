import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ProjectProvider,
  type ProjectContextValue,
} from "@/components/projects/project-context";
import { ApiError } from "@/lib/api/client";
import type { IssueThread, ProjectData } from "@/lib/projects/types";
import { contextFor, sampleData } from "./projects-fixture";

/**
 * Watchers in the issue drawer: watch and stop watching yourself, add somebody
 * else through a picker that offers only people allowed to watch, the API's
 * refusal shown as it is worded, and who may take somebody else off.
 *
 * The API client is stubbed; what is proved is the drawer's own handling.
 */

let thread: IssueThread = { comments: [], activity: [] };
const reloadThread = vi.hoisted(() => vi.fn());
const pushToast = vi.hoisted(() => vi.fn());
const api = vi.hoisted(() => ({
  watch: vi.fn(),
  unwatch: vi.fn(),
  addWatcher: vi.fn(),
  removeWatcher: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
}));

vi.mock("@/components/ui", async (original) => ({
  ...(await original<typeof import("@/components/ui")>()),
  useToast: () => ({ push: pushToast }),
}));

vi.mock("@/lib/api/projects", async (original) => ({
  ...(await original<typeof import("@/lib/api/projects")>()),
  projectsApi: {
    links: vi.fn().mockResolvedValue([]),
    attachmentUrl: vi.fn().mockResolvedValue({ url: "blob:x", expiresAt: "" }),
    ...api,
  },
}));

vi.mock("@/lib/store/projects", () => ({
  useIssueThread: () => ({ thread, status: "ready", reload: reloadThread }),
}));

vi.mock("@/lib/store/project-session", () => ({
  useProjectActor: () => ({
    employeeId: "p-01",
    editRecords: false,
    leadsPeople: false,
    headsDepartment: false,
  }),
}));

vi.mock("@/lib/store/session", async (original) => {
  const real = await original<typeof import("@/lib/store/session")>();
  return {
    ...real,
    /* The signed-in account: `addedById` on a watcher is a user id. */
    useSession: () => ({
      ...real.useSession(),
      user: { id: "u-01" } as ReturnType<typeof real.useSession>["user"],
    }),
  };
});

/* Objectives are not what this file is about: a company with none to offer. */
vi.mock("@/lib/store/performance", () => ({
  useDemoObjectives: () => [],
  useKpis: () => ({
    goals: [],
    cascade: [],
    loading: false,
    error: null,
    source: "api",
    reload: vi.fn(),
  }),
}));

const { IssueDrawer } = await import("@/components/projects/issue-drawer");

function renderDrawer(
  overrides: Partial<ProjectContextValue> = {},
  data: ProjectData = sampleData(),
  key = "CHK-10",
) {
  const ctx = contextFor(data, { connected: true, ...overrides });
  const issue = data.issues.find((i) => i.key === key)!;
  render(
    <ProjectProvider value={ctx}>
      <IssueDrawer issue={issue} onClose={vi.fn()} />
    </ProjectProvider>,
  );
  /* Following sits under More: opened first, so "not there" is not just "not opened". */
  fireEvent.click(screen.getByRole("button", { name: /^More(?! for)/ }));
  return { ctx, issue, data };
}

/* One row in the panel: the names, which open the list for whoever may change
   them, and Follow or Unfollow for yourself. */
const row = () => screen.getByText("Following").parentElement!;
const NAMES = /^People following this task/;
const names = () => within(row()).getByRole("button", { name: NAMES });
const openList = async () => {
  await userEvent.click(names());
  return within(
    screen.getByRole("group", { name: "People following this task" }),
  );
};
const person = (name: string | RegExp) => ({ name });

beforeEach(() => {
  vi.clearAllMocks();
  thread = {
    comments: [],
    activity: [],
    watchers: [{ id: "p-03", name: "Chidi Nwosu" }],
    watching: false,
    attachments: [],
    canManageWatchers: true,
    canAttachToTask: true,
  };
});

describe("following a task yourself", () => {
  it("shows who is following, and Follow adds you", async () => {
    api.watch.mockResolvedValue({
      watchers: [
        { id: "p-03", name: "Chidi Nwosu" },
        { id: "p-01", name: "Adaeze Okonkwo" },
      ],
      watching: true,
    });
    const { issue } = renderDrawer();
    expect(row()).toHaveTextContent("Chidi Nwosu");
    await userEvent.click(
      within(row()).getByRole("button", { name: "Follow" }),
    );
    expect(api.watch).toHaveBeenCalledWith(issue.id);
    /* The names and the button changing are the answer; nothing else is said. */
    expect(
      await within(row()).findByRole("button", { name: "Unfollow" }),
    ).toBeInTheDocument();
    expect(row()).toHaveTextContent("Chidi Nwosu and 1 more");
    expect(pushToast).not.toHaveBeenCalled();
  });

  it("Unfollow takes you off", async () => {
    thread = {
      ...thread,
      watchers: [{ id: "p-01", name: "Adaeze Okonkwo" }],
      watching: true,
    };
    api.unwatch.mockResolvedValue({ watchers: [], watching: false });
    const { issue } = renderDrawer();
    await userEvent.click(
      within(row()).getByRole("button", { name: "Unfollow" }),
    );
    expect(api.unwatch).toHaveBeenCalledWith(issue.id);
    expect(
      await within(row()).findByRole("button", { name: "Follow" }),
    ).toBeInTheDocument();
    expect(row()).toHaveTextContent("Nobody yet");
  });
});

describe("adding somebody else", () => {
  it("offers only the project's members", async () => {
    const data = sampleData();
    data.project.memberIds = ["p-01", "p-03", "p-09"];
    renderDrawer({}, data);
    const list = await openList();
    const offered = list
      .getAllByRole("menuitemcheckbox")
      .map((o) => [o.textContent, o.getAttribute("aria-checked")]);
    /* Yourself is Follow, beside the list; somebody not on the project is not there. */
    expect(offered).toEqual([
      [expect.stringContaining("Chidi Nwosu"), "true"],
      [expect.stringContaining("Emeka Anyanwu"), "false"],
    ]);
  });

  it("adds the person chosen", async () => {
    const data = sampleData();
    data.project.memberIds = ["p-01", "p-03", "p-09"];
    api.addWatcher.mockResolvedValue({
      watchers: [
        { id: "p-03", name: "Chidi Nwosu" },
        { id: "p-09", name: "Emeka Anyanwu" },
      ],
      watching: false,
    });
    const { issue } = renderDrawer({}, data);
    const list = await openList();
    await userEvent.click(list.getByRole("menuitemcheckbox", person(/Emeka/)));
    expect(api.addWatcher).toHaveBeenCalledWith(issue.id, "p-09");
    await waitFor(() =>
      expect(names()).toHaveAccessibleName(/Chidi Nwosu, Emeka Anyanwu/),
    );
  });

  it("shows the API's refusal as it is worded", async () => {
    const data = sampleData();
    data.project.memberIds = ["p-01", "p-03", "p-09"];
    api.addWatcher.mockRejectedValue(
      new ApiError(
        422,
        "unprocessable",
        "They can't see this task, so they can't watch it.",
        { reason: "cannot_see" },
      ),
    );
    renderDrawer({}, data);
    const list = await openList();
    await userEvent.click(list.getByRole("menuitemcheckbox", person(/Emeka/)));
    expect(await within(row()).findByRole("alert")).toHaveTextContent(
      "They can't see this task, so they can't watch it.",
    );
  });

  it("offers anybody in the company on a personal task its owner opens", async () => {
    const data = sampleData();
    const issue = data.issues.find((i) => i.key === "CHK-10")!;
    issue.assigneeId = "p-01";
    issue.reporterId = "p-01";
    data.project.memberIds = ["p-01"];
    renderDrawer({ personal: { setByName: null }, canManage: false }, data);
    /* `canManageWatchers` is true: the owner chooses. */
    const list = await openList();
    expect(
      list.getByRole("menuitemcheckbox", person(/Emeka Anyanwu/)),
    ).toBeInTheDocument();
    expect(
      list.getByRole("menuitemcheckbox", person(/Ngozi Eze/)),
    ).toBeInTheDocument();
  });

  it("has nothing to open on somebody else's personal task you only watch", () => {
    const data = sampleData();
    const issue = data.issues.find((i) => i.key === "CHK-10")!;
    issue.assigneeId = "p-04";
    issue.reporterId = "p-04";
    thread = { ...thread, canManageWatchers: false };
    renderDrawer(
      { personal: { setByName: null }, canWork: false, canManage: false },
      data,
    );
    expect(row()).toHaveTextContent("Chidi Nwosu");
    expect(
      within(row())
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(["Follow"]);
  });
});

describe("taking somebody else off", () => {
  const takeOff = async (who: RegExp) => {
    const list = await openList();
    await userEvent.click(list.getByRole("menuitemcheckbox", person(who)));
  };

  it("the lead can, and the list follows the answer", async () => {
    api.removeWatcher.mockResolvedValue({ watchers: [], watching: false });
    const { issue } = renderDrawer({ canManage: true });
    await takeOff(/Chidi/);
    expect(api.removeWatcher).toHaveBeenCalledWith(issue.id, "p-03");
    await waitFor(() => expect(row()).toHaveTextContent("Nobody yet"));
  });

  it("whoever added them can, though not the lead", async () => {
    thread = {
      ...thread,
      watchers: [{ id: "p-03", name: "Chidi Nwosu", addedById: "u-01" }],
    };
    api.removeWatcher.mockResolvedValue({ watchers: [], watching: false });
    renderDrawer({ canManage: false });
    await takeOff(/Chidi/);
    expect(api.removeWatcher).toHaveBeenCalledWith(expect.any(String), "p-03");
  });

  it("anybody can take themselves off", async () => {
    thread = {
      ...thread,
      watchers: [{ id: "p-01", name: "Adaeze Okonkwo", addedById: "u-77" }],
      watching: true,
    };
    api.unwatch.mockResolvedValue({ watchers: [], watching: false });
    const { issue } = renderDrawer({ canManage: false });
    await takeOff(/Adaeze/);
    expect(api.unwatch).toHaveBeenCalledWith(issue.id);
  });

  it("on a personal task, whoever may choose watchers may take anybody off", async () => {
    const data = sampleData();
    const issue = data.issues.find((i) => i.key === "CHK-10")!;
    issue.assigneeId = "p-04";
    api.removeWatcher.mockResolvedValue({ watchers: [], watching: false });
    renderDrawer(
      { personal: { setByName: null }, canWork: false, canManage: false },
      data,
    );
    await takeOff(/Chidi/);
    expect(api.removeWatcher).toHaveBeenCalledWith(expect.any(String), "p-03");
  });

  it("a member who is not the lead cannot: they are ticked and fixed", async () => {
    renderDrawer({ canManage: false });
    const list = await openList();
    const chidi = list.getByRole("menuitemcheckbox", person(/Chidi/));
    expect(chidi).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(chidi);
    expect(api.removeWatcher).not.toHaveBeenCalled();
    expect(row()).toHaveTextContent("Chidi Nwosu");
  });
});

describe("the API's answer decides the picker", () => {
  it("offers nobody new on a board task when the API says the reader may not choose", async () => {
    thread = { ...thread, canManageWatchers: false };
    renderDrawer({ canManage: false });
    expect(
      within(row()).queryByRole("button", { name: NAMES }),
    ).not.toBeInTheDocument();
  });
});

describe("the demo", () => {
  it("has no Following row, since only the API keeps them", () => {
    renderDrawer({ connected: false });
    expect(screen.queryByText("Following")).toBeNull();
  });
});

import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ProjectProvider,
  type ProjectContextValue,
} from "@/components/projects/project-context";
import type { IssueThread, Issue } from "@/lib/projects/types";
import {
  contextFor,
  fakeActions,
  people,
  sampleData,
} from "./projects-fixture";

/**
 * The Performance standard applied to the task drawer, the board card and the List table: what each
 * shows by default, and where the rest went.
 *
 * Drawer: five fields (stage, assignees, due, priority, objective); everything else is one closed
 * "More details". Delete is a menu row that asks in a dialog, not a red box in the page. Card: type,
 * task number, title, due, priority when it is not the usual one, assignee; no effort, tally, initiative
 * or label chips. List: six columns, three more behind "Columns", remembered on this device.
 */

const thread: IssueThread = { comments: [], activity: [] };
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/projects/pj-chk",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
}));
vi.mock("@/lib/api/projects", async (original) => ({
  ...(await original<typeof import("@/lib/api/projects")>()),
  projectsApi: {
    links: vi.fn().mockResolvedValue([]),
    attachmentUrl: vi.fn().mockResolvedValue({ url: "blob:x", expiresAt: "" }),
  },
}));
vi.mock("@/lib/store/projects", () => ({
  useIssueThread: () => ({ thread, status: "ready", reload: vi.fn() }),
}));
vi.mock("@/lib/store/project-session", () => ({
  useProjectActor: () => ({
    employeeId: "p-01",
    editRecords: false,
    leadsPeople: false,
    headsDepartment: false,
  }),
}));
vi.mock("@/lib/store/completions", () => ({ useBulkLink: () => vi.fn() }));
vi.mock("@/lib/store/departments", () => ({
  useDepartments: () => ({ flat: [] }),
}));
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
const { IssueCard } = await import("@/components/projects/issue-card");
const { IssuesView } = await import("@/app/(app)/projects/[id]/issues-view");
const { ToastProvider } = await import("@/components/ui");

/* A plain in-memory storage, so what the List remembers can be read back. */
function fakeStorage() {
  const map = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
    clear: () => map.clear(),
  });
}

const chk10 = (data = sampleData()) =>
  data.issues.find((i) => i.key === "CHK-10")!;

describe("the task drawer", () => {
  function draw(overrides: Partial<ProjectContextValue> = {}) {
    const data = sampleData();
    const ctx = contextFor(data, {
      meId: "p-01",
      canWork: true,
      canManage: true,
      ...overrides,
    });
    render(
      <ToastProvider>
        <ProjectProvider value={ctx}>
          <IssueDrawer issue={chk10(data)} onClose={vi.fn()} />
        </ProjectProvider>
      </ToastProvider>,
    );
    return ctx;
  }
  const aside = () => screen.getByRole("complementary", { name: "Details" });

  beforeEach(() => vi.clearAllMocks());

  it("shows who, when and how far along, and the rest sits in a closed More", async () => {
    draw();
    const details = within(aside());
    for (const label of ["Stage", "Who", "Due"]) {
      expect(details.getByText(label)).toBeVisible();
    }
    const more = details.getByRole("button", { name: /^More(?! for)/ });
    expect(more).toHaveAttribute("aria-expanded", "false");
    /* A priority that is not the usual one is said without opening it. */
    expect(more).toHaveTextContent("Highest priority");
    for (const label of [
      "Priority",
      "Effort",
      "Cycle",
      "Initiative",
      "Labels",
      "Type",
    ]) {
      expect(details.getByLabelText(label)).not.toBeVisible();
    }
    expect(details.getByText("Set by")).not.toBeVisible();
    await userEvent.click(more);
    expect(details.getByLabelText("Effort")).toBeVisible();
    expect(details.getByLabelText("Labels")).toBeVisible();
  });

  it("puts the description straight after the few facts, before subtasks and comments", () => {
    draw();
    const description = screen.getByRole("textbox", { name: "Description" });
    const follows = (a: Node, b: Node) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(aside(), description)).toBe(true);
    expect(follows(description, screen.getByText("Subtasks"))).toBe(true);
    expect(follows(description, screen.getByLabelText("Add a comment"))).toBe(
      true,
    );
  });

  it("deletes from the one menu, and asks in a dialog rather than a box in the page", async () => {
    const ctx = draw();
    expect(
      screen.queryByRole("button", { name: "Delete this task" }),
    ).toBeNull();
    await userEvent.click(
      screen.getByRole("button", { name: "More for this task" }),
    );
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Delete this task" }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Delete CHK-10?",
    });
    expect(dialog).toHaveTextContent("Delete CHK-10?");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Delete" }),
    );
    const actions = ctx.actions as unknown as ReturnType<typeof fakeActions>;
    await waitFor(() => expect(actions.deleteIssue).toHaveBeenCalledTimes(1));
  });

  it("offers somebody who can change nothing only the link to it", async () => {
    draw({ canWork: false, canManage: false });
    await userEvent.click(
      screen.getByRole("button", { name: "More for this task" }),
    );
    expect(
      screen.getAllByRole("menuitem").map((el) => el.textContent?.trim()),
    ).toEqual(["Copy link"]);
  });
});

describe("the board card", () => {
  const draw = (patch: Partial<Issue>) => {
    const data = sampleData();
    render(
      <IssueCard
        issue={{ ...chk10(data), ...patch }}
        people={people as never}
        statuses={data.project.statuses}
        today="2026-10-15"
        done={false}
        canMove
        onGrab={vi.fn()}
        onOpen={vi.fn()}
        onMove={vi.fn()}
      />,
    );
  };

  it("has no effort, tally, initiative or label chips on its face", () => {
    draw({ points: 5, labels: ["urgent", "web"], epicId: "x" });
    expect(screen.queryByText("urgent")).toBeNull();
    expect(screen.queryByText("web")).toBeNull();
    expect(screen.queryByText(/subtasks done/)).toBeNull();
    expect(screen.queryByText("5")).toBeNull();
    expect(screen.queryByText("1/3")).toBeNull();
  });

  it("keeps the title, the task number, and a way to move it without dragging", () => {
    draw({});
    expect(screen.getAllByText(/CHK-10/).length).toBeGreaterThan(0);
    expect(
      screen.getByRole("combobox", { name: "Move CHK-10 to…" }),
    ).toBeInTheDocument();
  });

  it("shows priority only when it is not the usual one", () => {
    draw({ priority: "MEDIUM" });
    expect(screen.queryByText(/priority$/)).toBeNull();
  });

  it("shows a priority that is not the usual one", () => {
    draw({ priority: "HIGHEST" });
    expect(screen.getByText("Highest priority")).toBeInTheDocument();
  });
});

describe("the List table", () => {
  const headers = () =>
    screen.getAllByRole("columnheader").map((th) => th.textContent?.trim());
  const draw = () => {
    const ctx = contextFor(sampleData(), {
      connected: true,
      meId: "p-01",
      canWork: true,
    });
    render(
      <ProjectProvider value={ctx}>
        <IssuesView />
      </ProjectProvider>,
    );
  };

  beforeEach(() => fakeStorage());

  it("has four columns by default, named in plain words", () => {
    draw();
    expect(headers().filter((h) => h && h !== "Done")).toEqual([
      "Task",
      "Stage",
      "Who",
      "Due",
    ]);
  });

  it("adds the other columns from the list's menu, and remembers the choice", async () => {
    draw();
    await userEvent.click(
      screen.getByRole("button", { name: "Columns and more" }),
    );
    expect(
      screen
        .getAllByRole("menuitem")
        .map((el) => el.textContent?.trim())
        .filter((label) => label?.startsWith("Show")),
    ).toEqual([
      "Show task number",
      "Show priority",
      "Show effort",
      "Show cycle",
      "Show updated",
    ]);
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Show effort" }),
    );
    expect(headers()).toContain("Effort");
    expect(
      JSON.parse(localStorage.getItem("ahr.projects.list-columns")!),
    ).toEqual(["points"]);
  });

  it("starts with what was remembered", async () => {
    localStorage.setItem(
      "ahr.projects.list-columns",
      JSON.stringify(["sprint", "updated"]),
    );
    draw();
    await waitFor(() => expect(headers()).toContain("Updated"));
    expect(headers()).toContain("Cycle");
    expect(headers()).not.toContain("Effort");
  });
});

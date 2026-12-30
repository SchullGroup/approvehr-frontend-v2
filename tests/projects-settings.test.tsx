import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ProjectProvider,
  type ProjectContextValue,
} from "@/components/projects/project-context";
import type { ProjectData } from "@/lib/projects/types";
import { contextFor, fakeActions, sampleData } from "./projects-fixture";

/**
 * Project settings: the workflow editor's rules said out loud, the members, the
 * danger zone, and a page that is read-only for everybody but the lead.
 */

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/projects/pj-chk",
  useSearchParams: () => new URLSearchParams(),
}));

/* Programs are not what this file is about: a company with none. */
vi.mock("@/lib/store/programs", () => ({
  useProgramFacts: () => ({ facts: null, seesAll: false }),
  useProgramList: () => ({
    status: "ready",
    error: null,
    data: { programs: [], canCreate: false, seesAll: false },
    reload: vi.fn(),
  }),
  useProgramActions: () => ({ moveProject: vi.fn() }),
}));

vi.mock("@/lib/store/departments", () => ({
  useDepartments: () => ({
    flat: [
      { id: "d-eng", name: "Engineering", archived: false },
      { id: "d-old", name: "Closed down", archived: true },
    ],
  }),
}));

const { SettingsView } =
  await import("@/app/(app)/projects/[id]/settings-view");

function renderSettings(
  overrides: Partial<ProjectContextValue> = {},
  data: ProjectData = sampleData(),
) {
  const ctx = contextFor(data, overrides);
  const actions = ctx.actions as unknown as ReturnType<typeof fakeActions>;
  render(
    <ProjectProvider value={ctx}>
      <SettingsView />
    </ProjectProvider>,
  );
  return { ctx, actions, data };
}

/* Each line opens its own pop-up; the stages open theirs. */
const change = async (what: string) => {
  await userEvent.click(screen.getByRole("button", { name: `Change ${what}` }));
  return within(screen.getByRole("dialog"));
};
const editStages = async () => {
  await userEvent.click(screen.getByRole("button", { name: "Edit stages" }));
  return within(screen.getByRole("dialog"));
};

beforeEach(() => {
  push.mockClear();
});

describe("who can change settings", () => {
  it("offers no way to change anything to somebody who is not the lead, and says why", () => {
    renderSettings({ canManage: false });
    expect(
      screen.getByText(
        "Only the project lead and people who manage employee records can change settings.",
      ),
    ).toBeInTheDocument();
    /* The answers are still there to read. */
    expect(screen.getByText("Checkout Revamp")).toBeInTheDocument();
    expect(screen.getByText("In Review")).toBeInTheDocument();
    /* Not one control: no Change, no Edit stages, no Remove, no picker, no Delete. */
    expect(screen.queryAllByRole("button")).toEqual([]);
    expect(screen.queryAllByRole("combobox")).toEqual([]);
    expect(screen.queryAllByRole("textbox")).toEqual([]);
  });

  it("leaves it all open for the lead", () => {
    renderSettings();
    expect(screen.queryByText(/Only the project lead/)).not.toBeInTheDocument();
    for (const name of [
      "Change name",
      "Change lead",
      "Change board",
      "Edit stages",
      "Delete project",
    ])
      expect(screen.getByRole("button", { name })).toBeEnabled();
  });
});

describe("the stages", () => {
  it("lists them in order with what they count as, their limit and their tasks", () => {
    const { data } = renderSettings();
    const list = screen
      .getByRole("heading", { name: "Stages" })
      .closest("section")!;
    const rows = within(list).getAllByRole("listitem");
    expect(rows).toHaveLength(4);
    expect(rows[1]).toHaveTextContent("In Progress");
    expect(rows[1]).toHaveTextContent("Limit 5");
    expect(rows[2]).toHaveTextContent("Counts as in progress");
    const done = data.project.statuses.find((s) => s.name === "Done")!;
    const held = data.issues.filter((i) => i.statusId === done.id).length;
    expect(rows[3]).toHaveTextContent(`${held} tasks`);
  });

  it("edits them in a pop-up that starts with what is saved", async () => {
    renderSettings();
    const box = await editStages();
    expect(box.getByLabelText("Stage 2 name")).toHaveValue("In Progress");
    expect(box.getByLabelText("Stage 2 counts as")).toHaveValue("IN_PROGRESS");
    expect(box.getByLabelText("Stage 2 limit")).toHaveValue(5);
    expect(box.getByLabelText("Stage 1 limit")).toHaveValue(null);
  });

  it("refuses to remove a stage that has tasks, says how many, and leads to them", async () => {
    const { ctx, data } = renderSettings();
    const box = await editStages();
    expect(box.queryByRole("alert")).not.toBeInTheDocument();
    await userEvent.click(box.getByRole("button", { name: "Remove Done" }));
    expect(box.getByRole("alert")).toHaveTextContent(
      /tasks are in Done\. Move them to another stage first\./,
    );
    expect(box.getByLabelText("Stage 4 name")).toHaveValue("Done");
    await userEvent.click(box.getByRole("button", { name: "Show them" }));
    const done = data.project.statuses.find((s) => s.name === "Done")!;
    expect(ctx.setFilter).toHaveBeenCalledWith(
      expect.objectContaining({ statusIds: [done.id] }),
    );
    expect(push).toHaveBeenCalledWith("/projects/pj-chk?view=issues");
  });

  it("saves a new stage without an id, once it has a name", async () => {
    const { actions } = renderSettings();
    const box = await editStages();
    await userEvent.click(box.getByRole("button", { name: "Add a stage" }));
    const save = box.getByRole("button", { name: "Save stages" });
    await userEvent.click(save);
    expect(box.getByRole("alert")).toHaveTextContent(
      "Every stage needs a name",
    );
    expect(actions.saveWorkflow).not.toHaveBeenCalled();
    await userEvent.type(box.getByLabelText("Stage 4 name"), "Blocked");
    expect(box.queryByRole("alert")).not.toBeInTheDocument();
    await userEvent.click(save);
    await waitFor(() => expect(actions.saveWorkflow).toHaveBeenCalledTimes(1));
    const sent = actions.saveWorkflow.mock.calls[0]![0] as {
      id?: string;
      name: string;
    }[];
    expect(sent.map((s) => s.name)).toEqual([
      "To Do",
      "In Progress",
      "In Review",
      "Blocked",
      "Done",
    ]);
    expect(sent[3]!.id).toBeUndefined();
    expect(sent[0]!.id).toBeDefined();
  });

  it("sends nothing when nothing changed", async () => {
    const { actions } = renderSettings();
    const box = await editStages();
    await userEvent.click(box.getByRole("button", { name: "Save stages" }));
    expect(actions.saveWorkflow).not.toHaveBeenCalled();
  });

  it("will not save with the last Done stage taken away", async () => {
    const { actions } = renderSettings();
    const box = await editStages();
    await userEvent.selectOptions(
      box.getByLabelText("Stage 4 counts as"),
      "TODO",
    );
    await userEvent.click(box.getByRole("button", { name: "Save stages" }));
    expect(box.getByRole("alert")).toHaveTextContent(
      "Keep at least one Done stage",
    );
    expect(actions.saveWorkflow).not.toHaveBeenCalled();
  });

  it("will not save a limit of zero", async () => {
    const { actions } = renderSettings();
    const box = await editStages();
    const wip = box.getByLabelText("Stage 2 limit");
    await userEvent.clear(wip);
    await userEvent.type(wip, "0");
    await userEvent.click(box.getByRole("button", { name: "Save stages" }));
    expect(box.getByRole("alert")).toHaveTextContent("limit");
    expect(actions.saveWorkflow).not.toHaveBeenCalled();
  });

  it("reorders, and sends the new order", async () => {
    const { actions } = renderSettings();
    const box = await editStages();
    await userEvent.click(
      box.getByRole("button", { name: "Move In Review up" }),
    );
    await userEvent.click(box.getByRole("button", { name: "Save stages" }));
    await waitFor(() => expect(actions.saveWorkflow).toHaveBeenCalled());
    const names = (
      actions.saveWorkflow.mock.calls[0]![0] as { name: string }[]
    ).map((s) => s.name);
    expect(names).toEqual(["To Do", "In Review", "In Progress", "Done"]);
  });

  it("forgets an edit that was cancelled", async () => {
    renderSettings();
    const box = await editStages();
    await userEvent.type(box.getByLabelText("Stage 1 name"), " more");
    await userEvent.click(box.getByRole("button", { name: "Cancel" }));
    const again = await editStages();
    expect(again.getByLabelText("Stage 1 name")).toHaveValue("To Do");
  });

  it("shows the API's refusal beside the button and keeps the draft", async () => {
    const { actions } = renderSettings();
    const box = await editStages();
    actions.saveWorkflow.mockResolvedValueOnce({
      ok: false,
      message: "That workflow is not allowed.",
      error: null,
    });
    await userEvent.type(box.getByLabelText("Stage 1 name"), "x");
    await userEvent.click(box.getByRole("button", { name: "Save stages" }));
    expect(await box.findByRole("alert")).toHaveTextContent("not allowed");
    expect(box.getByLabelText("Stage 1 name")).toHaveValue("To Dox");
  });

  it("says a limit only colours the count", async () => {
    renderSettings();
    const box = await editStages();
    expect(box.getByText(/It stops nothing\./)).toBeInTheDocument();
  });
});

describe("the answers", () => {
  it("refuses to change the board type while a sprint is active, in words", async () => {
    const { actions } = renderSettings();
    const box = await change("board");
    await userEvent.click(box.getByRole("radio", { name: "Simple board" }));
    await userEvent.click(box.getByRole("button", { name: "Save" }));
    expect(box.getByRole("alert")).toHaveTextContent(
      "Complete the active cycle before changing the board type.",
    );
    expect(actions.updateProject).not.toHaveBeenCalled();
  });

  it("names both board types, each with one line about what it means", async () => {
    renderSettings();
    const group = (await change("board")).getByRole("group", {
      name: "Board type",
    });
    expect(
      within(group).getByRole("radio", { name: "Board with cycles" }),
    ).toBeChecked();
    expect(group).toHaveTextContent("Tasks go straight onto the board.");
    expect(group).toHaveTextContent(
      "Plan work in cycles. Tasks not in a cycle wait in Later.",
    );
  });

  it("says when a project was moved off cycles", () => {
    const data = sampleData();
    renderSettings(
      {},
      {
        ...data,
        project: {
          ...data.project,
          type: "KANBAN",
          boardSwitchedAt: "2026-09-10T09:00:00.000Z",
        },
      },
    );
    expect(
      screen.getByText("Moved off cycles on 10 Sep 2026"),
    ).toBeInTheDocument();
  });

  it("saves only what changed, once", async () => {
    const { actions } = renderSettings();
    const box = await change("name");
    await userEvent.click(box.getByRole("radio", { name: "Teal" }));
    await userEvent.type(box.getByLabelText(/^Name/), " 2");
    expect(actions.updateProject).not.toHaveBeenCalled();
    await userEvent.click(box.getByRole("button", { name: "Save" }));
    expect(actions.updateProject).toHaveBeenCalledTimes(1);
    expect(actions.updateProject).toHaveBeenCalledWith(
      { name: "Checkout Revamp 2", color: "#0F766E" },
      expect.anything(),
    );
  });

  it("will not save without a name", async () => {
    const { actions } = renderSettings();
    const box = await change("name");
    await userEvent.clear(box.getByLabelText(/^Name/));
    await userEvent.click(box.getByRole("button", { name: "Save" }));
    expect(box.getByText("Give the project a name.")).toBeInTheDocument();
    expect(actions.updateProject).not.toHaveBeenCalled();
  });

  it("offers the live departments only", async () => {
    renderSettings();
    const box = await change("name");
    await userEvent.click(box.getByRole("combobox", { name: /Department/ }));
    expect(
      screen.queryByRole("option", { name: "Closed down" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("option", { name: "Engineering" }),
    ).toBeInTheDocument();
  });

  it("says the task number cannot change", () => {
    renderSettings();
    expect(
      screen.getByText("CHK-1, CHK-2 and so on. This cannot change."),
    ).toBeInTheDocument();
  });

  it("says a refusal beside the button and keeps the pop-up open", async () => {
    const { actions } = renderSettings();
    actions.updateProject.mockResolvedValueOnce({
      ok: false,
      message: "Somebody else just changed this.",
      error: null,
    });
    const box = await change("name");
    await userEvent.type(box.getByLabelText(/^Name/), "x");
    await userEvent.click(box.getByRole("button", { name: "Save" }));
    expect(await box.findByRole("alert")).toHaveTextContent(
      "Somebody else just changed this.",
    );
    expect(box.getByLabelText(/^Name/)).toHaveValue("Checkout Revampx");
  });
});

describe("members", () => {
  it("lists the members with the lead marked, and no way to remove the lead", () => {
    renderSettings();
    const list = screen
      .getByRole("heading", { name: "People" })
      .closest("section")!;
    expect(within(list).getAllByText("Lead")).toHaveLength(1);
    expect(
      screen.queryByRole("button", { name: "Remove Adaeze Okonkwo" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Remove Chidi Nwosu" }),
    ).toBeInTheDocument();
  });

  it("removes a member by sending the rest, once they hold nothing open", async () => {
    const data = sampleData();
    /* Chidi's open work goes to nobody, so nothing stands in the way. */
    const cleared: ProjectData = {
      ...data,
      issues: data.issues.map((i) =>
        i.assigneeId === "p-03" && !i.doneAt ? { ...i, assigneeId: null } : i,
      ),
    };
    const { actions } = renderSettings({}, cleared);
    await userEvent.click(
      screen.getByRole("button", { name: "Remove Chidi Nwosu" }),
    );
    expect(actions.setMembers).toHaveBeenCalledWith(
      data.project.memberIds.filter((id) => id !== "p-03"),
      expect.anything(),
    );
  });

  it("will not remove somebody who still has open tasks, says who and how many, and leads to them", async () => {
    const data = sampleData();
    const { actions, ctx } = renderSettings({}, data);
    const open = data.issues.filter(
      (i) => i.assigneeId === "p-09" && !i.doneAt,
    ).length;
    expect(open).toBeGreaterThan(0);
    await userEvent.click(
      screen.getByRole("button", { name: "Remove Emeka Anyanwu" }),
    );
    expect(actions.setMembers).not.toHaveBeenCalled();
    expect(
      screen.getByText(new RegExp(`Emeka Anyanwu \\(${String(open)} open\\)`)),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Show them" }));
    expect(ctx.setFilter).toHaveBeenCalledWith(
      expect.objectContaining({ assigneeIds: ["p-09"] }),
    );
    expect(push).toHaveBeenCalledWith("/projects/pj-chk?view=issues");
  });
});

describe("deleting the project", () => {
  it("needs the key typed before it will delete, then deletes and leaves", async () => {
    const { actions } = renderSettings();
    await userEvent.click(
      screen.getByRole("button", { name: "Delete project" }),
    );
    const modal = within(screen.getByRole("dialog"));
    const go = modal.getByRole("button", { name: "Delete project" });
    await userEvent.click(go);
    await userEvent.type(modal.getByLabelText(/Type CHK to confirm/), "CH");
    await userEvent.click(go);
    expect(actions.deleteProject).not.toHaveBeenCalled();
    expect(modal.getByText("Type CHK to delete it.")).toBeInTheDocument();
    await userEvent.clear(modal.getByLabelText(/Type CHK to confirm/));
    await userEvent.type(modal.getByLabelText(/Type CHK to confirm/), "chk");
    await userEvent.click(go);
    await waitFor(() => expect(actions.deleteProject).toHaveBeenCalled());
    await waitFor(() => expect(push).toHaveBeenCalledWith("/projects"));
  });

  it("starts with an empty box every time it opens", async () => {
    renderSettings();
    await userEvent.click(
      screen.getByRole("button", { name: "Delete project" }),
    );
    await userEvent.type(screen.getByLabelText(/Type CHK to confirm/), "CH");
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Delete project" }),
    );
    expect(screen.getByLabelText(/Type CHK to confirm/)).toHaveValue("");
  });
});

describe("archiving the project", () => {
  it("is offered to the lead only", () => {
    renderSettings({ canManage: false });
    expect(
      screen.queryByRole("button", { name: "Archive project" }),
    ).not.toBeInTheDocument();
  });

  it("asks once, then archives", async () => {
    const { actions } = renderSettings();
    await userEvent.click(
      screen.getByRole("button", { name: "Archive project" }),
    );
    expect(actions.archiveProject).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Archive project" }),
    );
    expect(actions.archiveProject).toHaveBeenCalledWith(true);
  });

  it("restores an archived one without asking", async () => {
    const data = sampleData();
    const { actions } = renderSettings(
      {},
      { ...data, project: { ...data.project, archived: true } },
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Restore project" }),
    );
    expect(actions.archiveProject).toHaveBeenCalledWith(false);
  });
});

describe("the two endings", () => {
  it("sit together, last on the page, with nothing filled red until Delete is opened", () => {
    renderSettings();
    const zone = screen
      .getByRole("heading", { name: "Archive or delete" })
      .closest("section")!;
    expect(zone).toContainElement(
      screen.getByRole("button", { name: "Archive project" }),
    );
    expect(zone).toContainElement(
      screen.getByRole("button", { name: "Delete project" }),
    );
    expect(
      screen
        .getAllByRole("button")
        .filter((b) => /bg-danger/.test(b.className)),
    ).toEqual([]);
  });
});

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

/* Advanced and Stages start closed; a test that works inside one opens it, as a person does. */
const openSection = (name: string) =>
  userEvent.click(screen.getByRole("button", { name: new RegExp(`^${name}`) }));

beforeEach(() => {
  push.mockClear();
});

describe("who can change settings", () => {
  it("turns everything off for somebody who is not the lead, and says why", () => {
    renderSettings({ canManage: false });
    expect(
      screen.getByText(
        "Only the project lead and people who manage employee records can change settings.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Stage 1 name")).toBeDisabled();
    expect(
      screen.queryByRole("button", { name: "Save stages" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Delete project" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Add a member")).not.toBeInTheDocument();
    expect(
      screen.getByRole("combobox", { name: "Project lead" }),
    ).toBeDisabled();
  });

  it("leaves it all open for the lead", () => {
    renderSettings();
    expect(screen.queryByText(/Only the project lead/)).not.toBeInTheDocument();
    expect(screen.getByLabelText("Stage 1 name")).toBeEnabled();
    expect(
      screen.getByRole("button", { name: "Delete project" }),
    ).toBeInTheDocument();
  });
});

describe("the workflow editor", () => {
  it("lists the statuses in order with their categories and limits", async () => {
    renderSettings();
    await openSection("Stages");
    expect(screen.getByLabelText("Stage 2 name")).toHaveValue("In Progress");
    expect(screen.getByLabelText("Stage 2 category")).toHaveValue(
      "IN_PROGRESS",
    );
    expect(screen.getByLabelText("Stage 2 limit")).toHaveValue(5);
    expect(screen.getByLabelText("Stage 1 limit")).toHaveValue(null);
  });

  it("refuses to remove a status that has issues, and says how many, on press", async () => {
    renderSettings();
    await openSection("Stages");
    expect(screen.queryByText(/tasks are in Done/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Remove Done" }));
    expect(
      screen.getByText(
        /tasks are in Done\. Move them to another stage first\./,
      ),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Stage 4 name")).toHaveValue("Done");
  });

  it("starts with nothing to save, and saves a new status without an id", async () => {
    const { actions } = renderSettings();
    await openSection("Stages");
    const save = screen.getByRole("button", { name: "Save stages" });
    expect(save).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Add a stage" }));
    /* A status with no name is not savable yet. */
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Every stage needs a name",
    );
    expect(save).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Stage 4 name"), "Blocked");
    expect(save).toBeEnabled();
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

  it("will not save with the last Done category taken away", async () => {
    renderSettings();
    await openSection("Stages");
    await userEvent.selectOptions(
      screen.getByLabelText("Stage 4 category"),
      "TODO",
    );
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Keep at least one Done stage",
    );
    expect(screen.getByRole("button", { name: "Save stages" })).toBeDisabled();
  });

  it("will not save a limit of zero", async () => {
    renderSettings();
    await openSection("Stages");
    const wip = screen.getByLabelText("Stage 2 limit");
    await userEvent.clear(wip);
    await userEvent.type(wip, "0");
    expect(screen.getByRole("alert")).toHaveTextContent("limit");
    expect(screen.getByRole("button", { name: "Save stages" })).toBeDisabled();
  });

  it("reorders, and sends the new order", async () => {
    const { actions } = renderSettings();
    await openSection("Stages");
    await userEvent.click(
      screen.getByRole("button", { name: "Move In Review up" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Save stages" }));
    await waitFor(() => expect(actions.saveWorkflow).toHaveBeenCalled());
    const names = (
      actions.saveWorkflow.mock.calls[0]![0] as { name: string }[]
    ).map((s) => s.name);
    expect(names).toEqual(["To Do", "In Review", "In Progress", "Done"]);
  });

  it("discards an edit and goes back to what is saved", async () => {
    renderSettings();
    await openSection("Stages");
    await userEvent.type(screen.getByLabelText("Stage 1 name"), " more");
    await userEvent.click(
      screen.getByRole("button", { name: "Discard changes" }),
    );
    expect(screen.getByLabelText("Stage 1 name")).toHaveValue("To Do");
    expect(screen.getByRole("button", { name: "Save stages" })).toBeDisabled();
  });

  it("shows the API's refusal under the editor and keeps the draft", async () => {
    const { actions } = renderSettings();
    await openSection("Stages");
    actions.saveWorkflow.mockResolvedValueOnce({
      ok: false,
      message: "That workflow is not allowed.",
      error: null,
    });
    await userEvent.type(screen.getByLabelText("Stage 1 name"), "x");
    await userEvent.click(screen.getByRole("button", { name: "Save stages" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("not allowed");
    expect(screen.getByLabelText("Stage 1 name")).toHaveValue("To Dox");
  });
});

describe("details", () => {
  it("refuses to change the board type while a sprint is active, in words", async () => {
    const { actions } = renderSettings();
    await openSection("Advanced");
    await userEvent.click(screen.getByRole("radio", { name: "Simple board" }));
    expect(
      screen.getByText(
        "Complete the active cycle before changing the board type.",
      ),
    ).toBeInTheDocument();
    expect(actions.updateProject).not.toHaveBeenCalled();
  });

  it("names both board types, each with one line about what it means", async () => {
    renderSettings();
    await openSection("Advanced");
    const group = screen.getByRole("group", { name: "Board type" });
    expect(
      within(group).getByRole("radio", { name: "Board with cycles" }),
    ).toBeChecked();
    expect(group).toHaveTextContent("Tasks go straight onto the board.");
    expect(group).toHaveTextContent(
      "Plan work in cycles. Tasks not in a cycle wait in Later.",
    );
  });

  it("changes the colour", async () => {
    const { actions } = renderSettings();
    await userEvent.click(screen.getByRole("radio", { name: "Teal" }));
    expect(actions.updateProject).toHaveBeenCalledWith({ color: "#0F766E" });
  });

  it("offers the live departments only", async () => {
    renderSettings();
    await openSection("Advanced");
    const select = screen.getByLabelText(/Department/);
    expect(
      within(select).queryByRole("option", { name: "Closed down" }),
    ).not.toBeInTheDocument();
    expect(
      within(select).getByRole("option", { name: "Engineering" }),
    ).toBeInTheDocument();
  });

  it("says the task number cannot change", async () => {
    renderSettings();
    await openSection("Advanced");
    expect(screen.getByText(/It cannot change\./)).toBeInTheDocument();
  });

  it("keeps a refused board type on screen after Advanced is closed again", async () => {
    renderSettings();
    await openSection("Advanced");
    await userEvent.click(screen.getByRole("radio", { name: "Simple board" }));
    await openSection("Advanced");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Complete the active cycle before changing the board type.",
    );
  });
});

describe("members", () => {
  it("lists the members with the lead marked, and no way to remove the lead", () => {
    renderSettings();
    expect(screen.getByText("Lead")).toBeInTheDocument();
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

  it("will not remove somebody who still has open issues, and says who and how many", async () => {
    const data = sampleData();
    const { actions } = renderSettings({}, data);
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
  });
});

describe("deleting the project", () => {
  it("needs the key typed before it will delete, then deletes and leaves", async () => {
    const { actions } = renderSettings();
    await userEvent.click(
      screen.getByRole("button", { name: "Delete project" }),
    );
    const modal = within(screen.getByRole("dialog"));
    const go = modal.getByRole("button", { name: "Delete forever" });
    expect(go).toBeDisabled();
    await userEvent.type(modal.getByLabelText(/Type CHK to confirm/), "chk");
    expect(go).toBeEnabled();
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

describe("how the page is laid out", () => {
  const closed = (name: string) =>
    screen.getByRole("button", { name: new RegExp(`^${name}`) });

  it("starts Advanced and Stages closed, and says how many stages", () => {
    renderSettings();
    expect(closed("Advanced")).toHaveAttribute("aria-expanded", "false");
    expect(closed("Stages")).toHaveAttribute("aria-expanded", "false");
    expect(closed("Stages")).toHaveTextContent("4 stages");
    expect(screen.getByLabelText("Name")).toBeVisible();
    expect(screen.queryByText("Workflow")).not.toBeInTheDocument();
  });

  it("says a limit turns the count ochre, not red", async () => {
    renderSettings();
    await userEvent.hover(screen.getByRole("button", { name: "About stages" }));
    expect(await screen.findByText(/count ochre/)).toBeInTheDocument();
    expect(screen.queryByText(/count red/)).not.toBeInTheDocument();
  });

  it("keeps a stage problem on screen while Stages is closed", async () => {
    renderSettings();
    await openSection("Stages");
    await userEvent.selectOptions(
      screen.getByLabelText("Stage 4 category"),
      "TODO",
    );
    await openSection("Stages");
    expect(closed("Stages")).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Keep at least one Done stage",
    );
  });

  it("has one danger zone with a single red button, and Archive is a plain one", () => {
    renderSettings();
    const zone = screen
      .getByRole("heading", { name: "Archive or delete" })
      .closest("section, div[class*='rounded']")!;
    const archive = screen.getByRole("button", { name: "Archive project" });
    const remove = screen.getByRole("button", { name: "Delete project" });
    expect(zone).toContainElement(archive);
    expect(zone).toContainElement(remove);
    expect(archive.className).not.toMatch(/danger/);
    expect(remove.className).toMatch(/danger/);
    const red = screen
      .getAllByRole("button")
      .filter((b) => /bg-danger/.test(b.className));
    expect(red).toEqual([remove]);
  });
});

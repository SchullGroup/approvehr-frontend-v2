import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  StageEditor,
  type JobStage,
  type StageExtras,
} from "@/app/(app)/hiring/requisitions/[id]/stage-editor";
import type { EmailCatalog, StageSetting } from "@/lib/hiring/comms/model";
import type { PipelineGateway } from "@/lib/hiring/pipeline/gateway";
import { renderInToasts } from "./pipeline-workspace-helpers";

/**
 * One job's own stages: a line each, and a dialog for everything about one.
 *
 * The rules are the shared editor's: the Applied stage is first and stays, an ending
 * stays last, and who is in a stage is the API's to say. An action that cannot be done
 * is left out of the menu. The email a stage offers and who interviews at it are in the
 * same dialog: choosing an email sends nothing, a panel belongs to an interview stage
 * and to no other, and it is replaced as a whole set.
 */

vi.mock("@/lib/hiring/access/use-panel-people", () => ({
  usePanelPeople: () => ({
    people: [
      { id: "e:p1", name: "Chidi Nwosu", jobTitle: "Engineer" },
      { id: "e:p2", name: "Emeka Anyanwu", jobTitle: "Designer" },
      { id: "e:p3", name: "Zainab Musa", jobTitle: "Analyst" },
    ],
    loading: false,
  }),
}));

const stage = (
  id: string,
  name: string,
  order: number,
  type: JobStage["type"],
  over: Partial<JobStage> = {},
): JobStage => ({
  id,
  name,
  order,
  requiresScorecards: false,
  currentCount: 0,
  ...(type ? { type } : {}),
  ...over,
});

const typed = () => [
  stage("a", "Applied", 0, "APPLIED", { currentCount: 12 }),
  stage("i", "Panel day", 1, "INTERVIEW", { requiresScorecards: true }),
  stage("h", "Hired", 2, "HIRED"),
  stage("r", "Rejected", 3, "REJECTED"),
];

/** Applied, one or two stages in the middle, then the rest. */
const withMiddle = (...middle: JobStage[]) => [
  typed()[0]!,
  ...middle.map((s, i) => ({ ...s, order: i + 1 })),
  ...typed()
    .slice(1)
    .map((s, i) => ({ ...s, order: i + 1 + middle.length })),
];

const edits = () => ({
  onAdd: vi.fn().mockResolvedValue(true),
  onUpdate: vi.fn().mockResolvedValue(true),
  onMove: vi.fn().mockResolvedValue(undefined),
  onRemove: vi.fn().mockResolvedValue(undefined),
});

type User = ReturnType<typeof userEvent.setup>;

const open = (
  stages: JobStage[],
  over: {
    edits?: ReturnType<typeof edits>;
    extras?: StageExtras;
    canManage?: boolean;
  } = {},
) => {
  const given = over.edits ?? edits();
  renderInToasts(
    <StageEditor
      stages={stages}
      canManage={over.canManage ?? true}
      busy={false}
      edits={given}
      extras={over.extras}
    />,
  );
  return given;
};

/** What the menu on a stage offers, by name. */
const menuOf = async (user: User, name: string) => {
  await user.click(screen.getByRole("button", { name: `Actions for ${name}` }));
  return screen.getAllByRole("menuitem").map((item) => item.textContent);
};
const pick = (user: User, item: string) =>
  user.click(screen.getByRole("menuitem", { name: item }));

const edit = async (user: User, name: string) => {
  await menuOf(user, name);
  await pick(user, "Edit stage");
  return screen.findByRole("dialog", { name: `Edit ${name}` });
};

const line = (name: string) =>
  screen.getByText(name).closest("li") as HTMLElement;

describe("the stages of a job", () => {
  it("say what each is for, who is in it, and what it needs", () => {
    open(typed());
    expect(line("Applied")).toHaveTextContent("12 people here");
    expect(line("Panel day")).toHaveTextContent(
      "Interview · Needs a scorecard",
    );
    expect(line("Applied")).not.toHaveTextContent("scorecard");
  });

  it("cannot lose the Applied stage or move it, and an ending stays last", async () => {
    const user = userEvent.setup();
    open(typed());
    for (const [name, offered] of [
      ["Applied", ["Edit stage"]],
      ["Panel day", ["Edit stage", "Remove stage"]],
    ] as const) {
      expect(await menuOf(user, name)).toEqual(offered);
      await user.keyboard("{Escape}");
    }
    expect(await menuOf(user, "Hired")).not.toContain("Move up");
  });

  it("leaves 'is anybody in it' to the API: an occupied stage can still be asked to go", async () => {
    const user = userEvent.setup();
    const given = open(
      withMiddle(stage("s", "Phone chat", 1, "SCREENING", { currentCount: 4 })),
    );
    await menuOf(user, "Phone chat");
    await pick(user, "Remove stage");
    expect(given.onRemove).toHaveBeenCalledWith("s");
  });

  it("moves a middle stage by one place", async () => {
    const user = userEvent.setup();
    const given = open(
      withMiddle(
        stage("s", "Phone chat", 1, "SCREENING"),
        stage("t", "Take-home", 2, "TEST"),
      ),
    );
    await menuOf(user, "Phone chat");
    await pick(user, "Move down");
    expect(given.onMove).toHaveBeenCalledWith("s", 1);
  });

  it("adds a stage with a type, never an ending, and only an interview asks about scorecards", async () => {
    const user = userEvent.setup();
    const given = open(typed());
    await user.click(screen.getByRole("button", { name: "Add stage" }));
    const dialog = await screen.findByRole("dialog", { name: "Add a stage" });
    await user.type(within(dialog).getByLabelText("Name"), "Case study");
    const type = within(dialog).getByLabelText(
      "What happens here",
    ) as HTMLSelectElement;
    expect([...type.options].map((o) => o.text)).toEqual([
      "Screening",
      "Test",
      "Interview",
      "Offer",
    ]);
    expect(within(dialog).queryByRole("checkbox")).not.toBeInTheDocument();
    await user.selectOptions(type, "Interview");
    expect(
      within(dialog).getByRole("checkbox", {
        name: "Needs a scorecard before moving on",
      }),
    ).not.toBeChecked();
    await user.selectOptions(type, "Test");
    await user.click(within(dialog).getByRole("button", { name: "Add stage" }));
    expect(given.onAdd).toHaveBeenCalledWith({
      name: "Case study",
      type: "TEST",
      requiresScorecards: false,
    });
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
  });

  it("keeps the dialog, and what was typed, when the stage was refused", async () => {
    const user = userEvent.setup();
    const given = edits();
    given.onAdd.mockResolvedValue(false);
    open(typed(), { edits: given });
    await user.click(screen.getByRole("button", { name: "Add stage" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Name"), "Case study");
    await user.click(within(dialog).getByRole("button", { name: "Add stage" }));
    await waitFor(() => expect(given.onAdd).toHaveBeenCalled());
    expect(within(dialog).getByLabelText("Name")).toHaveValue("Case study");
  });

  it("changes a stage, sending only what changed", async () => {
    const user = userEvent.setup();
    const given = open(typed());
    const dialog = await edit(user, "Panel day");
    await user.selectOptions(
      within(dialog).getByLabelText("What happens here"),
      "Test",
    );
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    /* A test cannot need a scorecard, so that goes with it. */
    expect(given.onUpdate).toHaveBeenCalledWith("i", {
      type: "TEST",
      requiresScorecards: false,
    });
  });

  it("sends nothing at all when nothing was changed", async () => {
    const user = userEvent.setup();
    const given = open(typed());
    const dialog = await edit(user, "Panel day");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(given.onUpdate).not.toHaveBeenCalled();
  });

  it("shows no type for a job made before stage types, and sends none", async () => {
    const user = userEvent.setup();
    const given = open([
      stage("x", "Sourcing", 0, undefined),
      stage("y", "Offer", 1, undefined),
    ]);
    const dialog = await edit(user, "Sourcing");
    expect(
      within(dialog).queryByLabelText("What happens here"),
    ).not.toBeInTheDocument();
    const name = within(dialog).getByLabelText("Name");
    await user.clear(name);
    await user.type(name, "Applications");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(given.onUpdate).toHaveBeenCalledWith("x", { name: "Applications" });
  });

  it("offers nothing to change to somebody who cannot manage hiring", () => {
    open(typed(), { canManage: false });
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});

/* ----------------------------------------------- what a stage sends, and who sits on it */

const setting = (
  stageId: string,
  name: string,
  order: number,
  type: StageSetting["type"],
  over: Partial<StageSetting> = {},
): StageSetting => ({
  stageId,
  name,
  order,
  type,
  emailTemplateId: null,
  panel: null,
  ...over,
});

const settings: StageSetting[] = [
  setting("a", "Applied", 0, "APPLIED"),
  setting("i", "Panel day", 1, "INTERVIEW", {
    emailTemplateId: "t1",
    panel: [
      {
        employeeId: "p1",
        userId: null,
        kind: "EMPLOYEE",
        name: "Chidi Nwosu",
        jobTitle: "Engineer",
      },
    ],
  }),
  setting("h", "Hired", 2, "HIRED"),
  setting("r", "Rejected", 3, "REJECTED"),
];

const template = (
  id: string,
  name: string,
  over: Partial<EmailCatalog["templates"][number]> = {},
): EmailCatalog["templates"][number] => ({
  id,
  kind: "STAGE_UPDATE",
  kindLabel: "Update on their application",
  name,
  subject: "s",
  body: "b",
  isDefault: false,
  archived: false,
  usedByStages: 0,
  ...over,
});

const catalog: EmailCatalog = {
  fields: [],
  kinds: [],
  sender: null,
  templates: [
    template("t1", "Interview invitation", { kind: "INVITE" }),
    template("t2", "Next stage"),
    template("t3", "Old decline", { kind: "DECLINE", archived: true }),
  ],
};

const setEmail = vi.fn();
const setPanel = vi.fn();
const changed = vi.fn();
const extras: StageExtras = {
  requisitionId: "r1",
  gateway: { stages: { setEmail, setPanel } } as unknown as PipelineGateway,
  settings,
  catalog,
  onChanged: changed,
};

beforeEach(() => {
  setEmail.mockReset().mockResolvedValue(undefined);
  setPanel.mockReset().mockResolvedValue([]);
  changed.mockReset();
});

const EMAIL = "Email to offer";

describe("the email a stage offers", () => {
  it("is on the stage's line, by its name, with who interviews", () => {
    open(typed(), { extras });
    expect(line("Panel day")).toHaveTextContent("Email: Interview invitation");
    expect(line("Panel day")).toHaveTextContent("Chidi Nwosu");
    expect(line("Applied")).not.toHaveTextContent("Email");
  });

  it("is one of the company's that is not archived, or none, and says it asks before it sends", async () => {
    const user = userEvent.setup();
    open(typed(), { extras });
    const dialog = await edit(user, "Applied");
    const select = within(dialog).getByLabelText(EMAIL) as HTMLSelectElement;
    expect([...select.options].map((o) => o.text)).toEqual([
      "No email",
      "Interview invitation",
      "Next stage",
    ]);
    expect(dialog).toHaveTextContent("You are asked before it is sent.");
  });

  it("is not offered on Hired or Rejected: nobody is moved into them by hand", async () => {
    const user = userEvent.setup();
    open(typed(), { extras });
    for (const name of ["Hired", "Rejected"]) {
      const dialog = await edit(user, name);
      expect(within(dialog).queryByLabelText(EMAIL)).not.toBeInTheDocument();
      await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
      await waitFor(() =>
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
      );
    }
  });

  it("is saved with the dialog, taken off with 'No email', and touches nothing else", async () => {
    const user = userEvent.setup();
    const given = open(typed(), { extras });
    let dialog = await edit(user, "Applied");
    await user.selectOptions(
      within(dialog).getByLabelText(EMAIL),
      "Next stage",
    );
    expect(setEmail).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(setEmail).toHaveBeenCalledWith("r1", "a", "t2"));
    await waitFor(() => expect(changed).toHaveBeenCalled());

    dialog = await edit(user, "Panel day");
    await user.selectOptions(within(dialog).getByLabelText(EMAIL), "No email");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(setEmail).toHaveBeenLastCalledWith("r1", "i", null),
    );
    expect(setPanel).not.toHaveBeenCalled();
    expect(given.onUpdate).not.toHaveBeenCalled();
  });

  it("keeps the dialog and says so when the API refuses it", async () => {
    setEmail.mockRejectedValue(new Error("no"));
    const user = userEvent.setup();
    open(typed(), { extras });
    const dialog = await edit(user, "Applied");
    await user.selectOptions(
      within(dialog).getByLabelText(EMAIL),
      "Next stage",
    );
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Not saved")).toBeInTheDocument();
    expect(within(dialog).getByLabelText(EMAIL)).toHaveValue("t2");
    expect(changed).not.toHaveBeenCalled();
  });
});

describe("who interviews at a stage", () => {
  it("is asked of an interview stage and of no other", async () => {
    const user = userEvent.setup();
    open(typed(), { extras });
    const dialog = await edit(user, "Applied");
    expect(
      within(dialog).queryByRole("list", { name: "Interviewers" }),
    ).not.toBeInTheDocument();
  });

  it("adds somebody by sending the whole set, and does not offer who is already on it", async () => {
    const user = userEvent.setup();
    open(typed(), { extras });
    const dialog = await edit(user, "Panel day");
    await user.click(
      within(dialog).getByRole("combobox", { name: /Interviewers/ }),
    );
    expect(
      screen.queryByRole("option", { name: /Chidi Nwosu/ }),
    ).not.toBeInTheDocument();
    await user.click(
      await screen.findByRole("option", { name: /Emeka Anyanwu/ }),
    );
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(setPanel).toHaveBeenCalledWith("r1", "i", {
        employeeIds: ["p1", "p2"],
        userIds: [],
      }),
    );
    expect(setEmail).not.toHaveBeenCalled();
  });

  it("can be emptied", async () => {
    const user = userEvent.setup();
    open(typed(), { extras });
    const dialog = await edit(user, "Panel day");
    await user.click(
      within(
        within(dialog).getByRole("list", { name: "Interviewers" }),
      ).getByRole("button", { name: /Take Chidi Nwosu off/ }),
    );
    expect(dialog).toHaveTextContent("Nobody yet.");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(setPanel).toHaveBeenCalledWith("r1", "i", {
        employeeIds: [],
        userIds: [],
      }),
    );
  });
});

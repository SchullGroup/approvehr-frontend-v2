import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { demoPipeline } from "@/lib/hiring/pipeline/demo-store";
import { renderInToasts } from "./pipeline-workspace-helpers";

/**
 * The three places a company shapes its hiring: pipeline templates, the reasons
 * people are rejected for, and the tags put on candidates. All in a demo, so the
 * real demo gateway answers.
 *
 * What matters on these pages is that the rules show up beside the thing they are
 * about — a stage that cannot be removed says why, a template that cannot end says
 * so before Save — and that a refusal is the sentence the API would write.
 */

vi.mock("@/lib/store/session", () => ({
  useSession: () => ({
    isConnected: false,
    isLoading: false,
    user: null,
    organization: undefined,
  }),
  useOrgTimezone: () => "Africa/Lagos",
}));
vi.mock("@/lib/permissions", () => ({
  useCan: () => true,
  usePermissions: () => ({ can: () => true, loading: false }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/hiring/settings/pipelines",
  useSearchParams: () => new URLSearchParams(),
}));

const { TemplatesScreen } =
  await import("@/app/(app)/hiring/settings/pipelines/templates-screen");
const { ReasonsScreen } =
  await import("@/app/(app)/hiring/settings/rejection-reasons/reasons-screen");
const { TagsScreen } =
  await import("@/app/(app)/hiring/settings/tags/tags-screen");

/** Something from the ... menu beside one row. */
const choose = async (
  user: ReturnType<typeof userEvent.setup>,
  row: string,
  action: string | RegExp,
) => {
  await user.click(screen.getByRole("button", { name: `More for ${row}` }));
  await user.click(await screen.findByRole("menuitem", { name: action }));
};

beforeEach(() => {
  window.localStorage?.clear?.();
  demoPipeline.reset();
});

/* ------------------------------------------------------------- templates */

describe("sets of stages", () => {
  it("are listed with their stages in order, and the default is marked", async () => {
    renderInToasts(<TemplatesScreen />);
    expect(await screen.findByText("Standard hiring")).toBeInTheDocument();
    expect(screen.getByText("Used for new jobs")).toBeInTheDocument();
    const chain = screen.getByRole("list", { name: "Stages in Quick hire" });
    expect(
      within(chain)
        .getAllByRole("listitem")
        .map((li) => li.textContent?.replace("›", "").trim()),
    ).toEqual(["Applied", "Interview", "Offer", "Hired", "Rejected"]);
  });

  it("carry no sentence under the title about how roles copy them", async () => {
    renderInToasts(<TemplatesScreen />);
    await screen.findByText("Quick hire");
    expect(
      screen.queryByText(/Roles copy it when they are created/),
    ).toBeNull();
  });

  it("can be made the default, and only one is", async () => {
    const user = userEvent.setup();
    renderInToasts(<TemplatesScreen />);
    await screen.findByText("Quick hire");
    const quick = screen.getByText("Quick hire").closest("li") as HTMLElement;
    await choose(user, "Quick hire", "Use for new jobs");
    await waitFor(() =>
      expect(within(quick).getByText("Used for new jobs")).toBeInTheDocument(),
    );
    expect(screen.getAllByText("Used for new jobs")).toHaveLength(1);
  });

  it("can be duplicated", async () => {
    const user = userEvent.setup();
    renderInToasts(<TemplatesScreen />);
    await screen.findByText("Quick hire");
    await choose(user, "Quick hire", "Make a copy");
    expect(await screen.findByText("Quick hire copy")).toBeInTheDocument();
  });

  it("does not offer to delete the one new jobs start from", async () => {
    const user = userEvent.setup();
    renderInToasts(<TemplatesScreen />);
    await screen.findByText("Standard hiring");
    await user.click(
      screen.getByRole("button", { name: "More for Standard hiring" }),
    );
    expect(
      await screen.findByRole("menuitem", { name: "Make a copy" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Delete" })).toBeNull();
  });

  it("delete a template that is not the default, and say jobs are not changed", async () => {
    const user = userEvent.setup();
    renderInToasts(<TemplatesScreen />);
    await screen.findByText("Quick hire");
    await choose(user, "Quick hire", "Delete");
    const confirm = await screen.findByRole("dialog", {
      name: "Delete Quick hire?",
    });
    expect(confirm).toHaveTextContent(
      "Jobs already made from it are not changed",
    );
    await user.click(within(confirm).getByRole("button", { name: "Delete" }));
    await waitFor(() =>
      expect(screen.queryByText("Quick hire")).not.toBeInTheDocument(),
    );
  });
});

describe("the template editor", () => {
  async function openNew(user: ReturnType<typeof userEvent.setup>) {
    renderInToasts(<TemplatesScreen />);
    await user.click(
      await screen.findByRole("button", { name: "New set of stages" }),
    );
    return screen.findByRole("dialog", { name: "New set of stages" });
  }

  it("starts from a sensible pipeline and tells the person what saving does", async () => {
    const user = userEvent.setup();
    const dialog = await openNew(user);
    expect(dialog).toHaveTextContent(
      "A job copies these when it is made. Jobs already open do not change.",
    );
    const names = within(dialog)
      .getAllByRole("textbox")
      .map((input) => (input as HTMLInputElement).value);
    expect(names).toEqual(["", "Applied", "Interview", "Hired", "Rejected"]);
  });

  it("saves a set, and it is on the list", async () => {
    const user = userEvent.setup();
    const dialog = await openNew(user);
    await user.type(
      within(dialog).getByLabelText(/^Name( required)?$/),
      "Campus drive",
    );
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Campus drive")).toBeInTheDocument();
  });

  it("will not let the Applied stage be removed, and says why under it", async () => {
    const user = userEvent.setup();
    const dialog = await openNew(user);
    expect(
      within(dialog).getByRole("button", { name: "Remove Applied" }),
    ).toBeDisabled();
    expect(dialog).toHaveTextContent("New candidates land here, so it stays.");
  });

  it("will not remove the only ending, but removes an ordinary stage", async () => {
    const user = userEvent.setup();
    const dialog = await openNew(user);
    await user.click(
      within(dialog).getByRole("button", { name: "Remove Hired" }),
    );
    expect(
      within(dialog).getByRole("button", { name: "Remove Rejected" }),
    ).toBeDisabled();
    await user.click(
      within(dialog).getByRole("button", { name: "Remove Interview" }),
    );
    expect(
      within(dialog).queryByDisplayValue("Interview"),
    ).not.toBeInTheDocument();
  });

  it("puts a stage added in a hurry before the endings, not after Hired", async () => {
    const user = userEvent.setup();
    const dialog = await openNew(user);
    await user.click(
      within(dialog).getByRole("button", { name: "Add a stage" }),
    );
    const names = within(dialog)
      .getAllByRole("textbox")
      .map((input) => (input as HTMLInputElement).value);
    expect(names).toEqual([
      "",
      "Applied",
      "Interview",
      "New stage",
      "Hired",
      "Rejected",
    ]);
  });

  it("reorders with buttons that name the stage, and keeps the endings last", async () => {
    const user = userEvent.setup();
    const dialog = await openNew(user);
    await user.click(
      within(dialog).getByRole("button", { name: "Add a stage" }),
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Move New stage up" }),
    );
    const names = within(dialog)
      .getAllByRole("textbox")
      .map((input) => (input as HTMLInputElement).value);
    expect(names.slice(1, 4)).toEqual(["Applied", "New stage", "Interview"]);
    /* Hired cannot move up into the stages people pass through. */
    expect(
      within(dialog).getByRole("button", { name: "Move Hired up" }),
    ).toBeDisabled();
    /* Nothing goes above Applied. */
    expect(
      within(dialog).getByRole("button", { name: "Move Applied down" }),
    ).toBeDisabled();
  });

  it("flags a repeated name on the stage that repeats it, before Save goes anywhere", async () => {
    const user = userEvent.setup();
    const dialog = await openNew(user);
    await user.type(
      within(dialog).getByLabelText(/^Name( required)?$/),
      "Repeats",
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Add a stage" }),
    );
    const name = within(dialog).getByDisplayValue("New stage");
    await user.clear(name);
    await user.type(name, "interview");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(
      (
        await within(dialog).findAllByText(
          /Another stage already has this name/,
        )
      ).length,
    ).toBeGreaterThan(0);
    /* Nothing was saved. */
    expect(demoPipeline.current().templates.map((t) => t.name)).not.toContain(
      "Repeats",
    );
  });

  it("does not offer a second Applied, Hired or Rejected stage", async () => {
    const user = userEvent.setup();
    const dialog = await openNew(user);
    await user.click(
      within(dialog).getByRole("button", { name: "Add a stage" }),
    );
    const select = within(dialog).getByLabelText(
      "What New stage is for",
    ) as HTMLSelectElement;
    expect([...select.options].map((o) => o.text)).toEqual([
      "Screening",
      "Test",
      "Interview",
      "Offer",
    ]);
  });

  it("only an interview can wait for scorecards, and changing the type drops it", async () => {
    const user = userEvent.setup();
    const dialog = await openNew(user);
    const box = within(dialog).getByRole("checkbox", {
      name: /hands in a scorecard before a candidate moves on/,
    });
    expect(box).toBeChecked();
    await user.selectOptions(
      within(dialog).getByLabelText("What Interview is for"),
      "Test",
    );
    expect(
      within(dialog).queryByRole("checkbox", {
        name: /hands in a scorecard before a candidate moves on/,
      }),
    ).not.toBeInTheDocument();
    await user.selectOptions(
      within(dialog).getByLabelText("What Interview is for"),
      "Interview",
    );
    expect(
      within(dialog).getByRole("checkbox", {
        name: /hands in a scorecard before a candidate moves on/,
      }),
    ).not.toBeChecked();
  });

  it("starts blank each time it opens", async () => {
    const user = userEvent.setup();
    const dialog = await openNew(user);
    await user.type(
      within(dialog).getByLabelText(/^Name( required)?$/),
      "Half done",
    );
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await user.click(
      await screen.findByRole("button", { name: "New set of stages" }),
    );
    const again = await screen.findByRole("dialog", {
      name: "New set of stages",
    });
    expect(within(again).getByLabelText(/^Name( required)?$/)).toHaveValue("");
  });

  it("edits an existing template from what it has", async () => {
    const user = userEvent.setup();
    renderInToasts(<TemplatesScreen />);
    await user.click(
      await screen.findByRole("button", { name: "Edit Quick hire" }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Edit Quick hire",
    });
    expect(within(dialog).getByLabelText(/^Name( required)?$/)).toHaveValue(
      "Quick hire",
    );
    await user.clear(within(dialog).getByLabelText(/^Name( required)?$/));
    await user.type(
      within(dialog).getByLabelText(/^Name( required)?$/),
      "Faster hire",
    );
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Faster hire")).toBeInTheDocument();
  });
});

/* ---------------------------------------------------- rejection reasons */

describe("rejection reasons", () => {
  it("are listed with how many people each was given to, and no nought beside one nobody was", async () => {
    const made = demoPipeline.current();
    demoPipeline.commit({
      ...made,
      apps: made.apps.map((app, i) => ({
        ...app,
        rejection:
          i < 2
            ? {
                label: "Does not meet the must-haves",
                note: null,
                at: "2026-08-01T09:00:00.000Z",
              }
            : null,
      })),
    });
    renderInToasts(<ReasonsScreen />);
    const row = (
      await screen.findByText("Does not meet the must-haves")
    ).closest("li") as HTMLElement;
    expect(row).toHaveTextContent("Given to 2 people");
    expect(screen.getAllByText(/^Given to/)).toHaveLength(1);
  });

  it("a new one is added to the list the picker reads", async () => {
    const user = userEvent.setup();
    renderInToasts(<ReasonsScreen />);
    await user.type(
      await screen.findByLabelText("New reason"),
      "Not eligible to work here",
    );
    await user.click(screen.getByRole("button", { name: "Add reason" }));
    expect(
      await screen.findByText("Not eligible to work here"),
    ).toBeInTheDocument();
    expect(demoPipeline.current().reasons.map((r) => r.label)).toContain(
      "Not eligible to work here",
    );
  });

  it("one is renamed in place", async () => {
    const user = userEvent.setup();
    renderInToasts(<ReasonsScreen />);
    await screen.findByText("Cannot start in time");
    await choose(user, "Cannot start in time", "Rename");
    const box = screen.getByRole("textbox", {
      name: "Rename Cannot start in time",
    });
    await user.clear(box);
    await user.type(box, "Cannot start by the date we need");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(
      await screen.findByText("Cannot start by the date we need"),
    ).toBeInTheDocument();
  });

  it("switching one off stops it being offered but keeps it listed", async () => {
    const user = userEvent.setup();
    renderInToasts(<ReasonsScreen />);
    const row = (
      await screen.findByText("Did not attend the interview")
    ).closest("li") as HTMLElement;
    await choose(user, "Did not attend the interview", /^Stop offering it/);
    await waitFor(() =>
      expect(within(row).getByText("Not offered")).toBeInTheDocument(),
    );
    await choose(user, "Did not attend the interview", "Offer it again");
    await waitFor(() =>
      expect(within(row).queryByText("Not offered")).toBeNull(),
    );
  });

  it("will not switch off the last one that is on", async () => {
    const book = demoPipeline.current();
    demoPipeline.commit({
      ...book,
      reasons: book.reasons.map((r, i) => ({ ...r, active: i === 0 })),
    });
    const user = userEvent.setup();
    renderInToasts(<ReasonsScreen />);
    await screen.findByText("Does not meet the must-haves");
    await user.click(
      screen.getByRole("button", {
        name: "More for Does not meet the must-haves",
      }),
    );
    expect(
      await screen.findByRole("menuitem", { name: "Rename" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("menuitem", { name: /Stop offering it/ }),
    ).toBeNull();
    expect(
      screen.getByText(
        "One reason has to stay on, or nobody could be turned down.",
      ),
    ).toBeInTheDocument();
  });

  it("refuses a repeat in the API's words", async () => {
    const user = userEvent.setup();
    renderInToasts(<ReasonsScreen />);
    await user.type(
      await screen.findByLabelText("New reason"),
      "cannot start in time",
    );
    await user.click(screen.getByRole("button", { name: "Add reason" }));
    expect(
      await screen.findByText('"cannot start in time" is already on the list.'),
    ).toBeInTheDocument();
  });
});

/* ------------------------------------------------------------------ tags */

describe("tags", () => {
  it("are listed with how many people carry each", async () => {
    renderInToasts(<TagsScreen />);
    expect(await screen.findByText("Strong CV")).toBeInTheDocument();
    expect(
      screen.getAllByText(/On \d+ (person|people)/).length,
    ).toBeGreaterThan(0);
  });

  it("are added, renamed and refused when repeated", async () => {
    const user = userEvent.setup();
    renderInToasts(<TagsScreen />);
    await user.type(await screen.findByLabelText("New tag"), "Boot camp");
    await user.click(screen.getByRole("button", { name: "Add tag" }));
    expect(await screen.findByText("Boot camp")).toBeInTheDocument();

    await user.type(screen.getByLabelText("New tag"), "boot camp");
    await user.click(screen.getByRole("button", { name: "Add tag" }));
    expect(
      await screen.findByText('There is already a tag called "boot camp".'),
    ).toBeInTheDocument();
  });

  it("deleting says how many people it comes off before it does", async () => {
    const user = userEvent.setup();
    renderInToasts(<TagsScreen />);
    await screen.findByText("Strong CV");
    await choose(user, "Strong CV", "Delete");
    const dialog = await screen.findByRole("dialog", {
      name: 'Delete "Strong CV"?',
    });
    expect(dialog).toHaveTextContent(/It comes off \d+ (person|people)\./);
    expect(dialog).toHaveTextContent("Nobody is turned down, moved or changed");
    await user.click(
      within(dialog).getByRole("button", { name: "Delete tag" }),
    );
    await waitFor(() =>
      expect(screen.queryByText("Strong CV")).not.toBeInTheDocument(),
    );
    expect(
      demoPipeline.current().apps.some((a) => a.tagIds.includes("tag-1")),
    ).toBe(false);
  });
});

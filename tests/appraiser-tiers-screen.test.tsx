import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import type {
  ApiTierBody,
  ApiTierMap,
  ApiTierWrite,
} from "@/lib/api/appraiser-tiers";
import {
  IDS,
  NOTE,
  SUMMARY,
  WARNING_BO,
  adaRow,
  mapView,
} from "./appraiser-tiers-fixtures";

/**
 * Who is in each tier for each person in a period that uses tiers.
 *
 * Everything drawn is the server's: the tiers the period uses, who is in each, where each comes from, the sentence
 * for an empty spot (behind a mark in the cell it is about), the one sentence for the period and what the split does
 * not reach. The one thing done here is **Change**, which sends only the tiers that changed.
 */

vi.mock("@/lib/store/employees-api", () => ({
  useEmployeeDirectory: () => ({
    people: [
      {
        id: IDS.vee,
        fullName: "Vee Test",
        jobTitle: "Manager",
        managerId: null,
      },
      {
        id: IDS.lead,
        fullName: "Lead Test",
        jobTitle: "Lead",
        managerId: null,
      },
      {
        id: IDS.boss,
        fullName: "Boss Test",
        jobTitle: "Director",
        managerId: null,
      },
      {
        id: IDS.gus,
        fullName: "Gus Test",
        jobTitle: "Analyst",
        managerId: null,
      },
      {
        id: IDS.ada,
        fullName: "Ada Test",
        jobTitle: "Analyst",
        managerId: null,
      },
      { id: "p1", fullName: "Pat One", jobTitle: "Analyst", managerId: null },
      { id: "p2", fullName: "Pat Two", jobTitle: "Analyst", managerId: null },
      { id: "p3", fullName: "Pat Three", jobTitle: "Analyst", managerId: null },
    ],
    employees: [],
    loading: false,
    error: null,
  }),
}));

import { AppraiserTiers } from "@/components/performance/appraiser-tiers";

const setTiers =
  vi.fn<(employeeId: string, tiers: ApiTierBody) => Promise<ApiTierWrite>>();
const reload = vi.fn();

const tiersOf = (map: ApiTierMap | null, over: object = {}) => ({
  map,
  loading: false,
  error: null,
  predates: false,
  reload,
  setTiers,
  ...over,
});

const mount = (map: ApiTierMap | null = mapView(), over: object = {}) =>
  render(
    <ToastProvider>
      <AppraiserTiers tiers={tiersOf(map, over)} cycleName="H2 2026" />
    </ToastProvider>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  setTiers.mockResolvedValue({
    subjectId: IDS.ada,
    row: adaRow(),
    formsCreated: 1,
    removed: 0,
  });
});

describe("the table", () => {
  it("has a column for each tier the period uses, in the fixed order, and the people in each with where they come from", () => {
    mount();
    const table = screen.getByRole("table");
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((one) => one.textContent),
    ).toEqual(["Person", "Manager", "Team lead", "Management", "Change"]);
    const ada = within(table).getByRole("row", { name: /Ada Test/ });
    expect(within(ada).getByText("Vee Test")).toBeInTheDocument();
    expect(within(ada).getByText("From their team")).toBeInTheDocument();
    /* The reporting line is where they all start, so it goes without saying. */
    expect(within(ada).queryByText(/reporting line/)).toBeNull();
  });

  it("draws only the tiers the period uses", () => {
    mount(mapView({ used: ["MANAGER", "MANAGEMENT"] }));
    expect(
      screen.queryByRole("columnheader", { name: "Team lead" }),
    ).toBeNull();
  });

  it("marks a spot somebody chose, a person who has left and a review already sent", () => {
    const row = adaRow();
    const manager = row.tiers[0];
    if (manager) {
      manager.people = [
        {
          ...manager.people[0]!,
          unavailable: true,
          submitted: true,
          from: "CHOSEN",
        },
      ];
    }
    mount(mapView({ rows: [row] }));
    expect(screen.getByText("(has left)")).toBeInTheDocument();
    expect(screen.getByText("Chosen · Sent")).toBeInTheDocument();
  });

  it("says Nobody for an empty tier, with the server's sentence behind a mark in that cell", async () => {
    mount();
    const bo = screen.getByRole("row", { name: /Bo Test/ });
    expect(within(bo).getByText("Nobody")).toBeInTheDocument();
    await userEvent.click(within(bo).getByRole("button", { name: WARNING_BO }));
    expect(screen.getAllByText(WARNING_BO).length).toBeGreaterThan(0);
    /* A person with nothing wrong has no mark. */
    const ada = screen.getByRole("row", { name: /Ada Test/ });
    expect(
      within(ada).queryByRole("button", { name: /has nobody in/ }),
    ).toBeNull();
  });

  it("says the sentence for the whole period as plain text, and what the split does not reach", () => {
    mount();
    expect(screen.getByText(SUMMARY)).toBeInTheDocument();
    expect(screen.getByText(NOTE)).toBeInTheDocument();
  });

  it("says nothing about empty tiers when there are none", () => {
    mount(
      mapView({
        summary: null,
        rows: [adaRow()],
        counts: {
          people: 1,
          withWarnings: 0,
          empty: { MANAGER: 0, TEAM_LEAD: 0, MANAGEMENT: 0 },
        },
      }),
    );
    expect(screen.queryByText(SUMMARY)).toBeNull();
    expect(
      screen.queryByRole("switch", { name: "Only people with an empty tier" }),
    ).toBeNull();
  });
});

describe("the splits it names", () => {
  it("lists each section the period splits, in the server's words, with where to change them while it is a draft", () => {
    mount();
    expect(screen.getByText("Behavioural competency")).toBeInTheDocument();
    expect(
      screen.getByText(/Manager 30%, Team lead 30% and Management 40%/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Change the splits" }),
    ).toHaveAttribute("href", "/settings/performance?tab=sections");
  });

  it("says they were copied onto the period when it started, and offers no link to change them", () => {
    mount(mapView({ started: true, stage: "SELF" }));
    expect(
      screen.getByText(
        "These splits were copied onto the period when it started.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Change the splits" }),
    ).toBeNull();
  });

  it("says it in the singular for one question", () => {
    mount(mapView({ questionSplits: 1 }));
    expect(
      screen.getByText("1 question has a split of its own."),
    ).toBeInTheDocument();
  });

  it("says how many questions carry a split of their own", () => {
    mount(mapView({ questionSplits: 2 }));
    expect(
      screen.getByText("2 questions have a split of their own."),
    ).toBeInTheDocument();
  });
});

describe("narrowing the list", () => {
  it("searches by name", async () => {
    mount();
    await userEvent.type(
      screen.getByRole("textbox", { name: "Search people" }),
      "bo",
    );
    expect(screen.queryByRole("row", { name: /Ada Test/ })).toBeNull();
    expect(screen.getByRole("row", { name: /Bo Test/ })).toBeInTheDocument();
  });

  it("shows only the people with an empty tier", async () => {
    mount();
    await userEvent.click(
      screen.getByRole("switch", { name: "Only people with an empty tier" }),
    );
    expect(screen.queryByRole("row", { name: /Ada Test/ })).toBeNull();
    expect(screen.getByRole("row", { name: /Bo Test/ })).toBeInTheDocument();
  });

  it("says nobody matches, and shows fifty at a time", async () => {
    const many = Array.from({ length: 60 }, (_, index) => ({
      ...adaRow(),
      employeeId: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
      employeeName: `Person ${String(index).padStart(2, "0")}`,
    }));
    mount(mapView({ rows: many }));
    expect(screen.getAllByRole("row")).toHaveLength(51);
    await userEvent.click(screen.getByRole("button", { name: "Show more" }));
    expect(screen.getAllByRole("row")).toHaveLength(61);
    await userEvent.type(
      screen.getByRole("textbox", { name: "Search people" }),
      "zzz",
    );
    expect(screen.getByText("Nobody matches")).toBeInTheDocument();
  });
});

describe("what is not drawn", () => {
  it("has no Change column for somebody who may not change it", () => {
    mount(mapView({ editable: false }));
    expect(screen.queryByRole("columnheader", { name: "Change" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Change tiers/ })).toBeNull();
  });

  it("says it did not load, with the way to try again, and never an empty table", async () => {
    mount(null, { error: new Error("boom"), loading: false });
    expect(screen.queryByRole("table")).toBeNull();
    expect(
      screen.getByRole("button", { name: /try again/i }),
    ).toBeInTheDocument();
  });
});

describe("changing a person's tiers", () => {
  const openFor = async (name: string) => {
    await userEvent.click(
      screen.getByRole("button", { name: `Change tiers, ${name}` }),
    );
    return screen.getByRole("dialog");
  };

  it("opens on each tier as it is, from the reporting line, and sends nothing until something changes", async () => {
    mount();
    const dialog = await openFor("Ada Test");
    expect(within(dialog).getByText("Tiers for Ada Test")).toBeInTheDocument();
    expect(within(dialog).getByText("Now: Vee Test")).toBeInTheDocument();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Save tiers" }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(setTiers).not.toHaveBeenCalled();
  });

  it("sends only the tier that changed, the people chosen as ids", async () => {
    mount();
    const dialog = await openFor("Ada Test");
    const group = within(dialog).getByRole("group", { name: "Team lead" });
    await userEvent.click(
      within(group).getByRole("radio", { name: "Choose people" }),
    );
    await userEvent.click(
      within(group).getByRole("checkbox", { name: "Gus Test, Analyst" }),
    );
    expect(within(group).getByText("Chosen: Gus Test")).toBeInTheDocument();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Save tiers" }),
    );
    await waitFor(() =>
      expect(setTiers).toHaveBeenCalledWith(IDS.ada, { TEAM_LEAD: [IDS.gus] }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("leaves a tier somebody chose earlier out of what is sent, when another tier is the one that changed", async () => {
    mount();
    const dialog = await openFor("Bo Test");
    const group = within(dialog).getByRole("group", { name: "Team lead" });
    await userEvent.click(
      within(group).getByRole("radio", { name: "Choose people" }),
    );
    await userEvent.click(
      within(group).getByRole("checkbox", { name: "Gus Test, Analyst" }),
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Save tiers" }),
    );
    /* Management was chosen for Bo already and is not touched, so it is not sent again. */
    await waitFor(() =>
      expect(setTiers).toHaveBeenCalledWith(IDS.bo, { TEAM_LEAD: [IDS.gus] }),
    );
    expect(setTiers.mock.calls[0]?.[1]).not.toHaveProperty("MANAGEMENT");
  });

  it("cannot be closed while the write is out, and closes when it has been written", async () => {
    let finish: (value: ApiTierWrite) => void = () => undefined;
    setTiers.mockReturnValue(
      new Promise<ApiTierWrite>((resolve) => {
        finish = resolve;
      }),
    );
    mount();
    const dialog = await openFor("Ada Test");
    const group = within(dialog).getByRole("group", { name: "Team lead" });
    await userEvent.click(
      within(group).getByRole("radio", { name: "Choose people" }),
    );
    await userEvent.click(
      within(group).getByRole("checkbox", { name: "Gus Test, Analyst" }),
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Save tiers" }),
    );
    await waitFor(() => expect(setTiers).toHaveBeenCalledTimes(1));
    expect(
      within(dialog).getByRole("button", { name: "Cancel" }),
    ).toBeDisabled();
    await userEvent.keyboard("{Escape}");
    /* A dialog told to close stays in the page for its exit, so a test that looks at once cannot tell a dialog
       that was kept open from one that is on its way out. Wait past the exit. */
    await new Promise((resolve) => setTimeout(resolve, 450));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    finish({
      subjectId: IDS.ada,
      row: adaRow(),
      formsCreated: 0,
      removed: 0,
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("sends null for a tier that was chosen and is sent back to the reporting line", async () => {
    mount();
    const dialog = await openFor("Bo Test");
    const group = within(dialog).getByRole("group", { name: "Management" });
    await userEvent.click(
      within(group).getByRole("radio", { name: "Reporting line" }),
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Save tiers" }),
    );
    await waitFor(() =>
      expect(setTiers).toHaveBeenCalledWith(IDS.bo, { MANAGEMENT: null }),
    );
  });

  it("sends nothing while a tier is set to choose people and nobody is chosen", async () => {
    mount();
    const dialog = await openFor("Ada Test");
    const group = within(dialog).getByRole("group", { name: "Team lead" });
    await userEvent.click(
      within(group).getByRole("radio", { name: "Choose people" }),
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Save tiers" }),
    );
    expect(setTiers).not.toHaveBeenCalled();
    expect(within(group).getByRole("alert")).toBeVisible();
    expect(
      within(group).getByText(
        "Choose at least one person, or go back to the reporting line.",
      ),
    ).toBeInTheDocument();
  });

  it("holds at most five people in a tier: the sixth cannot be ticked, and it says so", async () => {
    mount();
    const dialog = await openFor("Ada Test");
    const group = within(dialog).getByRole("group", { name: "Manager" });
    await userEvent.click(
      within(group).getByRole("radio", { name: "Choose people" }),
    );
    for (const name of [
      "Vee Test, Manager",
      "Lead Test, Lead",
      "Boss Test, Director",
      "Gus Test, Analyst",
      "Pat One, Analyst",
    ]) {
      await userEvent.click(within(group).getByRole("checkbox", { name }));
    }
    expect(
      within(group).getByText("A tier holds at most five people."),
    ).toBeInTheDocument();
    expect(
      within(group).getByRole("checkbox", { name: "Pat Two, Analyst" }),
    ).toBeDisabled();
    /* One already ticked can still be taken off. */
    expect(
      within(group).getByRole("checkbox", { name: "Pat One, Analyst" }),
    ).toBeEnabled();
  });

  it("shows the server's refusal in the dialog, which stays open with what was chosen", async () => {
    setTiers.mockRejectedValue(
      new Error(
        "Lead Test already sent their review of Ada Test. You cannot take an appraiser off after they have answered, so they stay in their tier.",
      ),
    );
    mount();
    const dialog = await openFor("Ada Test");
    const group = within(dialog).getByRole("group", { name: "Team lead" });
    await userEvent.click(
      within(group).getByRole("radio", { name: "Choose people" }),
    );
    await userEvent.click(
      within(group).getByRole("checkbox", { name: "Gus Test, Analyst" }),
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Save tiers" }),
    );
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Lead Test already sent their review of Ada Test. You cannot take an appraiser off after they have answered, so they stay in their tier.",
    );
    expect(
      within(group).getByRole("checkbox", { name: "Gus Test, Analyst" }),
    ).toBeChecked();
  });

  it("is a new form every time it opens", async () => {
    mount();
    let dialog = await openFor("Ada Test");
    const group = within(dialog).getByRole("group", { name: "Team lead" });
    await userEvent.click(
      within(group).getByRole("radio", { name: "Choose people" }),
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Cancel" }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    dialog = await openFor("Ada Test");
    expect(
      within(
        within(dialog).getByRole("group", { name: "Team lead" }),
      ).getByRole("radio", { name: "Reporting line" }),
    ).toBeChecked();
  });

  it("says their appraisers were set one by one where they were", async () => {
    const row = { ...adaRow(), setOneByOne: true };
    mount(mapView({ rows: [row] }));
    const dialog = await openFor("Ada Test");
    expect(
      within(dialog).getByText(
        /Their appraisers were set one by one, so they count as the manager tier\./,
      ),
    ).toBeInTheDocument();
  });

  it("tells how many forms were written for the people added", async () => {
    mount();
    const dialog = await openFor("Ada Test");
    const group = within(dialog).getByRole("group", { name: "Team lead" });
    await userEvent.click(
      within(group).getByRole("radio", { name: "Choose people" }),
    );
    await userEvent.click(
      within(group).getByRole("checkbox", { name: "Gus Test, Analyst" }),
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Save tiers" }),
    );
    expect(
      await screen.findByText("Tiers saved for Ada Test"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("1 form written for the people just added."),
    ).toBeInTheDocument();
  });
});

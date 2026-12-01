import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { ToastProvider } from "@/components/ui";
import type { ApiCompetency, ApiSection } from "@/lib/api/performance";

/**
 * The Sections page as a person reads it: a card for each section, what it is worth in words, its settings in
 * the open and its competencies under them, and a page with nothing on it that says how to begin. A section's
 * place in the score is not on its card: the Counts towards setting is gone, and its weight is set under Parts
 * of the score.
 */

let sections: ApiSection[];
let competencies: ApiCompetency[];
let editable = true;
let canManage = true;
let createSection: Mock<(...args: unknown[]) => Promise<unknown>>;
let createCompetency: Mock<(...args: unknown[]) => Promise<unknown>>;
let updateSection: Mock<(...args: unknown[]) => Promise<unknown>>;

vi.mock("@/lib/store/performance", () => ({
  useSections: () => ({ sections, loading: false, reload: vi.fn() }),
  useFramework: () => ({
    competencies,
    groups: [],
    loading: false,
    error: null,
    source: "api",
    reload: vi.fn(),
  }),
  useFrameworkActions: () => ({
    editable,
    createSection: (...args: unknown[]) => createSection(...args),
    createCompetency: (...args: unknown[]) => createCompetency(...args),
    updateSection: (...args: unknown[]) => updateSection(...args),
    deleteSection: vi.fn(),
    updateCompetency: vi.fn().mockResolvedValue({}),
    archiveCompetency: vi.fn(),
    setChoiceOptions: vi.fn(),
  }),
}));
vi.mock("@/lib/permissions", () => ({ useCan: () => canManage }));

const { FrameworkEditor } =
  await import("@/app/(app)/performance/framework-editor");

const section = (over: Partial<ApiSection>): ApiSection => ({
  id: "s-core",
  name: "Core competency",
  order: 0,
  competencyCount: 0,
  component: "CORE_COMPETENCY",
  weightBp: 3000,
  ...over,
});

const competency = (over: Partial<ApiCompetency>): ApiCompetency => ({
  id: "c1",
  name: "Punctuality",
  sectionId: "s-core",
  sectionName: "Core competency",
  description: null,
  isCore: false,
  scaleMax: 5,
  active: true,
  archived: false,
  ratingCount: 0,
  ...over,
});

const show = (showSubsections = true) =>
  render(
    <ToastProvider>
      <FrameworkEditor showSubsections={showSubsections} />
    </ToastProvider>,
  );

/** The card a section's heading sits in. */
const cardOf = (name: string) =>
  screen.getByRole("heading", { name }).closest("[data-card]") as HTMLElement;

beforeEach(() => {
  editable = true;
  canManage = true;
  sections = [
    section({}),
    section({
      id: "s-lead",
      name: "Leadership",
      order: 1,
      component: null,
      weightBp: null,
    }),
  ];
  competencies = [competency({})];
  createSection = vi.fn().mockResolvedValue({});
  createCompetency = vi.fn().mockResolvedValue({});
  updateSection = vi.fn().mockResolvedValue({});
});

describe("a card for each section", () => {
  it("has the section's name as its heading, with its share of the score in words", () => {
    show();
    expect(
      within(cardOf("Core competency")).getByText("30% of the score"),
    ).toBeInTheDocument();
  });

  it("says not in the score for a section with no weight, with the reason behind an info mark, never 0%", () => {
    show();
    const lead = within(cardOf("Leadership"));
    expect(lead.getByText("Not in the score")).toBeInTheDocument();
    expect(
      lead.getByRole("button", {
        name: /Its ratings are recorded and do not enter the score/,
      }),
    ).toBeInTheDocument();
    expect(screen.queryByText("0%")).not.toBeInTheDocument();
  });

  it("draws no info mark for a section that is in the score", () => {
    show();
    expect(
      within(cardOf("Core competency")).queryByRole("button", {
        name: /Its ratings are recorded and do not enter the score/,
      }),
    ).not.toBeInTheDocument();
  });

  it("draws the rename pencil at the size the other small icon buttons use, not the icon's own 24px", () => {
    /* An icon with no size class is drawn at the library's default, 24px, which filled the 32px button
       and stood taller than the section's name beside it. */
    show();
    for (const name of ["Rename Core competency", "Rename Punctuality"]) {
      const icon = screen.getByRole("button", { name }).querySelector("svg");
      expect(icon, name).not.toBeNull();
      expect(Array.from(icon!.classList), name).toContain("size-4");
    }
  });

  it("counts them above the list", () => {
    show();
    expect(screen.getByText("2 sections")).toBeInTheDocument();
  });

  it("says 1 section for one", () => {
    sections = [section({})];
    show();
    expect(screen.getByText("1 section")).toBeInTheDocument();
  });

  it("has its settings in the card: who is asked, managers only, and the rest", () => {
    sections = [section({ askedOf: ["SELF", "MANAGER"], managersOnly: false })];
    show();
    const core = within(cardOf("Core competency"));
    expect(
      core.getByRole("radiogroup", {
        name: "Who is asked about Core competency",
      }),
    ).toBeInTheDocument();
    expect(
      core.getByRole("switch", { name: "Managers only, Core competency" }),
    ).toBeInTheDocument();
  });

  it("has no Counts towards: a section's place in the score is not set on its card", () => {
    /* Filed under an old part or under none, the card is the same: nothing to choose, and no "Not scored". */
    sections = [
      section({ askedOf: ["SELF", "MANAGER"], managersOnly: false }),
      section({
        id: "s-own",
        name: "Our values",
        order: 1,
        component: null,
        weightBp: 2000,
        askedOf: ["SELF", "MANAGER"],
        managersOnly: false,
      }),
    ];
    show();
    for (const name of ["Core competency", "Our values"]) {
      const card = within(cardOf(name));
      expect(card.queryByText(/counts towards/i)).not.toBeInTheDocument();
      expect(card.queryByRole("combobox")).not.toBeInTheDocument();
      expect(card.queryByText("Not scored")).not.toBeInTheDocument();
    }
  });

  it("reads a section's share from its weight alone, whatever old part it was or was not filed under", () => {
    sections = [
      section({
        id: "s-own",
        name: "Our values",
        component: null,
        weightBp: 2000,
      }),
      section({
        id: "s-old",
        name: "Old part, no weight",
        order: 1,
        component: "LEADERSHIP",
        weightBp: null,
      }),
    ];
    show();
    expect(
      within(cardOf("Our values")).getByText("20% of the score"),
    ).toBeInTheDocument();
    expect(
      within(cardOf("Old part, no weight")).getByText("Not in the score"),
    ).toBeInTheDocument();
  });

  it("sends only what was changed, and never a part of the score with it", async () => {
    const user = userEvent.setup();
    sections = [section({ askedOf: ["SELF", "MANAGER"], managersOnly: false })];
    show();
    await user.click(
      within(cardOf("Core competency")).getByRole("switch", {
        name: "Managers only, Core competency",
      }),
    );
    await waitFor(() => expect(updateSection).toHaveBeenCalledTimes(1));
    expect(updateSection.mock.calls[0]).toStrictEqual([
      "s-core",
      { managersOnly: true },
    ]);
  });

  it("labels each setting in words beside its control", () => {
    sections = [section({ askedOf: ["SELF", "MANAGER"], managersOnly: false })];
    show();
    const core = within(cardOf("Core competency"));
    for (const label of ["Who is asked", "Managers only"]) {
      expect(core.getAllByText(label).length).toBeGreaterThan(0);
    }
  });

  it("names each control so that its name begins with the words drawn beside it, then says whose it is", () => {
    sections = [section({ askedOf: ["SELF", "MANAGER"], managersOnly: false })];
    show();
    const core = within(cardOf("Core competency"));
    /* Label in name (WCAG 2.5.3): somebody who says what they read ("Managers only") reaches the control, and
       there is one of each on every card, so the name goes on to say which card. */
    expect(
      core.getByRole("radiogroup", {
        name: /^Who is asked about Core competency$/,
      }),
    ).toBeInTheDocument();
    expect(
      core.getByRole("switch", { name: /^Managers only, Core competency$/ }),
    ).toBeInTheDocument();
  });
});

describe("the competencies under a section", () => {
  it("are listed in the section's card, with a count", () => {
    show();
    const core = within(cardOf("Core competency"));
    expect(core.getByText("Competencies")).toBeInTheDocument();
    expect(core.getByText("Punctuality")).toBeInTheDocument();
    expect(core.getByText("1")).toBeInTheDocument();
  });

  it("say none yet, with no count of nought, for a section with none", () => {
    show();
    const lead = within(cardOf("Leadership"));
    expect(lead.getByText("None yet.")).toBeInTheDocument();
    expect(lead.queryByText("0")).not.toBeInTheDocument();
  });

  it("are added with a button that says so and is named for the section", async () => {
    const user = userEvent.setup();
    show();
    const button = within(cardOf("Leadership")).getByRole("button", {
      name: "Add a competency to Leadership",
    });
    expect(button).toHaveTextContent("Add a competency");
    await user.click(button);
    await user.type(screen.getByLabelText("New competency"), "Coaching{Enter}");
    await waitFor(() =>
      expect(createCompetency).toHaveBeenCalledWith({
        name: "Coaching",
        scaleMax: 5,
        sectionId: "s-lead",
      }),
    );
  });

  it("are not drawn while subsections are not in use", () => {
    show(false);
    expect(screen.queryByText("Punctuality")).not.toBeInTheDocument();
    expect(screen.queryByText("Competencies")).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Core competency" }),
    ).toBeInTheDocument();
  });

  it("filed under no section are in a card of their own that says what that means", () => {
    competencies = [
      competency({ id: "c9", name: "Loose end", sectionId: null }),
    ];
    show();
    const card = within(
      screen
        .getByRole("heading", { name: "No section" })
        .closest("[data-card]") as HTMLElement,
    );
    expect(
      card.getByText(/count towards no part of the score/),
    ).toBeInTheDocument();
    expect(card.getByText("Loose end")).toBeInTheDocument();
  });
});

describe("a page with no sections", () => {
  beforeEach(() => {
    sections = [];
    competencies = [];
  });

  it("says so, what a section is for, and where its weight is set", () => {
    show();
    expect(screen.getByText("No sections yet")).toBeInTheDocument();
    expect(
      screen.getByText(
        "A section groups the questions on a review form. Add one, then give it a weight under Parts of the score.",
      ),
    ).toBeInTheDocument();
  });

  it("offers one button, Add a section, and no part of the score to start from", () => {
    show();
    expect(screen.getAllByRole("button").map((one) => one.textContent)).toEqual(
      ["Add a section"],
    );
  });

  it("opens the dialog from it", async () => {
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole("button", { name: "Add a section" }));
    expect(
      screen.getByRole("dialog", { name: "Add a section" }),
    ).toBeInTheDocument();
  });

  it("adds the first section with a name and its place, and nothing that files it under a part", async () => {
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole("button", { name: "Add a section" }));
    const dialog = screen.getByRole("dialog", { name: "Add a section" });
    await user.type(within(dialog).getByLabelText("Name"), "Core values");
    await user.click(
      within(dialog).getByRole("button", { name: "Add section" }),
    );
    await waitFor(() => expect(createSection).toHaveBeenCalledTimes(1));
    expect(createSection.mock.calls[0]).toStrictEqual([
      { name: "Core values", order: 0 },
    ]);
  });

  it("offers no button to somebody who may not change it", () => {
    canManage = false;
    show();
    expect(screen.getByText("No sections yet")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});

describe("the list's header", () => {
  it("has Add a section as a button above the cards, for somebody who may change them", () => {
    show();
    expect(
      screen.getByRole("button", { name: "Add a section" }),
    ).toBeInTheDocument();
  });

  it("does not for somebody who may not", () => {
    canManage = false;
    show();
    expect(
      screen.queryByRole("button", { name: "Add a section" }),
    ).not.toBeInTheDocument();
  });

  it("adds from the dialog with the next place in the order", async () => {
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole("button", { name: "Add a section" }));
    const dialog = screen.getByRole("dialog", { name: "Add a section" });
    await user.type(within(dialog).getByLabelText("Name"), "Our values");
    await user.click(
      within(dialog).getByRole("button", { name: "Add section" }),
    );
    await waitFor(() => expect(createSection).toHaveBeenCalledTimes(1));
    /* The whole body, key for key: a name and a place, and no part of the score. */
    expect(createSection.mock.calls[0]).toStrictEqual([
      { name: "Our values", order: 2 },
    ]);
  });
});

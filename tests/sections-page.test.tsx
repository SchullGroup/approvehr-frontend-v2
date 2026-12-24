import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import type { ApiCompetency, ApiSection } from "@/lib/api/performance";

/**
 * The Sections page of Appraisal scoring.
 *
 * What is proved: each section reads as who is asked it and what it is worth, and one with no weight is
 * never 0%; its form sends only what was changed, and leaves off what the server did not send; the order
 * is written for every section, because old ones all carry 0; removing one asks first and says what
 * happens to its competencies; competencies are listed only while the company uses subsections, and an
 * answer the server has not given is read as on; and somebody who may not change settings has nothing to
 * press.
 */

const HIDDEN = undefined as never;
const section = (over: Partial<ApiSection> & { id: string }): ApiSection =>
  ({
    name: over.id,
    order: 0,
    weightBp: null,
    askedOf: ["SELF", "MANAGER"],
    managersOnly: false,
    departmentIds: [],
    ...over,
  }) as ApiSection;
const competency = (name: string, sectionId: string | null): ApiCompetency =>
  ({ id: name, name, sectionId }) as ApiCompetency;

const state = vi.hoisted(() => ({
  can: true,
  connected: true,
  loading: false,
  sections: [] as unknown[],
  competencies: [] as unknown[],
  features: {
    useSubsections: true as boolean | null,
    weightSubsections: false as boolean | null,
    editable: true,
    saving: null,
  },
  create: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  reload: vi.fn(),
  setUse: vi.fn(),
  saveTiers: vi.fn(),
  tiers: null as
    | { sectionId: string; askedOfManager: boolean; split: object | null }[]
    | null,
}));

vi.mock("@/lib/permissions", async (original) => ({
  ...(await original<typeof import("@/lib/permissions")>()),
  useCan: () => state.can,
}));
vi.mock("@/components/portal/shell", () => ({
  PageHeader: ({
    title,
    action,
  }: {
    title: string;
    action?: React.ReactNode;
  }) => (
    <header>
      <h1>{title}</h1>
      {action}
    </header>
  ),
  PageBody: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));
vi.mock("@/lib/store/performance", async (original) => ({
  ...(await original<typeof import("@/lib/store/performance")>()),
  useSections: () => ({
    sections: state.sections,
    loading: state.loading,
    reload: state.reload,
  }),
  useFramework: () => ({
    competencies: state.competencies,
    loading: state.loading,
    error: null,
    reload: vi.fn(),
  }),
  useFrameworkActions: () => ({
    editable: state.connected,
    createSection: state.create,
    updateSection: state.update,
    deleteSection: state.remove,
  }),
}));
vi.mock("@/lib/store/departments", () => ({
  useDepartments: () => ({
    flat: [
      { id: "d-fin", name: "Finance" },
      { id: "d-ops", name: "Operations" },
    ],
    loading: false,
    error: null,
  }),
}));
vi.mock("@/lib/store/appraiser-tiers", () => ({
  useTierSplits: () => ({
    view:
      state.tiers === null ? null : { editable: true, sections: state.tiers },
    sectionOf: (id: string) =>
      state.tiers?.find((one) => one.sectionId === id) ?? null,
    save: state.saveTiers,
  }),
}));
vi.mock("@/lib/store/features", async (original) => ({
  ...(await original<typeof import("@/lib/store/features")>()),
  useFeatureSettings: () => ({
    ...state.features,
    setUseSubsections: state.setUse,
    setWeightSubsections: vi.fn(),
  }),
}));

import { SectionsPage } from "@/app/(app)/settings/performance/sections-page";

const mount = () =>
  render(
    <ToastProvider>
      <SectionsPage />
    </ToastProvider>,
  );
const row = (name: string) =>
  screen.getByText(name, { selector: "button, span" }).closest("tr")!;
const openRow = (name: string) =>
  userEvent.click(screen.getByRole("button", { name }));
const fromMenu = async (name: string, item: string) => {
  await userEvent.click(
    screen.getByRole("button", { name: `More for ${name}` }),
  );
  await userEvent.click(screen.getByRole("menuitem", { name: item }));
};
const save = () =>
  userEvent.click(screen.getByRole("button", { name: "Save" }));

beforeEach(() => {
  vi.clearAllMocks();
  state.can = true;
  state.tiers = null;
  state.connected = true;
  state.loading = false;
  state.features = {
    useSubsections: true,
    weightSubsections: false,
    editable: true,
    saving: null,
  };
  state.sections = [
    section({ id: "s-core", name: "Core", weightBp: 4000 }),
    section({
      id: "s-lead",
      name: "Leading people",
      askedOf: ["MANAGER"],
      managersOnly: true,
      departmentIds: ["d-ops"],
    }),
    section({ id: "s-kra", name: "Key results", askedOf: ["SELF"] }),
  ];
  state.competencies = [
    competency("Integrity", "s-core"),
    competency("Diligence", "s-core"),
    competency("Loose end", null),
  ];
  state.create.mockResolvedValue({});
  state.update.mockResolvedValue({});
  state.remove.mockResolvedValue(undefined);
});

describe("the list", () => {
  it("says who is asked each, what it holds and what it is worth", () => {
    mount();
    expect(row("Core")).toHaveTextContent("Integrity, Diligence");
    expect(row("Core")).toHaveTextContent("Employee and manager");
    expect(row("Core")).toHaveTextContent("40%");
    expect(row("Leading people")).toHaveTextContent(
      "People who lead others only",
    );
    expect(row("Leading people")).toHaveTextContent("Operations");
  });

  it("never reads one with no weight as 0%", () => {
    mount();
    expect(row("Key results")).toHaveTextContent("Not in the score");
    expect(document.body.textContent).not.toMatch(/\b0%/);
  });

  it("shows what is filed under no section, and that it counts for nothing", () => {
    mount();
    expect(row("No section")).toHaveTextContent("Loose end");
    expect(row("No section")).toHaveTextContent("Not in the score");
  });
});

describe("one section's form", () => {
  it("sends the new name and nothing else", async () => {
    mount();
    await openRow("Core");
    const name = screen.getByLabelText("Name");
    await userEvent.clear(name);
    await userEvent.type(name, "Core values");
    await save();
    expect(state.update).toHaveBeenCalledTimes(1);
    expect(state.update).toHaveBeenCalledWith("s-core", {
      name: "Core values",
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("sends who is asked and the departments, each as it was changed", async () => {
    mount();
    await openRow("Core");
    await userEvent.click(screen.getByLabelText("The manager only"));
    await userEvent.click(screen.getByLabelText("Finance"));
    expect(screen.getByLabelText("All departments")).not.toBeChecked();
    await save();
    expect(state.update).toHaveBeenCalledWith("s-core", {
      askedOf: ["MANAGER"],
      departmentIds: ["d-fin"],
    });
  });

  it("goes back to every department with an empty list, which is what everybody is", async () => {
    mount();
    await openRow("Leading people");
    await userEvent.click(screen.getByLabelText("All departments"));
    await save();
    expect(state.update).toHaveBeenCalledWith("s-lead", { departmentIds: [] });
  });

  it("writes nothing when nothing was changed", async () => {
    mount();
    await openRow("Core");
    await save();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(state.update).not.toHaveBeenCalled();
  });

  it("marks a name that is too short and sends nothing", async () => {
    mount();
    await openRow("Core");
    await userEvent.clear(screen.getByLabelText("Name"));
    await save();
    expect(screen.getByText("Give the section a name.")).toBeInTheDocument();
    expect(state.update).not.toHaveBeenCalled();
  });

  it("says before saving that a period that has started keeps its own", async () => {
    mount();
    await openRow("Core");
    expect(
      screen.getByText(
        "Periods that have already started keep the sections they started with.",
      ),
    ).toBeInTheDocument();
  });

  it("keeps a department that is no longer listed ticked, so it is never dropped unseen", async () => {
    state.sections = [
      section({
        id: "s-core",
        name: "Core",
        departmentIds: ["d-gone", "d-fin"],
      }),
    ];
    mount();
    await openRow("Core");
    expect(
      screen.getByLabelText("A department that is not listed"),
    ).toBeChecked();
    await userEvent.click(screen.getByLabelText("Operations"));
    await save();
    expect(state.update).toHaveBeenCalledWith("s-core", {
      departmentIds: ["d-gone", "d-fin", "d-ops"],
    });
  });

  it("has no box for what the server did not send, because absent is not everybody", async () => {
    state.sections = [
      section({
        id: "s-core",
        name: "Core",
        askedOf: HIDDEN,
        managersOnly: HIDDEN,
        departmentIds: HIDDEN,
      }),
    ];
    mount();
    await openRow("Core");
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(within(screen.getByRole("dialog")).queryByRole("switch")).toBeNull();
  });

  it("says the server's refusal beside Save and keeps what was chosen", async () => {
    state.update.mockRejectedValueOnce(
      new ApiError(422, "unprocessable", "Integrity is asked of both."),
    );
    mount();
    await openRow("Core");
    await userEvent.click(screen.getByLabelText("The manager only"));
    await save();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Integrity is asked of both.",
    );
    expect(screen.getByLabelText("The manager only")).toBeChecked();
  });
});

describe("adding, ordering and removing", () => {
  it("adds one last, not first", async () => {
    mount();
    await userEvent.click(
      screen.getByRole("button", { name: "Add a section" }),
    );
    await userEvent.type(screen.getByLabelText("Name"), "Customers");
    await userEvent.click(screen.getByRole("button", { name: "Add section" }));
    expect(state.create).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Customers", order: 3 }),
    );
  });

  it("writes the place of every section that moved, because old ones all carry 0", async () => {
    mount();
    await fromMenu("Key results", "Move up");
    await waitFor(() => expect(state.reload).toHaveBeenCalled());
    expect(state.update.mock.calls).toEqual([
      ["s-kra", { order: 1 }],
      ["s-lead", { order: 2 }],
    ]);
  });

  it("offers no move that goes nowhere", async () => {
    mount();
    await userEvent.click(
      screen.getByRole("button", { name: "More for Core" }),
    );
    expect(screen.queryByRole("menuitem", { name: "Move up" })).toBeNull();
    expect(screen.getByRole("menuitem", { name: "Move down" })).toBeVisible();
  });

  it("removes one only after asking, and says what happens to its competencies", async () => {
    mount();
    await fromMenu("Core", "Remove");
    const asked = screen.getByRole("dialog", { name: "Remove Core?" });
    expect(asked).toHaveTextContent(
      /Its competencies and their ratings stay, but with no section they count towards no part of the score/,
    );
    expect(state.remove).not.toHaveBeenCalled();
    await userEvent.click(
      screen.getByRole("button", { name: "Remove section" }),
    );
    expect(state.remove).toHaveBeenCalledWith("s-core");
  });

  it("says the server's refusal in the question", async () => {
    state.remove.mockRejectedValueOnce(
      new ApiError(409, "conflict", "A running period uses it."),
    );
    mount();
    await fromMenu("Core", "Remove");
    await userEvent.click(
      screen.getByRole("button", { name: "Remove section" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "A running period uses it.",
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});

describe("appraiser tiers", () => {
  const items = async (name: string) => {
    await userEvent.click(
      screen.getByRole("button", { name: `More for ${name}` }),
    );
    return screen.getAllByRole("menuitem").map((one) => one.textContent);
  };
  beforeEach(() => {
    state.tiers = [
      {
        sectionId: "s-core",
        askedOfManager: true,
        split: { MANAGER: 6000, MANAGEMENT: 4000 },
      },
      { sectionId: "s-kra", askedOfManager: false, split: null },
    ];
  });

  it("are changed from the section's menu, in a window that says what a tier with nobody in it does", async () => {
    mount();
    await fromMenu("Core", "Appraiser tiers");
    const dialog = screen.getByRole("dialog", {
      name: "Appraiser tiers for Core",
    });
    expect(dialog).toHaveTextContent(
      /nobody who has answered, counts for nothing and the others share its weight/,
    );
  });

  it("are not offered on a section the manager is not asked, or one the server did not list", async () => {
    mount();
    expect(await items("Key results")).not.toContain("Appraiser tiers");
    await userEvent.keyboard("{Escape}");
    expect(await items("Leading people")).not.toContain("Appraiser tiers");
  });

  it("are not offered until they have been read", async () => {
    state.tiers = null;
    mount();
    expect(await items("Core")).not.toContain("Appraiser tiers");
  });
});

describe("subsections", () => {
  it("are listed, and written on the one page they have, while the company uses them", async () => {
    mount();
    expect(
      screen.getByRole("link", { name: "Edit competencies" }),
    ).toHaveAttribute("href", "/settings/performance/competencies");
    await userEvent.click(
      screen.getByRole("button", { name: "More for Core" }),
    );
    /* From a section, to that section's list. */
    expect(
      screen.getByRole("menuitem", { name: "Edit competencies" }),
    ).toHaveAttribute(
      "href",
      "/settings/performance/competencies#section-s-core",
    );
  });

  it("are not listed or offered once the company turns them off", async () => {
    state.features.useSubsections = false;
    mount();
    expect(document.body.textContent).not.toMatch(/Integrity|Loose end/);
    expect(
      screen.queryByRole("link", { name: "Edit competencies" }),
    ).toBeNull();
    await userEvent.click(
      screen.getByRole("button", { name: "More for Core" }),
    );
    expect(
      screen.queryByRole("menuitem", { name: "Edit competencies" }),
    ).toBeNull();
  });

  it("are read as on, never off, for a server that has not said, with no switch for it", () => {
    state.features.useSubsections = null;
    state.features.weightSubsections = null;
    mount();
    expect(row("Core")).toHaveTextContent("Integrity, Diligence");
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("are read again after the switch is confirmed, and not while it is only asked", async () => {
    mount();
    await userEvent.click(
      screen.getByRole("switch", { name: "Use subsections" }),
    );
    expect(state.reload).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Turn off" }));
    await waitFor(() => expect(state.reload).toHaveBeenCalledTimes(1));
    expect(state.setUse).toHaveBeenCalledWith(false);
  });
});

describe("what is not a list", () => {
  it("offers the first section where there is none", () => {
    state.sections = [];
    state.competencies = [];
    mount();
    expect(screen.getByText("No sections yet")).toBeInTheDocument();
    expect(
      screen.getAllByRole("button", { name: "Add a section" }),
    ).toHaveLength(1);
  });

  it("does not say there are none while they are on their way", () => {
    state.sections = [];
    state.competencies = [];
    state.loading = true;
    mount();
    expect(screen.queryByText("No sections yet")).toBeNull();
    expect(screen.queryByRole("button", { name: "Add a section" })).toBeNull();
  });

  it("says they are kept on the server where there is none", () => {
    state.connected = false;
    mount();
    expect(
      screen.getByText("This setting is kept on the server."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("somebody who may look and not change", () => {
  it("reads the list, is told why once, and has nothing to press", () => {
    state.can = false;
    state.features.editable = false;
    mount();
    expect(row("Core")).toHaveTextContent("40%");
    expect(
      screen.getAllByText("Only people who manage settings can change these."),
    ).toHaveLength(1);
    for (const name of ["Add a section", "Core", "More for Core"])
      expect(screen.queryByRole("button", { name })).toBeNull();
    for (const one of screen.getAllByRole("switch")) expect(one).toBeDisabled();
  });
});

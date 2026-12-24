import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import type { ApiCompetency, ApiSection } from "@/lib/api/performance";

/**
 * Competencies: one plain list under each section.
 *
 * What is proved: a row says who is asked, of which departments or how it is answered only where that is not
 * simply what its section does; its form sends only what was changed, in one request; it can narrow its
 * section and never widen it; what the server did not send is not on the form, because absent is not
 * "everybody"; archiving asks first and says how many ratings are kept; and somebody who may not change
 * settings has nothing to press.
 */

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
const competency = (
  over: Partial<ApiCompetency> & { name: string },
): ApiCompetency =>
  ({
    id: over.name,
    sectionId: "s-core",
    ratingCount: 0,
    scaleMax: 5,
    askedOf: ["SELF", "MANAGER"],
    managersOnly: false,
    departmentIds: [],
    ...over,
  }) as ApiCompetency;

const state = vi.hoisted(() => ({
  can: true,
  connected: true,
  loading: false,
  useSubsections: true as boolean | null,
  departmentsLoading: false,
  sections: [] as unknown[],
  competencies: [] as unknown[],
  create: vi.fn(),
  update: vi.fn(),
  archive: vi.fn(),
  reload: vi.fn(),
}));

vi.mock("@/lib/permissions", async (original) => ({
  ...(await original<typeof import("@/lib/permissions")>()),
  useCan: () => state.can,
}));
vi.mock("@/components/portal/shell", () => ({
  PageHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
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
    reload: state.reload,
  }),
  useFrameworkActions: () => ({
    editable: state.connected,
    createCompetency: state.create,
    updateCompetency: state.update,
    archiveCompetency: state.archive,
  }),
}));
vi.mock("@/lib/store/departments", () => ({
  useDepartments: () => ({
    flat: [
      { id: "d-fin", name: "Finance" },
      { id: "d-ops", name: "Operations" },
      { id: "d-eng", name: "Engineering" },
    ],
    loading: state.departmentsLoading,
    error: null,
  }),
}));
vi.mock("@/lib/store/features", async (original) => ({
  ...(await original<typeof import("@/lib/store/features")>()),
  useFeatureSettings: () => ({ useSubsections: state.useSubsections }),
}));

import { CompetenciesPage } from "@/app/(app)/settings/performance/competencies-page";

const mount = () =>
  render(
    <ToastProvider>
      <CompetenciesPage />
    </ToastProvider>,
  );
const under = (heading: string) =>
  within(screen.getByRole("heading", { name: heading }).closest("section")!);
const row = (name: string) => screen.getByText(name).closest("li")!;
const press = (name: string) =>
  userEvent.click(screen.getByRole("button", { name }));
const field = (name: string) => screen.getByRole("textbox", { name });
const fromMenu = async (name: string, item: string) => {
  await press(`More for ${name}`);
  await userEvent.click(screen.getByRole("menuitem", { name: item }));
};
const closed = () =>
  waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

beforeEach(() => {
  vi.clearAllMocks();
  state.can = true;
  state.connected = true;
  state.loading = false;
  state.useSubsections = true;
  state.departmentsLoading = false;
  state.sections = [
    section({ id: "s-core", name: "Core" }),
    section({
      id: "s-own",
      name: "Own view",
      askedOf: ["SELF"],
      departmentIds: ["d-fin", "d-ops"],
    }),
    section({ id: "s-lead", name: "Leading people", managersOnly: true }),
  ];
  state.competencies = [
    competency({ name: "Integrity", ratingCount: 3 }),
    competency({
      name: "Selling",
      askedOf: ["MANAGER"],
      departmentIds: ["d-ops"],
      answerKind: "BOOLEAN",
    }),
    competency({ name: "Reflection", sectionId: "s-own", askedOf: ["SELF"] }),
    competency({ name: "Coaching", sectionId: "s-lead", managersOnly: true }),
    competency({ name: "Loose end", sectionId: null }),
  ];
  state.create.mockResolvedValue({});
  state.update.mockResolvedValue({});
  state.archive.mockResolvedValue({ note: "" });
});

describe("the lists", () => {
  it("has each competency under its section, and the ones with none under No section", () => {
    mount();
    expect(under("Core").getByText("Integrity")).toBeInTheDocument();
    expect(under("Own view").getByText("Reflection")).toBeInTheDocument();
    expect(under("No section").getByText("Loose end")).toBeInTheDocument();
    expect(
      under("No section").getByText(
        "These count towards no part of the score.",
      ),
    ).toBeInTheDocument();
  });

  it("says nothing of one that is asked as its section is", () => {
    mount();
    for (const name of ["Integrity", "Reflection", "Coaching"])
      expect(row(name)).toHaveTextContent(new RegExp(`^${name}$`));
  });

  it("says what is narrower than its section, and an answer that is not a rating", () => {
    mount();
    expect(row("Selling")).toHaveTextContent(
      "Yes or no · Asked of the manager only · Asked of Operations",
    );
  });

  it("never names a department from a list that is not in: it counts them", () => {
    state.departmentsLoading = true;
    mount();
    expect(row("Selling")).not.toHaveTextContent("Operations");
    expect(row("Selling")).toHaveTextContent(/1 department/);
    expect(row("Integrity")).not.toHaveTextContent(/department/);
  });

  it("does not say there are none while they are on their way", () => {
    state.loading = true;
    state.sections = [];
    state.competencies = [];
    mount();
    expect(screen.queryByText("No sections yet")).toBeNull();
  });

  it("points at Sections where there is no section to add one to", () => {
    state.sections = [];
    state.competencies = [];
    mount();
    expect(
      screen.getByRole("link", { name: "Go to Sections" }),
    ).toHaveAttribute("href", "/settings/performance/sections");
  });

  it("says appraisals do not ask about these while subsections are off, and still lists them", () => {
    state.useSubsections = false;
    mount();
    expect(screen.getByText(/Subsections are off/)).toBeInTheDocument();
    expect(screen.getByText("Integrity")).toBeInTheDocument();
  });

  it("does not read a server that has not said as off", () => {
    state.useSubsections = null;
    mount();
    expect(screen.queryByText(/Subsections are off/)).toBeNull();
  });
});

describe("adding one", () => {
  it("adds it to the section it was pressed under, with only a name to give", async () => {
    mount();
    await press("Add a competency to Own view");
    await userEvent.type(field("Name"), "Learning");
    await press("Add competency");
    await closed();
    /* Who is asked and where are its section's, so nothing is said about them. */
    expect(state.create).toHaveBeenCalledWith({
      name: "Learning",
      sectionId: "s-own",
      scaleMax: 5,
    });
    expect(state.reload).toHaveBeenCalled();
  });

  it("marks a missing name, goes to it, and sends nothing", async () => {
    mount();
    await press("Add a competency to Core");
    await press("Add competency");
    expect(screen.getByText("Give the competency a name.")).toBeInTheDocument();
    await waitFor(() => expect(field("Name")).toHaveFocus());
    expect(state.create).not.toHaveBeenCalled();
  });

  it("starts empty each time", async () => {
    mount();
    await press("Add a competency to Core");
    await userEvent.type(field("Name"), "Half a name");
    await press("Cancel");
    await closed();
    await press("Add a competency to Core");
    expect(field("Name")).toHaveValue("");
  });
});

describe("editing one", () => {
  it("sends the new name and nothing else", async () => {
    mount();
    await press("Integrity");
    await userEvent.clear(field("Name"));
    await userEvent.type(field("Name"), "Honesty");
    await press("Save");
    await closed();
    expect(state.update).toHaveBeenCalledTimes(1);
    expect(state.update).toHaveBeenCalledWith("Integrity", { name: "Honesty" });
  });

  it("sends everything that was changed in one request", async () => {
    mount();
    await press("Integrity");
    await userEvent.click(
      screen.getByRole("radio", { name: "The manager only" }),
    );
    await userEvent.click(
      screen.getByRole("switch", { name: /Only for people who lead others/ }),
    );
    await userEvent.click(screen.getByRole("checkbox", { name: "Finance" }));
    await press("Save");
    await closed();
    expect(state.update).toHaveBeenCalledTimes(1);
    expect(state.update).toHaveBeenCalledWith("Integrity", {
      askedOf: ["MANAGER"],
      managersOnly: true,
      departmentIds: ["d-fin"],
    });
  });

  it("goes back to every department with an empty list, which is what everybody is", async () => {
    mount();
    await press("Selling");
    await userEvent.click(
      screen.getByRole("checkbox", { name: "All departments" }),
    );
    await press("Save");
    await closed();
    expect(state.update).toHaveBeenCalledWith("Selling", { departmentIds: [] });
  });

  it("writes nothing when nothing was changed", async () => {
    mount();
    await press("Integrity");
    await press("Save");
    await closed();
    expect(state.update).not.toHaveBeenCalled();
  });

  it("offers only what its section allows, and says why", async () => {
    mount();
    await press("Reflection");
    expect(
      screen.getByRole("radio", { name: "The manager only" }),
    ).toBeDisabled();
    expect(
      screen.getByRole("radio", { name: "The employee and their manager" }),
    ).toBeDisabled();
    expect(
      screen.getByText("Own view is asked of the employee only."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: "Engineering" })).toBeNull();
    expect(
      screen.getByText("Own view is asked of Finance and Operations only."),
    ).toBeInTheDocument();
  });

  it("moves it, and asks whom the new section asks when that is fewer", async () => {
    mount();
    await press("Integrity");
    await userEvent.selectOptions(
      screen.getByRole("combobox", { name: "Section" }),
      "Own view",
    );
    expect(
      screen.getByRole("radio", { name: "The employee only" }),
    ).toBeChecked();
    await press("Save");
    await closed();
    expect(state.update).toHaveBeenCalledWith("Integrity", {
      sectionId: "s-own",
      askedOf: ["SELF"],
    });
  });

  it("can be taken out of every section, and says what that means first", async () => {
    mount();
    await press("Integrity");
    await userEvent.selectOptions(
      screen.getByRole("combobox", { name: "Section" }),
      "No section",
    );
    expect(
      screen.getByText(
        "With no section it counts towards no part of the score.",
      ),
    ).toBeInTheDocument();
    await press("Save");
    await closed();
    expect(state.update).toHaveBeenCalledWith("Integrity", { sectionId: null });
  });

  it("says before saving that a period that has started keeps its own", async () => {
    mount();
    await press("Integrity");
    expect(
      screen.getByText(
        "Periods that have already started keep the competencies they started with.",
      ),
    ).toBeInTheDocument();
  });

  it("keeps a department its section no longer asks ticked, so it is never dropped unseen", async () => {
    state.competencies = [
      competency({
        name: "Reflection",
        sectionId: "s-own",
        askedOf: ["SELF"],
        departmentIds: ["d-eng", "d-gone"],
      }),
    ];
    mount();
    await press("Reflection");
    expect(screen.getByRole("checkbox", { name: "Engineering" })).toBeChecked();
    expect(
      screen.getByRole("checkbox", { name: "A department that is not listed" }),
    ).toBeChecked();
  });

  it("has no box for what the server did not send, because absent is not everybody", async () => {
    const absent = undefined as never;
    state.competencies = [
      competency({
        name: "Integrity",
        askedOf: absent,
        managersOnly: absent,
        departmentIds: absent,
      }),
    ];
    mount();
    await press("Integrity");
    expect(screen.queryAllByRole("radio")).toHaveLength(0);
    expect(screen.queryAllByRole("switch")).toHaveLength(0);
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
  });

  it("says the server's refusal beside Save and keeps what was typed", async () => {
    state.update.mockRejectedValue(
      new ApiError(409, "conflict", '"Selling" already exists.'),
    );
    mount();
    await press("Integrity");
    await userEvent.clear(field("Name"));
    await userEvent.type(field("Name"), "Selling");
    await press("Save");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      '"Selling" already exists.',
    );
    expect(field("Name")).toHaveValue("Selling");
  });
});

describe("what is in its menu", () => {
  it("opens how it is answered in a window of its own", async () => {
    mount();
    await fromMenu("Selling", "How it is answered");
    expect(
      within(screen.getByRole("dialog")).getByRole("combobox"),
    ).toHaveValue("BOOLEAN");
  });

  it("archives only after asking, and says how many ratings are kept", async () => {
    mount();
    await fromMenu("Integrity", "Archive");
    expect(screen.getByRole("dialog")).toHaveTextContent(
      "Its 3 ratings are kept.",
    );
    expect(state.archive).not.toHaveBeenCalled();
    await press("Archive");
    await waitFor(() =>
      expect(state.archive).toHaveBeenCalledWith("Integrity"),
    );
  });

  it("says the server's refusal in the question", async () => {
    state.archive.mockRejectedValue(
      new ApiError(409, "conflict", "That is already archived."),
    );
    mount();
    await fromMenu("Integrity", "Archive");
    await press("Archive");
    expect(
      await screen.findByText("That is already archived."),
    ).toBeInTheDocument();
  });
});

describe("somebody who may look and not change", () => {
  it("reads the lists, is told why once, and has nothing to press", () => {
    state.can = false;
    mount();
    expect(screen.getByText("Integrity")).toBeInTheDocument();
    expect(
      screen.getByText("Only people who manage settings can change these."),
    ).toBeInTheDocument();
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });

  it("says they are kept on the server where there is none", () => {
    state.connected = false;
    mount();
    expect(
      screen.getByText("This setting is kept on the server."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Integrity")).toBeNull();
  });
});

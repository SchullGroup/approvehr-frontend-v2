import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import type { ApiScoringParts, ScoreComponent } from "@/lib/api/performance";

/**
 * Settings, Appraisal scoring, Parts of the score, on a server without the scoring structure.
 *
 * The company writes its own parts: a name, what it is scored from, a weight
 * and a description. Saved parts are plain rows with a menu,
 * never open boxes. A company with no parts sees an empty list and a way
 * to add the first. Each source backs one part, so a used one is not offered.
 */

const SOURCES: { source: ScoreComponent; label: string }[] = [
  { source: "OBJECTIVES", label: "Delivery against objectives" },
  { source: "TASKS", label: "Weekly tasks" },
  { source: "CORE_COMPETENCY", label: "Core competencies" },
  { source: "BEHAVIOURAL_COMPETENCY", label: "Behavioural competencies" },
  { source: "LEADERSHIP", label: "Leadership" },
  { source: "SELF_ASSESSMENT", label: "Self-assessment" },
];

const viewOf = (
  parts: {
    id: string;
    source: ScoreComponent;
    name: string;
    weightBp: number;
  }[],
): ApiScoringParts => {
  const totalBp = parts.reduce((sum, part) => sum + part.weightBp, 0);
  return {
    parts: parts.map((part) => ({
      ...part,
      sourceLabel: SOURCES.find((s) => s.source === part.source)!.label,
      description: null,
      shareBp:
        totalBp === 0 ? 0 : Math.round((part.weightBp * 10000) / totalBp),
    })),
    totalBp,
    sources: SOURCES.map((s) => ({
      ...s,
      description: `About ${s.label}`,
      usedBy: parts.find((part) => part.source === s.source)?.id ?? null,
    })),
    selfAssessmentNote: "THE API'S NOTE",
  };
};

let view: ApiScoringParts = viewOf([]);
let canManage = true;
const add = vi.fn();
const update = vi.fn();
const remove = vi.fn();

vi.mock("@/lib/permissions", () => ({ useCan: () => canManage }));
vi.mock("@/lib/demo", () => ({ sourceNote: () => null }));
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
  useScoringParts: () => ({
    parts: view,
    loading: false,
    error: null,
    source: "api",
    editable: true,
    refusal: "",
    add,
    update,
    remove,
    reload: vi.fn(),
  }),
}));

import { PartsList } from "@/app/(app)/settings/performance/parts-list";

const mount = () =>
  render(
    <ToastProvider>
      <PartsList />
    </ToastProvider>,
  );

/** What is in a row's menu, or the page's. */
const fromMenu = async (
  user: { click: (element: Element) => Promise<void> },
  about: string,
  item: string,
) => {
  await user.click(screen.getByRole("button", { name: `More for ${about}` }));
  await user.click(screen.getByRole("menuitem", { name: item }));
};
const PAGE = "the parts of the score";

beforeEach(() => {
  vi.clearAllMocks();
  canManage = true;
  view = viewOf([]);
  add.mockResolvedValue({});
  update.mockResolvedValue({});
  remove.mockResolvedValue(undefined);
  window.history.replaceState(null, "", "/settings/performance/parts");
});

describe("a company with no parts", () => {
  it("shows an empty list and a way to add the first part, and no built-in parts", () => {
    mount();
    expect(screen.getByText("No parts yet")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Add a part" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Delivery against objectives")).toBeNull();
    /* No open boxes on the page until somebody chooses to add or edit. */
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("adds a part with its own name, source and description, at 0% (its weight is given with the others)", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("button", { name: "Add a part" }));

    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByLabelText("Name"), "Customer focus");
    await user.selectOptions(
      within(dialog).getByLabelText("Scored from"),
      "CORE_COMPETENCY",
    );
    await user.type(
      within(dialog).getByLabelText(/Description/),
      "How they treat the people we serve.",
    );
    await user.click(within(dialog).getByRole("button", { name: "Add part" }));

    await waitFor(() => expect(add).toHaveBeenCalledTimes(1));
    expect(add).toHaveBeenCalledWith({
      name: "Customer focus",
      source: "CORE_COMPETENCY",
      weightBp: 0,
      description: "How they treat the people we serve.",
    });
  });

  it("will not add a part with no name, and marks the box", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("button", { name: "Add a part" }));
    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Add part" }));
    expect(
      within(dialog).getByText("Give the part a name."),
    ).toBeInTheDocument();
    expect(add).not.toHaveBeenCalled();
  });
});

describe("a company with parts", () => {
  beforeEach(() => {
    view = viewOf([
      { id: "p-1", source: "OBJECTIVES", name: "Delivery", weightBp: 6000 },
      {
        id: "p-2",
        source: "LEADERSHIP",
        name: "Leading people",
        weightBp: 4000,
      },
    ]);
  });

  it("lists each part as a row with its source, weight and share, and a menu", async () => {
    const user = userEvent.setup();
    mount();
    expect(screen.getByText("Delivery")).toBeInTheDocument();
    expect(
      screen.getByRole("cell", { name: "Delivery against objectives" }),
    ).toBeInTheDocument();
    /* At a total of 100% the share is the weight, and is said once (L14). */
    expect(screen.getByText("60%")).toBeInTheDocument();
    expect(screen.queryByText("60% of a score")).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
    await user.click(screen.getByRole("button", { name: "More for Delivery" }));
    expect(
      screen.getAllByRole("menuitem").map((one) => one.textContent),
    ).toEqual(["Edit", "Delete"]);
  });

  it("says a part's share where the weights add up to more than 100%", () => {
    view = viewOf([
      { id: "p-1", source: "OBJECTIVES", name: "Delivery", weightBp: 6000 },
      { id: "p-2", source: "LEADERSHIP", name: "Leading", weightBp: 6000 },
    ]);
    mount();
    expect(screen.getAllByText("50% of the score")).toHaveLength(2);
  });

  it("does not offer a source another part already uses", async () => {
    const user = userEvent.setup();
    mount();
    await fromMenu(user, PAGE, "Add a part");
    const options = within(
      within(screen.getByRole("dialog")).getByLabelText("Scored from"),
    )
      .getAllByRole("option")
      .map((option) => (option as HTMLOptionElement).value);
    expect(options).not.toContain("OBJECTIVES");
    expect(options).not.toContain("LEADERSHIP");
    expect(options).toContain("TASKS");
  });

  it("has no Add a part when every source already has a part, rather than a dimmed one", () => {
    view = viewOf(
      SOURCES.map((source, index) => ({
        id: `p-${String(index)}`,
        source: source.source,
        name: source.label,
        weightBp: index === 0 ? 10000 : 0,
      })),
    );
    mount();
    expect(
      screen.queryByRole("button", { name: `More for ${PAGE}` }),
    ).toBeNull();
    expect(
      screen.getByRole("button", { name: "Change the weights" }),
    ).toBeEnabled();
  });

  it("edits a part, offering its own source back", async () => {
    const user = userEvent.setup();
    mount();
    await fromMenu(user, "Delivery", "Edit");
    const dialog = screen.getByRole("dialog");
    const name = within(dialog).getByLabelText("Name");
    expect(name).toHaveValue("Delivery");
    await user.clear(name);
    await user.type(name, "Results");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));

    await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
    expect(update).toHaveBeenCalledWith("p-1", {
      name: "Results",
      source: "OBJECTIVES",
      description: null,
    });
  });

  it("deletes a part at 0% after asking", async () => {
    const user = userEvent.setup();
    view = viewOf([
      { id: "p-1", source: "OBJECTIVES", name: "Delivery", weightBp: 10000 },
      { id: "p-2", source: "LEADERSHIP", name: "Leading people", weightBp: 0 },
    ]);
    mount();
    await fromMenu(user, "Leading people", "Delete");
    expect(screen.getByText("Delete Leading people?")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Delete part" }));
    await waitFor(() => expect(remove).toHaveBeenCalledWith("p-2"));
  });

  it("shows the parts with nothing to press to somebody who cannot change settings", () => {
    canManage = false;
    mount();
    expect(screen.getByText("Delivery")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
    expect(
      screen.getByText("Only people who manage settings can change these."),
    ).toBeInTheDocument();
  });
});

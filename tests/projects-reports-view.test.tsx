import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ProjectProvider,
  type ProjectContextValue,
} from "@/components/projects/project-context";
import type { Issue, ProjectData } from "@/lib/projects/types";
import { contextFor, sampleData } from "./projects-fixture";

/**
 * Reports, as a person meets them. The figures are the sample project's, counted
 * by hand in `projects-reports.test.ts`; here they are checked on the page, along
 * with the words that stand in for a chart that has nothing to draw.
 *
 * `next/navigation` is stubbed because the chosen sprint lives in the address.
 */

let search = new URLSearchParams();
const replace = vi.fn();
vi.mock("next/navigation", () => ({
  useSearchParams: () => search,
  usePathname: () => "/projects/pj-chk",
  useRouter: () => ({ push: vi.fn(), replace, back: vi.fn() }),
}));

const { ReportsView } = await import("@/app/(app)/projects/[id]/reports-view");

function renderReports(
  data: ProjectData = sampleData(),
  overrides: Partial<ProjectContextValue> = {},
) {
  const ctx = contextFor(data, overrides);
  render(
    <ProjectProvider value={ctx}>
      <ReportsView />
    </ProjectProvider>,
  );
  return { ctx };
}

beforeEach(() => {
  search = new URLSearchParams();
  replace.mockClear();
});

const panel = (title: string) =>
  screen.getByRole("heading", { name: title }).closest("section")!;

describe("the view's place in the project", () => {
  it("is what ?view=reports shows", async () => {
    const { viewById } = await import("@/app/(app)/projects/[id]/views");
    expect(viewById("reports").Component).toBe(ReportsView);
  });
});

describe("the sprint burndown", () => {
  it("draws the running sprint, with its figures in words and in a table", () => {
    renderReports();
    const chart = screen.getByRole("img", {
      name: "Cycle 3 progress: 18 of 27 effort left today",
    });
    expect(chart).toBeInTheDocument();
    expect(within(chart).getByText("18 left")).toBeInTheDocument();
    /* What is left leads the page, with how long there is to do it. */
    const lead = screen.getByRole("region", { name: "Cycle progress" });
    expect(within(lead).getByText("18 of 27 effort left")).toBeVisible();
    expect(within(lead).getByText("7 days left")).toBeVisible();
    const table = screen.getByRole("table", {
      name: /Cycle 3: effort left at the end of each day/,
    });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(7);
    expect(rows[0]).toHaveTextContent("9 Oct2727");
    /* The even pace on the 11th is 27 x 11/13, to a tenth. */
    expect(rows[2]).toHaveTextContent("11 Oct2422.8");
    expect(rows[6]).toHaveTextContent("15 Oct18");
  });

  it("lists the sprints that have begun, newest first, and starts on the running one", () => {
    renderReports();
    const select = screen.getByRole("combobox", { name: "Cycle" });
    expect(
      within(select)
        .getAllByRole("option")
        .map((o) => o.textContent),
    ).toEqual(["Cycle 3", "Cycle 2", "Cycle 1"]);
    expect(select).toHaveValue("sp-chk-3");
  });

  it("writes the choice of sprint to the address", async () => {
    renderReports();
    await userEvent.selectOptions(
      screen.getByRole("combobox", { name: "Cycle" }),
      "sp-chk-2",
    );
    expect(replace).toHaveBeenCalledWith("/projects/pj-chk?sprint=sp-chk-2", {
      scroll: false,
    });
  });

  it("draws a closed sprint against what it committed", () => {
    search = new URLSearchParams("sprint=sp-chk-2");
    renderReports();
    expect(
      screen.getByRole("img", {
        name: /Cycle 2 progress: \d+ of 24 effort left at the end/,
      }),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole("region", { name: "Cycle progress" })).getByText(
        "Complete",
      ),
    ).toBeInTheDocument();
    /* A closed sprint has no today. */
    expect(screen.queryByText("Today")).not.toBeInTheDocument();
  });

  it("falls back to the running sprint when the address names one that is not there", () => {
    search = new URLSearchParams("sprint=gone");
    renderReports();
    expect(
      screen.getByRole("img", { name: /Cycle 3 progress/ }),
    ).toBeInTheDocument();
  });

  it("says when a sprint has no dates", () => {
    const data = sampleData();
    renderReports({
      ...data,
      sprints: data.sprints.map((s) =>
        s.state === "ACTIVE" ? { ...s, startDate: null, endDate: null } : s,
      ),
    });
    /* The figure is still there, counted in tasks. */
    expect(screen.getByText("3 of 7 tasks done")).toBeInTheDocument();
    expect(
      screen.getByText("A chart needs the cycle's start and end dates."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("img", { name: /progress/ }),
    ).not.toBeInTheDocument();
  });

  it("says when a sprint has no points", () => {
    const data = sampleData();
    renderReports({
      ...data,
      issues: data.issues.map((i) =>
        i.sprintId === "sp-chk-3" ? { ...i, points: null } : i,
      ),
    });
    expect(screen.getByText("3 of 7 tasks done")).toBeInTheDocument();
    expect(
      screen.getByText("A chart needs effort on its tasks."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("img", { name: /progress/ }),
    ).not.toBeInTheDocument();
  });

  it("leaves the cycle out when none has begun", () => {
    const data = sampleData();
    renderReports({
      ...data,
      sprints: data.sprints.filter((s) => s.state === "PLANNED"),
    });
    expect(screen.queryByRole("region", { name: "Cycle progress" })).toBeNull();
    expect(
      screen.queryByRole("combobox", { name: "Cycle" }),
    ).not.toBeInTheDocument();
  });

  it("offers no choice of sprint when there is only one to see", () => {
    const data = sampleData();
    renderReports({
      ...data,
      sprints: data.sprints.filter((s) => s.id === "sp-chk-3"),
    });
    expect(
      screen.queryByRole("combobox", { name: "Cycle" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: /Cycle 3 progress/ }),
    ).toBeInTheDocument();
  });

  it("says when it ends today, and how far over it has run", () => {
    renderReports(sampleData(), { today: "2026-10-22" });
    expect(screen.getByText("Ends today")).toBeInTheDocument();
    cleanup();
    renderReports(sampleData(), { today: "2026-10-24" });
    expect(screen.getByText("2 days over")).toBeInTheDocument();
  });
});

describe("velocity", () => {
  it("shows each closed sprint's completed points of those committed, and the average", () => {
    renderReports();
    const velocity = panel("Pace");
    /* Once on the bar and once in the table for a screen reader. */
    expect(within(velocity).getAllByText("Cycle 1")).toHaveLength(2);
    expect(within(velocity).getByText("18 of 21 effort")).toBeInTheDocument();
    expect(within(velocity).getByText("22 of 24 effort")).toBeInTheDocument();
    expect(within(velocity).getByText("Average 20 effort")).toBeInTheDocument();
    const table = within(velocity).getByRole("table");
    expect(within(table).getAllByRole("row")).toHaveLength(3);
    expect(table).toHaveAccessibleName(
      /last 2 closed cycles, averaging 20 effort completed/,
    );
  });

  it("is left out until a cycle has closed", () => {
    const data = sampleData();
    renderReports({
      ...data,
      sprints: data.sprints.filter((s) => s.state !== "CLOSED"),
    });
    expect(screen.queryByText("Pace")).toBeNull();
  });

  it("says when a closed sprint has no figure, rather than showing zero", () => {
    const data = sampleData();
    renderReports({
      ...data,
      sprints: data.sprints.map((s) =>
        s.id === "sp-chk-1"
          ? { ...s, committedPoints: null, completedPoints: null }
          : s,
      ),
    });
    const velocity = panel("Pace");
    /* Once in the list and once in each of the table's two cells. */
    expect(within(velocity).getAllByText("Not recorded")).toHaveLength(3);
    expect(within(velocity).getByText("Average 22 effort")).toBeInTheDocument();
  });
});

describe("workload", () => {
  it("lists each person's open points and issues, unassigned included, most points first", () => {
    renderReports();
    const rows = within(panel("Workload")).getAllByRole("listitem");
    /* The avatar's initials are decorative and come first in the text. */
    const texts = rows.map((r) => r.textContent ?? "");
    expect(texts[0]).toMatch(/Unassigned5 tasks26 effort$/);
    expect(texts[1]).toMatch(/Adaeze Okonkwo3 tasks11 effort$/);
    expect(texts[2]).toMatch(/Emeka Anyanwu3 tasks7 effort$/);
    expect(texts[3]).toMatch(/Ngozi Eze2 tasks2 effort$/);
    expect(rows).toHaveLength(4);
  });

  it("scales the bars to the busiest person", () => {
    renderReports();
    const bars = within(panel("Workload"))
      .getAllByRole("listitem")
      .map(
        (row) =>
          (row.querySelector("[aria-hidden=true].block > span") as HTMLElement)
            .style.width,
      );
    expect(bars[0]).toBe("100%");
    expect(parseFloat(bars[1]!)).toBeCloseTo((11 / 26) * 100, 5);
  });

  it("counts issues instead when nothing open has points", () => {
    const data = sampleData();
    renderReports({
      ...data,
      issues: data.issues.map((i) => ({ ...i, points: null })),
    });
    const rows = within(panel("Workload")).getAllByRole("listitem");
    expect(rows[0]).toHaveTextContent("5 tasks");
    /* No column of "0 effort". */
    expect(within(panel("Workload")).queryByText(/effort/)).toBeNull();
  });

  it("says nothing is open when it is not", () => {
    const data = sampleData();
    renderReports({
      ...data,
      issues: data.issues.filter((i) => i.doneAt !== null),
    });
    expect(
      within(panel("Workload")).getByText("Nothing is open."),
    ).toBeInTheDocument();
  });
});

describe("the issue breakdown", () => {
  it("counts issues by status category and by type, and says how many there are", () => {
    renderReports();
    const breakdown = panel("Task breakdown");
    expect(
      within(breakdown).getByText("4 done in the last 7 days"),
    ).toBeInTheDocument();
    for (const legend of [
      "To do 9",
      "In progress 4",
      "Done 9",
      "Task 14",
      "Problem 4",
      "Subtask 4",
    ]) {
      expect(within(breakdown).getByText(legend)).toBeInTheDocument();
    }
  });

  it("carries the same numbers in a table for a screen reader", () => {
    renderReports();
    const table = screen.getByRole("table", {
      name: "Tasks by stage",
    });
    expect(
      within(table).getByRole("row", { name: /To do\s*9/ }),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole("table", { name: "Tasks by type" })).getByRole(
        "row",
        {
          name: /Problem\s*4/,
        },
      ),
    ).toBeInTheDocument();
  });

  it("is one line and the way to start when there is nothing to count", async () => {
    const data = sampleData();
    const { ctx } = renderReports({ ...data, issues: [] });
    expect(screen.getByText("No tasks yet")).toBeInTheDocument();
    expect(screen.queryByText("Workload")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "New task" }));
    expect(ctx.openCreate).toHaveBeenCalled();
  });

  it("offers nothing to press to somebody who can only read", () => {
    const data = sampleData();
    renderReports({ ...data, issues: [] }, { canWork: false });
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("a Kanban project", () => {
  function kanban(): ProjectData {
    const data = sampleData();
    return {
      project: { ...data.project, type: "KANBAN" },
      issues: data.issues.map((i: Issue) => ({ ...i, sprintId: null })),
      sprints: [],
    };
  }

  it("leaves out the cycle and the pace", () => {
    renderReports(kanban());
    expect(screen.queryByRole("region", { name: "Cycle progress" })).toBeNull();
    expect(screen.queryByText("Pace")).not.toBeInTheDocument();
  });

  it("still shows the workload and the breakdown", () => {
    renderReports(kanban());
    expect(screen.getByText("Workload")).toBeInTheDocument();
    expect(screen.getByText("Task breakdown")).toBeInTheDocument();
  });
});

describe("the burndown's size", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  /** A box whose width the test sets, and a way to tell the chart it changed. */
  function box(initial: number) {
    let notify: () => void = () => undefined;
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          notify = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    const state = { width: initial };
    vi.spyOn(Element.prototype, "clientWidth", "get").mockImplementation(
      () => state.width,
    );
    return {
      resize: (width: number) => {
        state.width = width;
        act(() => notify());
      },
    };
  }

  const chart = () => screen.getByRole("img", { name: /progress/ });

  it("draws at the width of the box it is in, so its text is never scaled", () => {
    box(333);
    renderReports();
    expect(chart()).toHaveAttribute("width", "333");
    expect(chart()).toHaveAttribute(
      "viewBox",
      expect.stringMatching(/^0 0 333 /),
    );
  });

  it("draws again when the box changes", () => {
    const b = box(640);
    renderReports();
    expect(chart()).toHaveAttribute("width", "640");
    b.resize(300);
    expect(chart()).toHaveAttribute("width", "300");
    b.resize(520);
    expect(chart()).toHaveAttribute("width", "520");
  });

  it("does not draw narrower than a chart can be read", () => {
    box(120);
    renderReports();
    expect(chart()).toHaveAttribute("width", "260");
  });

  it("keeps every label at the 14px floor at any width", () => {
    const b = box(900);
    renderReports();
    for (const width of [900, 360, 260]) {
      b.resize(width);
      const sizes = [...chart().querySelectorAll("text")].map((t) =>
        t.getAttribute("font-size"),
      );
      expect(sizes.length).toBeGreaterThan(4);
      expect(new Set(sizes)).toEqual(new Set(["14"]));
    }
  });

  it("keeps every label inside the drawing", () => {
    const b = box(300);
    renderReports();
    for (const width of [300, 260, 900]) {
      b.resize(width);
      for (const t of chart().querySelectorAll("text")) {
        const x = Number(t.getAttribute("x"));
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(width < 260 ? 260 : width);
      }
    }
  });
});

describe("what a screen reader is given", () => {
  it("has a named image and a table for the burndown, and no figure that is only a picture", () => {
    renderReports();
    const chart = screen.getByRole("img", { name: /progress/ });
    expect(chart.tagName.toLowerCase()).toBe("svg");
    const figure = chart.closest("figure")!;
    expect(within(figure).getByRole("table")).toBeInTheDocument();
    /* The hidden table is clipped from sight, not removed from the page. */
    expect(within(figure).getByRole("table").parentElement).toHaveClass(
      "sr-only-focusable",
    );
  });

  it("writes every chart's legend as text", () => {
    renderReports();
    for (const text of ["Effort left", "Even pace"]) {
      expect(screen.getAllByText(text).length).toBeGreaterThan(0);
    }
  });
});

import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  ProjectProvider,
  type ProjectContextValue,
} from "@/components/projects/project-context";
import { contextFor, sampleData } from "./projects-fixture";

/**
 * "Won't do" and "Accepted" on the List tab of a project.
 *
 * A browser walk of the work-assists change found that every place that shows a task with its stage said
 * a task was closed as won't do, except this table, which drew a plain Done. What is proved: a task closed
 * as won't do and a task a leader accepted say so in their own row of the table, beside their stage, and
 * only in theirs; a task nobody marked says nothing; and a server that sent neither field is read as no
 * mark, not as a mark.
 */

vi.mock("@/lib/store/project-session", () => ({
  useProjectActor: () => ({
    employeeId: "p-01",
    editRecords: false,
    leadsPeople: false,
    headsDepartment: false,
  }),
}));
vi.mock("@/lib/store/completions", () => ({ useBulkLink: () => vi.fn() }));
vi.mock("@/lib/store/performance", () => ({
  useDemoObjectives: () => [],
  useKpis: () => ({
    goals: [],
    cascade: [],
    loading: false,
    error: null,
    source: "api",
    reload: vi.fn(),
  }),
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/projects/pj-chk",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
}));
vi.mock("@/lib/store/departments", () => ({
  useDepartments: () => ({ flat: [] }),
}));

const { IssuesView } = await import("@/app/(app)/projects/[id]/issues-view");

const WONT_DO = {
  at: "2026-11-10T09:00:00.000Z",
  byId: "p-05",
  byName: "Adaeze Okonkwo",
  reason: "The customer changed their mind",
};
const ACCEPTED = {
  at: "2026-11-11T14:30:00.000Z",
  byId: "p-05",
  byName: "Adaeze Okonkwo",
};

/** The first three ordinary tasks of the sample project, so a row can be found by its key. */
function mount(marks: {
  wontDo?: typeof WONT_DO | null;
  accepted?: typeof ACCEPTED | null;
}) {
  const data = sampleData();
  const ordinary = data.issues.filter(
    (i) => i.type !== "EPIC" && i.type !== "SUBTASK",
  );
  const [marked, accepted, plain] = ordinary;
  data.issues = data.issues.map((issue) => {
    if (issue.id === marked!.id && marks.wontDo !== undefined)
      return { ...issue, wontDo: marks.wontDo };
    if (issue.id === accepted!.id && marks.accepted !== undefined)
      return { ...issue, accepted: marks.accepted };
    return issue;
  });
  const ctx: ProjectContextValue = contextFor(data, {
    connected: true,
    meId: "p-01",
    canManage: true,
    canWork: true,
  });
  render(
    <ProjectProvider value={ctx}>
      <IssuesView />
    </ProjectProvider>,
  );
  return {
    marked: marked!,
    accepted: accepted!,
    plain: plain!,
  };
}

/* A row is known by its title: the task number is not shown on the list. */
const rowOf = (title: string) => {
  const cell = screen.getAllByText(title).find((el) => el.closest("tr"));
  return within(cell!.closest("tr") as HTMLElement);
};

/* The row is drawn for a phone (its stage under the title) and for a wide page
   (its stage in a column), one of them hidden at any width: once in each. */
const onceEach = (found: HTMLElement[]) => {
  const phone = found.filter((el) => el.closest(".sm\\:hidden"));
  expect(phone).toHaveLength(1);
  expect(found).toHaveLength(2);
};

describe("the List tab", () => {
  it("says a task was closed as won't do, in that task's own row", () => {
    const { marked, plain } = mount({ wontDo: WONT_DO });
    onceEach(rowOf(marked.title).getAllByText("Won't do"));
    expect(rowOf(plain.title).queryByText("Won't do")).toBeNull();
  });

  it("says a task was accepted, in that task's own row", () => {
    const { accepted, plain } = mount({ accepted: ACCEPTED });
    onceEach(rowOf(accepted.title).getAllByText("Accepted"));
    expect(rowOf(plain.title).queryByText("Accepted")).toBeNull();
  });

  it("says each once, and says nothing at all when nobody marked anything", () => {
    mount({ wontDo: WONT_DO, accepted: ACCEPTED });
    onceEach(screen.getAllByText("Won't do"));
    onceEach(screen.getAllByText("Accepted"));
  });

  it("reads a task with no mark fields as unmarked", () => {
    mount({});
    expect(screen.queryByText("Won't do")).toBeNull();
    expect(screen.queryByText("Accepted")).toBeNull();
  });

  it("does not read a null mark as a mark", () => {
    mount({ wontDo: null, accepted: null });
    expect(screen.queryByText("Won't do")).toBeNull();
    expect(screen.queryByText("Accepted")).toBeNull();
  });
});

import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiCompetency, ApiSection } from "@/lib/api/performance";

/**
 * Who is asked what, the first block of How appraisals work: built from what the server holds for this
 * company, and no more. Nothing is said for a setting the server did not send, and Managers only is the
 * section's own flag, never its name.
 */

const state = vi.hoisted(() => ({
  sections: [] as unknown[],
  competencies: [] as unknown[],
  subsections: true,
  sectionsLoading: false,
}));

vi.mock("@/lib/store/features", () => ({
  useShowsSubsections: () => state.subsections,
}));
vi.mock("@/lib/store/departments", () => ({
  useDepartments: () => ({
    flat: [
      { id: "d-sales", name: "Sales" },
      { id: "d-support", name: "Support" },
    ],
    loading: false,
    error: null,
  }),
}));
vi.mock("@/lib/store/performance", () => ({
  useSections: () => ({
    sections: state.sections,
    loading: state.sectionsLoading,
    reload: () => {},
  }),
  useFramework: () => ({
    competencies: state.competencies,
    groups: [],
    loading: false,
    error: null,
    source: "api",
    reload: () => {},
  }),
}));

const { SectionsAsked } =
  await import("@/app/(app)/performance/how-it-works/sections-asked");

const section = (over: Partial<ApiSection> & { id: string }) =>
  ({ name: over.id, order: 0, ...over }) as ApiSection;
const comp = (over: Partial<ApiCompetency> & { id: string }) =>
  ({ active: true, archived: false, ...over }) as ApiCompetency;

beforeEach(() => {
  state.subsections = true;
  state.sectionsLoading = false;
  state.sections = [
    section({
      id: "s-lead",
      name: "Leadership",
      order: 1,
      askedOf: ["MANAGER"],
      managersOnly: true,
    }),
    section({
      id: "s-core",
      name: "Core competencies",
      order: 0,
      askedOf: ["SELF", "MANAGER"],
      managersOnly: false,
      departmentIds: ["d-sales", "d-support"],
    }),
  ];
  state.competencies = [
    comp({
      id: "k1",
      name: "Teamwork",
      sectionId: "s-core",
      askedOf: ["SELF", "MANAGER"],
      departmentIds: ["d-sales"],
    }),
    comp({
      id: "k2",
      name: "Punctuality",
      sectionId: "s-core",
      askedOf: ["SELF", "MANAGER"],
    }),
  ];
});

describe("who is asked what", () => {
  it("lists every section in its own order with who answers it, from the server's data", () => {
    render(<SectionsAsked />);
    const names = screen
      .getAllByText(/^(Core competencies|Leadership)$/)
      .map((node) => node.textContent);
    expect(names).toEqual(["Core competencies", "Leadership"]);
    expect(
      screen.getByText(
        /Only the manager answers it\. Only people who lead others are asked it\./,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "The employee and the manager answer it. Asked of Sales and Support only.",
      ),
    ).toBeInTheDocument();
  });

  it("names a subsection only where it says something its section does not, while subsections are used", () => {
    render(<SectionsAsked />);
    const core = screen
      .getByText("Core competencies")
      .closest("li") as HTMLElement;
    expect(within(core).getByText("Teamwork")).toBeInTheDocument();
    expect(within(core).getByText(/Asked of Sales only\./)).toBeInTheDocument();
    /* Says nothing its section does not already say, so it is not listed. */
    expect(within(core).queryByText("Punctuality")).toBeNull();
  });

  it("lists sections alone while the company does not use subsections", () => {
    state.subsections = false;
    render(<SectionsAsked />);
    expect(screen.queryByText("Teamwork")).toBeNull();
  });

  it("says nothing for a setting the server did not send, and still names the section", () => {
    state.sections = [section({ id: "s", name: "Values", order: 0 })];
    state.competencies = [];
    render(<SectionsAsked />);
    expect(screen.getByText("Values")).toBeInTheDocument();
    expect(screen.queryByText(/answers? it/)).toBeNull();
  });

  it("draws nothing while the sections are on their way, or when there are none", () => {
    state.sectionsLoading = true;
    const { container, rerender } = render(<SectionsAsked />);
    expect(container).toBeEmptyDOMElement();
    state.sectionsLoading = false;
    state.sections = [];
    rerender(<SectionsAsked />);
    expect(container).toBeEmptyDOMElement();
  });
});

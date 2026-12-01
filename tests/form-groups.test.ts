import { describe, expect, it } from "vitest";
import {
  arrangeForm,
  groupBySection,
  headingOf,
  inGroupOrder,
  sameHeading,
  withHeadings,
} from "@/lib/performance/form-groups";
import type { ApiPlacement } from "@/lib/api/performance";

/**
 * Grouping a form's questions under its section headings, and deciding where each heading is drawn.
 * Pure, so it is read without mounting anything: the page-by-page flow, its preview and the read-back
 * of a sent review all go through it, and a second copy of the order is how two would come to disagree.
 */

const core = { id: "s-core", name: "Core competencies", order: 0 };
const lead = { id: "s-lead", name: "Leadership", order: 1 };
const teamwork = { id: "k-team", name: "Teamwork" };
const comms = { id: "k-comm", name: "Communication" };

type Q = { id: string; placement?: ApiPlacement | undefined };
const q = (id: string, placement?: ApiPlacement): Q => ({ id, placement });
const place = (
  section: ApiPlacement["section"],
  subsection: ApiPlacement["subsection"] = null,
): ApiPlacement => ({ section, subsection });

describe("the order", () => {
  it("puts general questions first, then each section by its own order, however the form lists them", () => {
    const list = [
      q("lead-1", place(lead)),
      q("general-1"),
      q("core-1", place(core)),
    ];
    expect(inGroupOrder(list, { subsections: true }).map((x) => x.id)).toEqual([
      "general-1",
      "core-1",
      "lead-1",
    ]);
  });

  it("keeps the questions directly under a section before its subsections, and each subsection in the order it first appears", () => {
    const list = [
      q("c-sub-a1", place(core, teamwork)),
      q("c-direct", place(core)),
      q("c-sub-b1", place(core, comms)),
      q("c-sub-a2", place(core, teamwork)),
    ];
    expect(inGroupOrder(list, { subsections: true }).map((x) => x.id)).toEqual([
      "c-direct",
      "c-sub-a1",
      "c-sub-a2",
      "c-sub-b1",
    ]);
  });

  it("folds the subsections into the section while the company does not use them, in the same order", () => {
    const list = [
      q("c-sub-a1", place(core, teamwork)),
      q("c-direct", place(core)),
    ];
    const groups = groupBySection(list, { subsections: false });
    expect(groups).toHaveLength(1);
    expect(groups[0]!.subgroups).toHaveLength(1);
    expect(groups[0]!.subgroups[0]!.subsection).toBeNull();
    expect(inGroupOrder(list, { subsections: false }).map((x) => x.id)).toEqual(
      ["c-sub-a1", "c-direct"],
    );
  });

  it("is the list it always was when the server sends no placement: one group, no headings, same order", () => {
    const list = [q("b"), q("a"), q("c")];
    const groups = groupBySection(list, { subsections: true });
    expect(groups).toHaveLength(1);
    expect(groups[0]!.section).toBeNull();
    expect(inGroupOrder(list, { subsections: true }).map((x) => x.id)).toEqual([
      "b",
      "a",
      "c",
    ]);
  });

  it("has no group for a section with no questions left", () => {
    expect(
      groupBySection([q("only", place(core))], { subsections: true }),
    ).toHaveLength(1);
    expect(groupBySection([], { subsections: true })).toEqual([]);
  });
});

describe("the heading a question draws", () => {
  it("is its section's name, and its subsection's only while subsections are used", () => {
    expect(headingOf(place(core, teamwork), { subsections: true })).toEqual({
      section: "Core competencies",
      subsection: "Teamwork",
    });
    expect(headingOf(place(core, teamwork), { subsections: false })).toEqual({
      section: "Core competencies",
      subsection: null,
    });
  });
  it("is nothing for a question in no section, and never an empty heading for a blank name", () => {
    expect(headingOf(undefined, { subsections: true })).toEqual({
      section: null,
      subsection: null,
    });
    expect(
      headingOf(place({ id: "x", name: "   ", order: 0 }), {
        subsections: true,
      }),
    ).toEqual({ section: null, subsection: null });
  });
  it("says whether two neighbours sit under the same headings", () => {
    const a = headingOf(place(core), { subsections: true });
    expect(sameHeading(a, headingOf(place(core), { subsections: true }))).toBe(
      true,
    );
    expect(sameHeading(a, headingOf(place(lead), { subsections: true }))).toBe(
      false,
    );
  });
});

describe("where headings are drawn on a list in group order", () => {
  const list = [
    q("g"),
    q("c1", place(core)),
    q("c2", place(core, teamwork)),
    q("c3", place(core, teamwork)),
    q("l1", place(lead)),
  ];
  it("draws a section's name where the section changes, and a subsection's where that changes", () => {
    const headed = withHeadings(list, { subsections: true });
    expect(headed.map((h) => [h.item.id, h.section, h.subsection])).toEqual([
      ["g", null, null],
      ["c1", "Core competencies", null],
      ["c2", null, "Teamwork"],
      ["c3", null, null],
      ["l1", "Leadership", null],
    ]);
  });
  it("draws a subsection's name again under a new section, and none while subsections are off", () => {
    const next = withHeadings(
      [q("a", place(core, teamwork)), q("b", place(lead, teamwork))],
      { subsections: true },
    );
    expect(next[1]).toMatchObject({
      section: "Leadership",
      subsection: "Teamwork",
    });
    const off = withHeadings(list, { subsections: false });
    expect(off.every((h) => h.subsection === null)).toBe(true);
  });
});

describe("arranging a form before it mounts", () => {
  const form = {
    id: "r1",
    questions: [q("l", place(lead)), q("c", place(core, teamwork))],
  };
  it("puts the questions in group order and keeps the subsection while it is used", () => {
    const arranged = arrangeForm(form, { subsections: true });
    expect(arranged.questions.map((x) => x.id)).toEqual(["c", "l"]);
    expect(arranged.questions[0]!.placement?.subsection?.name).toBe("Teamwork");
    expect(arranged.id).toBe("r1");
  });
  it("leaves a subsection's name off every question while it is not, and does not touch the form it was given", () => {
    const arranged = arrangeForm(form, { subsections: false });
    expect(arranged.questions[0]!.placement?.subsection).toBeNull();
    expect(form.questions[1]!.placement?.subsection?.name).toBe("Teamwork");
  });
});

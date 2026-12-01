import { describe, expect, it } from "vitest";
import {
  EMPTY_DRAFT,
  toBody,
  type Structure,
} from "@/lib/performance/structure";
import {
  departmentBody,
  departmentRows,
  departmentStructure,
  followsParentReason,
  keepFollowingLabel,
  peopleLabel,
  sectionKey,
  stateWords,
  subsectionKey,
  unavailableMap,
  STATE_DIFFERS,
  STATE_FOLLOWS,
  STATE_OWN,
} from "@/lib/performance/department-weights";
import {
  companyOf,
  DEPT_IDS,
  follows,
  followsParent,
  NOT_ASKED,
  owns,
  SECTION_IDS,
} from "./department-weights-fixtures";
import { SUB_IDS } from "./structure-fixtures";

/**
 * The model of the Departments tab: the order of the list, the words for a state, what a department is
 * scored on as the editor holds it, and the whole set that is sent.
 *
 * Nothing here is a rule. The assertions are about which rows are greyed (the server's say), which
 * numbers go back unchanged, and that what a department is never asked is left out of what is sent.
 */

const weightOf = (structure: Structure, appraisal: string, section: string) =>
  structure.appraisals
    .find((one) => one.appraisal === appraisal)
    ?.sections.find((one) => one.id === section)?.weightBp;

describe("the list", () => {
  it("puts a department under its parent, in the order the server sent them, whichever came first", () => {
    const rows = departmentRows([
      follows(DEPT_IDS.support, "Support", { parentId: DEPT_IDS.ops }),
      follows(DEPT_IDS.ops, "Operations"),
      follows(DEPT_IDS.sales, "Sales"),
    ]);
    expect(rows.map((row) => [row.state.name, row.depth])).toEqual([
      ["Operations", 0],
      ["Support", 1],
      ["Sales", 0],
    ]);
  });

  it("shows a department whose parent is not listed at the top, not lost", () => {
    const rows = departmentRows([
      follows(DEPT_IDS.support, "Support", { parentId: "archived-parent" }),
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.depth).toBe(0);
  });

  it("goes down as many levels as there are", () => {
    const rows = departmentRows([
      follows("a", "A"),
      follows("b", "B", { parentId: "a" }),
      follows("c", "C", { parentId: "b" }),
    ]);
    expect(rows.map((row) => row.depth)).toEqual([0, 1, 2]);
  });

  it("draws every department once even where the data loops", () => {
    const rows = departmentRows([
      follows("a", "A", { parentId: "b" }),
      follows("b", "B", { parentId: "a" }),
    ]);
    expect(rows.map((row) => row.state.name).sort()).toEqual(["A", "B"]);
  });
});

describe("what a state is called", () => {
  it("says Follows the company for a department with no set", () => {
    expect(stateWords(follows("a", "A"))).toEqual([STATE_FOLLOWS]);
    expect(
      stateWords(followsParent("c", "Sales West", { id: "s", name: "Sales" })),
    ).toEqual(["Follows Sales", STATE_DIFFERS]);
    /* Only said to differ where the server says so; and never the company where it follows a department. */
    expect(
      stateWords(
        followsParent(
          "c",
          "Sales West",
          { id: "s", name: "Sales" },
          { differs: false },
        ),
      ),
    ).toEqual(["Follows Sales"]);
  });

  it("says Own weights, and Differs from the company only where the server says it does", () => {
    expect(stateWords(owns("a", "A"))).toEqual([STATE_OWN, STATE_DIFFERS]);
    expect(
      stateWords(owns("a", "A", { differs: false, sameAsCompany: true })),
    ).toEqual([STATE_OWN]);
  });

  it("counts people as a fact, and never as nought of them", () => {
    expect(peopleLabel(0)).toBe("Nobody in it");
    expect(peopleLabel(1)).toBe("1 person");
    expect(peopleLabel(12)).toBe("12 people");
  });
});

describe("what is never asked", () => {
  const list = [
    {
      sectionId: SECTION_IDS.leadership,
      competencyId: null,
      name: "Leadership",
      sentence: NOT_ASKED("Leadership", "Sales", "Operations"),
    },
    {
      sectionId: SECTION_IDS.core,
      competencyId: SUB_IDS.craft,
      name: "Technical craft",
      sentence: "Technical craft is not asked of Operations.",
    },
  ];

  it("is keyed so a section and a subsection cannot clash, each with the server's sentence", () => {
    const map = unavailableMap(list);
    expect(map.get(sectionKey(SECTION_IDS.leadership))).toBe(
      NOT_ASKED("Leadership", "Sales", "Operations"),
    );
    expect(map.get(subsectionKey(SUB_IDS.craft))).toBe(
      "Technical craft is not asked of Operations.",
    );
    expect(map.get(sectionKey(SUB_IDS.craft))).toBeUndefined();
    expect(map.get(subsectionKey(SECTION_IDS.leadership))).toBeUndefined();
  });
});

describe("what a department is scored on, as the editor holds it", () => {
  const args = {
    company: companyOf(),
    useSubsections: true,
    weightSubsections: true,
  };

  it("is the company's weights while it follows the company", () => {
    const structure = departmentStructure({
      ...args,
      state: follows(DEPT_IDS.ops, "Operations"),
      editing: false,
    });
    expect(structure.appraisals.map((one) => one.weightBp)).toEqual([
      4000, 4000, 2000,
    ]);
  });

  it("is its own set once it has one, not the company's", () => {
    const structure = departmentStructure({
      ...args,
      state: owns(DEPT_IDS.ops, "Operations"),
      editing: true,
    });
    expect(structure.appraisals.map((one) => one.weightBp)).toEqual([
      5000, 3000, 2000,
    ]);
  });

  it("takes the company's two subsection switches, because a department sets neither", () => {
    const structure = departmentStructure({
      ...args,
      weightSubsections: false,
      useSubsections: false,
      state: follows(DEPT_IDS.ops, "Operations"),
      editing: false,
    });
    expect(structure.useSubsections).toBe(false);
    expect(structure.weightSubsections).toBe(false);
  });

  const never = [
    {
      sectionId: SECTION_IDS.leadership,
      competencyId: null,
      name: "Leadership",
      sentence: "Leadership is only asked of Sales.",
    },
    {
      sectionId: SECTION_IDS.core,
      competencyId: SUB_IDS.craft,
      name: "Technical craft",
      sentence: "Technical craft is not asked of Operations.",
    },
  ];

  it("read only, shows what the server sent, the company's weight for what is never asked included", () => {
    const structure = departmentStructure({
      ...args,
      state: follows(DEPT_IDS.ops, "Operations", { unavailable: never }),
      editing: false,
    });
    expect(weightOf(structure, "MANAGER", SECTION_IDS.leadership)).toBe(2000);
  });

  it("starting a set, gives what is never asked no weight, because it cannot carry one there", () => {
    const structure = departmentStructure({
      ...args,
      state: follows(DEPT_IDS.ops, "Operations", { unavailable: never }),
      editing: true,
    });
    expect(weightOf(structure, "MANAGER", SECTION_IDS.leadership)).toBe(0);
    const craft = structure.appraisals
      .find((one) => one.appraisal === "MANAGER")
      ?.sections.find((one) => one.id === SECTION_IDS.core)
      ?.subsections.find((one) => one.id === SUB_IDS.craft);
    expect(craft?.weightBp).toBe(0);
    /* What is asked keeps its weight. */
    expect(weightOf(structure, "MANAGER", SECTION_IDS.core)).toBe(5000);
  });

  it("zeroes every subsection of a section that is never asked", () => {
    const structure = departmentStructure({
      ...args,
      state: follows(DEPT_IDS.ops, "Operations", {
        unavailable: [
          {
            sectionId: SECTION_IDS.core,
            competencyId: null,
            name: "Core competencies",
            sentence: "Core is only asked of Sales.",
          },
        ],
      }),
      editing: true,
    });
    const core = structure.appraisals
      .find((one) => one.appraisal === "MANAGER")
      ?.sections.find((one) => one.id === SECTION_IDS.core);
    expect(core?.weightBp).toBe(0);
    expect(core?.subsections.every((one) => one.weightBp === 0)).toBe(true);
  });

  it("is the same object read only whether or not anything is never asked", () => {
    const state = follows(DEPT_IDS.ops, "Operations");
    expect(departmentStructure({ ...args, state, editing: true })).toEqual(
      departmentStructure({ ...args, state, editing: false }),
    );
  });
});

describe("the whole set that is sent", () => {
  const structure = departmentStructure({
    company: companyOf(),
    useSubsections: true,
    weightSubsections: true,
    state: owns(DEPT_IDS.ops, "Operations"),
    editing: true,
  });
  const body = toBody(structure, EMPTY_DRAFT);

  it("has the three appraisals, with Results' split, and no worked out from", () => {
    const sent = departmentBody(body, new Map());
    expect(sent.appraisals).toEqual({
      RESULTS: { weightBp: 5000, objectivesBp: 7000, tasksBp: 3000 },
      MANAGER: { weightBp: 3000 },
      SELF: { weightBp: 2000 },
    });
    expect(JSON.stringify(sent)).not.toContain("workedOutFrom");
    expect(JSON.stringify(sent)).not.toContain("weightSubsections");
  });

  it("sends every section, once, with a weight under each appraisal that asks it", () => {
    const sent = departmentBody(body, new Map());
    expect(sent.sections.map((section) => section.sectionId).sort()).toEqual(
      [
        SECTION_IDS.behavioural,
        SECTION_IDS.core,
        SECTION_IDS.leadership,
      ].sort(),
    );
    const core = sent.sections.find(
      (one) => one.sectionId === SECTION_IDS.core,
    );
    expect(core?.weights).toEqual({
      MANAGER: { weightBp: 5000, otherQuestionsBp: 0 },
      SELF: { weightBp: 6000, otherQuestionsBp: 0 },
    });
  });

  it("copies integers as they were built, and sends no float", () => {
    const sent = JSON.stringify(departmentBody(body, new Map()));
    expect(sent).not.toMatch(/\d\.\d/);
  });

  it("leaves out a section the department is never asked, and its subsections with it", () => {
    const sent = departmentBody(
      body,
      new Map([[sectionKey(SECTION_IDS.leadership), "x"]]),
    );
    expect(sent.sections.map((section) => section.sectionId)).not.toContain(
      SECTION_IDS.leadership,
    );
    expect(sent.sections).toHaveLength(2);
  });

  it("leaves out a subsection the department is never asked, and keeps its section", () => {
    const sent = departmentBody(
      body,
      new Map([[subsectionKey(SUB_IDS.craft), "x"]]),
    );
    const core = sent.sections.find(
      (one) => one.sectionId === SECTION_IDS.core,
    );
    expect(core?.subsections.map((one) => one.competencyId)).toEqual([
      SUB_IDS.problem,
    ]);
  });
});

describe("a sub-department that follows the department above it", () => {
  const sales = { id: DEPT_IDS.sales, name: "Sales" };

  it("is scored on what it follows, as the editor holds it, read only until it is given a set", () => {
    const state = followsParent(DEPT_IDS.support, "Support", sales);
    const structure = departmentStructure({
      state,
      company: companyOf(),
      useSubsections: true,
      weightSubsections: false,
      editing: false,
    });
    /* Results 50, not the company's 40: the weights it follows, not the company's. */
    expect(
      structure.appraisals.find((one) => one.appraisal === "RESULTS")?.weightBp,
    ).toBe(5000);
  });

  it("says why its weights cannot be typed over, naming the department it follows", () => {
    expect(followsParentReason("Support", "Sales")).toBe(
      "These are Sales's weights, which Support follows. Give Support its own weights to change them for Support only.",
    );
  });

  it("backs out of starting a set to the department it followed, and to the company for the others", () => {
    expect(keepFollowingLabel(followsParent("c", "C", sales))).toBe(
      "Keep following Sales",
    );
    expect(keepFollowingLabel(follows("c", "C"))).toBe(
      "Keep following the company",
    );
    expect(keepFollowingLabel(owns("c", "C"))).toBe(
      "Keep following the company",
    );
  });

  it("is listed under its parent, as any sub-department is", () => {
    const rows = departmentRows([
      followsParent(DEPT_IDS.support, "Support", sales),
      owns(DEPT_IDS.sales, "Sales"),
    ]);
    expect(rows.map((one) => [one.state.name, one.depth])).toEqual([
      ["Sales", 0],
      ["Support", 1],
    ]);
  });
});

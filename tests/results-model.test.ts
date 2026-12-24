import { describe, expect, it } from "vitest";
import type {
  ApiCycleReport,
  ApiScoreRegister,
  ApiScoreRow,
} from "@/lib/api/performance";
import {
  NO_DEPARTMENT,
  averageWords,
  listOf,
  companyAverage,
  departmentResults,
  headlineWords,
  listedParts,
} from "@/lib/performance/results";

/**
 * What the Results page adds up.
 *
 * Every figure is an average of a score the server already worked out, and the one rule that
 * matters is that an absence is not a zero: a department, or a part within one, that nobody has
 * a score for has no figure. `tsc` is satisfied by a 0 in either place.
 */

const component = (
  key: string,
  over: Partial<{ included: boolean; scoreBp: number | null }> = {},
) => ({
  component: key,
  label: key,
  scoreBp: over.scoreBp === undefined ? 5000 : over.scoreBp,
  weightBp: 5000,
  effectiveWeightBp: 5000,
  included: over.included ?? true,
  excludedBecause: null,
  excludedNote: null,
  evidenceCount: 1,
});

const person = (
  name: string,
  department: string | null,
  scoreBp: number | null,
  parts: Record<string, number | null>,
  sections: Record<string, number | null> = {},
): ApiScoreRow =>
  ({
    employeeId: name,
    employeeName: name,
    jobTitle: "Analyst",
    departmentId: department,
    departmentName: department,
    scoreBp,
    components: Object.entries(parts).map(([key, bp]) =>
      component(key, { scoreBp: bp, included: bp !== null }),
    ),
    sectionParts: Object.entries(sections).map(([id, bp]) => ({
      sectionId: id,
      label: id,
      scoreBp: bp,
      weightBp: 1000,
      effectiveWeightBp: 1000,
      included: bp !== null,
      excludedBecause: null,
      excludedNote: null,
      evidenceCount: 1,
      appraisal: "MANAGER",
    })),
  }) as unknown as ApiScoreRow;

const register = (rows: ApiScoreRow[]) => ({ rows }) as ApiScoreRegister;

describe("department averages", () => {
  const rows = [
    person("Ada", "Finance", 6000, { OBJECTIVES: 6000, TASKS: null }),
    person("Bola", "Finance", 8000, { OBJECTIVES: 8000, TASKS: null }),
    person("Chi", "Finance", null, { OBJECTIVES: null, TASKS: null }),
    person("Dayo", "Engineering", 5000, { OBJECTIVES: 5000, TASKS: 9000 }),
    person("Emeka", null, 7000, { OBJECTIVES: 7000, TASKS: null }),
  ];
  const parts = [{ key: "OBJECTIVES" }, { key: "TASKS" }];
  const result = departmentResults(register(rows), parts);
  const find = (name: string) => result.find((one) => one.name === name)!;

  it("is the mean of the scores that exist, rounded once", () => {
    expect(find("Finance").meanBp).toBe(7000);
    expect(find("Engineering").meanBp).toBe(5000);
  });

  it("counts everybody as a person and only those with a score as scored", () => {
    expect(find("Finance")).toMatchObject({ people: 3, scored: 2 });
  });

  it("leaves a person with no score out of the mean: never a zero", () => {
    /* Averaging Chi in as 0 would give 4667. */
    expect(find("Finance").meanBp).not.toBe(4667);
  });

  it("has no average for a department where nobody has a score", () => {
    const nobody = departmentResults(
      register([person("Fola", "Legal", null, { OBJECTIVES: null })]),
      [{ key: "OBJECTIVES" }],
    );
    expect(nobody[0]).toMatchObject({ people: 1, scored: 0, meanBp: null });
    expect(nobody[0]?.parts["OBJECTIVES"]).toEqual({ people: 0, meanBp: null });
  });

  it("averages a part over exactly the people it counted for", () => {
    expect(find("Finance").parts["OBJECTIVES"]).toEqual({
      people: 2,
      meanBp: 7000,
    });
    expect(find("Engineering").parts["TASKS"]).toEqual({
      people: 1,
      meanBp: 9000,
    });
  });

  it("has no figure for a part that counted for nobody in a department", () => {
    expect(find("Finance").parts["TASKS"]).toEqual({ people: 0, meanBp: null });
  });

  it("groups the people with no department last, under the words for it", () => {
    expect(result[result.length - 1]?.name).toBe(NO_DEPARTMENT);
    expect(find(NO_DEPARTMENT).people).toBe(1);
  });

  it("lists the departments A to Z, putting none above another", () => {
    expect(result.map((one) => one.name)).toEqual([
      "Engineering",
      "Finance",
      NO_DEPARTMENT,
    ]);
  });

  it("keeps the people with no department last even when a department name sorts after it", () => {
    const names = departmentResults(
      register([
        person("Kemi", "Operations", 6000, { OBJECTIVES: 6000 }),
        person("Lade", null, 5000, { OBJECTIVES: 5000 }),
        person("Musa", "Sales", 7000, { OBJECTIVES: 7000 }),
        person("Nneka", "Finance", 8000, { OBJECTIVES: 8000 }),
      ]),
      [{ key: "OBJECTIVES" }],
    ).map((one) => one.name);
    expect(names).toEqual(["Finance", "Operations", "Sales", NO_DEPARTMENT]);
  });

  it("reads a section that reads as none of the old parts by its own key", () => {
    const withSection = departmentResults(
      register([
        person("Gina", "Sales", 6000, {}, { "sec-1": 8000 }),
        person("Hauwa", "Sales", 6000, {}, { "sec-1": null }),
      ]),
      [{ key: "section:sec-1" }],
    );
    expect(withSection[0]?.parts["section:sec-1"]).toEqual({
      people: 1,
      meanBp: 8000,
    });
  });

  it("agrees with the report's own department table, which groups by the name on the row", () => {
    const sameName = departmentResults(
      register([
        { ...person("Ife", "Ops", 4000, {}), departmentId: "a" } as ApiScoreRow,
        {
          ...person("Jide", "Ops", 6000, {}),
          departmentId: "b",
        } as ApiScoreRow,
      ]),
      [],
    );
    expect(sameName).toHaveLength(1);
    expect(sameName[0]?.meanBp).toBe(5000);
  });
});

describe("the parts a period lists", () => {
  const base = {
    components: [
      { component: "OBJECTIVES", label: "Delivery", weightBp: 4000 },
      { component: "TASKS", label: "Tasks done", weightBp: 0 },
      { component: "SELF_ASSESSMENT", label: "Self", weightBp: 2000 },
    ],
    sectionParts: [
      {
        sectionId: "s1",
        label: "Teamwork",
        weightBp: 4000,
        appraisal: "MANAGER",
        includedPeople: 3,
        meanBp: 7000,
        excluded: [],
      },
    ],
    weights: [
      {
        component: "OBJECTIVES",
        label: "Delivery",
        weightBp: 4000,
        appraisal: "RESULTS",
      },
      {
        component: "TASKS",
        label: "Tasks done",
        weightBp: 0,
        appraisal: "RESULTS",
      },
      {
        component: "SELF_ASSESSMENT",
        label: "Self",
        weightBp: 2000,
        appraisal: "SELF",
      },
    ],
  } as unknown as ApiCycleReport;

  it("leaves out a part weighted at nothing: the company is not appraising on it", () => {
    const keys = listedParts(base).map((part) => part.key);
    expect(keys).not.toContain("TASKS");
  });

  it("lists a section under its own key, after the part of the same appraisal group", () => {
    const keys = listedParts(base).map((part) => part.key);
    expect(keys).toContain("section:s1");
    expect(keys.indexOf("OBJECTIVES")).toBeLessThan(keys.indexOf("section:s1"));
    expect(keys.indexOf("section:s1")).toBeLessThan(
      keys.indexOf("SELF_ASSESSMENT"),
    );
  });

  it("keeps the server's order where it does not say which appraisal for every row", () => {
    const noAppraisal = {
      ...base,
      weights: [],
    } as unknown as ApiCycleReport;
    expect(listedParts(noAppraisal).map((part) => part.key)).toEqual([
      "OBJECTIVES",
      "SELF_ASSESSMENT",
      "section:s1",
    ]);
  });
});

describe("the company's figures", () => {
  const report = (distribution: Partial<ApiCycleReport["distribution"]>) =>
    ({ distribution }) as unknown as ApiCycleReport;

  it("uses the server's own 1 to 5 figure, to one decimal", () => {
    expect(companyAverage(report({ meanBp: 6000, meanOutOf5: 3.8 }))).toBe(
      "3.8",
    );
    expect(companyAverage(report({ meanBp: 5000, meanOutOf5: 3 }))).toBe("3.0");
  });

  it("changes the unit itself only where an older server sends no 1 to 5 figure", () => {
    expect(companyAverage(report({ meanBp: 5000 }))).toBe("3.0");
  });

  it("has no average when nobody has a score: never 0", () => {
    expect(
      companyAverage(report({ meanBp: null, meanOutOf5: null })),
    ).toBeNull();
    expect(averageWords(null)).toBeNull();
  });

  it("names a few departments as a sentence would", () => {
    expect(listOf([])).toBe("");
    expect(listOf(["Finance"])).toBe("Finance");
    expect(listOf(["Finance", "Legal"])).toBe("Finance and Legal");
    expect(listOf(["Finance", "Legal", "People"])).toBe(
      "Finance, Legal and People",
    );
  });
});

describe("a stage as a headline", () => {
  it("starts with a capital, because the API's label is written to sit inside a sentence", () => {
    expect(headlineWords("published")).toBe("Published");
    expect(headlineWords("manager review")).toBe("Manager review");
    expect(headlineWords("Score review")).toBe("Score review");
  });

  it("leaves nothing to capitalise in nothing", () => {
    expect(headlineWords("")).toBe("");
  });
});

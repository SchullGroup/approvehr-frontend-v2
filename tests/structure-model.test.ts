import { describe, expect, it } from "vitest";
import {
  EMPTY_DRAFT,
  bpFor,
  checkFromWire,
  fromWire,
  isDirty,
  refsOf,
  rowKey,
  textFor,
  toBody,
  typedProblems,
  typedSumOf,
  weightRows,
  workedFor,
  workedKey,
  type Draft,
} from "@/lib/performance/structure";
import {
  bpToText,
  toBp,
  typedSum,
  weightTextProblem,
} from "@/lib/performance/weight-text";
import { SECTION_IDS, SUB_IDS, wireStructure } from "./structure-fixtures";

/**
 * The editor's model: how a row is named, what typing over it does, the whole set that is sent, and
 * which row a server sentence is about. It works out no score, so every assertion here is about
 * keys, text and what goes on the wire.
 */

const draftOf = (
  text: Record<string, string> = {},
  worked: Draft["worked"] = {},
): Draft => ({ text, worked });

describe("weight text", () => {
  it("holds a weight as integer basis points, never a float", () => {
    expect(toBp("25")).toBe(2500);
    expect(toBp("58.33")).toBe(5833);
    expect(toBp("12.345")).toBe(1235);
    expect(toBp("0")).toBe(0);
    expect(toBp("100")).toBe(10000);
  });
  it("clamps what it is given, and reads a non-number as 0 only for the payload", () => {
    expect(toBp("150")).toBe(10000);
    expect(toBp("-5")).toBe(0);
    expect(toBp("abc")).toBe(0);
  });
  it("says an empty box and a non-number are problems, never a 0", () => {
    expect(weightTextProblem("")).toBe("Enter a weight.");
    expect(weightTextProblem("   ")).toBe("Enter a weight.");
    expect(weightTextProblem("x")).toBe("Enter a weight.");
    expect(weightTextProblem("101")).toBe("A number between 0 and 100.");
    expect(weightTextProblem("-1")).toBe("A number between 0 and 100.");
    expect(weightTextProblem("0")).toBeNull();
    expect(weightTextProblem("33.34")).toBeNull();
  });
  it("shows a saved weight as the text its box starts with", () => {
    expect(bpToText(2500)).toBe("25");
    expect(bpToText(5833)).toBe("58.33");
    expect(bpToText(0)).toBe("0");
  });
  it("sums what is typed, or says nothing while any box is unusable", () => {
    expect(typedSum(["40", "40", "20"])).toBe(10000);
    expect(typedSum(["40", "", "20"])).toBeNull();
  });
});

describe("keys", () => {
  it("names a weight by what it is and where it sits", () => {
    expect(rowKey({ kind: "appraisal", appraisal: "MANAGER" })).toBe(
      "appraisal:MANAGER",
    );
    expect(rowKey({ kind: "section", appraisal: "SELF", id: "s1" })).toBe(
      "section:SELF:s1",
    );
    expect(rowKey({ kind: "objectives" })).toBe("objectives");
    expect(rowKey({ kind: "tasks" })).toBe("tasks");
    /* The same section under the two appraisals is two different weights. */
    expect(
      rowKey({ kind: "section", appraisal: "MANAGER", id: "s1" }),
    ).not.toBe(rowKey({ kind: "section", appraisal: "SELF", id: "s1" }));
  });

  it("gives a subsection one worked-out-from, whichever appraisal it is listed under", () => {
    const under = (appraisal: "MANAGER" | "SELF") =>
      workedKey({ kind: "subsection", appraisal, id: "c1", parent: "s1" });
    expect(under("MANAGER")).toBe(under("SELF"));
    /* But its two weights are different rows. */
    expect(
      rowKey({
        kind: "subsection",
        appraisal: "MANAGER",
        id: "c1",
        parent: "s1",
      }),
    ).not.toBe(
      rowKey({ kind: "subsection", appraisal: "SELF", id: "c1", parent: "s1" }),
    );
  });

  it("gives an appraisal and a section a choice of their own, and a weight of Results none", () => {
    expect(workedKey({ kind: "appraisal", appraisal: "SELF" })).toBe(
      "appraisal:SELF",
    );
    /* Phase 4c: a section can be worked out from its overall rating, so it has a choice too. It is one
       value for the section, whichever appraisal it is listed under. */
    expect(workedKey({ kind: "section", appraisal: "SELF", id: "s1" })).toBe(
      "section:s1",
    );
    expect(workedKey({ kind: "section", appraisal: "MANAGER", id: "s1" })).toBe(
      workedKey({ kind: "section", appraisal: "SELF", id: "s1" }),
    );
    expect(workedKey({ kind: "objectives" })).toBeNull();
  });
});

describe("reading the wire", () => {
  const structure = fromWire(wireStructure());

  it("keeps the three appraisals in the server's order, with the server's names", () => {
    expect(
      structure.appraisals.map((one) => [one.appraisal, one.label]),
    ).toEqual([
      ["RESULTS", "Results"],
      ["MANAGER", "Manager appraisal"],
      ["SELF", "Self appraisal"],
    ]);
  });
  it("lists a section under every appraisal it is asked under, with a weight under each", () => {
    const weightUnder = (appraisal: string) =>
      structure.appraisals
        .find((one) => one.appraisal === appraisal)
        ?.sections.find((one) => one.id === SECTION_IDS.core)?.weightBp;
    expect(weightUnder("MANAGER")).toBe(5000);
    expect(weightUnder("SELF")).toBe(6000);
  });
  it("carries the split inside Results and whether Tasks done is available", () => {
    expect(structure.appraisals[0]!.split).toEqual({
      objectivesBp: 7000,
      tasksBp: 3000,
      tasksAvailable: true,
    });
    const off = fromWire(wireStructure({ tasksAvailable: false }));
    expect(off.appraisals[0]!.split?.tasksAvailable).toBe(false);
  });
  it("carries a subsection's kind, so one answered in words can be left unweighted", () => {
    const behavioural = structure.appraisals[1]!.sections.find(
      (one) => one.id === SECTION_IDS.behavioural,
    )!;
    expect(
      behavioural.subsections.find((one) => one.id === SUB_IDS.comments)?.kind,
    ).toBe("TEXT");
  });
  it("has no notes once the company has saved", () => {
    expect(
      fromWire(wireStructure({ origin: "edited", notes: [] })).notes,
    ).toEqual([]);
  });
});

describe("which row a server sentence is about", () => {
  const appraisals = fromWire(wireStructure()).appraisals;

  it("names a subsection only with its appraisal, and then it is that one row", () => {
    expect(
      refsOf(appraisals, {
        appraisal: "MANAGER",
        competencyId: SUB_IDS.problem,
      }),
    ).toEqual([
      {
        kind: "subsection",
        appraisal: "MANAGER",
        id: SUB_IDS.problem,
        parent: SECTION_IDS.core,
      },
    ]);
  });
  it("names a section only with its appraisal", () => {
    expect(
      refsOf(appraisals, { appraisal: "SELF", sectionId: SECTION_IDS.core }),
    ).toEqual([{ kind: "section", appraisal: "SELF", id: SECTION_IDS.core }]);
  });
  it("names the appraisal when that is all it says", () => {
    expect(refsOf(appraisals, { appraisal: "MANAGER" })).toEqual([
      { kind: "appraisal", appraisal: "MANAGER" },
    ]);
  });
  it("is about no row when it names none, or names a section without saying under which appraisal", () => {
    expect(refsOf(appraisals, {})).toEqual([]);
    expect(refsOf(appraisals, { sectionId: SECTION_IDS.core })).toEqual([]);
    expect(refsOf(appraisals, { competencyId: SUB_IDS.problem })).toEqual([]);
  });
  it("is about no row when the row is not listed there (a section not asked of the manager)", () => {
    expect(
      refsOf(appraisals, {
        appraisal: "SELF",
        sectionId: SECTION_IDS.leadership,
      }),
    ).toEqual([]);
  });

  it("puts a conversion note beside each section it names, under the appraisal it names", () => {
    const structure = fromWire(
      wireStructure({
        notes: [
          {
            code: "SECTIONS_SHARE_SOURCE",
            appraisal: "MANAGER",
            sectionIds: [SECTION_IDS.core, SECTION_IDS.behavioural],
            message: "SHARE SENTENCE",
          },
        ],
      }),
    );
    expect(structure.notes[0]!.sentence).toBe("SHARE SENTENCE");
    expect(structure.notes[0]!.refs).toEqual([
      { kind: "section", appraisal: "MANAGER", id: SECTION_IDS.core },
      { kind: "section", appraisal: "MANAGER", id: SECTION_IDS.behavioural },
    ]);
  });
  it("puts a note that names sections and no appraisal beside the section wherever it is listed", () => {
    const structure = fromWire(
      wireStructure({
        notes: [
          {
            code: "SECTIONS_SHARE_SOURCE",
            sectionIds: [SECTION_IDS.core],
            message: "X",
          },
        ],
      }),
    );
    expect(
      structure.notes[0]!.refs.map((ref) =>
        ref.kind === "section" ? ref.appraisal : null,
      ),
    ).toEqual(["MANAGER", "SELF"]);
  });
  it("leaves a note that names nothing without a row, to be said beside the total", () => {
    const structure = fromWire(
      wireStructure({
        notes: [{ code: "WEIGHT_NOT_CARRIED", message: "NOT CARRIED" }],
      }),
    );
    expect(structure.notes[0]!.refs).toEqual([]);
  });
  it("carries the server's severity and sentence", () => {
    const structure = fromWire(
      wireStructure({
        problems: [
          {
            code: "NOTHING_COUNTS",
            severity: "WARNING",
            message: "NOTHING",
            appraisal: "SELF",
          },
          { code: "APPRAISALS_TOTAL", severity: "BLOCKER", message: "TOTAL" },
        ],
      }),
    );
    expect(structure.problems).toEqual([
      {
        sentence: "NOTHING",
        severity: "WARNING",
        refs: [{ kind: "appraisal", appraisal: "SELF" }],
      },
      { sentence: "TOTAL", severity: "BLOCKER", refs: [] },
    ]);
  });
  it("reads a dry run the same way", () => {
    const structure = fromWire(wireStructure());
    const answer = checkFromWire(structure, {
      ok: false,
      problems: [
        {
          code: "SECTIONS_TOTAL",
          severity: "BLOCKER",
          message: "SECTIONS",
          appraisal: "MANAGER",
        },
      ],
    });
    expect(answer.ok).toBe(false);
    expect(answer.problems[0]!.refs).toEqual([
      { kind: "appraisal", appraisal: "MANAGER" },
    ]);
  });
});

describe("the draft", () => {
  const structure = fromWire(wireStructure({ weightSubsections: true }));
  const managerCore = {
    kind: "section",
    appraisal: "MANAGER",
    id: SECTION_IDS.core,
  } as const;

  it("is clean until something is typed or chosen, and the box shows what is saved", () => {
    expect(isDirty(EMPTY_DRAFT)).toBe(false);
    expect(textFor(EMPTY_DRAFT, managerCore, 5000)).toBe("50");
    expect(isDirty(draftOf({ "section:MANAGER:sec-core": "55" }))).toBe(true);
    expect(isDirty(draftOf({}, { "appraisal:SELF": "OVERALL_RATING" }))).toBe(
      true,
    );
  });
  it("shows what was typed over what is saved, and sends it as basis points", () => {
    const draft = draftOf({ "section:MANAGER:sec-core": "55.5" });
    expect(textFor(draft, managerCore, 5000)).toBe("55.5");
    expect(bpFor(draft, managerCore, 5000)).toBe(5550);
  });
  it("lists every weight that has a box, and only those", () => {
    const keys = weightRows(structure).map((row) => rowKey(row.ref));
    expect(keys).toContain("appraisal:RESULTS");
    expect(keys).toContain("objectives");
    expect(keys).toContain("tasks");
    expect(keys).toContain("section:MANAGER:sec-core");
    expect(keys).toContain(`subsection:MANAGER:sec-core:${SUB_IDS.problem}`);
    /* An answer in words is never scored, so it has no weight. */
    expect(keys.some((key) => key.endsWith(SUB_IDS.comments))).toBe(false);
  });
  it("has no subsection weights while they are not weighted, or not in use", () => {
    const unweighted = fromWire(wireStructure({ weightSubsections: false }));
    expect(
      weightRows(unweighted).some((row) => row.ref.kind === "subsection"),
    ).toBe(false);
    const off = fromWire(
      wireStructure({ useSubsections: false, weightSubsections: true }),
    );
    expect(weightRows(off).some((row) => row.ref.kind === "subsection")).toBe(
      false,
    );
  });
  it("has no Tasks done box while Projects is off", () => {
    const off = fromWire(wireStructure({ tasksAvailable: false }));
    expect(weightRows(off).some((row) => row.ref.kind === "tasks")).toBe(false);
  });
  it("names the boxes that are not weights, and none otherwise", () => {
    expect(typedProblems(structure, EMPTY_DRAFT).size).toBe(0);
    const problems = typedProblems(
      structure,
      draftOf({ "appraisal:SELF": "", "appraisal:MANAGER": "200" }),
    );
    expect(problems.get("appraisal:SELF")).toBe("Enter a weight.");
    expect(problems.get("appraisal:MANAGER")).toBe(
      "A number between 0 and 100.",
    );
  });
  it("sums what is typed in some rows, said to be that", () => {
    const rows = weightRows(structure).filter(
      (row) => row.ref.kind === "appraisal",
    );
    expect(typedSumOf(EMPTY_DRAFT, rows)).toBe(10000);
    expect(typedSumOf(draftOf({ "appraisal:SELF": "30" }), rows)).toBe(11000);
    expect(typedSumOf(draftOf({ "appraisal:SELF": "" }), rows)).toBeNull();
  });
  it("shows a chosen worked-out-from, and one subsection's choice under both appraisals", () => {
    const under = (appraisal: "MANAGER" | "SELF") =>
      ({
        kind: "subsection",
        appraisal,
        id: SUB_IDS.problem,
        parent: SECTION_IDS.core,
      }) as const;
    const draft = draftOf({}, { [workedKey(under("MANAGER"))!]: "QUESTIONS" });
    expect(workedFor(draft, under("MANAGER"), "OVERALL_RATING")).toBe(
      "QUESTIONS",
    );
    expect(workedFor(draft, under("SELF"), "OVERALL_RATING")).toBe("QUESTIONS");
    expect(workedFor(EMPTY_DRAFT, under("SELF"), "OVERALL_RATING")).toBe(
      "OVERALL_RATING",
    );
  });
});

describe("the whole set that is sent", () => {
  const structure = fromWire(wireStructure({ weightSubsections: true }));

  it("sends exactly what was read when nothing was typed", () => {
    const body = toBody(structure, EMPTY_DRAFT);
    expect(body.weightSubsections).toBe(true);
    expect(body.appraisals).toEqual({
      RESULTS: { weightBp: 4000, objectivesBp: 7000, tasksBp: 3000 },
      MANAGER: { weightBp: 4000, workedOutFrom: "QUESTIONS" },
      SELF: { weightBp: 2000, workedOutFrom: "QUESTIONS" },
    });
  });
  it("lists every section of the company once, with a weight under each appraisal it is listed under", () => {
    const body = toBody(structure, EMPTY_DRAFT);
    expect(body.sections.map((one) => one.sectionId)).toEqual([
      SECTION_IDS.core,
      SECTION_IDS.behavioural,
      SECTION_IDS.leadership,
    ]);
    const core = body.sections[0]!;
    expect(core.weights).toEqual({
      MANAGER: { weightBp: 5000, otherQuestionsBp: 0 },
      SELF: { weightBp: 6000, otherQuestionsBp: 0 },
    });
    /* Leadership is asked of the manager only, so it has no weight under Self appraisal at all. */
    expect(body.sections[2]!.weights).toEqual({
      MANAGER: { weightBp: 2000, otherQuestionsBp: 0 },
    });
  });
  it("lists every live subsection of each, once, with a weight under each appraisal", () => {
    const core = toBody(structure, EMPTY_DRAFT).sections[0]!;
    expect(core.subsections.map((one) => one.competencyId)).toEqual([
      SUB_IDS.problem,
      SUB_IDS.craft,
    ]);
    expect(core.subsections[0]).toEqual({
      competencyId: SUB_IDS.problem,
      workedOutFrom: "OVERALL_RATING",
      weights: { MANAGER: 5000, SELF: 5000 },
    });
  });
  it("lays what was typed over what was read, and leaves the rest alone", () => {
    const body = toBody(
      structure,
      draftOf({
        "appraisal:SELF": "30",
        "section:SELF:sec-core": "50",
        [`subsection:MANAGER:sec-core:${SUB_IDS.problem}`]: "60",
      }),
    );
    expect(body.appraisals.SELF.weightBp).toBe(3000);
    expect(body.appraisals.MANAGER.weightBp).toBe(4000);
    const core = body.sections[0]!;
    expect(core.weights.SELF?.weightBp).toBe(5000);
    expect(core.weights.MANAGER?.weightBp).toBe(5000);
    expect(core.subsections[0]!.weights).toEqual({ MANAGER: 6000, SELF: 5000 });
  });
  it("sends one worked-out-from for a subsection, chosen under either appraisal", () => {
    const body = toBody(
      structure,
      draftOf(
        {},
        {
          [`subsection:${SUB_IDS.problem}`]: "QUESTIONS",
          "appraisal:MANAGER": "OVERALL_RATING",
        },
      ),
    );
    expect(body.sections[0]!.subsections[0]!.workedOutFrom).toBe("QUESTIONS");
    expect(body.appraisals.MANAGER.workedOutFrom).toBe("OVERALL_RATING");
    expect(body.appraisals.SELF.workedOutFrom).toBe("QUESTIONS");
  });
  it("sends only integers", () => {
    const body = JSON.stringify(
      toBody(structure, draftOf({ "appraisal:SELF": "33.34" })),
    );
    expect(body).toContain('"weightBp":3334');
    expect(body).not.toMatch(/\d\.\d/);
  });
  it("sends the saved Tasks done share back unchanged while Projects is off", () => {
    const off = fromWire(wireStructure({ tasksAvailable: false }));
    const body = toBody(off, draftOf({ tasks: "50" }));
    expect(body.appraisals.RESULTS).toEqual({
      weightBp: 4000,
      objectivesBp: 10000,
      tasksBp: 0,
    });
  });
  it("sends the saved weights of a switched-off subsection list unchanged", () => {
    const off = fromWire(
      wireStructure({ useSubsections: false, weightSubsections: false }),
    );
    const body = toBody(off, EMPTY_DRAFT);
    expect(body.weightSubsections).toBe(false);
    expect(body.sections[0]!.subsections.length).toBe(2);
  });
  it("leaves out no section, even one nothing was typed over", () => {
    const body = toBody(structure, draftOf({ "appraisal:RESULTS": "50" }));
    expect(body.sections.length).toBe(3);
  });
});

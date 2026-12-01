import { describe, expect, it } from "vitest";
import {
  EMPTY_ADVANCED_DRAFT,
  SECTION_OWN_RATING_OFFERED,
  changesFrom,
  effectiveStructure,
  isAdvancedDirty,
  isInsideSection,
  keyTouched,
  parseKey,
  structureOf,
  valueOf,
  weightRowsOf,
  withoutKey,
  type AdvancedDraft,
} from "@/lib/performance/advanced-settings";
import { rowKey } from "@/lib/performance/structure";
import { changeOf, ids, wireRead } from "./advanced-settings-fixtures";

/**
 * A period's Advanced settings, as a model: which setting each key is, and the whole value each changed
 * key is sent as. What is asserted is what goes on the wire: a set is sent whole, only a key the draft
 * touched is sent, a key this code does not know is never sent back a guess, and nothing here decides
 * whether a set is valid.
 */

const read = wireRead();
const structure = structureOf(read);

const typed = (...entries: [string, string][]): AdvancedDraft => ({
  ...EMPTY_ADVANCED_DRAFT,
  draft: { text: Object.fromEntries(entries), worked: {} },
});

describe("which setting a key names", () => {
  it("reads all eight kinds", () => {
    expect(parseKey("weightSubsections")).toEqual({
      kind: "weightSubsections",
    });
    expect(parseKey("appraisalWeights")).toEqual({ kind: "appraisalWeights" });
    expect(parseKey("resultsSplit")).toEqual({ kind: "resultsSplit" });
    expect(parseKey("appraisal.MANAGER.workedOutFrom")).toEqual({
      kind: "appraisalWorked",
      appraisal: "MANAGER",
    });
    expect(parseKey("sections.SELF")).toEqual({
      kind: "sections",
      appraisal: "SELF",
    });
    expect(parseKey("section.abc-1.workedOutFrom")).toEqual({
      kind: "sectionWorked",
      sectionId: "abc-1",
    });
    expect(parseKey("subsections.abc-1.MANAGER")).toEqual({
      kind: "subsections",
      sectionId: "abc-1",
      appraisal: "MANAGER",
    });
    expect(parseKey("subsection.cmp-9.workedOutFrom")).toEqual({
      kind: "subsectionWorked",
      competencyId: "cmp-9",
    });
  });

  it("answers null for a key it does not know, and for Results having a worked out from", () => {
    expect(parseKey("somethingNew")).toBeNull();
    expect(parseKey("appraisal.RESULTS.workedOutFrom")).toBeNull();
    expect(parseKey("sections.RESULTS")).toBeNull();
    expect(parseKey("subsections.abc.RESULTS")).toBeNull();
  });

  it("puts the keys inside a section in one group", () => {
    expect(isInsideSection(parseKey("section.a.workedOutFrom"))).toBe(true);
    expect(isInsideSection(parseKey("subsections.a.SELF"))).toBe(true);
    expect(isInsideSection(parseKey("subsection.a.workedOutFrom"))).toBe(true);
    expect(isInsideSection(parseKey("appraisalWeights"))).toBe(false);
    expect(isInsideSection(parseKey("sections.MANAGER"))).toBe(false);
    expect(isInsideSection(null)).toBe(false);
  });
});

describe("what is sent", () => {
  it("sends nothing while nothing is typed", () => {
    expect(changesFrom(read.keys, structure, EMPTY_ADVANCED_DRAFT)).toEqual([]);
    expect(isAdvancedDirty(EMPTY_ADVANCED_DRAFT)).toBe(false);
  });

  it("sends the whole set when one weight of it is typed, and no other key", () => {
    const adv = typed([
      rowKey({ kind: "appraisal", appraisal: "RESULTS" }),
      "50",
    ]);
    const changes = changesFrom(read.keys, structure, adv);
    expect(changes).toEqual([
      {
        key: "appraisalWeights",
        value: { RESULTS: 5000, MANAGER: 4000, SELF: 2000 },
      },
    ]);
  });

  it("sends the sections under one appraisal whole, with every section listed", () => {
    const adv = typed([
      rowKey({ kind: "section", appraisal: "MANAGER", id: ids.core }),
      "60",
    ]);
    expect(
      changeOf(changesFrom(read.keys, structure, adv), "sections.MANAGER"),
    ).toEqual({
      key: "sections.MANAGER",
      value: [
        { sectionId: ids.core, weightBp: 6000 },
        { sectionId: ids.behavioural, weightBp: 3000 },
        { sectionId: ids.leadership, weightBp: 2000 },
      ],
    });
    /* The other appraisal's sections are a different key and are not touched. */
    expect(
      changeOf(changesFrom(read.keys, structure, adv), "sections.SELF"),
    ).toBeUndefined();
  });

  it("sends the split inside Results whole", () => {
    const adv = typed([rowKey({ kind: "objectives" }), "60"]);
    expect(
      changeOf(changesFrom(read.keys, structure, adv), "resultsSplit")?.value,
    ).toEqual({
      objectivesBp: 6000,
      tasksBp: 3000,
    });
  });

  it("sends the tasks share as it was read while Projects is off", () => {
    const off = structureOf(wireRead({ tasksAvailable: false }));
    const adv = typed([rowKey({ kind: "objectives" }), "100"]);
    expect(
      changeOf(
        changesFrom(wireRead({ tasksAvailable: false }).keys, off, adv),
        "resultsSplit",
      )?.value,
    ).toEqual({ objectivesBp: 10000, tasksBp: 0 });
  });

  it("sends the subsections inside a section whole, with the other questions beside them", () => {
    const adv = typed([
      rowKey({
        kind: "subsection",
        appraisal: "MANAGER",
        id: ids.problem,
        parent: ids.core,
      }),
      "60",
    ]);
    expect(
      changeOf(
        changesFrom(read.keys, structure, adv),
        `subsections.${ids.core}.MANAGER`,
      )?.value,
    ).toEqual({
      otherQuestionsBp: 0,
      subsections: [
        { competencyId: ids.problem, weightBp: 6000 },
        { competencyId: ids.craft, weightBp: 5000 },
      ],
    });
  });

  it("sends an answer in words with the weight it was read with, never dropped", () => {
    const adv = typed([
      rowKey({
        kind: "subsection",
        appraisal: "MANAGER",
        id: ids.collab,
        parent: ids.behavioural,
      }),
      "90",
    ]);
    expect(
      changeOf(
        changesFrom(read.keys, structure, adv),
        `subsections.${ids.behavioural}.MANAGER`,
      )?.value,
    ).toEqual({
      otherQuestionsBp: 0,
      subsections: [
        { competencyId: ids.collab, weightBp: 9000 },
        { competencyId: ids.comments, weightBp: 0 },
      ],
    });
  });

  it("sends a worked out from choice as its own key", () => {
    const adv: AdvancedDraft = {
      ...EMPTY_ADVANCED_DRAFT,
      draft: { text: {}, worked: { "appraisal:MANAGER": "OVERALL_RATING" } },
    };
    expect(changesFrom(read.keys, structure, adv)).toEqual([
      { key: "appraisal.MANAGER.workedOutFrom", value: "OVERALL_RATING" },
    ]);
  });

  it("sends a subsection's worked out from once, under its own key", () => {
    const adv: AdvancedDraft = {
      ...EMPTY_ADVANCED_DRAFT,
      draft: { text: {}, worked: { [`subsection:${ids.craft}`]: "QUESTIONS" } },
    };
    expect(changesFrom(read.keys, structure, adv)).toEqual([
      { key: `subsection.${ids.craft}.workedOutFrom`, value: "QUESTIONS" },
    ]);
  });

  it("sends a section's own worked out from", () => {
    const adv: AdvancedDraft = {
      ...EMPTY_ADVANCED_DRAFT,
      sectionWorked: { [ids.core]: "OVERALL_RATING" },
    };
    expect(changesFrom(read.keys, structure, adv)).toEqual([
      { key: `section.${ids.core}.workedOutFrom`, value: "OVERALL_RATING" },
    ]);
  });

  it("sends the Weight subsections switch only when it differs from what the period holds", () => {
    expect(
      changesFrom(read.keys, structure, {
        ...EMPTY_ADVANCED_DRAFT,
        weightSubsections: true,
      }),
    ).toEqual([]);
    expect(
      changesFrom(read.keys, structure, {
        ...EMPTY_ADVANCED_DRAFT,
        weightSubsections: false,
      }),
    ).toEqual([{ key: "weightSubsections", value: false }]);
  });

  it("never sends a key the server did not list", () => {
    const adv = typed([
      rowKey({ kind: "appraisal", appraisal: "RESULTS" }),
      "50",
    ]);
    const keys = read.keys.filter((one) => one.key !== "appraisalWeights");
    expect(changesFrom(keys, structure, adv)).toEqual([]);
  });

  it("sends integers in basis points, never a float", () => {
    const adv = typed([
      rowKey({ kind: "appraisal", appraisal: "RESULTS" }),
      "33.33",
    ]);
    const value = changeOf(
      changesFrom(read.keys, structure, adv),
      "appraisalWeights",
    )?.value as Record<string, number>;
    expect(value["RESULTS"]).toBe(3333);
    expect(Number.isInteger(value["RESULTS"])).toBe(true);
  });
});

describe("what a key holds", () => {
  it("lists the three appraisal weights in the order the structure has them", () => {
    const rows = weightRowsOf({ kind: "appraisalWeights" }, structure);
    expect(rows.map((row) => row.name)).toEqual([
      "Results",
      "Manager appraisal",
      "Self appraisal",
    ]);
    expect(rows.map((row) => row.bp)).toEqual([4000, 4000, 2000]);
  });

  it("leaves Tasks done out of the split while Projects is off", () => {
    const off = structureOf(wireRead({ tasksAvailable: false }));
    expect(
      weightRowsOf({ kind: "resultsSplit" }, off).map((row) => row.name),
    ).toEqual(["Objectives"]);
  });

  it("draws the weights of subsections only while subsections are weighted", () => {
    const kind = {
      kind: "subsections",
      sectionId: ids.core,
      appraisal: "MANAGER",
    } as const;
    expect(weightRowsOf(kind, structure).length).toBe(3);
    const unweighted = structureOf(wireRead({ weightSubsections: false }));
    expect(weightRowsOf(kind, unweighted)).toEqual([]);
    /* Turning it on in the draft makes the boxes meaningful. */
    const turnedOn = effectiveStructure(unweighted, {
      ...EMPTY_ADVANCED_DRAFT,
      weightSubsections: true,
    });
    expect(weightRowsOf(kind, turnedOn).length).toBe(3);
  });

  it("holds nothing inside a section that has no subsections", () => {
    const kind = {
      kind: "subsections",
      sectionId: ids.leadership,
      appraisal: "MANAGER",
    } as const;
    expect(weightRowsOf(kind, structure)).toEqual([]);
  });

  it("offers a section's own worked out from nowhere until the server allows it", () => {
    expect(SECTION_OWN_RATING_OFFERED).toBe(false);
  });

  it("builds a key's value without a draft as it was read", () => {
    expect(
      valueOf({ kind: "appraisalWeights" }, structure, EMPTY_ADVANCED_DRAFT),
    ).toEqual({
      RESULTS: 4000,
      MANAGER: 4000,
      SELF: 2000,
    });
    expect(
      valueOf(
        { kind: "sectionWorked", sectionId: "nope" },
        structure,
        EMPTY_ADVANCED_DRAFT,
      ),
    ).toBeNull();
  });
});

describe("what the draft has touched", () => {
  it("knows a key by the boxes in it", () => {
    const adv = typed([
      rowKey({ kind: "section", appraisal: "SELF", id: ids.core }),
      "10",
    ]);
    expect(
      keyTouched({ kind: "sections", appraisal: "SELF" }, adv, structure),
    ).toBe(true);
    expect(
      keyTouched({ kind: "sections", appraisal: "MANAGER" }, adv, structure),
    ).toBe(false);
    expect(keyTouched({ kind: "appraisalWeights" }, adv, structure)).toBe(
      false,
    );
  });

  it("drops what was typed for one key and nothing else, as a reset does", () => {
    const adv: AdvancedDraft = {
      draft: {
        text: {
          [rowKey({ kind: "appraisal", appraisal: "RESULTS" })]: "50",
          [rowKey({ kind: "section", appraisal: "SELF", id: ids.core })]: "10",
        },
        worked: { "appraisal:MANAGER": "OVERALL_RATING" },
      },
      weightSubsections: false,
      sectionWorked: {},
    };
    const cleared = withoutKey(adv, { kind: "appraisalWeights" });
    expect(Object.keys(cleared.draft.text)).toEqual([
      rowKey({ kind: "section", appraisal: "SELF", id: ids.core }),
    ]);
    expect(cleared.draft.worked).toEqual({
      "appraisal:MANAGER": "OVERALL_RATING",
    });
    expect(cleared.weightSubsections).toBe(false);
    expect(
      withoutKey(adv, { kind: "weightSubsections" }).weightSubsections,
    ).toBeNull();
  });
});

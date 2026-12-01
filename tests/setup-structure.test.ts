import { describe, expect, it } from "vitest";
import {
  APPRAISAL_ORDER,
  DEFAULT_PERCENTS,
  appraisalChoices,
  evenly,
  firstWithoutShare,
  sectionsToAsk,
  startingPoint,
  structureBody,
} from "@/lib/performance/setup-structure";
import { EMPTY_DRAFT, fromWire, toBody } from "@/lib/performance/structure";
import { SECTION_IDS, wireStructure } from "./structure-fixtures";

/**
 * What the set-up wizard offers when the server has a scoring structure: the three appraisals, where
 * it starts, and the whole set it saves. Pure, so each rule is asserted rather than believed.
 */

const structure = fromWire(wireStructure());

describe("the three appraisals", () => {
  it("are offered in the same order whatever order the server sends", () => {
    expect(APPRAISAL_ORDER).toEqual(["RESULTS", "MANAGER", "SELF"]);
    const shuffled = fromWire(wireStructure());
    shuffled.appraisals.reverse();
    expect(appraisalChoices(shuffled).map((one) => one.appraisal)).toEqual(
      APPRAISAL_ORDER,
    );
  });
  it("are named as the server names them, each with a line about what it is", () => {
    expect(appraisalChoices(structure).map((one) => one.name)).toEqual([
      "Results",
      "Manager appraisal",
      "Self appraisal",
    ]);
    for (const choice of appraisalChoices(structure))
      expect(choice.description.length).toBeGreaterThan(10);
  });
  it("say what an appraisal is about and never how a score comes out of it", () => {
    for (const choice of appraisalChoices(structure)) {
      expect(choice.description).not.toMatch(/\d+%|weighted|average|divided/i);
    }
  });
});

describe("where the wizard starts", () => {
  it("is on what the company is scored on today", () => {
    expect(startingPoint(structure)).toEqual({
      ticked: ["RESULTS", "MANAGER", "SELF"],
      percents: { RESULTS: "40", MANAGER: "40", SELF: "20" },
    });
  });
  it("leaves out an appraisal that counts for nothing", () => {
    const start = startingPoint(
      fromWire(
        wireStructure({ weights: { RESULTS: 6000, MANAGER: 4000, SELF: 0 } }),
      ),
    );
    expect(start.ticked).toEqual(["RESULTS", "MANAGER"]);
    expect(start.percents).toEqual({ RESULTS: "60", MANAGER: "40" });
  });
  it("is the new-company default only when nothing counts, never over a company's own weights", () => {
    expect(DEFAULT_PERCENTS).toEqual({ RESULTS: 40, MANAGER: 40, SELF: 20 });
    const empty = startingPoint(
      fromWire(wireStructure({ weights: { RESULTS: 0, MANAGER: 0, SELF: 0 } })),
    );
    expect(empty.ticked).toEqual(["RESULTS", "MANAGER", "SELF"]);
    expect(empty.percents).toEqual({
      RESULTS: "40",
      MANAGER: "40",
      SELF: "20",
    });
  });
  it("rounds a saved weight to whole percents for the box", () => {
    const start = startingPoint(
      fromWire(
        wireStructure({
          weights: { RESULTS: 3334, MANAGER: 3333, SELF: 3333 },
        }),
      ),
    );
    expect(start.percents.RESULTS).toBe("33");
  });
});

describe("sharing 100", () => {
  it("adds up to exactly 100 over any number of appraisals, the remainder to the first", () => {
    expect(evenly(["RESULTS", "MANAGER", "SELF"])).toEqual({
      RESULTS: "34",
      MANAGER: "33",
      SELF: "33",
    });
    expect(evenly(["RESULTS", "MANAGER"])).toEqual({
      RESULTS: "50",
      MANAGER: "50",
    });
    expect(evenly(["SELF"])).toEqual({ SELF: "100" });
  });
});

describe("what is saved", () => {
  it("is the whole set with the three weights replaced, and everything else exactly as it was read", () => {
    const body = structureBody(
      structure,
      ["RESULTS", "MANAGER", "SELF"],
      (one) => ({ RESULTS: 50, MANAGER: 30, SELF: 20 })[one],
    );
    const untouched = toBody(structure, EMPTY_DRAFT);
    expect(body.appraisals.RESULTS.weightBp).toBe(5000);
    expect(body.appraisals.MANAGER.weightBp).toBe(3000);
    expect(body.appraisals.SELF.weightBp).toBe(2000);
    expect(body.sections).toEqual(untouched.sections);
    expect(body.appraisals.MANAGER.workedOutFrom).toBe(
      untouched.appraisals.MANAGER.workedOutFrom,
    );
    expect(body.appraisals.RESULTS.objectivesBp).toBe(
      untouched.appraisals.RESULTS.objectivesBp,
    );
    expect(body.weightSubsections).toBe(untouched.weightSubsections);
  });
  it("sends 0 for an appraisal that is not ticked, whatever its percent was", () => {
    const body = structureBody(structure, ["RESULTS", "MANAGER"], () => 50);
    expect(body.appraisals.SELF.weightBp).toBe(0);
    expect(body.appraisals.RESULTS.weightBp).toBe(5000);
  });
  it("lists every section of the company, so the server leaves none out", () => {
    const body = structureBody(structure, ["RESULTS"], () => 100);
    expect(body.sections.map((one) => one.sectionId)).toEqual([
      SECTION_IDS.core,
      SECTION_IDS.behavioural,
      SECTION_IDS.leadership,
    ]);
  });
});

describe("an appraisal left with nothing to count for", () => {
  it("is the first ticked one whose share is under 1, in the order listed", () => {
    expect(
      firstWithoutShare(["RESULTS", "MANAGER", "SELF"], (one) =>
        one === "MANAGER" ? 0 : 50,
      ),
    ).toBe("MANAGER");
    expect(firstWithoutShare(["RESULTS", "SELF"], () => 50)).toBeUndefined();
  });
  it("ignores one that is not ticked", () => {
    expect(
      firstWithoutShare(["RESULTS"], (one) => (one === "SELF" ? 0 : 100)),
    ).toBeUndefined();
  });
});

describe("what is rated under a section", () => {
  it("is asked about no section while subsections are not in use", () => {
    expect(
      sectionsToAsk(fromWire(wireStructure({ useSubsections: false })), [
        "RESULTS",
        "MANAGER",
        "SELF",
      ]),
    ).toEqual([]);
  });
  it("is asked about each section once, in the company's order, under the appraisals that count", () => {
    expect(
      sectionsToAsk(structure, ["RESULTS", "MANAGER", "SELF"]).map(
        (one) => one.name,
      ),
    ).toEqual(["Core competencies", "Behavioural competencies", "Leadership"]);
  });
  it("leaves out a section only a left-out appraisal asks", () => {
    expect(
      sectionsToAsk(structure, ["RESULTS", "SELF"]).map((one) => one.name),
    ).toEqual(["Core competencies", "Behavioural competencies"]);
  });
  it("is asked about nothing when only Results counts, because Results has no sections", () => {
    expect(sectionsToAsk(structure, ["RESULTS"])).toEqual([]);
  });
});

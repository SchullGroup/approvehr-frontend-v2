import { describe, expect, it } from "vitest";
import type { ApiScoringPreview } from "@/lib/api/performance";
import {
  countingStamp,
  nothingCountsBySection,
  sameNothingCounts,
} from "@/lib/performance/nothing-counts";

/**
 * Gathering the server's "nothing counts towards this section" sentences by section, and the stamp
 * that says when to ask again. Nothing here works a score out: the server leaves `mark` on a section
 * only when it has a weight and nothing is scored under it.
 */

const section = (sectionId: string, mark: string | null) => ({
  sectionId,
  name: sectionId,
  weightBp: 4000,
  mark,
  items: [],
});

const preview = (
  manager: ReturnType<typeof section>[],
  self: ReturnType<typeof section>[] = [],
): ApiScoringPreview =>
  ({
    basis: null,
    from: "period",
    problems: [],
    appraisals: [
      { appraisal: "MANAGER", label: "Manager appraisal", sections: manager },
      { appraisal: "SELF", label: "Self appraisal", sections: self },
    ],
  }) as unknown as ApiScoringPreview;

describe("nothingCountsBySection", () => {
  it("keeps only the sections the server marked, under their own id", () => {
    const map = nothingCountsBySection(
      preview([section("core", "Core has nothing."), section("lead", null)]),
    );
    expect([...map.keys()]).toEqual(["core"]);
    expect(map.get("core")).toEqual(["Core has nothing."]);
  });

  it("lists a section once for each appraisal that marked it, in the server's order", () => {
    const map = nothingCountsBySection(
      preview(
        [section("core", "Manager side.")],
        [section("core", "Self side.")],
      ),
    );
    expect(map.get("core")).toEqual(["Manager side.", "Self side."]);
  });

  it("is empty without a preview, which is not a warning", () => {
    expect(nothingCountsBySection(null).size).toBe(0);
  });

  it("ignores a blank sentence", () => {
    expect(nothingCountsBySection(preview([section("core", "   ")])).size).toBe(
      0,
    );
  });
});

describe("sameNothingCounts", () => {
  const a = new Map([["core", ["x"]]]);
  it("says yes to the same sentences and no to any difference", () => {
    expect(sameNothingCounts(a, new Map([["core", ["x"]]]))).toBe(true);
    expect(sameNothingCounts(a, new Map([["core", ["y"]]]))).toBe(false);
    expect(sameNothingCounts(a, new Map([["lead", ["x"]]]))).toBe(false);
    expect(sameNothingCounts(a, new Map())).toBe(false);
    expect(sameNothingCounts(a, new Map([["core", ["x", "x"]]]))).toBe(false);
  });
});

describe("countingStamp", () => {
  const base = [
    { id: "q1", sectionId: "core", countsTowardsScore: true },
    { id: "q2", sectionId: "core", countsTowardsScore: false },
  ];
  it("is the same for the same questions", () => {
    expect(countingStamp(base)).toBe(countingStamp([...base]));
  });
  it("changes when a switch moves, a question is filed elsewhere, added or removed", () => {
    const stamp = countingStamp(base);
    expect(
      countingStamp([{ ...base[0]!, countsTowardsScore: false }, base[1]!]),
    ).not.toBe(stamp);
    expect(
      countingStamp([{ ...base[0]!, sectionId: "lead" }, base[1]!]),
    ).not.toBe(stamp);
    expect(countingStamp([base[0]!])).not.toBe(stamp);
    expect(
      countingStamp([
        ...base,
        { id: "q3", sectionId: null, countsTowardsScore: false },
      ]),
    ).not.toBe(stamp);
  });
  it("is the same for the same questions in another order: nothing that counts moved", () => {
    expect(countingStamp([...base].reverse())).toBe(countingStamp(base));
  });
  it("reads an absent flag as not counting", () => {
    expect(countingStamp([{ id: "q1", sectionId: "core" }])).toBe(
      countingStamp([
        { id: "q1", sectionId: "core", countsTowardsScore: false },
      ]),
    );
  });
});

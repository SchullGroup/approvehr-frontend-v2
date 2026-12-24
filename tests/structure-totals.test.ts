import { describe, expect, it } from "vitest";
import {
  EMPTY_DRAFT,
  fromWire,
  totalsOff,
  type Draft,
} from "@/lib/performance/structure";
import { totalOffWords } from "@/lib/performance/structure-wording";
import { SECTION_IDS, SUB_IDS, wireStructure } from "./structure-fixtures";

/**
 * Which weights have to make 100%, and which do not have to.
 *
 * The same totals the server refuses a save for, and only where it does. Holding somebody to one it does
 * not would stop a set it would take; missing one would send a set it is bound to refuse.
 */

const words = (
  opts: Parameters<typeof wireStructure>[0],
  draft: Partial<Draft> = {},
  asked?: (id: string) => boolean,
) =>
  totalsOff(
    fromWire(wireStructure(opts)),
    { ...EMPTY_DRAFT, ...draft },
    asked,
  ).map(totalOffWords);

const section = (part: string, id: string) => `section:${part}:${id}`;

describe("totalsOff", () => {
  it("is quiet for a set that adds up everywhere", () => {
    expect(words({})).toEqual([]);
    expect(words({ weightSubsections: true })).toEqual([]);
  });

  it("holds the three parts to 100%, an empty box counting as nothing", () => {
    expect(words({}, { text: { "appraisal:SELF": "" } })).toEqual([
      "20% left to give out",
    ]);
    expect(words({}, { text: { "appraisal:SELF": "20.25" } })).toEqual([
      "0.25% too much",
    ]);
  });

  it("holds the split inside Results whatever Results is worth, as the server does", () => {
    expect(
      words(
        { weights: { RESULTS: 0, MANAGER: 8000, SELF: 2000 } },
        { text: { objectives: "60" } },
      ),
    ).toEqual(["Results: 10% left to give out"]);
  });

  it("holds the sections of a part only while it counts and is worked out from its questions", () => {
    const text = { [section("SELF", SECTION_IDS.core)]: "70" };
    expect(words({}, { text })).toEqual(["Self-appraisal: 10% too much"]);
    expect(
      words({ weights: { RESULTS: 6000, MANAGER: 4000, SELF: 0 } }, { text }),
    ).toEqual([]);
    expect(
      words({}, { text, worked: { "appraisal:SELF": "OVERALL_RATING" } }),
    ).toEqual([]);
  });

  it("lets a part have no weighted section at all: that is a warning, not a refusal", () => {
    expect(
      words(
        {},
        {
          text: {
            [section("SELF", SECTION_IDS.core)]: "0",
            [section("SELF", SECTION_IDS.behavioural)]: "0",
          },
        },
      ),
    ).toEqual([]);
  });

  it("holds what is inside a section only while subsections are weighted, and leaves out what is not asked", () => {
    const craft = `subsection:MANAGER:${SECTION_IDS.core}:${SUB_IDS.craft}`;
    expect(words({}, { text: { [craft]: "10" } })).toEqual([]);
    const weighted = { weightSubsections: true };
    const off = words(weighted, {}, (id) => id !== SUB_IDS.craft);
    expect(off).toEqual([
      "Core competencies under Manager appraisal: 50% left to give out",
      "Core competencies under Self-appraisal: 50% left to give out",
    ]);
  });
});

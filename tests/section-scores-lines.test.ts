import { describe, expect, it } from "vitest";
import type { ApiSectionScore } from "@/lib/api/performance";
import { sectionLinesOf } from "@/lib/performance/section-scores";

/**
 * A person's score by section, as the lines a screen draws.
 *
 * A figure of null is never a nought, a section with no figure says why in the
 * server's own sentence and nothing else, and a count is only said beside a
 * figure it belongs to.
 */

const section = (over: Partial<ApiSectionScore>): ApiSectionScore => ({
  sectionId: "s1",
  name: "Core competency",
  order: 0,
  component: "CORE_COMPETENCY",
  asked: true,
  scoreBp: 6250,
  evidenceCount: 3,
  reason: null,
  note: null,
  subsections: null,
  ...over,
});

describe("sectionLinesOf", () => {
  it("keeps the server's order and names", () => {
    const lines = sectionLinesOf([
      section({ sectionId: "b", name: "Second", order: 1 }),
      section({ sectionId: "a", name: "First", order: 0 }),
    ]);
    expect(lines.map((line) => line.name)).toEqual(["Second", "First"]);
  });

  it("gives a figure and the count it is over", () => {
    const [line] = sectionLinesOf([section({})]);
    expect(line).toMatchObject({
      scoreBp: 6250,
      counted: "3 answers",
      note: null,
    });
  });

  it("says one answer in the singular", () => {
    expect(sectionLinesOf([section({ evidenceCount: 1 })])[0]?.counted).toBe(
      "1 answer",
    );
  });

  it("gives no figure, never 0, and the server's sentence for a section nothing was recorded in", () => {
    const [line] = sectionLinesOf([
      section({
        scoreBp: null,
        evidenceCount: 0,
        reason: "NO_DATA",
        note: "Nothing recorded.",
      }),
    ]);
    expect(line?.scoreBp).toBeNull();
    expect(line?.counted).toBeNull();
    expect(line?.note).toBe("Nothing recorded.");
  });

  it("carries the server's sentence for a section that is not asked, recorded answers and all", () => {
    const note =
      '"Leadership" is only for people who lead others, and Ada Tester leads nobody. 1 recorded answer is not counted.';
    const [line] = sectionLinesOf([
      section({
        asked: false,
        scoreBp: null,
        evidenceCount: 1,
        reason: "MANAGERS_ONLY",
        note,
      }),
    ]);
    expect(line?.note).toBe(note);
    expect(line?.scoreBp).toBeNull();
    expect(line?.counted).toBeNull();
  });

  it("does not draw a note beside a figure", () => {
    const [line] = sectionLinesOf([section({ note: "left over" })]);
    expect(line?.note).toBeNull();
  });

  it("has subsection lines only where the company uses subsections", () => {
    const lines = sectionLinesOf([
      section({ sectionId: "a", subsections: null }),
      section({
        sectionId: "b",
        subsections: [
          {
            competencyId: "c1",
            name: "Teamwork",
            answerKind: "RATING",
            scoreBp: 7500,
            evidenceCount: 2,
            asked: true,
            reason: null,
            note: null,
          },
          {
            competencyId: "c2",
            name: "Reflection",
            answerKind: "TEXT",
            scoreBp: null,
            evidenceCount: 1,
            asked: true,
            reason: "WRITTEN",
            note: "A written answer is read by people and never counts towards the score.",
          },
        ],
      }),
    ]);
    expect(lines[0]?.subsections).toBeNull();
    expect(lines[1]?.subsections?.map((one) => one.name)).toEqual([
      "Teamwork",
      "Reflection",
    ]);
    expect(lines[1]?.subsections?.[1]).toMatchObject({
      scoreBp: null,
      counted: null,
      note: "A written answer is read by people and never counts towards the score.",
    });
    expect(lines[1]?.subsections?.[0]).toMatchObject({
      scoreBp: 7500,
      counted: "2 answers",
    });
  });
});

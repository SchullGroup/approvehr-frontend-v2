import { describe, expect, it } from "vitest";
import {
  COUNTING_PICK_NEEDS_TWO,
  COUNTS_AUDIENCE,
  COUNTS_NO_SECTION,
  COUNTS_STARTED,
  COUNTS_TYPED_ANSWER,
  COUNTS_WRITTEN_OR_FILE,
  PLAIN_PICK_NEEDS_TWO,
  SAME_CHOICE_NAME,
  blankChoiceRows,
  canCount,
  choiceLabels,
  choiceRowProblems,
  choiceRowsOf,
  countsAudienceRefusal,
  countsOffer,
  sameRows,
  scoredBody,
  scoringOfNew,
  scoringPatch,
} from "@/lib/performance/question-scoring";
import type { ChoiceDraft } from "@/lib/performance/answer-kind";

/**
 * Which questions count towards the score, what the form offers, and what is sent. Pure: the sentences
 * are the API's refusals word for word, and nothing here works out a score.
 */

const row = (label: string, score: string, id?: string): ChoiceDraft => ({
  key: id ?? `k-${label}`,
  ...(id ? { id } : {}),
  label,
  score,
});

describe("the API's sentences, word for word", () => {
  it("are the ones the backend refuses with", () => {
    expect(COUNTS_WRITTEN_OR_FILE).toBe(
      "A question answered in words or with a file cannot count towards the score, because those answers have no score.",
    );
    expect(COUNTS_NO_SECTION).toBe(
      "A question filed under no section cannot count towards the score. File it under a section first.",
    );
    expect(COUNTS_STARTED).toBe(
      "This period has started, so which questions count towards the score, and what each choice is worth, can no longer change.",
    );
    expect(COUNTS_TYPED_ANSWER).toBe(
      "A question that counts cannot also take a typed answer, because a typed answer has no score.",
    );
    expect(COUNTS_AUDIENCE).toBe(
      "A question that counts has to be asked of the person or of their manager.",
    );
    expect(COUNTING_PICK_NEEDS_TWO).toBe(
      "A pick-one question that counts needs at least two choices, each with a score.",
    );
    expect(SAME_CHOICE_NAME).toBe(
      "Two choices have the same name. Give each choice its own name.",
    );
  });
});

describe("which kinds may count", () => {
  it("a rating, a yes or no, and a pick; never words or a file", () => {
    expect(canCount("RATING")).toBe(true);
    expect(canCount("BOOLEAN")).toBe(true);
    expect(canCount("CHOICE")).toBe(true);
    expect(canCount("TEXT")).toBe(false);
    expect(canCount("FILE")).toBe(false);
  });
});

describe("what the form offers", () => {
  it("offers a box for a rating filed under a section in a draft", () => {
    expect(
      countsOffer({ kind: "RATING", filedUnderSection: true, started: false }),
    ).toEqual({ state: "offered" });
  });
  it("draws nothing for a general question: its section already says so", () => {
    expect(
      countsOffer({ kind: "RATING", filedUnderSection: false, started: false }),
    ).toEqual({ state: "hidden" });
    expect(
      countsOffer({ kind: "TEXT", filedUnderSection: false, started: true }),
    ).toEqual({ state: "hidden" });
  });
  it("shuts the box for words and for a file, with the API's reason", () => {
    for (const kind of ["TEXT", "FILE"] as const)
      expect(
        countsOffer({ kind, filedUnderSection: true, started: false }),
      ).toEqual({ state: "locked", reason: COUNTS_WRITTEN_OR_FILE });
  });
  it("shuts the box once the period has started, and says so before the kind", () => {
    expect(
      countsOffer({ kind: "RATING", filedUnderSection: true, started: true }),
    ).toEqual({ state: "locked", reason: COUNTS_STARTED });
    expect(
      countsOffer({ kind: "TEXT", filedUnderSection: true, started: true }),
    ).toEqual({ state: "locked", reason: COUNTS_STARTED });
  });
});

describe("who a counting question may be asked of", () => {
  it("everybody, the person, their manager, or both is fine", () => {
    expect(countsAudienceRefusal([])).toBeNull();
    expect(countsAudienceRefusal(["SELF"])).toBeNull();
    expect(countsAudienceRefusal(["MANAGER"])).toBeNull();
    expect(countsAudienceRefusal(["SELF", "PEER"])).toBeNull();
  });
  it("only colleagues is refused with the API's sentence", () => {
    expect(countsAudienceRefusal(["PEER"])).toBe(COUNTS_AUDIENCE);
  });
});

describe("the rows a question opens on", () => {
  it("are its scored choices in order, with their ids and scores as text", () => {
    const rows = choiceRowsOf({
      options: ["Often", "Always"],
      scoredOptions: [
        { id: "b", label: "Always", scoreBp: 10000, order: 1 },
        { id: "a", label: "Often", scoreBp: 6000, order: 0 },
      ],
    });
    expect(rows.map((r) => [r.id, r.label, r.score])).toEqual([
      ["a", "Often", "60"],
      ["b", "Always", "100"],
    ]);
  });
  it("are the labels of a pick that does not count, with a blank score: nobody set one, so it is not 0%", () => {
    const rows = choiceRowsOf({
      options: ["Yes", "No"],
      scoredOptions: null,
    });
    expect(rows.map((r) => [r.id, r.label, r.score])).toEqual([
      [undefined, "Yes", ""],
      [undefined, "No", ""],
    ]);
  });
  it("are two blank rows for a question with none", () => {
    expect(choiceRowsOf({ options: [] }).map((r) => r.label)).toEqual(["", ""]);
    expect(blankChoiceRows()).toHaveLength(2);
  });
  it("keeps the two-decimal score a basis point can hold", () => {
    const rows = choiceRowsOf({
      options: [],
      scoredOptions: [{ id: "a", label: "A", scoreBp: 3333, order: 0 }],
    });
    expect(rows[0]?.score).toBe("33.33");
  });
});

describe("the body of a counting pick question", () => {
  it("is each label trimmed with its score in whole basis points, ids kept", () => {
    expect(
      scoredBody([row(" Often ", "60", "a"), row("Always", "100")]),
    ).toEqual([
      { id: "a", label: "Often", scoreBp: 6000 },
      { label: "Always", scoreBp: 10000 },
    ]);
  });
  it("is null while any score is not one: never a clamp, never 0", () => {
    expect(scoredBody([row("A", "150"), row("B", "50")])).toBeNull();
    expect(scoredBody([row("A", ""), row("B", "50")])).toBeNull();
    expect(scoredBody([row("A", "abc"), row("B", "50")])).toBeNull();
    expect(scoredBody([row("A", "0"), row("B", "50")])).toEqual([
      { label: "A", scoreBp: 0 },
      { label: "B", scoreBp: 5000 },
    ]);
  });
  it("lists the labels of a plain pick without a blank", () => {
    expect(choiceLabels([row(" A ", ""), row("", ""), row("B", "")])).toEqual([
      "A",
      "B",
    ]);
  });
});

describe("what is wrong with the choices", () => {
  it("a counting pick needs two named choices, with the API's sentence", () => {
    expect(
      choiceRowProblems([row("A", "50"), row("", "")], true).some(
        (p) => p.field === "count" && p.message === COUNTING_PICK_NEEDS_TWO,
      ),
    ).toBe(true);
  });
  it("a plain pick needs two, with its own sentence", () => {
    expect(
      choiceRowProblems([row("A", ""), row("", "")], false).find(
        (p) => p.field === "count",
      )?.message,
    ).toBe(PLAIN_PICK_NEEDS_TWO);
  });
  it("a counting pick refuses a blank name and a score that is not one, on its row", () => {
    const problems = choiceRowProblems(
      [row("A", "50", "a"), row("", "50", "b"), row("C", "", "c")],
      true,
    );
    expect(
      problems.some((p) => p.field === "label" && "key" in p && p.key === "b"),
    ).toBe(true);
    expect(
      problems.some((p) => p.field === "score" && "key" in p && p.key === "c"),
    ).toBe(true);
  });
  it("a plain pick drops a blank row quietly, as it always did", () => {
    expect(
      choiceRowProblems([row("A", ""), row("B", ""), row("", "")], false),
    ).toEqual([]);
  });
  it("a repeated name is refused only where choices have scores, case aside", () => {
    expect(
      choiceRowProblems(
        [row("Often", "50", "a"), row("often", "60", "b")],
        true,
      ).some(
        (p) => p.message === SAME_CHOICE_NAME && "key" in p && p.key === "b",
      ),
    ).toBe(true);
    expect(
      choiceRowProblems([row("Often", ""), row("often", "")], false),
    ).toEqual([]);
  });
  it("ten is the most", () => {
    const eleven = Array.from({ length: 11 }, (_, i) =>
      row(`C${String(i)}`, "50"),
    );
    expect(
      choiceRowProblems(eleven, true).some(
        (p) => p.field === "count" && p.message.includes("Ten"),
      ),
    ).toBe(true);
  });
  it("is empty for a good set", () => {
    expect(choiceRowProblems([row("A", "0"), row("B", "100")], true)).toEqual(
      [],
    );
  });
});

describe("whether two sets say the same", () => {
  it("compares ids, labels and, where scored, scores, in order", () => {
    const a = [row("A", "50", "a"), row("B", "60", "b")];
    expect(sameRows(a, [row("A", "50", "a"), row("B", "60", "b")], true)).toBe(
      true,
    );
    expect(sameRows(a, [row("A", "50", "a"), row("B", "70", "b")], true)).toBe(
      false,
    );
    expect(sameRows(a, [row("A", "50", "a"), row("B", "70", "b")], false)).toBe(
      true,
    );
    expect(sameRows(a, [row("B", "60", "b"), row("A", "50", "a")], true)).toBe(
      false,
    );
    expect(sameRows(a, [row("A", "50", "a")], true)).toBe(false);
  });
});

describe("what a new question sends about scoring", () => {
  const rows = [row("A", "40"), row("B", "100")];
  it("a counting pick sends scoredOptions and no options", () => {
    expect(scoringOfNew("CHOICE", true, rows)).toEqual({
      countsTowardsScore: true,
      scoredOptions: [
        { label: "A", scoreBp: 4000 },
        { label: "B", scoreBp: 10000 },
      ],
    });
  });
  it("a plain pick sends options and no flag", () => {
    expect(scoringOfNew("CHOICE", false, rows)).toEqual({
      options: ["A", "B"],
    });
  });
  it("a counting rating sends the flag alone", () => {
    expect(scoringOfNew("RATING", true, [])).toEqual({
      countsTowardsScore: true,
    });
    expect(scoringOfNew("BOOLEAN", true, [])).toEqual({
      countsTowardsScore: true,
    });
  });
  it("a question that does not count sends nothing, never false", () => {
    expect(scoringOfNew("RATING", false, [])).toEqual({});
    expect(scoringOfNew("TEXT", false, [])).toEqual({});
  });
  it("a counting pick with a score that is not one sends nothing for it", () => {
    expect(
      scoringOfNew("CHOICE", true, [row("A", ""), row("B", "50")]),
    ).toEqual({});
  });
});

describe("what a change to a question sends about scoring", () => {
  const saved = {
    options: ["A", "B"],
    scoredOptions: [
      { id: "a", label: "A", scoreBp: 4000, order: 0 },
      { id: "b", label: "B", scoreBp: 10000, order: 1 },
    ],
    countsTowardsScore: true,
    allowCustom: false,
  };
  const same = [row("A", "40", "a"), row("B", "100", "b")];

  it("sends nothing when nothing moved", () => {
    expect(scoringPatch({ initial: saved, counts: true, rows: same })).toEqual(
      {},
    );
  });
  it("sends the flag when it moved, and only then", () => {
    expect(
      scoringPatch({
        initial: { ...saved, countsTowardsScore: false, scoredOptions: null },
        counts: true,
        rows: [row("A", "40"), row("B", "100")],
      }).countsTowardsScore,
    ).toBe(true);
    expect(
      scoringPatch({
        initial: {
          options: [],
          scoredOptions: null,
          countsTowardsScore: false,
          allowCustom: false,
        },
        counts: false,
        rows: null,
      }),
    ).toEqual({});
  });
  it("turning a rating on sends the flag alone", () => {
    expect(
      scoringPatch({
        initial: {
          options: [],
          scoredOptions: null,
          countsTowardsScore: false,
          allowCustom: false,
        },
        counts: true,
        rows: null,
      }),
    ).toEqual({ countsTowardsScore: true });
  });
  it("sends the choices, ids kept, when a label moved", () => {
    expect(
      scoringPatch({
        initial: saved,
        counts: true,
        rows: [row("Often", "40", "a"), row("B", "100", "b")],
      }).scoredOptions,
    ).toEqual([
      { id: "a", label: "Often", scoreBp: 4000 },
      { id: "b", label: "B", scoreBp: 10000 },
    ]);
  });
  it("tells a counting question that takes a typed answer to stop taking one", () => {
    expect(
      scoringPatch({
        initial: { ...saved, allowCustom: true },
        counts: true,
        rows: same,
      }).allowCustom,
    ).toBe(false);
  });
  it("sends options for a plain pick only when its labels moved", () => {
    const plain = {
      options: ["A", "B"],
      scoredOptions: null,
      countsTowardsScore: false,
      allowCustom: false,
    };
    expect(
      scoringPatch({
        initial: plain,
        counts: false,
        rows: [row("A", ""), row("B", "")],
      }),
    ).toEqual({});
    expect(
      scoringPatch({
        initial: plain,
        counts: false,
        rows: [row("A", ""), row("C", "")],
      }).options,
    ).toEqual(["A", "C"]);
  });
});

import { describe, expect, it } from "vitest";
import type { ApiQuestion } from "@/lib/api/performance";
import {
  COUNTS_FOR_CHOICES,
  COUNTS_MANAGER_ONLY_WORDS,
  RATED_BY_CHOICES,
  RATED_BY_WORDS,
  RATED_STARTED,
  COUNTS_SIDES_STARTED,
  countsAtAll,
  countsForOf,
  countsForOffer,
  ratedByOf,
  ratedByOffer,
  ratedByWithin,
  sidesKnown,
  sidesOfNew,
  sidesPatch,
  sidesWords,
} from "@/lib/performance/question-sides";
import { createQuestionBody } from "@/lib/performance/section-pages";
import { countingStamp } from "@/lib/performance/nothing-counts";

/**
 * Whose answer counts, and who rates a written answer: what is offered when, and what is sent.
 *
 * Pure. The sentences are the API's, word for word, and a server that sends neither field draws
 * neither control. Nothing here works out a score.
 */

const base: Pick<
  ApiQuestion,
  "countsTowardsScore" | "countsFor" | "ratedBy" | "kind"
> = {
  countsTowardsScore: true,
  countsFor: "BOTH",
  ratedBy: "NONE",
  kind: "RATING",
};

describe("whether the server speaks of these choices at all", () => {
  it("is so when the period says it does, even before any question exists", () => {
    expect(sidesKnown([], { questionSides: true })).toBe(true);
  });

  it("is so when a question already carries one of them", () => {
    expect(sidesKnown([{ countsFor: "BOTH" }])).toBe(true);
    expect(sidesKnown([{ ratedBy: "NONE" }])).toBe(true);
  });

  it("is not so for a server that sends neither: the first question of a new period included", () => {
    expect(sidesKnown([])).toBe(false);
    expect(sidesKnown([], null)).toBe(false);
    expect(sidesKnown([], {})).toBe(false);
    expect(sidesKnown([{}, {}])).toBe(false);
  });

  it("does not read a period that says no as yes", () => {
    expect(sidesKnown([], { questionSides: false })).toBe(false);
  });
});

describe("what a question counts for, as a form reads it", () => {
  it("reads the three choices from the server, and the flag when the server does not say", () => {
    expect(
      countsForOf({ countsTowardsScore: true, countsFor: "MANAGER" }),
    ).toBe("MANAGER");
    expect(countsForOf({ countsTowardsScore: false, countsFor: "NONE" })).toBe(
      "NONE",
    );
    expect(countsForOf({ countsTowardsScore: true })).toBe("BOTH");
    expect(countsForOf({})).toBe("NONE");
  });

  it("reads who rates it, and nobody when the server does not say", () => {
    expect(ratedByOf({ ratedBy: "BOTH" })).toBe("BOTH");
    expect(ratedByOf({})).toBe("NONE");
  });

  it("says a choice counts at all unless it is not at all", () => {
    expect(countsAtAll("BOTH")).toBe(true);
    expect(countsAtAll("MANAGER")).toBe(true);
    expect(countsAtAll("NONE")).toBe(false);
  });

  it("offers the choices in the order both, manager only, not at all", () => {
    expect(COUNTS_FOR_CHOICES.map((choice) => choice.label)).toEqual([
      "Both",
      "Manager only",
      "Not at all",
    ]);
    expect(COUNTS_FOR_CHOICES.map((choice) => choice.value)).toEqual([
      "BOTH",
      "MANAGER",
      "NONE",
    ]);
    expect(RATED_BY_CHOICES.map((choice) => choice.label)).toEqual([
      "Nobody",
      "The manager",
      "Both",
    ]);
  });

  it("says what the manager only means in the API's own words", () => {
    expect(COUNTS_MANAGER_ONLY_WORDS).toBe(
      "Only the manager's answer counts. The employee is asked it too, and their answer is read and not scored.",
    );
    expect(RATED_BY_WORDS).toBe(
      "The words are never scored: the rating is. An answer with no rating is left out, never counted as nought.",
    );
  });
});

describe("when the three-way choice replaces the switch", () => {
  const offer = (over: Partial<Parameters<typeof countsForOffer>[0]> = {}) =>
    countsForOffer({
      switchState: "offered",
      who: "BOTH",
      started: false,
      known: true,
      ...over,
    });

  it("is for a question asked of both, where the server speaks of it", () => {
    expect(offer()).toEqual({ state: "offered" });
  });

  it("is not for a question asked of one side only: it keeps its switch", () => {
    expect(offer({ who: "EMPLOYEE" })).toEqual({ state: "switch" });
    expect(offer({ who: "MANAGER" })).toEqual({ state: "switch" });
  });

  it("is not for a server that does not speak of it, or a question that cannot count", () => {
    expect(offer({ known: false })).toEqual({ state: "switch" });
    expect(offer({ switchState: "hidden" })).toEqual({ state: "switch" });
    /* a written answer is shut by the switch's own reason */
    expect(offer({ switchState: "locked" })).toEqual({ state: "switch" });
  });

  it("is shut once the period has started, with the API's reason", () => {
    expect(offer({ started: true })).toEqual({
      state: "locked",
      reason: COUNTS_SIDES_STARTED,
    });
    expect(COUNTS_SIDES_STARTED).toBe(
      "This period has started, so whose answer counts towards the score can no longer change.",
    );
  });
});

describe("when Rated by is offered", () => {
  const offer = (over: Partial<Parameters<typeof ratedByOffer>[0]> = {}) =>
    ratedByOffer({
      written: true,
      filedUnderSection: true,
      who: "BOTH",
      started: false,
      known: true,
      ...over,
    });

  it("is for a written answer filed under a section, with all three choices when both are asked", () => {
    expect(offer()).toEqual({
      state: "offered",
      choices: ["NONE", "MANAGER", "BOTH"],
    });
  });

  it("offers nobody or the manager when only the manager is asked", () => {
    expect(offer({ who: "MANAGER" })).toEqual({
      state: "offered",
      choices: ["NONE", "MANAGER"],
    });
  });

  it("is not drawn for anything else", () => {
    expect(offer({ written: false })).toEqual({ state: "hidden" });
    expect(offer({ filedUnderSection: false })).toEqual({ state: "hidden" });
    expect(offer({ who: "EMPLOYEE" })).toEqual({ state: "hidden" });
    expect(offer({ known: false })).toEqual({ state: "hidden" });
  });

  it("is shut once the period has started, with the API's reason", () => {
    expect(offer({ started: true })).toEqual({
      state: "locked",
      reason: RATED_STARTED,
    });
    expect(RATED_STARTED).toBe(
      "This period has started, so who rates a written question can no longer change.",
    );
  });

  it("keeps a chosen value where it is open and falls back to the nearest that is", () => {
    const both = offer();
    const managerOnly = offer({ who: "MANAGER" });
    expect(ratedByWithin("BOTH", both)).toBe("BOTH");
    expect(ratedByWithin("MANAGER", both)).toBe("MANAGER");
    expect(ratedByWithin("BOTH", managerOnly)).toBe("MANAGER");
    expect(ratedByWithin("NONE", managerOnly)).toBe("NONE");
    expect(ratedByWithin("BOTH", offer({ who: "EMPLOYEE" }))).toBe("NONE");
    expect(ratedByWithin("MANAGER", offer({ written: false }))).toBe("NONE");
  });
});

describe("what a new question sends", () => {
  it("sends nothing new for a question that counts for both and is rated by nobody", () => {
    expect(
      sidesOfNew({
        answer: "RATING",
        who: "BOTH",
        countsFor: "BOTH",
        ratedBy: "NONE",
      }),
    ).toEqual({});
    expect(
      sidesOfNew({
        answer: "RATING",
        who: "BOTH",
        countsFor: "NONE",
        ratedBy: "NONE",
      }),
    ).toEqual({});
  });

  it("sends the manager only beside the flag, and only for a question asked of both", () => {
    expect(
      sidesOfNew({
        answer: "RATING",
        who: "BOTH",
        countsFor: "MANAGER",
        ratedBy: "NONE",
      }),
    ).toEqual({ countsFor: "MANAGER" });
    expect(
      sidesOfNew({
        answer: "RATING",
        who: "MANAGER",
        countsFor: "MANAGER",
        ratedBy: "NONE",
      }),
    ).toEqual({});
  });

  it("sends who rates a written answer, and nothing for any other kind", () => {
    expect(
      sidesOfNew({
        answer: "TEXT",
        who: "BOTH",
        countsFor: "NONE",
        ratedBy: "BOTH",
      }),
    ).toEqual({ ratedBy: "BOTH" });
    expect(
      sidesOfNew({
        answer: "TEXT",
        who: "MANAGER",
        countsFor: "NONE",
        ratedBy: "MANAGER",
      }),
    ).toEqual({ ratedBy: "MANAGER" });
    expect(
      sidesOfNew({
        answer: "RATING",
        who: "BOTH",
        countsFor: "NONE",
        ratedBy: "BOTH",
      }),
    ).toEqual({});
    expect(
      sidesOfNew({
        answer: "TEXT",
        who: "BOTH",
        countsFor: "NONE",
        ratedBy: "NONE",
      }),
    ).toEqual({});
  });

  it("goes into the body of a new question beside the flag a server that does not know it still reads", () => {
    const body = createQuestionBody({
      prompt: "How well did they deliver?",
      answer: "RATING",
      who: "BOTH",
      required: true,
      sectionId: "s-core",
      competencyId: null,
      managersOnly: false,
      departmentIds: null,
      counts: true,
      countsFor: "MANAGER",
    });
    expect(body.countsTowardsScore).toBe(true);
    expect(body.countsFor).toBe("MANAGER");
    expect(body.ratedBy).toBeUndefined();
    const rated = createQuestionBody({
      prompt: "Describe what you delivered",
      answer: "TEXT",
      who: "BOTH",
      required: true,
      sectionId: "s-core",
      competencyId: null,
      managersOnly: false,
      departmentIds: null,
      counts: false,
      ratedBy: "BOTH",
    });
    expect(rated.ratedBy).toBe("BOTH");
    expect(rated.countsTowardsScore).toBeUndefined();
    expect(rated.countsFor).toBeUndefined();
  });
});

describe("what a save sends", () => {
  it("sends nothing when nothing moved", () => {
    expect(
      sidesPatch({
        initial: base,
        who: "BOTH",
        countsFor: "BOTH",
        ratedBy: "NONE",
        kind: "RATING",
      }),
    ).toEqual({});
  });

  it("sends the choice among the three when it moved, for a question asked of both", () => {
    expect(
      sidesPatch({
        initial: base,
        who: "BOTH",
        countsFor: "MANAGER",
        ratedBy: "NONE",
        kind: "RATING",
      }),
    ).toEqual({ countsFor: "MANAGER" });
    expect(
      sidesPatch({
        initial: { ...base, countsFor: "MANAGER" },
        who: "BOTH",
        countsFor: "NONE",
        ratedBy: "NONE",
        kind: "RATING",
      }),
    ).toEqual({ countsFor: "NONE" });
  });

  it("never sends a choice to a server that did not send one", () => {
    expect(
      sidesPatch({
        initial: {
          countsTowardsScore: true,
          ratedBy: undefined,
          countsFor: undefined,
          kind: "RATING",
        },
        who: "BOTH",
        countsFor: "MANAGER",
        ratedBy: "NONE",
        kind: "RATING",
      }),
    ).toEqual({});
  });

  it("puts a stored manager only back to both when the manager is no longer asked", () => {
    expect(
      sidesPatch({
        initial: { ...base, countsFor: "MANAGER" },
        who: "EMPLOYEE",
        countsFor: "BOTH",
        ratedBy: "NONE",
        kind: "RATING",
      }),
    ).toEqual({ countsFor: "BOTH" });
    expect(
      sidesPatch({
        initial: { ...base, countsFor: "MANAGER" },
        who: "MANAGER",
        countsFor: "BOTH",
        ratedBy: "NONE",
        kind: "RATING",
      }),
    ).toEqual({});
  });

  it("sends who rates it when it moved, and none when the question stops being written", () => {
    const written = {
      ...base,
      kind: "TEXT" as const,
      countsTowardsScore: false,
      countsFor: "NONE" as const,
    };
    expect(
      sidesPatch({
        initial: written,
        who: "BOTH",
        countsFor: "NONE",
        ratedBy: "BOTH",
        kind: "TEXT",
      }),
    ).toEqual({ ratedBy: "BOTH" });
    expect(
      sidesPatch({
        initial: { ...written, ratedBy: "BOTH" },
        who: "BOTH",
        countsFor: "NONE",
        ratedBy: "BOTH",
        kind: "RATING",
      }),
    ).toEqual({ ratedBy: "NONE" });
    expect(
      sidesPatch({
        initial: { ...written, ratedBy: "BOTH" },
        who: "BOTH",
        countsFor: "NONE",
        ratedBy: "BOTH",
        kind: "TEXT",
      }),
    ).toEqual({});
  });
});

describe("the words in a question's row", () => {
  it("says the manager's answer alone counts, and who rates a written answer", () => {
    expect(
      sidesWords({
        countsTowardsScore: true,
        countsFor: "MANAGER",
        ratedBy: "NONE",
      }),
    ).toEqual(["Manager's answer only"]);
    expect(
      sidesWords({
        countsTowardsScore: false,
        countsFor: "NONE",
        ratedBy: "MANAGER",
      }),
    ).toEqual(["Rated by the manager"]);
    expect(
      sidesWords({
        countsTowardsScore: false,
        countsFor: "NONE",
        ratedBy: "BOTH",
      }),
    ).toEqual(["Rated by both"]);
  });

  it("says nothing for a question that counts for both or is rated by nobody, or from a server that did not say", () => {
    expect(
      sidesWords({
        countsTowardsScore: true,
        countsFor: "BOTH",
        ratedBy: "NONE",
      }),
    ).toEqual([]);
    expect(sidesWords({})).toEqual([]);
  });
});

describe("the preview is read again when whose answer counts or who rates it changes", () => {
  const one = {
    id: "q1",
    sectionId: "core",
    countsTowardsScore: true,
    countsFor: "BOTH" as const,
    ratedBy: "NONE" as const,
  };

  it("changes the stamp", () => {
    const stamp = countingStamp([one]);
    expect(countingStamp([{ ...one, countsFor: "MANAGER" }])).not.toBe(stamp);
    expect(countingStamp([{ ...one, ratedBy: "BOTH" }])).not.toBe(stamp);
  });

  it("is the same for the same questions", () => {
    expect(countingStamp([one])).toBe(countingStamp([{ ...one }]));
  });
});

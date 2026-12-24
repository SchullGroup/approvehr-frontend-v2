import { describe, expect, it } from "vitest";
import {
  describeObjective,
  kpisAssignedSaid,
  measuresPhrase,
  namesPhrase,
  periodOf,
  possessive,
  sentToAgreeCopy,
  sharedSaid,
  type GoalFacts,
} from "@/app/(app)/performance/objective-copy";

/**
 * What is said when an objective or a KPI is saved, sent, agreed or finished.
 *
 * Tested because the sentences are the feature: each has to be true of the
 * thing that just happened. The ones easiest to get wrong are saying somebody
 * "was told" when the API does not report it, and drawing a success over an
 * objective that was sent to nobody.
 */

const personal: GoalFacts = {
  title: "Ship the billing flow",
  ownerId: "emp-chidi",
  ownerName: "Chidi Nwosu",
  level: "personal",
  departmentName: "Engineering",
  reviewCycleName: "H1 2026",
  dueQuarter: "2026-Q2",
  approval: "DRAFT",
  keyResults: [{}, {}],
};

const company: GoalFacts = {
  ...personal,
  title: "Grow recurring revenue",
  ownerId: null,
  ownerName: null,
  level: "company",
  departmentName: null,
  keyResults: [],
};

describe("the small parts", () => {
  it("prefers the cycle to a bare quarter, and says nothing when there is neither", () => {
    expect(periodOf(personal)).toBe("H1 2026");
    expect(periodOf({ reviewCycleName: null, dueQuarter: "2026-Q3" })).toBe(
      "Q3 2026",
    );
    expect(periodOf({ reviewCycleName: null, dueQuarter: null })).toBeNull();
  });

  it("says whose, and 'Your' only to the owner", () => {
    expect(possessive(personal)).toBe("Chidi Nwosu's");
    expect(possessive(personal, "emp-chidi")).toBe("Your");
    expect(possessive(personal, "emp-other")).toBe("Chidi Nwosu's");
    expect(possessive({ ...personal, level: "department" })).toBe(
      "Engineering's",
    );
    expect(possessive(company, "emp-chidi")).toBe("The company's");
  });

  it("puts the noun with the number", () => {
    expect(measuresPhrase(0)).toBe("no target");
    expect(measuresPhrase(1)).toBe("1 target");
    expect(measuresPhrase(3)).toBe("3 targets");
  });

  it("lists names, and counts past three", () => {
    expect(namesPhrase([])).toBe("");
    expect(namesPhrase(["Ada"])).toBe("Ada");
    expect(namesPhrase(["Ada", "Bola"])).toBe("Ada and Bola");
    expect(namesPhrase(["Ada", "Bola", "Chi"])).toBe("Ada, Bola and Chi");
    expect(namesPhrase(["Ada", "Bola", "Chi", "Dayo", "Efe"])).toBe(
      "Ada, Bola and 3 others",
    );
  });

  it("describes an objective by whose, when and what it is measured by", () => {
    expect(describeObjective(personal)).toBe(
      "Chidi Nwosu's objective for H1 2026, with 2 targets.",
    );
    expect(
      describeObjective({
        ...company,
        reviewCycleName: null,
        dueQuarter: null,
      }),
    ).toBe("The company's objective, with no target.");
  });
});

describe("KPIs given to people", () => {
  it("names who got one, and says it sits under the objective", () => {
    expect(
      kpisAssignedSaid({
        owners: ["Chidi Nwosu", "Emeka Anyanwu"],
        alreadyHad: [],
        parentTitle: "Grow recurring revenue",
      }),
    ).toEqual({
      title: "Objective given to Chidi Nwosu and Emeka Anyanwu",
      detail:
        'Each has their own copy under "Grow recurring revenue", to update and send to be agreed.',
    });
  });

  it("says it in the singular for one person", () => {
    expect(
      kpisAssignedSaid({
        owners: ["Chidi Nwosu"],
        alreadyHad: [],
        parentTitle: "Grow recurring revenue",
      }).detail,
    ).toBe(
      'It sits under "Grow recurring revenue", for them to update and send to be agreed.',
    );
  });

  it("counts past three people, and still names who already had it", () => {
    expect(
      kpisAssignedSaid({
        owners: ["A", "B", "C", "D"],
        alreadyHad: ["Fatima Bello"],
        parentTitle: null,
      }),
    ).toEqual({
      title: "Objective given to 4 people",
      detail:
        "Each has their own copy, to update and send to be agreed. Fatima Bello already had it.",
    });
  });

  it("is not a success when nobody needed one", () => {
    expect(
      kpisAssignedSaid({
        owners: [],
        alreadyHad: ["Fatima Bello", "Musa Ibrahim"],
        parentTitle: "x",
      }),
    ).toEqual({
      title: "No new objective made",
      detail: "Fatima Bello and Musa Ibrahim already had it.",
      tone: "info",
    });
  });
});

describe("shared", () => {
  it("quotes how many people were told, because the API counts them", () => {
    expect(sharedSaid("X", 0).detail).toBe("No one was told.");
    expect(sharedSaid("X", 1).detail).toBe("1 person was told.");
    expect(sharedSaid("X", 4).detail).toBe("4 people were told.");
  });

  it("says nothing about people told when the API sent no count", () => {
    expect(sharedSaid("X", undefined)).toEqual({ title: '"X" shared' });
  });
});

describe("sending an objective to be agreed", () => {
  it("is a moment that says what, whose, when, and how many it went to", () => {
    const result = sentToAgreeCopy({ goal: personal, sentTo: ["emp-adaeze"] });
    expect(result).toEqual({
      kind: "moment",
      copy: {
        title: '"Ship the billing flow" is waiting to be agreed',
        lead: "Chidi Nwosu's objective for H1 2026, with 2 targets.",
        details: ["Sent to 1 person."],
      },
    });
  });

  it("counts people in the plural", () => {
    const result = sentToAgreeCopy({
      goal: company,
      sentTo: ["a", "b", "c"],
    });
    expect(result.kind === "moment" && result.copy.details[0]).toBe(
      "Sent to 3 people.",
    );
  });

  it("names nobody and says nobody was told", () => {
    const result = sentToAgreeCopy({ goal: personal, sentTo: ["emp-adaeze"] });
    const text = JSON.stringify(result);
    expect(text).not.toMatch(/told/i);
    expect(text).not.toMatch(/emp-adaeze/);
  });

  it("is a warning, not a success, when nobody else was asked", () => {
    const result = sentToAgreeCopy({ goal: personal, sentTo: [] });
    expect(result).toEqual({
      kind: "notice",
      said: {
        title: '"Ship the billing flow" is waiting to be agreed',
        detail:
          "Nobody else was asked to agree it. Anybody who can will find it under To agree, on Objectives.",
        tone: "warning",
      },
    });
  });

  it("makes no claim about who it went to in demo mode, where there is no answer", () => {
    const result = sentToAgreeCopy({ goal: personal, sentTo: undefined });
    expect(result.kind).toBe("moment");
    expect(result.kind === "moment" && result.copy.details).toEqual([]);
  });
});

describe("the voice", () => {
  it("has no exclamation scores anywhere", () => {
    const everything = JSON.stringify([
      kpisAssignedSaid({ owners: ["A"], alreadyHad: ["B"], parentTitle: "P" }),
      sharedSaid("X", 2),
      sentToAgreeCopy({ goal: personal, sentTo: ["a"] }),
      sentToAgreeCopy({ goal: personal, sentTo: [] }),
    ]);
    expect(everything).not.toMatch(/!/);
    expect(everything).not.toMatch(/congratulations|success/i);
  });
});

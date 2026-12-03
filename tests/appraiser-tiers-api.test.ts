import { beforeEach, describe, expect, it, vi } from "vitest";

const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/client", async (original) => ({
  ...(await original<typeof import("@/lib/api/client")>()),
  request,
}));

import {
  appraiserTiersApi,
  splitProblem,
  splitWords,
  toSplit,
  toTierExplanations,
  toTierMap,
  toTierRow,
  toTierSplits,
} from "@/lib/api/appraiser-tiers";
import {
  IDS,
  NOTE,
  SUMMARY,
  THIRTY_THIRTY_FORTY,
  WARNING_BO,
  boRow,
  splitsView,
  wireMap,
} from "./appraiser-tiers-fixtures";

/**
 * Appraiser tiers, over the wire.
 *
 * What is asserted is what the reader claims and what it refuses to: every sentence is the server's and is kept as
 * it came, and an absent field is "the server did not say", never "no tiers". The calls are asserted for their
 * verb, path and body, because the body is the whole split.
 */

beforeEach(() => vi.resetAllMocks());

describe("the sum of a split, in the server's own words", () => {
  it("is null at exactly 100%", () => {
    expect(splitProblem(THIRTY_THIRTY_FORTY)).toBeNull();
    expect(splitProblem({ MANAGER: 10_000 })).toBeNull();
  });

  it("says by how much it is short or over, in the sentence the server refuses with", () => {
    expect(splitProblem({ MANAGER: 3000, MANAGEMENT: 6000 })).toBe(
      "The tiers add up to 90%. They have to make 100% exactly, so a score can be explained. Add 10%.",
    );
    expect(splitProblem({ MANAGER: 6000, MANAGEMENT: 5000 })).toBe(
      "The tiers add up to 110%. They have to make 100% exactly, so a score can be explained. Take off 10%.",
    );
  });

  it("refuses an empty split and a tier at nought, in the server's sentences", () => {
    expect(splitProblem({})).toBe(
      "Choose at least one tier for the split, or remove it.",
    );
    expect(splitProblem({ MANAGER: 10_000, TEAM_LEAD: 0 })).toBe(
      "Each tier in a split needs a share above 0%. Leave a tier out to take it out of the split.",
    );
  });

  it("writes a split in the fixed order, whatever order it came in", () => {
    expect(
      splitWords({ MANAGEMENT: 4000, MANAGER: 3000, TEAM_LEAD: 3000 }),
    ).toBe("Manager 30%, Team lead 30% and Management 40%");
    expect(splitWords({ MANAGER: 10_000 })).toBe("Manager 100%");
  });
});

describe("reading a split", () => {
  it("keeps a usable split and refuses anything that is not one", () => {
    expect(toSplit({ MANAGER: 5000, MANAGEMENT: 5000 })).toEqual({
      MANAGER: 5000,
      MANAGEMENT: 5000,
    });
    expect(toSplit(null)).toBeNull();
    expect(toSplit([])).toBeNull();
    expect(toSplit({})).toBeNull();
    expect(toSplit({ BOSS: 10_000 })).toBeNull();
    expect(toSplit({ MANAGER: "10000" })).toBeNull();
  });

  it("reads the company's splits, a section with none as null and one not asked of the manager as such", () => {
    const view = toTierSplits(splitsView());
    expect(view?.editable).toBe(true);
    expect(
      view?.sections.map((one) => [one.name, one.askedOfManager, one.split]),
    ).toEqual([
      ["Behavioural competency", true, THIRTY_THIRTY_FORTY],
      ["Core competency", true, null],
      ["Self only", false, null],
    ]);
  });

  it("is not a view at all when the sections are missing, so it is a failed read and never 'no section has a split'", () => {
    expect(toTierSplits({ editable: true })).toBeNull();
    expect(toTierSplits(null)).toBeNull();
  });

  it("is not editable unless the server said so", () => {
    expect(
      toTierSplits({ ...splitsView(), editable: undefined })?.editable,
    ).toBe(false);
  });
});

describe("reading a period's tiers", () => {
  it("claims only what the API said, and keeps every sentence as it came", () => {
    const map = toTierMap(wireMap());
    expect(map?.inUse).toBe(true);
    expect(map?.used).toEqual(["MANAGER", "TEAM_LEAD", "MANAGEMENT"]);
    expect(map?.summary).toBe(SUMMARY);
    expect(map?.notes).toEqual([NOTE]);
    expect(map?.rows[1]?.warnings).toEqual([
      { tier: "TEAM_LEAD", message: WARNING_BO },
    ]);
    expect(map?.counts?.empty.TEAM_LEAD).toBe(1);
  });

  it("is not a map when it does not say whether the period uses tiers", () => {
    expect(toTierMap({ cycleId: IDS.cycle })).toBeNull();
    expect(toTierMap(null)).toBeNull();
  });

  it("reads a period that uses none with the server's reason and no rows", () => {
    const map = toTierMap(
      wireMap({
        inUse: false,
        used: [],
        rows: [],
        summary: null,
        notes: [],
        sentence: "No section splits its score.",
      }),
    );
    expect(map?.inUse).toBe(false);
    expect(map?.rows).toEqual([]);
    expect(map?.sentence).toBe("No section splits its score.");
  });

  it("reads where each person comes from, and does not invent one", () => {
    const row = toTierRow(boRow());
    const management = row?.tiers.find((one) => one.tier === "MANAGEMENT");
    expect(management?.chosen).toBe(true);
    expect(management?.people[0]?.from).toBe("CHOSEN");
    const unknown = toTierRow({
      ...boRow(),
      tiers: [
        {
          tier: "MANAGER",
          people: [{ appraiserId: IDS.vee, name: "Vee", from: "SOMEWHERE" }],
        },
      ],
    });
    expect(unknown?.tiers[0]?.people[0]?.from).toBe("CHOSEN");
  });

  it("leaves out a tier, a warning or a person it cannot read", () => {
    const row = toTierRow({
      ...boRow(),
      tiers: [
        { tier: "BOSS", people: [] },
        { tier: "MANAGER", people: [{ name: "No id" }] },
      ],
      warnings: [{ tier: "BOSS", message: "x" }, { tier: "MANAGER" }],
    });
    expect(row?.tiers.map((one) => one.tier)).toEqual(["MANAGER"]);
    expect(row?.tiers[0]?.people).toEqual([]);
    expect(row?.warnings).toEqual([]);
  });

  it("reads how a figure was combined, in the server's words", () => {
    const explained = toTierExplanations([
      {
        kind: "SECTION",
        sectionId: IDS.behaviour,
        questionId: null,
        name: "Behavioural competency",
        sentence:
          "Behavioural competency is split across Manager 30%. Every tier answered.",
        lines: [
          {
            tier: "MANAGER",
            label: "Manager",
            shareBp: 3000,
            countedBp: 10_000,
            answers: 1,
          },
        ],
      },
      { kind: "SECTION", sectionId: IDS.core, name: "No sentence" },
    ]);
    expect(explained).toHaveLength(1);
    expect(explained[0]?.sentence).toBe(
      "Behavioural competency is split across Manager 30%. Every tier answered.",
    );
    expect(toTierExplanations(undefined)).toEqual([]);
  });
});

describe("the calls", () => {
  it("reads the splits from the open route", async () => {
    request.mockResolvedValue(splitsView());
    const view = await appraiserTiersApi.splits();
    expect(request.mock.calls[0]?.[0]).toBe(
      "/performance/appraiser-tiers/splits",
    );
    expect(view?.sections).toHaveLength(3);
  });

  it("sets one section's split whole, and removes it with null", async () => {
    request.mockResolvedValue({
      sectionId: IDS.core,
      name: "Core competency",
      order: 0,
      askedOfManager: true,
      split: { MANAGER: 10_000 },
    });
    const state = await appraiserTiersApi.setSplit(IDS.core, {
      MANAGER: 10_000,
    });
    expect(request).toHaveBeenCalledWith(
      `/performance/appraiser-tiers/splits/${IDS.core}`,
      {
        method: "PUT",
        body: { split: { MANAGER: 10_000 } },
      },
    );
    expect(state?.split).toEqual({ MANAGER: 10_000 });
    request.mockResolvedValue({
      sectionId: IDS.core,
      name: "Core competency",
      order: 0,
      askedOfManager: true,
      split: null,
    });
    await appraiserTiersApi.setSplit(IDS.core, null);
    expect(request.mock.calls[1]?.[1]).toEqual({
      method: "PUT",
      body: { split: null },
    });
  });

  it("sets a question's own split on its own route", async () => {
    request.mockResolvedValue({
      questionId: "q1",
      split: { MANAGER: 7000, MANAGEMENT: 3000 },
    });
    const saved = await appraiserTiersApi.setQuestionSplit("q1", {
      MANAGER: 7000,
      MANAGEMENT: 3000,
    });
    expect(request).toHaveBeenCalledWith(
      "/performance/questions/q1/tier-split",
      {
        method: "PUT",
        body: { split: { MANAGER: 7000, MANAGEMENT: 3000 } },
      },
    );
    expect(saved).toEqual({
      questionId: "q1",
      split: { MANAGER: 7000, MANAGEMENT: 3000 },
    });
  });

  it("reads a period's tiers, asking only for the people with an empty tier when told to", async () => {
    request.mockResolvedValue(wireMap());
    await appraiserTiersApi.map(IDS.cycle);
    expect(request.mock.calls[0]?.[0]).toBe(
      `/performance/cycles/${IDS.cycle}/appraiser-tiers`,
    );
    expect(request.mock.calls[0]?.[1]).toEqual({});
    await appraiserTiersApi.map(IDS.cycle, { exceptionsOnly: true });
    expect(request.mock.calls[1]?.[1]).toEqual({
      query: { exceptionsOnly: "true" },
    });
  });

  it("sends the tiers named: the people, or null for the reporting line, and nothing for a tier it did not name", async () => {
    request.mockResolvedValue({
      subjectId: IDS.ada,
      row: boRow(),
      formsCreated: 2,
      removed: 1,
    });
    const written = await appraiserTiersApi.setTiers(IDS.cycle, IDS.ada, {
      TEAM_LEAD: [IDS.gus],
      MANAGEMENT: null,
    });
    expect(request).toHaveBeenCalledWith(
      `/performance/cycles/${IDS.cycle}/appraiser-tiers/${IDS.ada}`,
      {
        method: "PUT",
        body: { tiers: { TEAM_LEAD: [IDS.gus], MANAGEMENT: null } },
      },
    );
    expect(written.formsCreated).toBe(2);
    expect(written.removed).toBe(1);
    expect(written.row?.employeeName).toBe("Bo Test");
  });
});

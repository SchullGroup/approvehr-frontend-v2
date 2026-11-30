import { describe, expect, it } from "vitest";
import type {
  ApiAppraisalGroup,
  AppraisalKey,
  ScoreComponent,
} from "@/lib/api/performance";
import {
  groupByAppraisal,
  groupFigure,
  typedFigure,
} from "@/lib/performance/appraisal-groups";

/**
 * Parts listed under the three appraisals the server groups them in.
 *
 * What these guard is a screen deciding for itself where a part belongs, or
 * claiming a grouping the server did not make. The group of a part is the
 * server's (its own `appraisal`, or the group that names it), a group with
 * nothing under it is not drawn, and a list with one part the server did not
 * place is not grouped at all: a part in the wrong appraisal is a wrong claim
 * about the score.
 */

const groups = (
  overrides: Partial<Record<AppraisalKey, ScoreComponent[]>> = {},
) =>
  (
    [
      ["RESULTS", "Results", ["OBJECTIVES", "TASKS"], 4000],
      [
        "MANAGER",
        "Manager appraisal",
        ["CORE_COMPETENCY", "BEHAVIOURAL_COMPETENCY"],
        4000,
      ],
      ["SELF", "Self appraisal", ["SELF_ASSESSMENT"], 2000],
    ] as const
  ).map(([appraisal, label, components, subtotalBp]): ApiAppraisalGroup => ({
    appraisal,
    label,
    components: overrides[appraisal] ?? [...components],
    subtotalBp,
    shareBp: subtotalBp,
  }));

const part = (component: ScoreComponent, appraisal?: AppraisalKey) => ({
  component,
  ...(appraisal ? { appraisal } : {}),
});

describe("groupByAppraisal", () => {
  it("lists each group in the server's order with its server figures", () => {
    const sections = groupByAppraisal(
      [part("SELF_ASSESSMENT"), part("OBJECTIVES"), part("CORE_COMPETENCY")],
      { componentOf: (item) => item.component, groups: groups() },
    );
    expect(sections?.map((one) => one.label)).toEqual([
      "Results",
      "Manager appraisal",
      "Self appraisal",
    ]);
    expect(sections?.map((one) => one.subtotalBp)).toEqual([4000, 4000, 2000]);
  });

  it("keeps the order the parts were given inside a group", () => {
    const sections = groupByAppraisal(
      [part("BEHAVIOURAL_COMPETENCY"), part("CORE_COMPETENCY")],
      { componentOf: (item) => item.component, groups: groups() },
    );
    expect(sections?.[0]?.items.map((item) => item.component)).toEqual([
      "BEHAVIOURAL_COMPETENCY",
      "CORE_COMPETENCY",
    ]);
  });

  it("leaves out a group with nothing under it", () => {
    const sections = groupByAppraisal([part("OBJECTIVES")], {
      componentOf: (item) => item.component,
      groups: groups(),
    });
    expect(sections?.map((one) => one.appraisal)).toEqual(["RESULTS"]);
  });

  it("is null from a server that sent no groups, so the list stays flat", () => {
    const options = {
      componentOf: (item: { component: ScoreComponent }) => item.component,
    };
    expect(
      groupByAppraisal([part("OBJECTIVES")], { ...options, groups: undefined }),
    ).toBeNull();
    expect(
      groupByAppraisal([part("OBJECTIVES")], { ...options, groups: null }),
    ).toBeNull();
    expect(
      groupByAppraisal([part("OBJECTIVES")], { ...options, groups: [] }),
    ).toBeNull();
  });

  it("is null when there is nothing to list", () => {
    expect(
      groupByAppraisal([], {
        componentOf: (item: { component: ScoreComponent }) => item.component,
        groups: groups(),
      }),
    ).toBeNull();
  });

  it("is not grouped at all when one part is placed by nobody", () => {
    expect(
      groupByAppraisal([part("OBJECTIVES"), part("LEADERSHIP")], {
        componentOf: (item) => item.component,
        groups: groups(),
      }),
    ).toBeNull();
  });

  it("takes a part's own appraisal before the group that names it", () => {
    const sections = groupByAppraisal([part("OBJECTIVES", "SELF")], {
      componentOf: (item) => item.component,
      appraisalOf: (item) => ("appraisal" in item ? item.appraisal : undefined),
      groups: groups(),
    });
    expect(sections?.map((one) => one.appraisal)).toEqual(["SELF"]);
  });

  it("is not grouped when a part names an appraisal the server did not send", () => {
    expect(
      groupByAppraisal([part("OBJECTIVES", "SELF")], {
        componentOf: (item) => item.component,
        appraisalOf: (item) =>
          "appraisal" in item ? item.appraisal : undefined,
        groups: groups().filter((group) => group.appraisal !== "SELF"),
      }),
    ).toBeNull();
  });
});

describe("groupFigure", () => {
  it("is the sum of the weights when the whole adds up to 100%", () => {
    expect(groupFigure({ subtotalBp: 4000, shareBp: 4000 })).toBe("40%");
  });

  it("adds what the sum counts for when it does not", () => {
    expect(groupFigure({ subtotalBp: 6000, shareBp: 5455 })).toBe(
      "60%, 54.55% of the score",
    );
  });
});

describe("typedFigure", () => {
  it("is the plain sum of what is typed, said to be typed", () => {
    expect(typedFigure([2500, 1500])).toBe("40% as typed");
  });

  it("claims no figure over a half-typed row", () => {
    expect(typedFigure([2500, null])).toBeNull();
  });

  it("reads a typed 0% as a sum of nothing, which is a typed 0%", () => {
    expect(typedFigure([0, 0])).toBe("0% as typed");
  });
});

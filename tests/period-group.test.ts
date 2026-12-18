import { describe, expect, it } from "vitest";
import {
  APPRAISE_HR_MANAGER_LABEL,
  APPRAISE_OWNER_LABEL,
  LEFT_OUT_HELP,
  appraisersStep,
  groupOf,
  groupSentence,
  hasGroup,
  listMeta,
  startQuestion,
  toggled,
} from "@/lib/performance/period-group";

/**
 * Which group a period appraises, as the screens say it. Pure: nothing here decides who is in the group
 * (that is the API's), it only says what was chosen and never claims more or less than the period holds.
 */

const names = {
  jobRole: (id: string) => ({ r1: "Engineer", r2: "Analyst" })[id],
  team: (id: string) => ({ t1: "Platform" })[id],
};

describe("groupOf", () => {
  it("is null for a server that said nothing about any of the three: absent is not everybody", () => {
    expect(groupOf({})).toBeNull();
  });

  it("reads a server that sends the fields, and an absent one inside it as no limit", () => {
    expect(groupOf({ appraiseManagersOnly: true })).toEqual({
      managersOnly: true,
      jobRoleIds: [],
      teamIds: [],
    });
    expect(groupOf({ jobRoleIds: ["r1"], teamIds: [] })).toEqual({
      managersOnly: false,
      jobRoleIds: ["r1"],
      teamIds: [],
    });
  });
});

describe("hasGroup", () => {
  it("is false for no limit and true for any one", () => {
    expect(hasGroup({ managersOnly: false, jobRoleIds: [], teamIds: [] })).toBe(
      false,
    );
    expect(hasGroup({ managersOnly: true, jobRoleIds: [], teamIds: [] })).toBe(
      true,
    );
    expect(
      hasGroup({ managersOnly: false, jobRoleIds: ["r1"], teamIds: [] }),
    ).toBe(true);
    expect(
      hasGroup({ managersOnly: false, jobRoleIds: [], teamIds: ["t1"] }),
    ).toBe(true);
  });
});

describe("toggled", () => {
  it("adds at the end and removes in place, keeping the order the period holds", () => {
    expect(toggled(["a", "b"], "c", true)).toEqual(["a", "b", "c"]);
    expect(toggled(["a", "b", "c"], "b", false)).toEqual(["a", "c"]);
  });

  it("does not duplicate an id that is already there", () => {
    expect(toggled(["a", "b"], "a", true)).toEqual(["b", "a"]);
  });
});

describe("listMeta", () => {
  it("reads nothing chosen as the default and not as zero", () => {
    expect(listMeta(0, "Any job role")).toBe("Any job role");
    expect(listMeta(3, "Any job role")).toBe("3 chosen");
  });
});

describe("groupSentence", () => {
  it("is null when nothing narrows, so a page says nothing beyond its departments", () => {
    expect(
      groupSentence(
        { managersOnly: false, jobRoleIds: [], teamIds: [] },
        names,
      ),
    ).toBeNull();
  });

  it("names each part in words, joined", () => {
    expect(
      groupSentence({ managersOnly: true, jobRoleIds: [], teamIds: [] }, names),
    ).toBe("Only people who lead others");
    expect(
      groupSentence(
        { managersOnly: true, jobRoleIds: ["r1", "r2"], teamIds: ["t1"] },
        names,
      ),
    ).toBe(
      "Only people who lead others, job roles Engineer and Analyst, team Platform",
    );
  });

  it("names an id the catalogue does not list, and never drops it", () => {
    expect(
      groupSentence(
        { managersOnly: false, jobRoleIds: ["gone"], teamIds: [] },
        names,
      ),
    ).toBe("job role a job role that is not listed");
  });
});

describe("startQuestion: who gets a form when the period starts", () => {
  const rest =
    "their form today, and the questions cannot be changed once it starts, so add any more first.";

  it("says how many people, in the plural and the singular", () => {
    expect(startQuestion(9, false)).toBe(`9 people get ${rest}`);
    expect(startQuestion(1, true)).toBe(`1 person gets ${rest}`);
  });

  it("says 'everyone' only of a period that narrows nothing, when the count is not known", () => {
    expect(startQuestion(null, false)).toBe(`Everyone gets ${rest}`);
    expect(startQuestion(null, true)).toBe(`Everyone it covers gets ${rest}`);
  });

  it("never reads a count of nobody as a count: Start is shut for it", () => {
    expect(startQuestion(0, true)).toBe(`Everyone it covers gets ${rest}`);
  });
});

describe("appraisersStep: the Who appraises whom line of Get ready", () => {
  const base = "From the reporting line. Change anyone if you like.";

  it("is exactly the old line where the count is not known", () => {
    expect(appraisersStep(null, true, base)).toEqual({
      done: true,
      detail: base,
    });
  });

  it("puts the count in front of the old line", () => {
    expect(appraisersStep(9, false, base)).toEqual({
      done: true,
      detail: `9 people get a form. ${base}`,
    });
    expect(appraisersStep(1, false, base).detail).toMatch(
      /^1 person gets a form\./,
    );
  });

  it("says where a limit is set when something limits the period", () => {
    expect(appraisersStep(3, true, base).detail).toBe(
      `3 people get a form, as limited under Who is appraised on the Settings tab. ${base}`,
    );
  });

  it("is not done for nobody, and names what most often does it", () => {
    const step = appraisersStep(0, true, base);
    expect(step.done).toBe(false);
    expect(step.detail).toMatch(/^Nobody would get a form\./);
    expect(step.detail).toMatch(
      /The HR manager and the Owner are left out unless you switch them on/,
    );
    expect(step.detail).not.toContain(base);
  });
});

describe("the words for the Owner and the HR manager are written once", () => {
  it("is what the draft's switches and the Start dialog both say", () => {
    expect(APPRAISE_OWNER_LABEL).toBe("Appraise the Owner in this period");
    expect(APPRAISE_HR_MANAGER_LABEL).toBe(
      "Appraise the HR manager in this period",
    );
    expect(LEFT_OUT_HELP).toMatch(
      /Whoever is left out still appraises their own team/,
    );
  });
});

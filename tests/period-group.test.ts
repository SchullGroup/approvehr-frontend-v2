import { describe, expect, it } from "vitest";
import {
  groupOf,
  groupSentence,
  hasGroup,
  listMeta,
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

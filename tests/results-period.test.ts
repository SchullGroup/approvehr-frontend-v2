import { describe, expect, it } from "vitest";
import type { ApiCycle } from "@/lib/api/performance";
import {
  chooseResultsPeriod,
  resultsPeriods,
} from "@/lib/performance/results-period";

const cycle = (id: string, stage: ApiCycle["stage"]) =>
  ({ id, name: id, stage }) as ApiCycle;

describe("which periods the Results page offers", () => {
  it("leaves out a draft: it has no scores", () => {
    const all = [
      cycle("a", "DRAFT"),
      cycle("b", "SELF"),
      cycle("c", "PUBLISHED"),
    ];
    expect(resultsPeriods(all).map((one) => one.id)).toEqual(["b", "c"]);
  });
});

describe("which period it opens on", () => {
  // The list is newest first, as the server sends it.
  const choices = [
    cycle("running", "MANAGER"),
    cycle("latest-published", "PUBLISHED"),
    cycle("older-published", "PUBLISHED"),
  ];

  it("opens on the latest period whose results were shared, not the one in play", () => {
    expect(chooseResultsPeriod(choices, null)).toBe("latest-published");
  });

  it("opens on the newest running one when none has been shared", () => {
    expect(
      chooseResultsPeriod([cycle("a", "SELF"), cycle("b", "MANAGER")], null),
    ).toBe("a");
  });

  it("opens on the one a link names, if it is on offer", () => {
    expect(chooseResultsPeriod(choices, "older-published")).toBe(
      "older-published",
    );
  });

  it("ignores a link to a period that is not on offer (a draft, an archived one, a stranger's)", () => {
    expect(chooseResultsPeriod(choices, "gone")).toBe("latest-published");
  });

  it("has nothing to open on when there is no period", () => {
    expect(chooseResultsPeriod([], null)).toBeNull();
    expect(chooseResultsPeriod([], "anything")).toBeNull();
  });
});

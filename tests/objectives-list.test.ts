import { describe, expect, it } from "vitest";
import type { ApiGoal } from "@/lib/api/performance";
import {
  departmentChoices,
  groupObjectives,
  listFacts,
  matchesNarrow,
  sortObjectives,
  standingWords,
} from "@/app/(app)/performance/kpis/list";
import { readView, viewHref } from "@/app/(app)/performance/kpis/view";
import { takesReadings } from "@/app/(app)/performance/goal-facts";

/**
 * The Objectives list, as decisions about data.
 *
 * - One status word an objective: where the agreement is until it is agreed, how
 *   it is going after. "On track" is never said of one nothing was read for
 *   (F14), nor of one that is not agreed.
 * - Every department's objectives can be searched and sorted, and the whole view
 *   is an address.
 */

const target = (over: Record<string, unknown> = {}) =>
  ({
    id: "kr",
    label: "Offers",
    kind: "NUMBER",
    unit: null,
    startValue: "0",
    targetValue: "10",
    currentValue: "4",
    percent: 40,
    met: false,
    lowerIsBetter: false,
    lastReadAt: "2026-11-02T09:00:00.000Z",
    ...over,
  }) as unknown as ApiGoal["keyResults"][number];

const goal = (id: string, over: Partial<ApiGoal> = {}): ApiGoal =>
  ({
    id,
    title: id,
    ownerId: "ada",
    ownerName: "Ada Eze",
    departmentId: null,
    departmentName: null,
    level: "personal",
    companyWide: false,
    status: "ON_TRACK",
    progress: 0,
    measuredProgress: 40,
    keyResults: [target()],
    approval: "AGREED",
    approvalLabel: "Agreed",
    updatedAt: "2026-11-01T00:00:00.000Z",
    ...over,
  }) as ApiGoal;

const said = (over: Partial<ApiGoal>) => standingWords(goal("g", over)).words;
const unread = { keyResults: [target({ lastReadAt: null })] };

describe("the one status word", () => {
  it("is the agreement until it is agreed, whatever has been read", () => {
    expect(said({ approval: "DRAFT", approvalLabel: "Draft" })).toBe("Draft");
    expect(
      said({ approval: "NEEDS_REVISION", approvalLabel: "Sent back" }),
    ).toBe("Declined");
    expect(
      said({ approval: "AWAITING_APPROVAL", approvalLabel: "Waiting" }),
    ).toBe("Waiting");
  });

  it("is not On track when nothing has been read, or there is nothing to read", () => {
    expect(said(unread)).toBe("Agreed");
    expect(said({ keyResults: [], measuredProgress: null })).toBe("Agreed");
  });

  it("is how it is going once it is agreed and read, or somebody set it", () => {
    expect(said({})).toBe("On track");
    expect(said({ status: "AT_RISK", ...unread })).toBe("At risk");
    expect(said({ status: "OFF_TRACK", ...unread })).toBe("Off track");
    expect(said({ status: "DONE" })).toBe("Done");
  });

  it("takes no reading once it was declined (F13)", () => {
    expect(takesReadings({ approval: "NEEDS_REVISION" })).toBe(false);
    expect(takesReadings({ approval: "REJECTED" })).toBe(false);
    expect(takesReadings({ approval: "DRAFT" })).toBe(true);
    expect(takesReadings({ approval: "AGREED" })).toBe(true);
  });
});

describe("the line of facts", () => {
  it("says how many, and only the readings that are not nought", () => {
    const words = (goals: ApiGoal[]) =>
      listFacts(goals).map((fact) => fact.words);
    expect(words([])).toEqual([]);
    expect(words([goal("a")])).toEqual(["1 objective", "1 on track"]);
    expect(
      words([
        goal("a"),
        goal("b", { status: "AT_RISK" }),
        goal("c", { status: "OFF_TRACK" }),
        goal("d", { status: "DONE" }),
        goal("e", { approval: "DRAFT", approvalLabel: "Draft" }),
      ]),
    ).toEqual(["5 objectives", "1 on track", "2 behind", "1 done", "1 draft"]);
  });

  it("each reading narrows to exactly what it counted", () => {
    const goals = [
      goal("a"),
      goal("b", { status: "AT_RISK" }),
      goal("c", unread),
    ];
    for (const fact of listFacts(goals)) {
      if (!fact.narrow) continue;
      const kept = goals.filter((one) => matchesNarrow(one, fact.narrow!));
      expect(fact.words.startsWith(String(kept.length))).toBe(true);
    }
  });
});

describe("sorting", () => {
  const goals = [
    goal("b", { measuredProgress: 80, ownerName: "Zed" }),
    goal("a", { measuredProgress: 20, ownerName: "Ada" }),
    goal("c", { ...unread, measuredProgress: 0, status: "OFF_TRACK" }),
  ];
  const order = (by: Parameters<typeof sortObjectives>[1]) =>
    sortObjectives(goals, by).map((one) => one.id);

  it("puts what nobody has read below a real figure", () => {
    expect(order({ by: "progress", order: "asc" })).toEqual(["c", "a", "b"]);
    expect(order({ by: "progress", order: "desc" })).toEqual(["b", "a", "c"]);
  });

  it("puts what needs attention first by status, and names A to Z", () => {
    expect(order({ by: "status", order: "asc" })[0]).toBe("c");
    expect(order({ by: "owner", order: "asc" })[0]).toBe("a");
  });
});

describe("the groups", () => {
  const owners = new Map<string, string | null>([
    ["ada", "fin"],
    ["bola", null],
  ]);
  const departments = [
    { id: "sales", name: "Sales" },
    { id: "fin", name: "Finance" },
  ];
  const goals = [
    goal("personal"),
    goal("nowhere", { ownerId: "bola" }),
    goal("shared", {
      ownerId: null,
      ownerName: null,
      level: "department",
      departmentId: "sales",
    }),
    goal("company", { ownerId: null, ownerName: null, level: "company" }),
  ];

  it("files a personal one under its owner's department, and each exactly once", () => {
    expect(
      groupObjectives(goals, { owners, departments, meId: null }).map((one) => [
        one.name,
        one.goals.map((each) => each.id),
      ]),
    ).toEqual([
      ["Whole company", ["company"]],
      ["Finance", ["personal"]],
      ["Sales", ["shared"]],
      ["No department", ["nowhere"]],
    ]);
  });

  it("puts the reader's own first, beside their team's", () => {
    const [first] = groupObjectives(goals, {
      owners,
      departments,
      meId: "ada",
    });
    expect(first).toMatchObject({ name: "Yours" });
  });

  it("offers only departments that have one", () => {
    expect(departmentChoices([goal("personal")], owners, departments)).toEqual([
      { key: "fin", name: "Finance" },
    ]);
  });
});

describe("the address", () => {
  it("holds the whole view, and reads back the same", () => {
    const href = viewHref({
      scope: "team",
      department: "fin",
      narrow: "behind",
      search: "bank",
      sort: { by: "progress", order: "desc" },
    });
    expect(href).toBe(
      "/performance/kpis?scope=team&department=fin&status=behind&q=bank&sort=progress.desc",
    );
    expect(viewHref(readView(new URLSearchParams(href.split("?")[1])))).toBe(
      href,
    );
  });

  it("ignores what it does not know", () => {
    expect(
      viewHref(
        readView(new URLSearchParams("scope=x&status=toString&sort=rm.-rf")),
      ),
    ).toBe("/performance/kpis");
  });
});

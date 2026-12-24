import { describe, expect, it } from "vitest";
import {
  openInOrder,
  ownPeriods,
  ownProgress,
  teamRows,
  teamStep,
  yourSteps,
} from "@/app/(app)/performance/overview/steps";
import type { ApiCycle, ApiGoal, ApiReview } from "@/lib/api/performance";

/**
 * What the Performance page puts first, and in what order the rest comes.
 *
 * The rules are pure, so they are pinned here once and the screen's own test only
 * proves that each reader is shown them.
 */

const TODAY = "2026-12-23";

const review = (over: Partial<ApiReview> = {}): ApiReview =>
  ({
    id: "r1",
    cycleId: "c1",
    cycleName: "Q3 2026",
    cycleStage: "SELF",
    dueDate: "2027-01-14",
    kind: "SELF",
    subjectId: "me",
    subjectName: "Chidi Nwosu",
    authorId: "me",
    authorName: "Chidi Nwosu",
    rating: null,
    submitted: false,
    answerCount: 0,
    finalised: false,
    finalisedAt: null,
    acknowledged: false,
    disputed: false,
    ...over,
  }) as ApiReview;

const period = (over: Partial<ApiCycle> = {}): ApiCycle =>
  ({
    id: "c1",
    name: "Q3 2026",
    stage: "SELF",
    dueDate: "2027-01-14",
    ...over,
  }) as ApiCycle;

const nothing = {
  owed: [],
  toAnswer: [],
  rounds: [],
  toSend: [],
  toAgree: 0,
  today: TODAY,
};

describe("the reader's own steps", () => {
  it("is empty when nothing is waiting", () => {
    expect(yourSteps(nothing)).toEqual([]);
  });

  it("opens on the self-appraisal due soonest, then HR, then a score to answer, then objectives", () => {
    const steps = yourSteps({
      ...nothing,
      owed: [
        review({ id: "late", dueDate: "2027-02-01" }),
        review({ id: "soon", dueDate: "2027-01-02" }),
        review({ id: "peer", kind: "PEER", subjectName: "Ngozi Eze" }),
      ],
      rounds: [{ id: "h1", cycleName: "Q3 2026", reference: "RR-1" }],
      toAnswer: [review({ id: "done", finalised: true })],
      toSend: [{ title: "Close the month in 3 days" } as ApiGoal],
      toAgree: 2,
    });
    expect(steps.map((step) => step.id)).toEqual([
      "soon",
      "late",
      "h1",
      "done",
      "to-agree",
      "peer",
      "to-send",
    ]);
    expect(steps[0]).toMatchObject({
      title: "Write your self-appraisal",
      about: "Q3 2026",
      facts: ["Due 2 Jan 2027"],
      action: "Start",
      href: "/performance/reviews/soon/answer",
    });
    expect(steps.at(-1)?.facts).toEqual(["Close the month in 3 days"]);
  });

  it("says Continue once something is answered, and Was due once the day has gone", () => {
    const [step] = yourSteps({
      ...nothing,
      owed: [review({ answerCount: 3, dueDate: "2026-12-08" })],
    });
    expect(step?.title).toBe("Finish your self-appraisal");
    expect(step?.action).toBe("Continue");
    expect(step?.facts).toEqual(["Was due 8 Dec 2026"]);
  });

  it("names who appraises them next, for that period only", () => {
    const steps = yourSteps({
      ...nothing,
      owed: [review(), review({ id: "r2", cycleId: "c2" })],
      appraisers: { cycleId: "c1", names: ["Adaeze Okonkwo"] },
    });
    expect(steps[0]?.facts).toContain("Then Adaeze Okonkwo appraises you");
    expect(steps[1]?.facts.join(" ")).not.toContain("Adaeze");
  });

  it("carries the server's reason a form cannot be sent, word for word", () => {
    const [step] = yourSteps({
      ...nothing,
      owed: [review({ sendBlockedBy: "The period has not started." })],
    });
    expect(step?.blocked).toBe("The period has not started.");
  });
});

describe("a manager's team", () => {
  const form = (id: string, name: string, over: Partial<ApiReview> = {}) =>
    review({ id, kind: "MANAGER", subjectId: id, subjectName: name, ...over });
  const rows = (stage: ApiCycle["stage"], over = {}) =>
    teamRows({
      period: { id: "c1", stage },
      owed: [],
      written: [],
      progress: null,
      answeredOf: () => null,
      ...over,
    });

  it("puts who can be written about first and who is waiting on their own last", () => {
    const list = rows("MANAGER", {
      owed: [
        form("z", "Zainab"),
        form("a", "Aisha", { answerCount: 2 }),
        form("l", "Lami"),
      ],
      written: [form("w", "Wale", { submitted: true })],
      progress: [
        {
          employeeId: "l",
          locked: true,
          lockedReason: "Lami has not sent hers.",
        },
      ],
      answeredOf: (id: string) => (id === "a" ? "2 of 9 answered" : null),
    });
    expect(list.map((row) => [row.name, row.standing])).toEqual([
      ["Aisha", "started"],
      ["Zainab", "to-write"],
      ["Lami", "locked"],
      ["Wale", "sent"],
    ]);
    expect(list[0]?.progress).toBe("2 of 9 answered");
    expect(list[2]?.why).toBe("Lami has not sent hers.");
  });

  it("leaves out another period's forms", () => {
    expect(
      rows("MANAGER", { owed: [form("a", "Aisha", { cycleId: "c2" })] }),
    ).toEqual([]);
  });

  it("asks for a score to be made final only once the period is at that point", () => {
    const written = [form("w", "Wale", { submitted: true })];
    expect(rows("MANAGER", { written })[0]?.standing).toBe("sent");
    expect(rows("CALIBRATION", { written })[0]?.standing).toBe("to-finalise");
  });

  it("never reads silence as agreement: final and unanswered is neither acknowledged nor disputed", () => {
    const written = [
      form("f", "Femi", { submitted: true, finalised: true }),
      form("d", "Dayo", { submitted: true, finalised: true, disputed: true }),
      form("k", "Kemi", {
        submitted: true,
        finalised: true,
        acknowledged: true,
      }),
    ];
    expect(
      rows("CALIBRATION", { written }).map((row) => [row.name, row.standing]),
    ).toEqual([
      ["Dayo", "disputed"],
      ["Femi", "final"],
      ["Kemi", "acknowledged"],
    ]);
  });

  it("leads with the count and starts with the first person", () => {
    const list = rows("MANAGER", {
      owed: [form("z", "Zainab Salami"), form("a", "Aisha Nwankwo")],
    });
    expect(teamStep(period(), list, TODAY)).toMatchObject({
      title: "2 people are waiting for your appraisal",
      action: "Start with Aisha",
      href: "/performance/reviews/a/answer",
    });
    expect(teamStep(period(), list.slice(0, 1), TODAY)).toMatchObject({
      title: "Appraise Aisha Nwankwo",
      action: "Start",
    });
  });

  it("then leads with the scores to make final, and with nothing once they are", () => {
    const list = rows("CALIBRATION", {
      written: [form("w", "Wale Ade", { submitted: true })],
    });
    expect(teamStep(period(), list, TODAY)?.title).toBe(
      "Make Wale Ade's score final",
    );
    expect(teamStep(period(), [], TODAY)).toBeNull();
  });
});

describe("the company's periods", () => {
  it("leads with the running one due soonest, then a draft, and never a published one", () => {
    const list = [
      period({ id: "draft", stage: "DRAFT", dueDate: "2026-12-30" }),
      period({ id: "later", stage: "MANAGER", dueDate: "2027-03-01" }),
      period({ id: "soon", stage: "SELF", dueDate: "2027-01-01" }),
      period({ id: "old", stage: "PUBLISHED", dueDate: "2026-01-01" }),
    ];
    expect(openInOrder(list).map((one) => one.id)).toEqual([
      "soon",
      "later",
      "draft",
    ]);
  });
});

describe("the reader's own record", () => {
  it("is one row for each period, opening what was written about them", () => {
    const rows = ownPeriods(
      [
        review({ id: "own", submitted: true }),
        review({
          id: "mgr",
          kind: "MANAGER",
          submitted: true,
          finalised: true,
        }),
        review({ id: "only", cycleId: "c2", cycleName: "Q4", submitted: true }),
        review({ id: "unsent", cycleId: "c3" }),
      ],
      { cycleId: "c2", names: ["Adaeze Okonkwo"] },
    );
    expect(rows.map((row) => [row.name, row.href, row.waitingFor])).toEqual([
      ["Q3 2026", "/performance/reviews/mgr", []],
      ["Q4", "/performance/reviews/only", ["Adaeze Okonkwo"]],
    ]);
    expect(rows[0]?.own?.id).toBe("own");
  });
});

describe("how far their own appraisal has got", () => {
  const facts = { owed: [], aboutMe: [], answered: null, waitingFor: null };
  const own = review({ submitted: true });
  const theirs = (over: Partial<ApiReview> = {}) =>
    review({ id: "m", kind: "MANAGER", submitted: true, ...over });
  const full = { done: 1, of: 1 };

  it("follows what they have written, not where HR has moved the period to", () => {
    const { stage, counts } = ownProgress("c1", {
      ...facts,
      owed: [review()],
      answered: { done: 3, of: 12 },
    });
    expect(stage).toBe("SELF");
    expect(counts.self).toEqual({ done: 3, of: 12 });
    expect(counts.manager.done).toBe(0);
    /* Not told how many are answered is none, never all of them. */
    expect(
      ownProgress("c1", { ...facts, owed: [review()] }).counts.self,
    ).toEqual({ done: 0, of: 1 });
  });

  it("is with whoever still has to write about them once theirs is sent", () => {
    const at = ownProgress("c1", { ...facts, aboutMe: [own], waitingFor: 2 });
    expect(at.stage).toBe("MANAGER");
    expect(at.counts.self).toEqual(full);
    expect(at.counts.manager).toEqual({ done: 0, of: 2 });
  });

  it("is full only once they have answered a final score", () => {
    const final = ownProgress("c1", {
      ...facts,
      aboutMe: [own, theirs({ finalised: true })],
    });
    expect(final.stage).toBe("PUBLISHED");
    expect(final.counts.finalised).toEqual(full);
    expect(final.counts.acknowledged.done).toBe(0);
    expect(
      ownProgress("c1", {
        ...facts,
        aboutMe: [own, theirs({ finalised: true, acknowledged: true })],
      }).counts.acknowledged,
    ).toEqual(full);
  });
});

import { describe, expect, it } from "vitest";
import type { ApiReview } from "@/lib/api/performance";
import {
  calibrationLine,
  objectivesLine,
  peerWords,
  reviewLines,
  reviewStatus,
  signOffStat,
  stageName,
} from "@/lib/performance/person-period";

/**
 * One person's appraisal in one period, in words: which forms were written about
 * them and in what order, where the sign-off stands, and the one line each for a
 * moved score and for their objectives.
 */

const review = (over: Record<string, unknown>): ApiReview =>
  ({
    id: "r",
    kind: "MANAGER",
    authorName: "Chidi Eze",
    submitted: false,
    submittedAt: null,
    finalised: false,
    acknowledged: false,
    disputed: false,
    rating: null,
    summary: null,
    employeeComment: null,
    ...over,
  }) as unknown as ApiReview;

describe("the words for a form", () => {
  it("says not sent, sent, final, acknowledged and disputed, strongest last fact first", () => {
    expect(
      reviewStatus({
        kind: "MANAGER",
        submitted: false,
        finalised: false,
        acknowledged: false,
        disputed: false,
      }),
    ).toBe("Not sent");
    expect(
      reviewStatus({
        kind: "MANAGER",
        submitted: true,
        finalised: false,
        acknowledged: false,
        disputed: false,
      }),
    ).toBe("Sent");
    expect(
      reviewStatus({
        kind: "MANAGER",
        submitted: true,
        finalised: true,
        acknowledged: false,
        disputed: false,
      }),
    ).toBe("Final");
    expect(
      reviewStatus({
        kind: "MANAGER",
        submitted: true,
        finalised: true,
        acknowledged: true,
        disputed: false,
      }),
    ).toBe("Acknowledged");
    expect(
      reviewStatus({
        kind: "MANAGER",
        submitted: true,
        finalised: true,
        acknowledged: false,
        disputed: true,
      }),
    ).toBe("Disputed");
  });

  it("never gives a self-review a sign-off state", () => {
    expect(
      reviewStatus({
        kind: "SELF",
        submitted: true,
        finalised: true,
        acknowledged: true,
        disputed: false,
      }),
    ).toBe("Sent");
  });
});

describe("ordering the forms", () => {
  it("lists their own first, then each appraiser by name", () => {
    const { lines } = reviewLines([
      review({ id: "m2", authorName: "Zara", kind: "MANAGER" }),
      review({ id: "self", kind: "SELF", authorName: "Ada Obi" }),
      review({ id: "m1", authorName: "Bola", kind: "MANAGER" }),
    ]);
    expect(lines.map((l) => l.id)).toEqual(["self", "m1", "m2"]);
    expect(lines.map((l) => l.form)).toEqual([
      "Self-appraisal",
      "Manager appraisal",
      "Manager appraisal",
    ]);
  });

  it("counts peer feedback and names nobody", () => {
    const { lines, peers } = reviewLines([
      review({ id: "p1", kind: "PEER", authorName: null, submitted: true }),
      review({ id: "p2", kind: "PEER", authorName: null, submitted: false }),
      review({ id: "p3", kind: "PEER", authorName: null, submitted: true }),
    ]);
    expect(lines).toEqual([]);
    expect(peers).toEqual({ asked: 3, sent: 2 });
    expect(peerWords(peers!)).toBe("2 of 3 sent");
  });

  it("has no peer line when there is no peer feedback", () => {
    expect(reviewLines([review({})]).peers).toBeNull();
  });

  it("carries the closing note and the reply, and treats spaces as nothing", () => {
    const { lines } = reviewLines([
      review({
        id: "m",
        summary: "Great year.",
        employeeComment: "I agree.",
        submitted: true,
        finalised: true,
        acknowledged: true,
      }),
      review({
        id: "m2",
        authorName: "Zed",
        summary: "   ",
        employeeComment: "",
      }),
    ]);
    expect(lines[0]).toMatchObject({
      note: "Great year.",
      response: "I agree.",
      responseKind: "acknowledged",
    });
    expect(lines[1]).toMatchObject({
      note: null,
      response: null,
      responseKind: null,
    });
  });

  it("tells a dispute from an acknowledgement", () => {
    const { lines } = reviewLines([
      review({ employeeComment: "Not fair.", disputed: true, finalised: true }),
    ]);
    expect(lines[0]?.responseKind).toBe("disputed");
  });

  it("gives a date only to a form that was sent", () => {
    const { lines } = reviewLines([
      review({
        id: "a",
        authorName: "A",
        submitted: true,
        submittedAt: "2026-11-05T10:00:00.000Z",
      }),
      review({ id: "b", authorName: "B" }),
    ]);
    expect(lines[0]?.sentOn).toBe("5 Nov 2026");
    expect(lines[1]?.sentOn).toBeNull();
  });
});

describe("sign-off, a moved score and objectives", () => {
  const base = {
    reviewId: "r",
    submitted: true,
    finalised: false,
    finalisedAt: null,
    acknowledged: false,
    acknowledgedAt: null,
    disputed: false,
    disputedAt: null,
    employeeComment: null,
  };

  it("puts the strongest fact first, with its day", () => {
    expect(
      signOffStat({
        ...base,
        disputed: true,
        disputedAt: "2026-11-09T09:00:00Z",
      }),
    ).toEqual({ value: "Disputed", hint: "On 9 Nov 2026" });
    expect(
      signOffStat({
        ...base,
        acknowledged: true,
        finalised: true,
        acknowledgedAt: "2026-11-08T09:00:00Z",
      }),
    ).toEqual({ value: "Acknowledged", hint: "On 8 Nov 2026" });
    expect(
      signOffStat({
        ...base,
        finalised: true,
        finalisedAt: "2026-11-07T09:00:00Z",
      }),
    ).toEqual({ value: "Final", hint: "Made final on 7 Nov 2026" });
    expect(signOffStat(base)).toEqual({ value: "Written", hint: null });
  });

  it("says nothing where nothing was written", () => {
    expect(signOffStat({ ...base, submitted: false })).toBeNull();
  });

  it("explains a moved score by where it started, where it ended, who and why", () => {
    const line = calibrationLine({
      cycleId: "c",
      employeeId: "e",
      originalBp: 5000,
      calibratedBp: 7500,
      reason: "Carried the launch.",
      calibratedAt: "2026-11-20T10:00:00Z",
      calibratedByName: "Fatima Bello",
    });
    expect(line).toBe(
      "Moved from 3.0 to 4.0 by Fatima Bello on 20 Nov 2026. Carried the launch.",
    );
    expect(calibrationLine(null)).toBeNull();
  });

  it("still says a score was moved to nothing", () => {
    expect(
      calibrationLine({
        cycleId: "c",
        employeeId: "e",
        originalBp: 5000,
        calibratedBp: 0,
        reason: "x",
        calibratedAt: "2026-11-20T10:00:00Z",
        calibratedByName: null,
      }),
    ).toBe("Moved from 3.0 to 1.0 on 20 Nov 2026. x");
  });

  it("counts objectives agreed and the ones that are not yet", () => {
    expect(
      objectivesLine({
        agreed: 3,
        awaitingApproval: 1,
        draft: 1,
        needsRevision: 0,
        measured: 0,
      }),
    ).toEqual({ value: "3 agreed", hint: "2 not agreed yet" });
    expect(
      objectivesLine({
        agreed: 1,
        awaitingApproval: 0,
        draft: 0,
        needsRevision: 0,
        measured: 0,
      }),
    ).toEqual({ value: "1 agreed", hint: null });
    expect(
      objectivesLine({
        agreed: 0,
        awaitingApproval: 0,
        draft: 0,
        needsRevision: 0,
        measured: 0,
      }).value,
    ).toBe("0 agreed");
  });

  it("names every stage", () => {
    expect(stageName("DRAFT")).toBe("Not started");
    expect(stageName("SELF")).toBe("Self-appraisal");
    expect(stageName("MANAGER")).toBe("Manager appraisal");
    expect(stageName("CALIBRATION")).toBe("Score review");
    expect(stageName("PUBLISHED")).toBe("Published");
  });
});

import { describe, expect, it } from "vitest";
import type { ApiAppraiserMap, ApiScoreRow } from "@/lib/api/performance";
import {
  appraiserCsv,
  appraiserRows,
  filterAppraisers,
  sortAppraisers,
} from "@/lib/performance/appraiser-table";

/**
 * The appraisers table: who wrote appraisals in a period, what they sent and how
 * their people came out.
 *
 * The two averages are the only arithmetic, and the rules are the ones that make a
 * mean honest: over what exists, never over a nought, and last when sorted if there
 * is nothing to average.
 */

const appraiser = (over: Record<string, unknown>) => ({
  assignmentId: "a",
  appraiserId: "m1",
  appraiserName: "Chidi Eze",
  jobTitle: "Head of Finance",
  role: "LINE_MANAGER",
  roleLabel: "Line manager",
  weightBp: 10_000,
  note: null,
  reviewId: "r",
  submitted: true,
  rating: 4,
  unavailable: false,
  ...over,
});

const subject = (id: string, name: string, appraisers: unknown[]) => ({
  employeeId: id,
  employeeName: name,
  jobTitle: "Analyst",
  departmentId: "d1",
  departmentName: "Finance",
  lineManagerId: null,
  lineManagerName: null,
  appraisers,
  totalWeightBp: 10_000,
  submittedWeightBp: 10_000,
  weightedRating: null,
  exceptions: [],
});

const map = (rows: unknown[], started = true) =>
  ({
    cycleId: "c",
    cycleName: "H2",
    stage: "MANAGER",
    started,
    rows,
    counts: {
      people: rows.length,
      simple: 0,
      multiAppraiser: 0,
      unassigned: 0,
      blockers: 0,
      warnings: 0,
    },
  }) as unknown as ApiAppraiserMap;

const score = (
  id: string,
  out: number | null,
  over: Record<string, unknown> = {},
) =>
  ({
    employeeId: id,
    scoreBp: out === null ? null : 5000,
    scoreOutOf5: out,
    band: out === null ? null : "MEETS",
    bandLabel: out === null ? null : "Meets Expectations",
    signOff: {
      reviewId: "r",
      submitted: true,
      finalised: false,
      finalisedAt: null,
      acknowledged: false,
      acknowledgedAt: null,
      disputed: false,
      disputedAt: null,
      employeeComment: null,
    },
    ...over,
  }) as unknown as ApiScoreRow;

const words = (row: ApiScoreRow) =>
  row.scoreOutOf5 === null ? null : `${String(row.scoreOutOf5)}`;

describe("grouping the map by appraiser", () => {
  const rows = appraiserRows(
    map([
      subject("e1", "Ada", [appraiser({ rating: 4 })]),
      subject("e2", "Bayo", [appraiser({ rating: 2, reviewId: "r2" })]),
      subject("e3", "Cele", [
        appraiser({ submitted: false, rating: null, reviewId: "r3" }),
      ]),
      subject("e4", "Dayo", [
        appraiser({
          appraiserId: "m2",
          appraiserName: "Femi Ola",
          jobTitle: "HR",
          rating: null,
          submitted: false,
        }),
      ]),
    ]),
    [score("e1", 4), score("e2", 2), score("e3", null), score("e4", 3)],
    words,
  );

  it("makes one row for each appraiser with their people", () => {
    expect(rows.map((r) => r.name).sort()).toEqual(["Chidi Eze", "Femi Ola"]);
    const chidi = rows.find((r) => r.appraiserId === "m1")!;
    expect(chidi.people.map((p) => p.name)).toEqual(["Ada", "Bayo", "Cele"]);
    expect(chidi.of).toBe(3);
    expect(chidi.sent).toBe(2);
  });

  it("averages only the ratings that were sent and given, and says how many", () => {
    const chidi = rows.find((r) => r.appraiserId === "m1")!;
    expect(chidi.averageRating).toBe(3);
    expect(chidi.ratedCount).toBe(2);
  });

  it("averages only the people who have a score, and says how many", () => {
    const chidi = rows.find((r) => r.appraiserId === "m1")!;
    expect(chidi.averageScore).toBe(3);
    expect(chidi.scoredCount).toBe(2);
  });

  it("is null, never a nought, where nothing was rated or scored", () => {
    const femi = rows.find((r) => r.appraiserId === "m2")!;
    expect(femi.averageRating).toBeNull();
    expect(femi.ratedCount).toBe(0);
  });

  it("counts a form as final only once it is made final, not when it is only written", () => {
    const final = appraiserRows(
      map([
        subject("e1", "Ada", [appraiser({})]),
        subject("e2", "Bayo", [appraiser({})]),
      ]),
      [
        score("e1", 4, {
          signOff: {
            reviewId: "r",
            submitted: true,
            finalised: true,
            finalisedAt: null,
            acknowledged: false,
            acknowledgedAt: null,
            disputed: false,
            disputedAt: null,
            employeeComment: null,
          },
        }),
        score("e2", 4),
      ],
      words,
    );
    expect(final[0]?.final).toBe(1);
  });

  it("has no score on a person when the register could not be read", () => {
    const noRegister = appraiserRows(
      map([subject("e1", "Ada", [appraiser({})])]),
      null,
      words,
    );
    expect(noRegister[0]?.people[0]?.score).toBeNull();
    expect(noRegister[0]?.averageScore).toBeNull();
  });

  it("rounds an average to one decimal", () => {
    const r = appraiserRows(
      map([
        subject("e1", "A", [appraiser({ rating: 4 })]),
        subject("e2", "B", [appraiser({ rating: 3 })]),
        subject("e3", "C", [appraiser({ rating: 3 })]),
      ]),
      null,
      words,
    );
    expect(r[0]?.averageRating).toBe(3.3);
  });
});

describe("searching and sorting", () => {
  const rows = appraiserRows(
    map([
      subject("e1", "Ada", [appraiser({ rating: 5 })]),
      subject("e2", "Bayo", [
        appraiser({
          appraiserId: "m2",
          appraiserName: "Femi Ola",
          jobTitle: "HR",
          rating: null,
          submitted: false,
        }),
      ]),
      subject("e3", "Cele", [
        appraiser({
          appraiserId: "m3",
          appraiserName: "Ngozi K",
          jobTitle: "Ops",
          rating: 2,
        }),
      ]),
    ]),
    [score("e1", 4), score("e2", null), score("e3", 2)],
    words,
  );

  it("searches the appraiser, their job title and the people they appraise", () => {
    const names = (q: string) => filterAppraisers(rows, q).map((r) => r.name);
    expect(names("femi")).toEqual(["Femi Ola"]);
    expect(names("OPS")).toEqual(["Ngozi K"]);
    expect(names("ada")).toEqual(["Chidi Eze"]);
    expect(names("")).toHaveLength(3);
  });

  it("puts an appraiser with nothing to sort on last in both directions", () => {
    const by = (order: "asc" | "desc") =>
      sortAppraisers(rows, "rating", order).map((r) => r.name);
    expect(by("asc")).toEqual(["Ngozi K", "Chidi Eze", "Femi Ola"]);
    expect(by("desc")).toEqual(["Chidi Eze", "Ngozi K", "Femi Ola"]);
  });

  it("sorts by name", () => {
    expect(sortAppraisers(rows, "name", "asc").map((r) => r.name)).toEqual([
      "Chidi Eze",
      "Femi Ola",
      "Ngozi K",
    ]);
  });
});

describe("the file", () => {
  it("writes a row for each appraiser and an empty cell for an average with nothing behind it", () => {
    const rows = appraiserRows(
      map([
        subject("e1", "Ada", [appraiser({ rating: 4 })]),
        subject("e2", "Bayo", [
          appraiser({
            appraiserId: "m2",
            appraiserName: "Femi Ola",
            jobTitle: "HR",
            rating: null,
            submitted: false,
          }),
        ]),
      ]),
      [score("e1", 4), score("e2", null)],
      words,
    );
    const lines = appraiserCsv(sortAppraisers(rows, "name", "asc"))
      .replace("﻿", "")
      .trim()
      .split("\r\n");
    expect(lines[0]).toBe(
      "Appraiser,Job title,People,Reviews sent,Reviews final,Average overall rating,Average score out of 5",
    );
    expect(lines[1]).toBe("Chidi Eze,Head of Finance,1,1,0,4.0,4.0");
    expect(lines[2]).toBe("Femi Ola,HR,1,0,0,,");
  });

  it("stops an appraiser's name opening as a formula", () => {
    const rows = appraiserRows(
      map([subject("e1", "Ada", [appraiser({ appraiserName: "=1+1" })])]),
      null,
      words,
    );
    expect(appraiserCsv(rows)).toContain("'=1+1");
  });
});

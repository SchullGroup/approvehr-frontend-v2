import { describe, expect, it } from "vitest";
import type { ApiParticipant, ApiScoreRow } from "@/lib/api/performance";
import {
  NO_FILTERS,
  appliedCount,
  fileStem,
  filterPeople,
  managerWords,
  peopleCsv,
  personRows,
  selfWords,
  sortPeople,
  signOffOf,
} from "@/lib/performance/period-table";

/**
 * The rows of the period's people table: joined from the two reads the period page
 * already holds, filtered, sorted and written out as a file.
 *
 * The rules worth a test are the ones a plausible edit would break: that a person
 * nothing was recorded for is never a nought (not in the order, not in a filter, not
 * in the file), that a name cannot run as a formula when somebody opens the export,
 * and that the file is the rows as they are narrowed.
 */

const participant = (over: Partial<ApiParticipant> = {}): ApiParticipant => ({
  employeeId: "e1",
  employeeName: "Ada Obi",
  departmentId: "d1",
  self: { reviewId: "r-self", submitted: true },
  managers: [
    {
      reviewId: "r-m1",
      submitted: true,
      finalised: true,
      managerName: "Chidi Eze",
      rating: 4,
    },
  ],
  peers: { asked: 0, answered: 0 },
  ...over,
});

const scored = (over: Record<string, unknown> = {}): ApiScoreRow =>
  ({
    employeeId: "e1",
    employeeName: "Ada Obi",
    jobTitle: "Analyst",
    departmentId: "d1",
    departmentName: "Finance",
    scoreBp: 7500,
    scoreOutOf5: 4,
    band: "EXCEEDS",
    bandLabel: "Exceeds Expectations",
    signOff: {
      reviewId: "r-m1",
      submitted: true,
      finalised: true,
      finalisedAt: null,
      acknowledged: false,
      acknowledgedAt: null,
      disputed: false,
      disputedAt: null,
      employeeComment: null,
    },
    ...over,
  }) as unknown as ApiScoreRow;

const dept = (id: string | null) =>
  id === "d1" ? "Finance" : id === "d2" ? "Sales" : null;

const everyone = () =>
  personRows(
    [
      participant(),
      participant({
        employeeId: "e2",
        employeeName: "Bayo Ade",
        departmentId: "d2",
        self: { reviewId: "r2", submitted: false },
        managers: [
          {
            reviewId: "m2",
            submitted: false,
            finalised: false,
            managerName: "Chidi Eze",
            rating: null,
          },
        ],
      }),
      participant({
        employeeId: "e3",
        employeeName: "Zainab Musa",
        departmentId: null,
        self: null,
        managers: [],
      }),
    ],
    [
      scored(),
      scored({
        employeeId: "e2",
        employeeName: "Bayo Ade",
        jobTitle: "Rep",
        departmentId: "d2",
        departmentName: "Sales",
        scoreBp: 4000,
        scoreOutOf5: 3,
        band: "MEETS",
        bandLabel: "Meets Expectations",
        signOff: {
          reviewId: null,
          submitted: false,
          finalised: false,
          finalisedAt: null,
          acknowledged: false,
          acknowledgedAt: null,
          disputed: false,
          disputedAt: null,
          employeeComment: null,
        },
      }),
      scored({
        employeeId: "e3",
        employeeName: "Zainab Musa",
        jobTitle: "Intern",
        departmentId: null,
        departmentName: null,
        scoreBp: null,
        scoreOutOf5: null,
        band: null,
        bandLabel: null,
        signOff: {
          reviewId: null,
          submitted: false,
          finalised: false,
          finalisedAt: null,
          acknowledged: false,
          acknowledgedAt: null,
          disputed: false,
          disputedAt: null,
          employeeComment: null,
        },
      }),
    ],
    dept,
  );

describe("joining the two reads", () => {
  it("takes the score, band and sign-off from the register, and the forms from the participants", () => {
    const [ada] = everyone();
    expect(ada).toMatchObject({
      name: "Ada Obi",
      jobTitle: "Analyst",
      departmentName: "Finance",
      appraisers: ["Chidi Eze"],
      self: "sent",
      manager: { sent: 1, of: 1 },
      owed: 0,
      signOff: "final",
    });
    expect(ada?.score).toMatchObject({
      outOf5: 4,
      bandLabel: "Exceeds Expectations",
    });
  });

  it("counts the forms still to send, and names a department the register does not", () => {
    const rows = personRows(
      [
        participant({
          self: { reviewId: "x", submitted: false },
          managers: [
            {
              reviewId: "y",
              submitted: false,
              finalised: false,
              managerName: "A",
              rating: null,
            },
            {
              reviewId: "z",
              submitted: true,
              finalised: false,
              managerName: "B",
              rating: 3,
            },
          ],
        }),
      ],
      null,
      dept,
    );
    expect(rows[0]?.owed).toBe(2);
    expect(rows[0]?.manager).toEqual({ sent: 1, of: 2 });
    expect(rows[0]?.departmentName).toBe("Finance");
  });

  it("has no score cell at all without a register, and a missing row is not a score of nought", () => {
    const without = personRows([participant()], null, dept);
    expect(without[0]?.score).toBeNull();
    expect(without[0]?.signOff).toBeNull();
    const missing = personRows(
      [participant({ employeeId: "e9" })],
      [scored()],
      dept,
    );
    expect(missing[0]?.score).toEqual({
      words: null,
      outOf5: null,
      band: null,
      bandLabel: null,
    });
  });

  it("reads the sign-off strongest first", () => {
    const base = {
      reviewId: "r",
      submitted: true,
      finalised: true,
      finalisedAt: null,
      acknowledged: true,
      acknowledgedAt: null,
      disputed: false,
      disputedAt: null,
      employeeComment: null,
    };
    expect(signOffOf({ ...base, disputed: true })).toBe("disputed");
    expect(signOffOf(base)).toBe("acknowledged");
    expect(signOffOf({ ...base, acknowledged: false })).toBe("final");
    expect(signOffOf({ ...base, acknowledged: false, finalised: false })).toBe(
      "written",
    );
    expect(
      signOffOf({
        ...base,
        acknowledged: false,
        finalised: false,
        submitted: false,
      }),
    ).toBeNull();
    expect(signOffOf(undefined)).toBeNull();
  });
});

describe("words for a form", () => {
  it("says none, not sent and sent apart", () => {
    expect(selfWords(null)).toBe("None");
    expect(selfWords("waiting")).toBe("Not sent");
    expect(selfWords("sent")).toBe("Sent");
    expect(managerWords(null)).toBe("None");
    expect(managerWords({ sent: 0, of: 2 })).toBe("Not sent");
    expect(managerWords({ sent: 1, of: 2 })).toBe("1 of 2 sent");
    expect(managerWords({ sent: 2, of: 2 })).toBe("Sent");
  });
});

describe("searching and narrowing", () => {
  it("searches name, job title, department and appraiser, ignoring case", () => {
    const rows = everyone();
    const names = (query: string) =>
      filterPeople(rows, { ...NO_FILTERS, query }).map((r) => r.name);
    expect(names("ada")).toEqual(["Ada Obi"]);
    expect(names("INTERN")).toEqual(["Zainab Musa"]);
    expect(names("sales")).toEqual(["Bayo Ade"]);
    expect(names("chidi")).toEqual(["Ada Obi", "Bayo Ade"]);
    expect(names("  ")).toHaveLength(3);
  });

  it("filters by department, including the people with none", () => {
    const rows = everyone();
    expect(
      filterPeople(rows, { ...NO_FILTERS, departmentId: "d2" }).map(
        (r) => r.name,
      ),
    ).toEqual(["Bayo Ade"]);
    expect(
      filterPeople(rows, { ...NO_FILTERS, departmentId: "none" }).map(
        (r) => r.name,
      ),
    ).toEqual(["Zainab Musa"]);
  });

  it("filters by what is still to send", () => {
    const rows = everyone();
    expect(
      filterPeople(rows, { ...NO_FILTERS, progress: "waiting" }).map(
        (r) => r.name,
      ),
    ).toEqual(["Bayo Ade"]);
    expect(
      filterPeople(rows, { ...NO_FILTERS, progress: "complete" }).map(
        (r) => r.name,
      ),
    ).toEqual(["Ada Obi", "Zainab Musa"]);
  });

  it("filters by sign-off, with none its own choice", () => {
    const rows = everyone();
    expect(
      filterPeople(rows, { ...NO_FILTERS, signOff: "final" }).map(
        (r) => r.name,
      ),
    ).toEqual(["Ada Obi"]);
    expect(
      filterPeople(rows, { ...NO_FILTERS, signOff: "none" }).map((r) => r.name),
    ).toEqual(["Bayo Ade", "Zainab Musa"]);
  });

  it("filters by rating, and a person with no score is its own choice, never the lowest band", () => {
    const rows = everyone();
    expect(
      filterPeople(rows, { ...NO_FILTERS, band: "MEETS" }).map((r) => r.name),
    ).toEqual(["Bayo Ade"]);
    expect(
      filterPeople(rows, { ...NO_FILTERS, band: "unscored" }).map(
        (r) => r.name,
      ),
    ).toEqual(["Zainab Musa"]);
    expect(filterPeople(rows, { ...NO_FILTERS, band: "BELOW" })).toEqual([]);
  });

  it("combines filters, and counts the ones that narrow (not the search words)", () => {
    const rows = everyone();
    const f = { ...NO_FILTERS, query: "chidi", progress: "waiting" as const };
    expect(filterPeople(rows, f).map((r) => r.name)).toEqual(["Bayo Ade"]);
    expect(appliedCount(f)).toBe(1);
    expect(appliedCount(NO_FILTERS)).toBe(0);
  });
});

describe("sorting", () => {
  it("sorts by name in either direction", () => {
    const rows = everyone();
    expect(sortPeople(rows, "name", "asc").map((r) => r.name)).toEqual([
      "Ada Obi",
      "Bayo Ade",
      "Zainab Musa",
    ]);
    expect(sortPeople(rows, "name", "desc").map((r) => r.name)).toEqual([
      "Zainab Musa",
      "Bayo Ade",
      "Ada Obi",
    ]);
  });

  it("puts a person with no score last in BOTH directions, never at the bottom end", () => {
    const rows = everyone();
    expect(sortPeople(rows, "score", "asc").map((r) => r.name)).toEqual([
      "Bayo Ade",
      "Ada Obi",
      "Zainab Musa",
    ]);
    expect(sortPeople(rows, "score", "desc").map((r) => r.name)).toEqual([
      "Ada Obi",
      "Bayo Ade",
      "Zainab Musa",
    ]);
  });

  it("falls back to the name on a tie so the order never shuffles", () => {
    const rows = personRows(
      [
        participant({ employeeId: "a", employeeName: "Beta" }),
        participant({ employeeId: "b", employeeName: "Alpha" }),
      ],
      [scored({ employeeId: "a" }), scored({ employeeId: "b" })],
      dept,
    );
    expect(sortPeople(rows, "score", "desc").map((r) => r.name)).toEqual([
      "Alpha",
      "Beta",
    ]);
  });

  it("sorts the self review column by what is still to send, with no self review last in both directions", () => {
    const rows = everyone();
    expect(sortPeople(rows, "self", "desc").map((r) => r.name)).toEqual([
      "Bayo Ade",
      "Ada Obi",
      "Zainab Musa",
    ]);
    expect(sortPeople(rows, "self", "asc").map((r) => r.name)).toEqual([
      "Ada Obi",
      "Bayo Ade",
      "Zainab Musa",
    ]);
  });

  it("sorts the manager review column by how many reviews are still to send, with none last in both directions", () => {
    const rows = personRows(
      [
        participant({
          employeeId: "a",
          employeeName: "One owed",
          managers: [
            {
              reviewId: "1",
              submitted: false,
              finalised: false,
              managerName: "M",
              rating: null,
            },
            {
              reviewId: "2",
              submitted: true,
              finalised: false,
              managerName: "N",
              rating: 3,
            },
          ],
        }),
        participant({
          employeeId: "b",
          employeeName: "Two owed",
          managers: [
            {
              reviewId: "3",
              submitted: false,
              finalised: false,
              managerName: "M",
              rating: null,
            },
            {
              reviewId: "4",
              submitted: false,
              finalised: false,
              managerName: "N",
              rating: null,
            },
          ],
        }),
        participant({ employeeId: "c", employeeName: "None owed" }),
        participant({
          employeeId: "d",
          employeeName: "No manager review",
          managers: [],
        }),
      ],
      null,
      dept,
    );
    expect(sortPeople(rows, "manager", "desc").map((r) => r.name)).toEqual([
      "Two owed",
      "One owed",
      "None owed",
      "No manager review",
    ]);
    expect(sortPeople(rows, "manager", "asc").map((r) => r.name)).toEqual([
      "None owed",
      "One owed",
      "Two owed",
      "No manager review",
    ]);
  });

  it("sorts by department, with the people who have none first by name", () => {
    const rows = everyone();
    expect(sortPeople(rows, "department", "asc").map((r) => r.name)).toEqual([
      "Zainab Musa",
      "Ada Obi",
      "Bayo Ade",
    ]);
  });

  it("does not change the rows it was given", () => {
    const rows = everyone();
    const before = rows.map((r) => r.name);
    sortPeople(rows, "score", "desc");
    expect(rows.map((r) => r.name)).toEqual(before);
  });
});

describe("the file is what is on the screen", () => {
  it("writes the columns the table has, with a score as a figure and no score as an empty cell", () => {
    const csv = peopleCsv(sortPeople(everyone(), "name", "asc"), true);
    const lines = csv.replace("﻿", "").trim().split("\r\n");
    expect(lines[0]).toBe(
      "Name,Job title,Department,Appraiser,Self review,Manager review,Score out of 5,Rating,Sign-off",
    );
    expect(lines[1]).toBe(
      "Ada Obi,Analyst,Finance,Chidi Eze,Sent,Sent,4.0,Exceeds Expectations,Final",
    );
    expect(lines[2]).toBe(
      "Bayo Ade,Rep,Sales,Chidi Eze,Not sent,Not sent,3.0,Meets Expectations,",
    );
    /* Nothing was recorded: empty cells, never 0.0. */
    expect(lines[3]).toBe("Zainab Musa,Intern,,,None,None,,,");
  });

  it("leaves the score columns out where there is no register", () => {
    const rows = personRows([participant()], null, dept);
    const header = peopleCsv(rows, false).replace("﻿", "").split("\r\n")[0];
    expect(header).toBe(
      "Name,Job title,Department,Appraiser,Self review,Manager review",
    );
  });

  it("writes only the rows it is given, so a narrowed table exports a narrowed file", () => {
    const narrowed = filterPeople(everyone(), {
      ...NO_FILTERS,
      departmentId: "d2",
    });
    const lines = peopleCsv(narrowed, true).trim().split("\r\n");
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain("Bayo Ade");
  });

  it("stops a name opening as a formula in a spreadsheet", () => {
    const rows = personRows(
      [
        participant({
          employeeName: '=HYPERLINK("https://x.example","Click")',
        }),
      ],
      [scored({ jobTitle: "+cmd", departmentName: "@sum" })],
      dept,
    );
    const body = peopleCsv(rows, true);
    expect(body).toContain(`"'=HYPERLINK(""https://x.example"",""Click"")"`);
    expect(body).toContain("'+cmd");
    expect(body).toContain("'@sum");
    expect(body).not.toMatch(/(^|,|\n)=HYPERLINK/);
  });

  it("stops a name that starts with a minus or a tab opening as a formula too", () => {
    const rows = personRows(
      [
        participant({ employeeName: "-2+3" }),
        participant({ employeeId: "e8", employeeName: "\tTab" }),
      ],
      [scored(), scored({ employeeId: "e8" })],
      dept,
    );
    const body = peopleCsv(rows, true);
    expect(body).toContain("'-2+3");
    expect(body).toContain("'\tTab");
  });

  it("makes a file name from the period's name", () => {
    expect(fileStem("H2 2026 Appraisal")).toBe("h2-2026-appraisal");
    expect(fileStem("  Q1 / Q2 — review!  ")).toBe("q1-q2-review");
    expect(fileStem("***")).toBe("appraisal");
  });
});

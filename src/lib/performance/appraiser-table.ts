import {
  outOf5Label,
  type ApiAppraiserMap,
  type ApiScoreRow,
  type ScoreBand,
} from "@/lib/api/performance";
import { toCsv, type CsvRow } from "@/lib/csv";
import { neutraliseCell } from "@/lib/csv-safe";
import {
  SIGN_OFF_WORDS,
  outOf5Of,
  signOffOf,
  type SignOffStatus,
} from "./period-table";

/**
 * The people who wrote appraisals in one period, one row each, with what they
 * wrote and how their people came out.
 *
 * Built from the appraiser map (who appraises whom, with each form's state and
 * the appraiser's own overall rating) and the register (each person's score).
 * Both are the API's figures. The two averages below are the only arithmetic here
 * and they are plain means of figures the API sent, the way the Scores tab's
 * department table is: no score is worked out, banded or weighted in this file.
 *
 * ## What an average is never
 *
 * - **Never over people with nothing recorded.** `averageRating` is over the
 *   appraiser's *sent* reviews that carry an overall rating, and `ratedCount` says
 *   how many that is; a company that does not ask for an overall rating gets
 *   `null` for everybody, which draws a dash and exports as an empty cell.
 * - **Never a nought.** `null` is "nothing to average", not 0.
 * - **Not a verdict.** A manager whose people average higher is not thereby a
 *   more generous manager; the figures sit side by side and the screen says what
 *   each one is over.
 */

export type AppraisedPerson = {
  employeeId: string;
  name: string;
  jobTitle: string;
  departmentName: string | null;
  /** The appraiser's role and, with several appraisers, share, as the API words them. */
  roleLabel: string;
  weightBp: number;
  reviewId: string | null;
  sent: boolean;
  /** The appraiser's own overall rating of them, a level. Null when none was given. */
  rating: number | null;
  score: {
    words: string | null;
    outOf5: number | null;
    bandLabel: string | null;
    band: ScoreBand | null;
  } | null;
  signOff: SignOffStatus | null;
};

export type AppraiserRow = {
  appraiserId: string;
  name: string;
  jobTitle: string;
  /** Archived or exited: their share can never be filled in. */
  unavailable: boolean;
  people: AppraisedPerson[];
  /** Reviews they have sent and reviews they were given. */
  sent: number;
  of: number;
  /** Of the sent ones, how many are final. */
  final: number;
  /** The mean of their overall ratings, or null when none carries one. */
  averageRating: number | null;
  ratedCount: number;
  /** The mean score out of 5 of the people they appraise who have one, or null. */
  averageScore: number | null;
  scoredCount: number;
};

const mean = (values: readonly number[]): number | null =>
  values.length === 0
    ? null
    : Math.round(
        (values.reduce((sum, value) => sum + value, 0) / values.length) * 10,
      ) / 10;

export function appraiserRows(
  map: ApiAppraiserMap,
  register: readonly ApiScoreRow[] | null,
  words: (row: ApiScoreRow) => string | null,
): AppraiserRow[] {
  const scored = new Map((register ?? []).map((row) => [row.employeeId, row]));
  const byAppraiser = new Map<string, AppraiserRow>();

  for (const subject of map.rows) {
    for (const appraiser of subject.appraisers) {
      const row = scored.get(subject.employeeId);
      let entry = byAppraiser.get(appraiser.appraiserId);
      if (!entry) {
        entry = {
          appraiserId: appraiser.appraiserId,
          name: appraiser.appraiserName,
          jobTitle: appraiser.jobTitle,
          unavailable: appraiser.unavailable,
          people: [],
          sent: 0,
          of: 0,
          final: 0,
          averageRating: null,
          ratedCount: 0,
          averageScore: null,
          scoredCount: 0,
        };
        byAppraiser.set(appraiser.appraiserId, entry);
      }
      entry.people.push({
        employeeId: subject.employeeId,
        name: subject.employeeName,
        jobTitle: subject.jobTitle,
        departmentName: subject.departmentName,
        roleLabel: appraiser.roleLabel,
        weightBp: appraiser.weightBp,
        reviewId: appraiser.reviewId,
        sent: appraiser.submitted,
        rating: appraiser.rating,
        score:
          register === null
            ? null
            : {
                words: row ? words(row) : null,
                outOf5: row ? outOf5Of(row) : null,
                bandLabel: row?.bandLabel ?? null,
                band: row?.band ?? null,
              },
        signOff: signOffOf(row?.signOff),
      });
    }
  }

  return [...byAppraiser.values()].map((entry) => {
    const sentReviews = entry.people.filter((person) => person.sent);
    const ratings = sentReviews
      .map((person) => person.rating)
      .filter((rating): rating is number => rating !== null);
    const scores = entry.people
      .map((person) => person.score?.outOf5 ?? null)
      .filter((score): score is number => score !== null);
    return {
      ...entry,
      sent: sentReviews.length,
      of: entry.people.length,
      final: entry.people.filter(
        (person) => person.signOff !== null && person.signOff !== "written",
      ).length,
      averageRating: mean(ratings),
      ratedCount: ratings.length,
      averageScore: mean(scores),
      scoredCount: scores.length,
    };
  });
}

/* ----------------------------------------------------------- search and sort */

export type AppraiserColumn = "name" | "people" | "sent" | "rating" | "score";

export function filterAppraisers(
  rows: readonly AppraiserRow[],
  query: string,
): AppraiserRow[] {
  const needle = query.trim().toLowerCase();
  if (needle === "") return [...rows];
  return rows.filter(
    (row) =>
      row.name.toLowerCase().includes(needle) ||
      row.jobTitle.toLowerCase().includes(needle) ||
      row.people.some((person) => person.name.toLowerCase().includes(needle)),
  );
}

/** Appraisers with no figure to sort on go last in either direction, never first. */
export function sortAppraisers(
  rows: readonly AppraiserRow[],
  column: AppraiserColumn,
  order: "asc" | "desc",
): AppraiserRow[] {
  const sign = order === "asc" ? 1 : -1;
  const byName = (a: AppraiserRow, b: AppraiserRow) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  const figure = (row: AppraiserRow): number | null => {
    switch (column) {
      case "people":
        return row.of;
      case "sent":
        return row.of === 0 ? null : row.sent / row.of;
      case "rating":
        return row.averageRating;
      case "score":
        return row.averageScore;
      default:
        return null;
    }
  };
  return [...rows].sort((a, b) => {
    if (column === "name") return sign * byName(a, b);
    const left = figure(a);
    const right = figure(b);
    if (left === null && right === null) return byName(a, b);
    if (left === null) return 1;
    if (right === null) return -1;
    return left === right ? byName(a, b) : sign * (left - right);
  });
}

/* ------------------------------------------------------------------- export */

export const APPRAISER_CSV_HEADERS = [
  "Appraiser",
  "Job title",
  "People",
  "Reviews sent",
  "Reviews final",
  "Average overall rating",
  "Average score out of 5",
] as const;

/** One row for each appraiser, as the table shows them. A figure with nothing behind it is an empty cell. */
export function appraiserCsv(rows: readonly AppraiserRow[]): string {
  const records: CsvRow[] = rows.map((row) => ({
    Appraiser: neutraliseCell(row.name),
    "Job title": neutraliseCell(row.jobTitle),
    People: String(row.of),
    "Reviews sent": String(row.sent),
    "Reviews final": String(row.final),
    "Average overall rating":
      row.averageRating === null ? "" : outOf5Label(row.averageRating),
    "Average score out of 5":
      row.averageScore === null ? "" : outOf5Label(row.averageScore),
  }));
  return toCsv([...APPRAISER_CSV_HEADERS], records);
}

/** The sign-off words for a person an appraiser wrote about, for the drawer. */
export function signOffWordsOf(status: SignOffStatus | null): string | null {
  return status === null ? null : SIGN_OFF_WORDS[status];
}

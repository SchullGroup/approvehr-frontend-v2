import {
  outOf5FromBp,
  outOf5Label,
  scoreWords,
  type ApiParticipant,
  type ApiScoreRow,
  type ScoreBand,
} from "@/lib/api/performance";
import { toCsv, type CsvRow } from "@/lib/csv";
import { neutraliseCell } from "@/lib/csv-safe";

/**
 * Everyone in one appraisal period, as the rows of one table.
 *
 * ## Where the rows come from, and what is never worked out here
 *
 * Two reads the period page already holds: who owes which form (`participants`)
 * and everybody's score (`register`, absent for a draft or when it could not be
 * read). They are joined on the employee. **Nothing here computes a score, a band
 * or a sign-off**: each one is copied from the API's row, as the Scores tab does,
 * so the table and the Scores tab cannot disagree about a person. What this file
 * does decide is order, filter and the words a cell uses, and all three are pure
 * so they are tested without a screen.
 *
 * ## Absent is not nought
 *
 * A person nothing was recorded for has `score: null` (the register says
 * `scoreBp: null`), which draws "Not recorded", sorts **after** every score in
 * either direction, and exports as an empty cell. A zero in any of those places
 * would be a claim about somebody that is not true.
 */

export type SelfStatus = "sent" | "waiting";
/** `of` is how many manager reviews there are, and `sent` how many have been sent. */
export type ManagerStatus = { sent: number; of: number };
export type SignOffStatus = "disputed" | "acknowledged" | "final" | "written";

export type PersonScore = {
  /** "Meets Expectations · 3.1", or null where there is no score to say. */
  words: string | null;
  /** The 1.0 to 5.0 figure, or null. Sorting and exporting use this. */
  outOf5: number | null;
  band: ScoreBand | null;
  bandLabel: string | null;
};

export type PersonRow = {
  employeeId: string;
  name: string;
  jobTitle: string | null;
  departmentId: string | null;
  departmentName: string | null;
  /** The people who wrote or will write a manager review of them, as named by the API. */
  appraisers: string[];
  /** Null when this period gave them no self-review. */
  self: SelfStatus | null;
  /** Null when this period gave them no manager review. */
  manager: ManagerStatus | null;
  /** Reviews about them that are still to be sent. */
  owed: number;
  /** Null where the register is not there at all, so no score column is drawn. */
  score: PersonScore | null;
  /** Null where there is nothing to say: no review written yet, or no register. */
  signOff: SignOffStatus | null;
};

/** Words for a sign-off state, shared by the cell, the filter and the export. */
export const SIGN_OFF_WORDS: Record<SignOffStatus, string> = {
  disputed: "Disputed",
  acknowledged: "Acknowledged",
  final: "Final",
  written: "Written",
};

/** The same order the Scores tab's cell tests them in: the strongest fact first. */
export function signOffOf(
  signOff: ApiScoreRow["signOff"] | undefined,
): SignOffStatus | null {
  if (!signOff) return null;
  if (signOff.disputed) return "disputed";
  if (signOff.acknowledged) return "acknowledged";
  if (signOff.finalised) return "final";
  if (signOff.submitted) return "written";
  return null;
}

export function personRows(
  participants: readonly ApiParticipant[],
  register: readonly ApiScoreRow[] | null,
  nameOfDepartment: (id: string | null) => string | null,
): PersonRow[] {
  const scored = new Map((register ?? []).map((row) => [row.employeeId, row]));
  return participants.map((participant) => {
    const row = scored.get(participant.employeeId);
    const self: SelfStatus | null = participant.self
      ? participant.self.submitted
        ? "sent"
        : "waiting"
      : null;
    const manager: ManagerStatus | null =
      participant.managers.length > 0
        ? {
            sent: participant.managers.filter((m) => m.submitted).length,
            of: participant.managers.length,
          }
        : null;
    const owed =
      (self === "waiting" ? 1 : 0) + (manager ? manager.of - manager.sent : 0);
    const departmentId = participant.departmentId ?? row?.departmentId ?? null;
    return {
      employeeId: participant.employeeId,
      name: participant.employeeName,
      jobTitle: row?.jobTitle ?? null,
      departmentId,
      departmentName:
        row?.departmentName ??
        (departmentId ? nameOfDepartment(departmentId) : null),
      appraisers: participant.managers.map((m) => m.managerName),
      self,
      manager,
      owed,
      score:
        register === null
          ? null
          : {
              words: row ? scoreWords(row) : null,
              outOf5: row ? outOf5Of(row) : null,
              band: row?.band ?? null,
              bandLabel: row?.bandLabel ?? null,
            },
      signOff: signOffOf(row?.signOff),
    };
  });
}

/** The 1.0 to 5.0 figure: the API's own where it sends one, else changed from basis points. */
export function outOf5Of(
  row: Pick<ApiScoreRow, "scoreBp" | "scoreOutOf5">,
): number | null {
  if (typeof row.scoreOutOf5 === "number") return row.scoreOutOf5;
  return row.scoreBp === null ? null : outOf5FromBp(row.scoreBp);
}

/* ----------------------------------------------------------------- filters */

export type ProgressFilter = "" | "waiting" | "complete";
/** `""` is every department and `"none"` is the people with no department. */
export type PeopleFilters = {
  query: string;
  departmentId: string;
  progress: ProgressFilter;
  signOff: "" | SignOffStatus | "none";
  /** A band, `"unscored"` for people with no score, or `""` for everybody. */
  band: "" | ScoreBand | "unscored";
};

export const NO_FILTERS: PeopleFilters = {
  query: "",
  departmentId: "",
  progress: "",
  signOff: "",
  band: "",
};

const includesText = (value: string | null, needle: string) =>
  value !== null && value.toLowerCase().includes(needle);

export function filterPeople(
  rows: readonly PersonRow[],
  filters: PeopleFilters,
): PersonRow[] {
  const needle = filters.query.trim().toLowerCase();
  return rows.filter((row) => {
    if (
      needle !== "" &&
      !includesText(row.name, needle) &&
      !includesText(row.jobTitle, needle) &&
      !includesText(row.departmentName, needle) &&
      !row.appraisers.some((name) => includesText(name, needle))
    ) {
      return false;
    }
    if (filters.departmentId === "none" && row.departmentId !== null) {
      return false;
    }
    if (
      filters.departmentId !== "" &&
      filters.departmentId !== "none" &&
      row.departmentId !== filters.departmentId
    ) {
      return false;
    }
    if (filters.progress === "waiting" && row.owed === 0) return false;
    if (filters.progress === "complete" && row.owed > 0) return false;
    if (filters.signOff === "none" && row.signOff !== null) return false;
    if (
      filters.signOff !== "" &&
      filters.signOff !== "none" &&
      row.signOff !== filters.signOff
    ) {
      return false;
    }
    if (filters.band === "unscored" && row.score?.outOf5 != null) return false;
    if (
      filters.band !== "" &&
      filters.band !== "unscored" &&
      row.score?.band !== filters.band
    ) {
      return false;
    }
    return true;
  });
}

/** How many filters (not the search words) are narrowing the list. */
export function appliedCount(filters: PeopleFilters): number {
  return [
    filters.departmentId,
    filters.progress,
    filters.signOff,
    filters.band,
  ].filter((value) => value !== "").length;
}

/* -------------------------------------------------------------------- sort */

export type PeopleColumn = "name" | "department" | "self" | "manager" | "score";
export type SortOrder = "asc" | "desc";

const compareText = (a: string | null, b: string | null) =>
  (a ?? "").localeCompare(b ?? "", undefined, { sensitivity: "base" });

/**
 * Sorted copy. A person with nothing to sort on (no score, no self review, no
 * manager review) goes **last in either direction**: sorting ascending must not put
 * them at the "lowest" end, because nothing was recorded. Ties fall back to the name
 * so the order never shuffles between renders.
 */
export function sortPeople(
  rows: readonly PersonRow[],
  column: PeopleColumn,
  order: SortOrder,
): PersonRow[] {
  const sign = order === "asc" ? 1 : -1;
  const byName = (a: PersonRow, b: PersonRow) => compareText(a.name, b.name);
  return [...rows].sort((a, b) => {
    switch (column) {
      case "score": {
        const left = a.score?.outOf5 ?? null;
        const right = b.score?.outOf5 ?? null;
        if (left === null && right === null) return byName(a, b);
        if (left === null) return 1;
        if (right === null) return -1;
        return left === right ? byName(a, b) : sign * (left - right);
      }
      case "self": {
        /* Most outstanding first: not sent, then sent. No self review is last. */
        const left = a.self === null ? null : a.self === "waiting" ? 1 : 0;
        const right = b.self === null ? null : b.self === "waiting" ? 1 : 0;
        if (left === null && right === null) return byName(a, b);
        if (left === null) return 1;
        if (right === null) return -1;
        return left === right ? byName(a, b) : sign * (left - right);
      }
      case "manager": {
        /* By how many manager reviews are still to send. No manager review is last. */
        const left = a.manager === null ? null : a.manager.of - a.manager.sent;
        const right = b.manager === null ? null : b.manager.of - b.manager.sent;
        if (left === null && right === null) return byName(a, b);
        if (left === null) return 1;
        if (right === null) return -1;
        return left === right ? byName(a, b) : sign * (left - right);
      }
      case "department": {
        const result = compareText(a.departmentName, b.departmentName);
        return result === 0 ? byName(a, b) : sign * result;
      }
      default:
        return sign * byName(a, b);
    }
  });
}

/* ------------------------------------------------------------------- words */

export function selfWords(self: SelfStatus | null): string {
  return self === "sent" ? "Sent" : self === "waiting" ? "Not sent" : "None";
}

export function managerWords(manager: ManagerStatus | null): string {
  if (manager === null) return "None";
  if (manager.sent === manager.of) return "Sent";
  if (manager.sent === 0) return "Not sent";
  return `${String(manager.sent)} of ${String(manager.of)} sent`;
}

/* ------------------------------------------------------------------- export */

export const PEOPLE_CSV_HEADERS = [
  "Name",
  "Job title",
  "Department",
  "Appraiser",
  "Self review",
  "Manager review",
] as const;
export const PEOPLE_CSV_SCORE_HEADERS = [
  "Score out of 5",
  "Rating",
  "Sign-off",
] as const;

/**
 * What is on the screen, as a file: the rows as filtered and sorted, with the
 * columns the table has. A score is the number out of 5 and a person with none is
 * an empty cell, never `0`.
 */
export function peopleCsv(
  rows: readonly PersonRow[],
  withScores: boolean,
): string {
  const headers: string[] = [
    ...PEOPLE_CSV_HEADERS,
    ...(withScores ? PEOPLE_CSV_SCORE_HEADERS : []),
  ];
  const records: CsvRow[] = rows.map((row) => ({
    Name: neutraliseCell(row.name),
    "Job title": neutraliseCell(row.jobTitle ?? ""),
    Department: neutraliseCell(row.departmentName ?? ""),
    Appraiser: neutraliseCell(row.appraisers.join("; ")),
    "Self review": selfWords(row.self),
    "Manager review": managerWords(row.manager),
    ...(withScores
      ? {
          "Score out of 5":
            row.score?.outOf5 == null ? "" : outOf5Label(row.score.outOf5),
          Rating: neutraliseCell(row.score?.bandLabel ?? ""),
          "Sign-off": row.signOff ? SIGN_OFF_WORDS[row.signOff] : "",
        }
      : {}),
  }));
  return toCsv(headers, records);
}

/** `H2 2026 appraisal` as `h2-2026-appraisal`, for a file name. */
export function fileStem(name: string): string {
  const stem = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return stem === "" ? "appraisal" : stem;
}

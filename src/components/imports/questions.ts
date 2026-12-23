import type { Dictionary } from "@/lib/imports/spec";
import { normalizeKey } from "@/lib/imports/spec";
import type { ImportPrerequisite } from "@/lib/imports/surface";
import type { CheckOutcome, RowLine } from "@/lib/store/imports";

/**
 * What a check came back with, as questions somebody can answer one at a time.
 *
 * Three kinds, because they end differently. A name the company does not have (**unknown**) can be
 * added or changed. A row that looks like somebody already on file (**duplicates**) is a choice only a
 * person can make. A cell that is empty or cannot be read (**wrong**) is typed again. Each question
 * covers every row it happened to, so a file that names one missing department three hundred times asks
 * once.
 *
 * Pure, so what is asked, in what order, and when it is finished can be tested without a screen.
 */

/** One cell the check had something to say about. */
export type Issue = {
  key: string;
  row: number;
  who: string;
  /** Their own heading for the column. */
  column: string;
  /** Our heading, which a correction is written under. Empty for a row that was never sent. */
  field: string;
  value: string | null;
  problem: string;
  /** True when the row does not import until it is put right. */
  blocking: boolean;
};

/** One name the file used and the rows that used it. */
export type UnknownName = { name: string; issues: Issue[] };

export type Question =
  | {
      kind: "unknown";
      key: string;
      /** The key the API filed it under: `departments`, `people`. */
      about: string;
      names: UnknownName[];
      /** What the answer covers, so a new one appearing later is asked and not assumed. */
      items: string[];
      blocking: boolean;
    }
  | { kind: "duplicates"; key: string; rows: RowLine[]; items: string[] }
  | {
      kind: "wrong";
      key: string;
      column: string;
      field: string;
      reason: Reason;
      issues: Issue[];
      items: string[];
      blocking: boolean;
    };

export type Reason = "empty" | "repeated" | "unknown" | "wrong";

/** What sort of trouble a cell is in, from the sentence about it. */
export function reasonFor(problem: string, value: string | null): Reason {
  if (value === null || value === "") return "empty";
  if (/already (on row|been)|repeats|two rows cannot be/i.test(problem))
    return "repeated";
  if (
    /does not exist|no .* called|not one of|not a real (?!date)|not recognise|do not know what/i.test(
      problem,
    )
  )
    return "unknown";
  return "wrong";
}

const SAYS: Record<Reason, string> = {
  empty: "is empty",
  repeated: "is repeated",
  unknown: "is not one we know",
  wrong: "looks wrong",
};

/** A heading in a sentence. Our template marks the ones every row needs with an asterisk. */
export const plainHeading = (heading: string): string =>
  heading.replace(/\s*\*+\s*$/, "");

export const rowsWord = (n: number): string =>
  `${n.toLocaleString("en-NG")} ${n === 1 ? "row" : "rows"}`;

/** "Start date is empty in 3 rows" */
export const wrongTitle = (
  column: string,
  reason: Reason,
  rows: number,
  /** False for a row that goes in anyway: nothing is wrong with it, somebody may just want to look. */
  blocking = true,
): string =>
  `${column} ${reason === "wrong" && !blocking ? "is worth a look" : SAYS[reason]} in ${rowsWord(rows)}`;

/**
 * The sentence with its particulars taken out, so "01/12 could be a day or a month first" is one remark
 * over two hundred rows, and never filed with a different remark about the same column.
 */
const shapeOf = (problem: string): string =>
  problem.replace(/"[^"]*"|[\d/:.-]+/g, "#");

const who = (row: RowLine): string =>
  row.name ?? row.employeeNo ?? `Row ${String(row.row)}`;

function issuesIn(check: CheckOutcome): Issue[] {
  return (
    check.problems
      /* A possible duplicate is its own question. A "type a correction" box beside it would say a typo is
       what is wrong with it. */
      .filter((row) => row.duplicate === null)
      .flatMap((row) =>
        row.problems.map((issue, index) => ({
          key: `${String(row.row)}-${String(index)}-${issue.column}`,
          row: row.row,
          who: who(row),
          column: plainHeading(issue.column) || "This row",
          field: issue.field,
          value: issue.value,
          problem: issue.problem,
          blocking: issue.severity === "error",
        })),
      )
  );
}

/**
 * Every question the check raises, in the order they are asked: unknown names, then possible
 * duplicates, then the cells that stop a row, then the ones that do not.
 */
export function questionsFrom(
  dictionary: Dictionary<string>,
  check: CheckOutcome,
  prerequisites: Readonly<Record<string, ImportPrerequisite>>,
): Question[] {
  let issues = issuesIn(check);
  const unknown: Question[] = [];

  for (const [about, named] of Object.entries(check.missing)) {
    if (named.length === 0) continue;
    /* Spelled two ways in the file, it is still one thing to answer for. */
    const names = new Map<string, UnknownName>();
    for (const name of named) {
      const key = normalizeKey(name);
      if (!names.has(key)) names.set(key, { name, issues: [] });
    }
    const taken = new Set<string>();
    for (const issue of issues) {
      const found = names.get(normalizeKey(issue.value ?? ""));
      if (!found || issue.value === null) continue;
      found.issues.push(issue);
      taken.add(issue.key);
    }
    const answeredIn = prerequisites[about]?.answeredIn;
    /* The answer is a cell those rows left empty, and that question is asked on its own. */
    if (
      answeredIn &&
      issues.some((issue) => fieldOf(dictionary, issue.field) === answeredIn)
    )
      continue;
    issues = issues.filter((issue) => !taken.has(issue.key));
    const list = [...names.values()];
    unknown.push({
      kind: "unknown",
      key: `unknown:${about}`,
      about,
      names: list,
      items: [...names.keys()],
      blocking: list.some((one) => one.issues.some((issue) => issue.blocking)),
    });
  }

  const wrong = new Map<string, Extract<Question, { kind: "wrong" }>>();
  for (const issue of issues) {
    const reason = reasonFor(issue.problem, issue.value);
    const key = `wrong:${issue.column}:${reason}:${issue.blocking ? "stops" : `goes:${shapeOf(issue.problem)}`}`;
    const group = wrong.get(key) ?? {
      kind: "wrong" as const,
      key,
      column: issue.column,
      field: issue.field,
      reason,
      issues: [],
      items: [],
      blocking: issue.blocking,
    };
    group.issues.push(issue);
    group.items.push(String(issue.row));
    wrong.set(key, group);
  }
  const groups = [...wrong.values()];

  const duplicates = check.problems.filter((row) => row.duplicate !== null);
  return [
    ...unknown,
    ...(duplicates.length > 0
      ? [
          {
            kind: "duplicates" as const,
            key: "duplicates",
            rows: duplicates,
            items: duplicates.map((row) => String(row.row)),
          },
        ]
      : []),
    ...groups.filter((group) => group.blocking),
    ...groups.filter((group) => !group.blocking),
  ];
}

/** Asked before the summary. The rest is a line on it that can be opened. */
export const isAsked = (question: Question): boolean =>
  question.kind !== "wrong" || question.blocking;

/** Answers given, as the items each covered. */
export type Settled = Readonly<Record<string, readonly string[]>>;

/** Finished with: everything in it was there when somebody answered. */
export const isSettled = (question: Question, settled: Settled): boolean => {
  const covered = settled[question.key];
  return (
    covered !== undefined &&
    question.items.every((item) => covered.includes(item))
  );
};

/** The same correction on several rows is offered only for a column where that is likely. */
export const canRepeat = (
  dictionary: Dictionary<string>,
  sameForMany: readonly string[],
  fieldOrHeading: string,
): boolean => {
  const field = fieldOf(dictionary, fieldOrHeading);
  return (
    field !== null &&
    (sameForMany.includes(field) ||
      dictionary.byField.get(field)?.dropdown !== undefined)
  );
};

/** Our field, from the heading (or the field) the API named. */
export const fieldOf = (
  dictionary: Dictionary<string>,
  name: string,
): string | null =>
  dictionary.byField.has(name)
    ? name
    : (dictionary.lookup.get(normalizeKey(name))?.field ?? null);

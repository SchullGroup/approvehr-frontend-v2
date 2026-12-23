import { describe, expect, it } from "vitest";
import { worthListing } from "@/components/imports/earlier-imports";
import {
  isAsked,
  isSettled,
  questionsFrom,
  wrongTitle,
  type Question,
} from "@/components/imports/questions";
import { ATTENDANCE } from "@/lib/imports/attendance";
import { EMPLOYEES } from "@/lib/imports/employees";
import { EQUIPMENT } from "@/lib/imports/equipment";
import { columnsNeedAnEye } from "@/lib/imports/mapping";
import type { ApiImportBatch } from "@/lib/api/imports";
import type { Dictionary } from "@/lib/imports/spec";
import type { CheckOutcome, RowLine, RowProblem } from "@/lib/store/imports";

/**
 * What an import asks, and when it asks nothing.
 *
 * Each question is one kind of trouble over every row that has it, so what these pin is the grouping: a
 * name asked once however it was spelled, two different remarks about one column kept apart, and a new
 * row that turns up in a later check never treated as already answered.
 */

const problem = (
  row: number,
  column: string,
  value: string | null,
  text: string,
  severity: "error" | "warning" = "error",
): RowProblem => ({
  row,
  column,
  field: column,
  value,
  problem: text,
  severity,
});

const row = (n: number, problems: RowProblem[]): RowLine => ({
  row: n,
  employeeNo: null,
  name: `Person ${String(n)}`,
  action: problems.some((one) => one.severity === "error") ? "skip" : "create",
  problems,
  duplicate: null,
  missing: [],
  employeeNoGenerated: false,
});

const check = (
  problems: RowLine[],
  missing: CheckOutcome["missing"] = {},
): CheckOutcome => ({
  filename: "file.csv",
  totalRows: 10,
  rowsChecked: 10,
  toCreate: 0,
  toUpdate: 0,
  toSkip: 0,
  problems,
  notes: [],
  missing,
  parts: [],
  duplicates: { undecided: 0, skipping: 0, updating: 0 },
  flagged: 0,
  missingOrgTaxState: false,
  authoritative: true,
});

const ask = (
  of: CheckOutcome,
  dictionary: Dictionary<string> = EMPLOYEES,
): Question[] =>
  questionsFrom(dictionary, of, {
    departments: {
      one: "department is not set up yet",
      many: "departments are not set up yet",
      otherwise: "",
    },
    kinds: {
      one: "kind is new",
      many: "kinds are new",
      otherwise: "",
      answeredIn: "mustReturn",
    },
  });

describe("what an import asks", () => {
  it("asks once for a name, whatever its capitals and however many rows use it", () => {
    const text = 'There is no department called "Paint Shop".';
    const [question, ...rest] = ask(
      check(
        [
          row(1, [problem(1, "Department", "Paint Shop", text, "warning")]),
          row(2, [problem(2, "Department", "paint shop", text, "warning")]),
        ],
        { departments: ["Paint Shop", "paint shop"] },
      ),
    );
    expect(rest).toEqual([]);
    if (question?.kind !== "unknown") throw new Error("expected a name");
    expect(question.names.map((one) => one.name)).toEqual(["Paint Shop"]);
    expect(question.names[0]?.issues.map((issue) => issue.row)).toEqual([1, 2]);
    expect(question.blocking).toBe(false);
  });

  it("asks for what stops a row, and leaves the rest to the summary", () => {
    const questions = ask(
      check([
        row(1, [
          problem(1, "Gender", "Femail", '"Femail" is not one.', "warning"),
        ]),
        row(2, [problem(2, "Start date", null, "A start date is required.")]),
      ]),
    );
    expect(questions.map((one) => [one.kind, isAsked(one)])).toEqual([
      ["wrong", true],
      ["wrong", false],
    ]);
  });

  it("keeps two remarks about one column apart, and one remark in one piece", () => {
    const read = (day: string) =>
      `${day}/12/2026 could be a day or a month first, read as 2026-12-${day}.`;
    const paid = "2026-12's payroll is already paid, so nobody's pay changes.";
    const questions = ask(
      check([
        row(1, [
          problem(1, "Date", "03/12/2026", read("03"), "warning"),
          problem(1, "Date", "03/12/2026", paid, "warning"),
        ]),
        row(2, [problem(2, "Date", "04/12/2026", read("04"), "warning")]),
      ]),
      ATTENDANCE,
    );
    expect(questions.map((one) => one.items)).toEqual([["1", "2"], ["1"]]);
  });

  it("drops a question whose answer is a cell already being asked for", () => {
    const missing = { kinds: ["Drone"] };
    const must = EQUIPMENT.heading["mustReturn"] ?? "";
    const empty = row(2, [problem(2, must, null, "Say yes or no.")]);
    expect(
      ask(check([empty], missing), EQUIPMENT).map((one) => one.kind),
    ).toEqual(["wrong"]);
    expect(ask(check([], missing), EQUIPMENT).map((one) => one.kind)).toEqual([
      "unknown",
    ]);
  });

  it("asks again when a later check turns up a row nobody has answered for", () => {
    const empty = (n: number) =>
      row(n, [problem(n, "Start date", null, "A start date is required.")]);
    const [before] = ask(check([empty(1)]));
    const [after] = ask(check([empty(1), empty(4)]));
    if (!before || !after) throw new Error("expected both");
    const settled = { [before.key]: before.items };
    expect(isSettled(before, settled)).toBe(true);
    expect(isSettled(after, settled)).toBe(false);
  });

  it("never calls a row that goes in anyway wrong", () => {
    expect(wrongTitle("Date", "wrong", 4, false)).toBe(
      "Date is worth a look in 4 rows",
    );
    expect(wrongTitle("Date", "wrong", 1)).toBe("Date looks wrong in 1 row");
  });
});

describe("whether the columns need anybody", () => {
  const template = EMPLOYEES.columns.map((spec) =>
    spec.required ? `${spec.column} *` : spec.column,
  );
  const rowOf = (values: Record<string, string>) => [values];

  it("does not stop for a file made from the template", () => {
    expect(columnsNeedAnEye(EMPLOYEES, template, rowOf({}))).toBe(false);
  });

  it("stops for a heading it had to guess at", () => {
    const theirs = template.map((one) =>
      one === "Last name *" ? "Surname" : one,
    );
    expect(columnsNeedAnEye(EMPLOYEES, theirs, rowOf({}))).toBe(true);
  });

  it("stops when a column every row needs is not there", () => {
    const short = template.filter((one) => one !== "Start date *");
    expect(columnsNeedAnEye(EMPLOYEES, short, rowOf({}))).toBe(true);
  });

  it("stops for a column it does not know only when there is something in it", () => {
    const extra = [...template, "Shoe size"];
    expect(
      columnsNeedAnEye(EMPLOYEES, extra, rowOf({ "Shoe size": "43" })),
    ).toBe(true);
    expect(columnsNeedAnEye(EMPLOYEES, extra, rowOf({ "Shoe size": "" }))).toBe(
      false,
    );
  });
});

describe("which earlier imports are listed", () => {
  const batch = (
    id: string,
    filename: string,
    status: ApiImportBatch["status"],
    resumable: boolean,
  ) => ({ id, filename, status, resumable }) as ApiImportBatch;

  it("is each one that wrote something, and the latest unfinished try at a file", () => {
    const listed = worthListing([
      batch("1", "staff.csv", "VALIDATED", true),
      batch("2", "staff.csv", "VALIDATED", true),
      batch("3", "october.csv", "COMPLETED", false),
      /* Finished since, so the try before it is of no use. */
      batch("4", "october.csv", "VALIDATED", true),
      /* Checked, never imported, and cannot be picked up: nothing to press. */
      batch("5", "clean.csv", "VALIDATED", false),
      batch("6", "october.csv", "COMPLETED", true),
    ]);
    expect(listed.map((one) => one.id)).toEqual(["1", "3", "6"]);
  });
});

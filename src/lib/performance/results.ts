import {
  outOf5FromBp,
  outOf5Label,
  weightedParts,
  type ApiCycleReport,
  type ApiReportComponent,
  type ApiReportSectionPart,
  type ApiScoreRegister,
  type ApiScoreRow,
} from "@/lib/api/performance";
import { APPRAISAL_ORDER } from "@/lib/performance/setup-structure";

/**
 * What the Results page adds up, and what it will not.
 *
 * ## It adds up scores the server already worked out
 *
 * Every figure here is an average of a score the register or the report already carries: the mean
 * of the people's scores, the mean of one part across the people it counted for. Nothing works a
 * score out, and no band is decided here. A department's average is the same reduction the report's
 * own department table makes (`departmentRollups`), grouped the same way (by the name on the row),
 * so the two screens cannot give one department two averages.
 *
 * ## An absence is not a zero
 *
 * A department, or a part within a department, that nobody has a score for has **no figure**
 * (`meanBp: null`), and the screen says so. It is never averaged in as 0 and never drawn as an empty
 * bar that reads as a low result. A person with no score is counted, as "has no score", and left out
 * of every mean.
 */

/** A part of the score as the period lists it, with the key the department table reads it by. */
export type ListedPart = (ApiReportComponent | ApiReportSectionPart) & {
  key: string;
};

/**
 * The parts a period's score is made of, in the order the appraisals are always listed.
 *
 * The weighted old parts first, then each section that reads as none of them, under the appraisal
 * each sits in where the server says which for every row, and in the server's own order where it
 * does not. A part weighted at nothing is not listed: the company is not appraising on it. This is
 * the list the report's Parts table shows, moved here so the two cannot be given different parts.
 */
export function listedParts(report: ApiCycleReport): ListedPart[] {
  const listed: ListedPart[] = [
    ...weightedParts(report.components).map((part) => ({
      ...part,
      key: part.component as string,
    })),
    ...weightedParts(report.sectionParts ?? []).map((part) => ({
      ...part,
      key: `section:${part.sectionId}`,
    })),
  ];
  const appraisalOfPart = new Map(
    (report.weights ?? []).map((one) => [
      one.component as string,
      one.appraisal,
    ]),
  );
  const appraisalOf = (part: ListedPart) =>
    "sectionId" in part ? part.appraisal : appraisalOfPart.get(part.key);
  return listed.every((part) => appraisalOf(part) !== undefined)
    ? APPRAISAL_ORDER.flatMap((appraisal) =>
        listed.filter((part) => appraisalOf(part) === appraisal),
      )
    : listed;
}

/** The mean of whole numbers, rounded once, or null for none. */
function meanOf(values: readonly number[]): number | null {
  return values.length === 0
    ? null
    : Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
}

/** One person's score for one listed part, or null when it did not count for them. */
function cellOf(row: ApiScoreRow, key: string): number | null {
  const cell = key.startsWith("section:")
    ? row.sectionParts?.find((one) => `section:${one.sectionId}` === key)
    : row.components.find((one) => (one.component as string) === key);
  return cell && cell.included && cell.scoreBp !== null ? cell.scoreBp : null;
}

export const NO_DEPARTMENT = "No department";

export type DepartmentResult = {
  /** The grouping key: the name on the rows. */
  name: string;
  people: number;
  scored: number;
  /** The mean score, or null where nobody here has one. */
  meanBp: number | null;
  /** By listed-part key. `meanBp` is null where the part counted for nobody here. */
  parts: Record<string, { people: number; meanBp: number | null }>;
};

/**
 * The register's rows, grouped by department, with the department's average and its average on
 * each listed part. A to Z, and the people with no department last: this page puts no department
 * above another, because departments differ in size and in weights and a league table of them would
 * say more than a mean of a handful of scores can.
 */
export function departmentResults(
  register: ApiScoreRegister,
  parts: readonly { key: string }[],
): DepartmentResult[] {
  const groups = new Map<string, ApiScoreRow[]>();
  for (const row of register.rows) {
    const name = row.departmentName ?? NO_DEPARTMENT;
    groups.set(name, [...(groups.get(name) ?? []), row]);
  }
  return [...groups.entries()]
    .map(([name, rows]) => {
      const scores = rows
        .map((row) => row.scoreBp)
        .filter((bp): bp is number => bp !== null);
      const byPart: DepartmentResult["parts"] = {};
      for (const part of parts) {
        const cells = rows
          .map((row) => cellOf(row, part.key))
          .filter((bp): bp is number => bp !== null);
        byPart[part.key] = { people: cells.length, meanBp: meanOf(cells) };
      }
      return {
        name,
        people: rows.length,
        scored: scores.length,
        meanBp: meanOf(scores),
        parts: byPart,
      };
    })
    .sort((a, b) =>
      a.name === NO_DEPARTMENT
        ? 1
        : b.name === NO_DEPARTMENT
          ? -1
          : a.name.localeCompare(b.name),
    );
}

/** An average in basis points as the 1.0 to 5.0 figure people read ("3.8"), or null for none. */
export function averageWords(bp: number | null): string | null {
  return bp === null ? null : outOf5Label(outOf5FromBp(bp));
}

/** The company's average: the server's own 1.0 to 5.0 figure where it sends one. */
export function companyAverage(report: ApiCycleReport): string | null {
  const { meanBp, meanOutOf5 } = report.distribution;
  if (typeof meanOutOf5 === "number") return outOf5Label(meanOutOf5);
  return averageWords(meanBp);
}

/**
 * A stage as the headline figure of a card. The API's stage labels are written to sit inside a
 * sentence ("published", "manager review"); as a value on its own the first letter is a capital.
 */
export function headlineWords(words: string): string {
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** "Finance", "Finance and Legal", "Finance, Legal and People". */
export function listOf(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1] ?? ""}`;
}

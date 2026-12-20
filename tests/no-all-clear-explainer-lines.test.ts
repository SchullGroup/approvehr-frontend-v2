import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Lines the product owner asked to be taken out, and kept out.
 *
 * Three kinds, each a sentence that says nothing a reader does not already see:
 *
 * - a stat card hint that only restates a zero or an all-clear ("queue is
 *   clear", "nobody has looked yet", "Everyone can be paid"): the number is
 *   the answer, and a nil figure needs no sentence to say so;
 * - a line that reassures about money before it moves ("Nothing leaves the
 *   account until somebody approves it", "Its figures are frozen.");
 * - a settings page description that repeats its own title.
 *
 * This reads the source with comments stripped and fails when one of the
 * sentences is back inside a string. A comment may still quote one to say why
 * it is gone. Consent, terms and errors are not in this list on purpose.
 */

const GONE = [
  "queue is clear",
  "nobody has looked yet",
  "Nobody has looked",
  "in a pipeline somewhere",
  "no rate until somebody is screened",
  "Everyone can be paid",
  "Every terminal has delivered at least once",
  "Nothing leaves the account until somebody approves",
  "Its figures are frozen",
  "Nothing else needed settling",
  "Payroll withholds nothing",
  "Saving a change works the whole payroll out again",
  "Approving one moves the company's money before payday",
  "Running payroll works out everybody's pay",
  "Placed against the grade ladder",
  "Roles copy it when they are created",
  "Nothing here sends anything",
  "Nothing is changed by looking",
  "What a request can be about",
  "Untick anyone who should not be on this payroll",
  "No salary grades yet",
  "Tell us when the bank has paid",
  "record it here so the run is closed",
  "deliberately left off it",
  "It is approved, so its figures are frozen",
  "record that here so the run is closed",
];

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) ? [path] : [];
  });
}

function withoutComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

describe("lines that were taken out", () => {
  const files = sources("src").map((path) => ({
    path,
    code: withoutComments(readFileSync(path, "utf8")),
  }));

  for (const phrase of GONE) {
    it(`"${phrase}" is not on any screen`, () => {
      const where = files
        .filter((file) => file.code.includes(phrase))
        .map((file) => file.path);
      expect(where).toEqual([]);
    });
  }
});

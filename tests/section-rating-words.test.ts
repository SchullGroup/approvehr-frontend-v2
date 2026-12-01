import { readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * The words of a section's own overall rating (Phase 4c): one word for each idea.
 *
 * Performance says Objective, Target, Competency, Rating and overall rating, Score, Tasks done,
 * and the audience is Employee, Manager or Both. The old words (KPI, goal, measure, skill, mark,
 * Person as an audience, Weekly tasks) must not come back in anything a person reads. The scan reads
 * the string literals, template text and JSX text of every file this phase added, with the TypeScript
 * parser, so a comment explaining a wire name is not read. It is itself checked to see a string it
 * should flag, so it cannot pass by reading nothing.
 */

const FILES = [
  "src/lib/api/section-rating.ts",
  "src/lib/performance/section-answer.ts",
  "src/lib/performance/recordable-items.ts",
  "src/lib/store/item-ratings.ts",
  "src/app/(app)/performance/periods/[id]/section-choices.tsx",
];

const OLD_WORDS: readonly [string, RegExp][] = [
  ["KPI", /\bKPIs?\b/],
  ["goal", /\bgoals?\b/i],
  ["measure", /\bmeasures?\b/i],
  ["skill", /\bskills?\b/i],
  ["mark", /\bmarks?\b/i],
  ["Person as an audience", /\bPerson\b/],
  ["Weekly tasks", /\bweekly tasks?\b/i],
];

const root = path.resolve(import.meta.dirname, "..");

function stringsOf(source: string, fileName: string): string[] {
  const file = ts.createSourceFile(
    fileName,
    source,
    ts.ScriptTarget.Latest,
    true,
    fileName.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node) ||
      ts.isJsxText(node)
    ) {
      found.push(node.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

const flagged = (strings: string[]) =>
  strings.flatMap((text) =>
    OLD_WORDS.filter(([, pattern]) => pattern.test(text)).map(
      ([name]) => `${name}: ${text.slice(0, 60)}`,
    ),
  );

describe("the scan", () => {
  it("sees an old word in a string, a template and JSX text, and not in a comment", () => {
    const bad = stringsOf(
      `const a = "Your skill"; const b = \`a \${1} goal\`; const c = <p>Weekly tasks</p>; // the mark`,
      "x.tsx",
    );
    expect(flagged(bad)).toHaveLength(3);
    expect(
      flagged(stringsOf("// the mark of a skill\nconst a = 1;", "y.ts")),
    ).toEqual([]);
  });

  it("reads strings from the files it is pointed at", () => {
    for (const file of FILES) {
      const strings = stringsOf(
        readFileSync(path.join(root, file), "utf8"),
        file,
      );
      expect(strings.length, file).toBeGreaterThan(0);
    }
  });
});

describe("what a person reads in a section's overall rating", () => {
  for (const file of FILES) {
    it(`${file} uses none of the old words`, () => {
      const strings = stringsOf(
        readFileSync(path.join(root, file), "utf8"),
        file,
      );
      expect(flagged(strings)).toEqual([]);
    });
  }
});

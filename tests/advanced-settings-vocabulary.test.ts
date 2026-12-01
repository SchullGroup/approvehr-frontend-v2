import { readFileSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * One word per idea in a period's Advanced settings.
 *
 * Performance says Objective (never KPI or goal), Target (never measure), Competency (never skill),
 * Rating (never mark), Score (never mark), Tasks done (never Weekly tasks), and Employee, Manager or
 * Both for an audience (never Person). The scan reads the strings the TypeScript parser finds in the
 * files this work wrote (string literals, template text and JSX text; comments are not read, because a
 * comment may explain why an old word is gone) and fails on any old word in text a person reads. It is
 * itself checked to flag the old words and to see strings it should, so it cannot pass by reading
 * nothing. Sentences the server writes are not in these files and are not this scan's business.
 */

const FILES = [
  "src/app/(app)/performance/periods/[id]/advanced-settings-dialog.tsx",
  "src/app/(app)/performance/periods/[id]/period-weights-section.tsx",
  "src/components/performance/how-it-works-explanation.tsx",
  "src/lib/performance/advanced-settings-wording.ts",
  "src/lib/performance/advanced-settings.ts",
  "src/lib/api/advanced-settings.ts",
  "src/lib/store/advanced-settings.ts",
  "src/app/(app)/performance/how-it-works/screen.tsx",
];

function userFacingText(source: string, file: string): string[] {
  const sourceFile = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node)
    )
      found.push(node.text);
    else if (ts.isJsxText(node)) found.push(node.text);
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return found;
}

/** The old words, on their own. Identifiers and enum values such as `SELF` never match. */
const OLD_WORDS: [string, RegExp][] = [
  ["KPI", /\bKPIs?\b/],
  ["goal", /\bgoals?\b/i],
  ["measure", /\bmeasures?\b/i],
  ["skill", /\bskills?\b/i],
  ["mark", /\bmarks?\b/i],
  ["Person (as an audience)", /\bPerson\b/],
  ["Weekly tasks", /\bWeekly tasks?\b/i],
];

describe("a period's Advanced settings uses one word per idea", () => {
  it("the scan reads real files and sees the strings it should", () => {
    const all = FILES.flatMap((file) =>
      userFacingText(readFileSync(file, "utf8"), file),
    );
    expect(all).toContain("Advanced settings");
    expect(all).toContain("Company setting");
    expect(all).toContain("Changed for this period");
    expect(all).toContain("Use the company setting");
  });

  it("flags every old word, so it cannot pass by flagging nothing", () => {
    const flagged = (text: string) =>
      OLD_WORDS.filter(([, pattern]) => pattern.test(text)).map(
        ([name]) => name,
      );
    expect(flagged("Add a KPI")).toEqual(["KPI"]);
    expect(flagged("Set the goal")).toEqual(["goal"]);
    expect(flagged("each measure")).toEqual(["measure"]);
    expect(flagged("Skills and levels")).toEqual(["skill"]);
    expect(flagged("Overall mark")).toEqual(["mark"]);
    expect(flagged("Person")).toEqual(["Person (as an audience)"]);
    expect(flagged("Weekly tasks")).toEqual(["Weekly tasks"]);
    expect(
      flagged("Employee, Manager or Both. Tasks done. Target. Rating. Score."),
    ).toEqual([]);
  });

  for (const file of FILES) {
    it(`${file} has none of the old words in text people read`, () => {
      const hits = userFacingText(readFileSync(file, "utf8"), file).flatMap(
        (text) =>
          OLD_WORDS.filter(([, pattern]) => pattern.test(text)).map(
            ([name]) => `${name}: ${text.slice(0, 80)}`,
          ),
      );
      expect(hits).toEqual([]);
    });
  }
});

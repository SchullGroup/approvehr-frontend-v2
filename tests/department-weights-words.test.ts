import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import ts from "typescript";

/**
 * The words on the Departments tab are the revamp's words.
 *
 * One word per idea in Performance: Objective (not KPI or goal), Target (not measure), Competency (not
 * skill), Rating (not mark), Score, Tasks done (not Weekly tasks), and Employee, Manager, Both (never
 * Person as an audience). This reads every string, template and piece of JSX text in the files this
 * feature added and fails on the old word, so a sentence written later cannot bring it back. Comments
 * are not read: one may explain why a word is gone.
 *
 * A person is a human being in a sentence ("a person who changes department"), which is not the audience
 * word, so only the capitalised Person is refused, and only where it stands alone.
 */

const FILES = [
  "src/app/(app)/settings/performance/departments-panel.tsx",
  "src/app/(app)/settings/performance/keep-starting-department-card.tsx",
  "src/lib/performance/department-weights.ts",
  "src/lib/api/department-weights.ts",
];

const OLD_CASE_SENSITIVE_PERSON = /\bPerson\b/;

/** Every piece of text a person could read in a file. */
function readableText(path: string): string[] {
  const source = ts.createSourceFile(
    path,
    readFileSync(path, "utf8"),
    ts.ScriptTarget.Latest,
    true,
    path.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))
      found.push(node.text);
    else if (
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node)
    )
      found.push(node.text);
    else if (ts.isJsxText(node)) found.push(node.text);
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found.map((text) => text.replace(/\s+/g, " ").trim()).filter(Boolean);
}

/** The old words, found in a line of text, apart from "person" the human being. */
function oldWordsIn(text: string): string[] {
  const words: string[] = [];
  const match =
    /\b(KPIs?|goals?|measures?|skills?|marks?|Weekly tasks)\b/i.exec(text);
  if (match) words.push(match[0]);
  if (OLD_CASE_SENSITIVE_PERSON.test(text)) words.push("Person");
  return words;
}

describe("the scan", () => {
  it("fails on each old word, so it cannot pass by reading nothing", () => {
    for (const text of [
      "The KPI is agreed",
      "Her goals",
      "Which measure",
      "A skill",
      "The overall mark",
      "Weekly tasks",
      "Person",
    ])
      expect(oldWordsIn(text), text).not.toEqual([]);
  });

  it("lets an ordinary sentence through, and a person who is a human being", () => {
    expect(oldWordsIn("A person who changes department")).toEqual([]);
    expect(oldWordsIn("Tasks done and the benchmarks")).toEqual([]);
    expect(oldWordsIn("Keep people on the weights of the department")).toEqual(
      [],
    );
  });

  it("finds the words it is meant to read in the files it scans", () => {
    const all = FILES.flatMap(readableText);
    expect(all).toContain("Follows the company");
    expect(all).toContain("Own weights");
    expect(
      all.some((text) => text.startsWith("Keep people on the weights")),
    ).toBe(true);
  });
});

describe.each(FILES)("%s", (path) => {
  it("uses none of the old words in any text people read", () => {
    const bad = readableText(path).filter(
      (text) => oldWordsIn(text).length > 0,
    );
    expect(bad).toEqual([]);
  });
});

import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { visibleStrings } from "./support/visible-strings";

/**
 * The Projects module is held to the Performance standard, and this keeps the
 * hard-edged parts of it from coming back. It reads the source of
 * `src/app/(app)/projects/**` and `src/components/projects/**`.
 *
 * ## What fails
 *
 * - **`bg-danger`**: a red fill. Red is for a real failure or a destructive
 *   confirmation, never a status (a load bar, a count, a column).
 * - **`success-strong`**: a green fill or rule. The module has two hues, indigo
 *   and ochre; nothing is green.
 * - **The visible words "Kanban" and "Reporter"**: system words. The board is a
 *   "Simple board", and the person who made a task "Set by". Only words a
 *   person reads count (JSX text, labels, titles, messages); the icon names
 *   `FolderKanban` and `<Kanban />` are code and are not read.
 *
 * ## What is allowed
 *
 * `text-danger-text` and `border-danger-line` are allowed, and only for the
 * danger zone and for the text of a failure (a refused save, a failed upload).
 * They are not scanned for, because telling a failure from a status takes a
 * reader; they are named here so a review knows the rule.
 *
 * ## Not yet held to it
 *
 * `PENDING` lists the files another change is still reworking. They are
 * skipped for now; take each off the list as its rework lands, so the whole
 * module is held to the rules. (`delete-project-dialog.tsx` does not exist
 * yet; it is listed so it is skipped on arrival.)
 */

const ROOTS = ["app/(app)/projects", "components/projects"];
const SRC = path.resolve(import.meta.dirname, "../src");

const PENDING = new Set([
  "components/projects/issue-drawer.tsx",
  "components/projects/finish-marks.tsx",
  "components/projects/issue-card.tsx",
  "app/(app)/projects/[id]/issues-view.tsx",
  "app/(app)/projects/[id]/settings-view.tsx",
  "app/(app)/projects/programs/[id]/settings-view.tsx",
  "app/(app)/projects/[id]/delete-project-dialog.tsx",
  "app/(app)/projects/[id]/workflow-editor.tsx",
]);

const CLASS_BANS: { re: RegExp; why: string }[] = [
  { re: /\bbg-danger(?![\w-])/, why: "a red fill; use ochre, indigo or grey" },
  {
    re: /success-strong/,
    why: "a green fill; the module is indigo and ochre only",
  },
];

const WORD_BANS: { re: RegExp; use: string }[] = [
  { re: /\bKanban\b/, use: "Simple board" },
  { re: /\bReporter\b/, use: "Set by" },
];

function filesIn(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const child = path.join(dir, name);
    if (statSync(child).isDirectory()) return filesIn(child);
    return /\.(ts|tsx)$/.test(name) ? [child] : [];
  });
}

const rel = (file: string) =>
  path.relative(SRC, file).split(path.sep).join("/");

/** Comments are not copy and not classes: blank them before reading classes. */
function withoutComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
    .replace(/(^|[^:])\/\/.*$/gm, "$1");
}

function findings(file: string): string[] {
  const found: string[] = [];
  const lines = withoutComments(readFileSync(file, "utf8")).split("\n");
  lines.forEach((line, i) => {
    for (const ban of CLASS_BANS) {
      if (ban.re.test(line)) found.push(`${i + 1}: ${ban.re} is ${ban.why}`);
    }
  });
  for (const s of visibleStrings(file)) {
    for (const ban of WORD_BANS) {
      if (ban.re.test(s.text))
        found.push(
          `${s.line}: "${s.text.trim()}" says ${ban.re}; use "${ban.use}"`,
        );
    }
  }
  return found;
}

describe("the Projects module keeps the Performance standard", () => {
  const files = ROOTS.flatMap((r) => filesIn(path.join(SRC, r)));

  it("has files to read", () => {
    expect(files.length).toBeGreaterThan(40);
  });

  it("has no red fills, no green, and no system words", () => {
    const failures = files
      .filter((f) => !PENDING.has(rel(f)))
      .flatMap((f) => findings(f).map((m) => `${rel(f)}:${m}`));
    expect(failures).toEqual([]);
  });
});

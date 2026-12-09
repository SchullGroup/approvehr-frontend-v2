import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The Queries module against the design standard the Performance and Projects audits set.
 *
 * Source scans, blunt on purpose: a rule that lives only in a review comment is one refactor from
 * broken. They read every file of the module (the pages, settings and the components under
 * `src/components/queries`) with comments removed, since comments are prose about the rules and
 * may name the very things banned in code.
 *
 * ## What is banned, exactly
 *
 * - **A tinted box**: one `className` that combines a tinted fill (`bg-warning-soft`,
 *   `bg-danger-soft`, `bg-accent-soft`) with a border and padding. A fact is a plain line, a
 *   tooltip or an `AttentionMark`, not a coloured box.
 * - **A danger fill**: `bg-danger` (a filled red surface). Silence is never a finding, so nothing
 *   in this module is red, and `bg-danger-soft` is covered above.
 * - **`success-strong`**: a green. Indigo and ochre only.
 * - **A sunken block used as a box**: `bg-sunken` in the same `className` as padding and a
 *   rounded corner. (`bg-sunken` alone, as a hover or a skeleton, is not a box.)
 * - **Words a reader should never see**: "Register" and "Where it stands" (the screens say "All
 *   queries" and "Status"); a raw `{{field}}` token (the settings show a readable chip and store
 *   the token); and the system sentences "Reading the setting", "This server has not been updated"
 *   and "which is how it works now".
 *
 * ## PENDING
 *
 * Files owned by the detail-page work (`[id]/*`, `src/components/queries/*`) that still broke a
 * rule when this guard was written. They are skipped here so this branch is green on its own, and
 * the list is to be emptied once the detail-page branch is merged: after that the guard covers the
 * whole module. A file that no longer exists, or no longer breaks a rule, fails the last test so
 * the list cannot outlive its reason.
 */

const ROOT = join(__dirname, "..");

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(join(ROOT, dir))) {
    const path = join(dir, name);
    if (statSync(join(ROOT, path)).isDirectory()) walk(path, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(path);
  }
  return out;
}

const FILES = [
  ...walk("src/app/(app)/people/queries"),
  ...walk("src/app/(app)/settings/queries"),
  ...walk("src/components/queries"),
];

/* Emptied after the detail-page branch merges. See the note above. */
const PENDING = new Set<string>([
  /* The bg-sunken "wording as it stood" box, being turned into a plain quoted line. */
  "src/app/(app)/people/queries/[id]/cited-records.tsx",
]);

const code = (path: string): string =>
  readFileSync(join(ROOT, path), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");

/** Every string that is a class list: a quoted or template literal holding a Tailwind-looking token. */
function classLists(source: string): string[] {
  const out: string[] = [];
  for (const match of source.matchAll(/(["'`])((?:\\.|(?!\1)[^\\])*)\1/g)) {
    const text = match[2] ?? "";
    if (/\b(bg|text|border|p|px|py|rounded|flex)-/.test(text)) out.push(text);
  }
  return out;
}

const has = (list: string, pattern: RegExp) => pattern.test(list);

/** What is wrong with one file's source, in words, for the failure message. */
function violations(path: string): string[] {
  const source = code(path);
  const found: string[] = [];
  for (const list of classLists(source)) {
    if (
      has(list, /\bbg-(warning|danger|accent)-soft\b/) &&
      has(list, /\bborder(-[a-z-]+)?\b/) &&
      has(list, /\bp[xy]?-\d/)
    ) {
      found.push(`tinted box: "${list}"`);
    }
    if (has(list, /\bbg-danger\b(?!-)/)) found.push(`danger fill: "${list}"`);
    if (has(list, /success-strong/)) found.push(`success-strong: "${list}"`);
    if (
      has(list, /\bbg-sunken\b/) &&
      has(list, /\bp[xy]?-\d/) &&
      has(list, /\brounded(-[a-z]+)?\b/)
    ) {
      found.push(`sunken block used as a box: "${list}"`);
    }
  }
  if (/\bRegister\b/.test(source)) found.push('the word "Register"');
  if (/Where it stands/.test(source)) found.push('"Where it stands"');
  if (/\{\{[a-z_]+\}\}/.test(source)) found.push("a raw {{field}} token");
  for (const phrase of [
    "Reading the setting",
    "This server has not been updated",
    "which is how it works now",
  ]) {
    if (source.includes(phrase)) found.push(`"${phrase}"`);
  }
  return found;
}

describe("the Queries module keeps the design standard", () => {
  it.each(FILES.filter((path) => !PENDING.has(path)))(
    "%s has no tinted box, danger fill, green, sunken box or banned word",
    (path) => {
      expect(violations(path)).toEqual([]);
    },
  );

  it("lists in PENDING only files that exist and still break a rule", () => {
    for (const path of PENDING) {
      expect(FILES, `${path} no longer exists`).toContain(path);
      expect(
        violations(path).length,
        `${path} is clean now: remove it from PENDING`,
      ).toBeGreaterThan(0);
    }
  });
});

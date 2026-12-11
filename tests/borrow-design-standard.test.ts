import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The Borrow screen against the design standard the Performance and Queries audits set. Source
 * scans over every file of the screen, with comments removed.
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
  ...walk("src/app/(app)/borrow"),
  ...walk("src/components/lending"),
  ...walk("src/lib/lending"),
];

const code = (path: string): string =>
  readFileSync(join(ROOT, path), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");

function classLists(source: string): string[] {
  const out: string[] = [];
  for (const match of source.matchAll(/(["'`])((?:\\.|(?!\1)[^\\])*)\1/g)) {
    const text = match[2] ?? "";
    if (/\b(bg|text|border|p|px|py|rounded|flex)-/.test(text)) out.push(text);
  }
  return out;
}

function violations(path: string): string[] {
  const source = code(path);
  const found: string[] = [];
  for (const list of classLists(source)) {
    if (
      /\bbg-(warning|danger|accent)-soft\b/.test(list) &&
      /\bborder(-[a-z-]+)?\b/.test(list) &&
      /\bp[xy]?-\d/.test(list)
    ) {
      found.push(`tinted box: "${list}"`);
    }
    if (/\bbg-danger\b(?!-)/.test(list)) found.push(`danger fill: "${list}"`);
    if (/success-strong/.test(list)) found.push(`success-strong: "${list}"`);
    if (
      /\bbg-sunken\b/.test(list) &&
      /\bp[xy]?-\d/.test(list) &&
      /\brounded(-[a-z]+)?\b/.test(list)
    ) {
      found.push(`sunken block used as a box: "${list}"`);
    }
  }
  if (/var\(--(muted|border|surface|color-surface|accent)/.test(source)) {
    found.push("a var(--…) colour literal");
  }
  if (/<Callout\b[^>]*tone="(success|warning)"/.test(source)) {
    found.push("a tinted Callout for a status");
  }
  if (/\bcount:\s/.test(source) && /<Tabs\b|TabItem/.test(source)) {
    found.push("a tab count");
  }
  /* A raw status enum printed on screen: a quoted enum used as text rather than compared. */
  for (const token of [
    "WITH_LENDER",
    "IN_REVIEW",
    "AWAITING_PAYOUT",
    "IN_ARREARS",
  ]) {
    const printed = new RegExp(`>\\s*\\{?[^<>]*${token}[^<>]*<`);
    if (printed.test(source)) found.push(`the enum ${token} on screen`);
  }
  if (/APPLICATION_LABELS|LOAN_LABELS/.test(source)) {
    found.push("the old label tables");
  }
  return found;
}

describe("Borrow keeps the design standard", () => {
  it("has files to check", () => {
    expect(FILES.length).toBeGreaterThan(8);
  });
  it.each(FILES)("%s", (path) => {
    expect(violations(path)).toEqual([]);
  });
  it("has one primary NextStep source and no tinted success box", () => {
    const shell = code("src/app/(app)/borrow/borrow-screen.tsx");
    expect(shell).toContain("NextStep");
    expect(shell).not.toMatch(/tone="success"/);
  });
});

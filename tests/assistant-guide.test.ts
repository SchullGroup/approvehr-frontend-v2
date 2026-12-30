import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ALL_PERMISSIONS } from "@/lib/permissions";
import { backendFile } from "../scripts/backend-source";

/**
 * The assistant tells people how to do things from a list the API keeps
 * (`src/modules/ai2/guide.ts`): a page, and the buttons to press on it. It is only as good as
 * the names in it, and those live here. So a page that moved, or a button that was renamed,
 * fails this test instead of sending somebody to look for something that is not there.
 *
 * Skips when there is no backend beside this repo, like the other checks that read it.
 */

const ROOT = path.resolve(import.meta.dirname, "..");
const file = backendFile("src/modules/ai2/guide.ts");
const guide = file && existsSync(file) ? readFileSync(file, "utf8") : null;

function tree(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? tree(full) : [full];
  });
}

/** Every address in the app, with its route groups taken out. */
const pages = new Set(
  tree(path.join(ROOT, "src/app"))
    .filter((one) => one.endsWith("/page.tsx"))
    .map(
      (one) =>
        path
          .relative(path.join(ROOT, "src/app"), path.dirname(one))
          .split(path.sep)
          .filter((part) => !part.startsWith("("))
          .join("/") || "",
    )
    .map((one) => `/${one}`),
);

describe.skipIf(guide === null)("the assistant's how-to list", () => {
  const source = guide ?? "";
  const entries = source
    .slice(source.indexOf("export const GUIDE"))
    .split(/\n {2}\{\n/)
    .slice(1)
    .map((text) => ({
      task: /task: "([^"]+)"/.exec(text)?.[1] ?? "",
      href: /href: "([^"]+)"/.exec(text)?.[1] ?? "",
      text,
    }));

  it("was read", () => {
    expect(entries.length).toBeGreaterThan(40);
  });

  it("only sends people to pages that exist", () => {
    expect(
      entries
        .filter(({ href }) => !pages.has(href.split(/[?#]/)[0] ?? ""))
        .map(({ task, href }) => `${task}: ${href}`),
    ).toEqual([]);
  });

  it("only names buttons that are on a screen", () => {
    const code = tree(path.join(ROOT, "src"))
      .filter((one) => /\.tsx?$/.test(one))
      .map((one) => readFileSync(one, "utf8"))
      .join("\n")
      .replace(/&apos;|&rsquo;|’/g, "'")
      .replace(/&amp;/g, "&")
      .replace(/\s+/g, " ");
    /* A step is a single-quoted string wherever it names a button in double quotes. */
    const named = entries.flatMap(({ task, text }) =>
      [...text.matchAll(/'((?:[^'\\\n]|\\.)*)'/g)].flatMap(([, step]) =>
        [...(step ?? "").matchAll(/"([^"]+)"/g)].map(([, label]) => ({
          task,
          label: (label ?? "").replace(/\\'/g, "'"),
        })),
      ),
    );
    expect(named.length).toBeGreaterThan(60);
    expect(
      named
        .filter(({ label }) => !code.includes(label))
        .map(({ task, label }) => `${task}: "${label}"`),
    ).toEqual([]);
  });

  it("only asks for permissions there are", () => {
    const held = new Set<string>(ALL_PERMISSIONS);
    expect(
      [...source.matchAll(/^\s+(?:needs|andAlso): \[([^\]]*)\]/gm)]
        .flatMap(([, list]) => [...(list ?? "").matchAll(/"([A-Z_]+)"/g)])
        .map(([, name]) => name ?? "")
        .filter((name) => !held.has(name)),
    ).toEqual([]);
  });
});

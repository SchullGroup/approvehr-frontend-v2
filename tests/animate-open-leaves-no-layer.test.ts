import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * `animate-open` is on the panel of every Disclosure, which holds form fields.
 *
 * An animation fill that holds the end state (`forwards` or `both`) keeps an
 * opacity animation in effect after it has finished, and an element with one
 * stays its own stacking layer. A field's dropdown list (`z-50`) is then trapped
 * inside its own panel: the panels after it paint over the list, so the bank list
 * on a person's record showed the next section's labels and boxes through it.
 * The end state is what the element already is, so the fill is not needed.
 *
 * jsdom has no stacking contexts, so this reads the one line that decides it.
 */

describe("animate-open", () => {
  const css = readFileSync("src/app/globals.css", "utf8");
  const rule = /@utility animate-open \{([^}]*)\}/.exec(css)?.[1] ?? "";

  it("exists", () => {
    expect(rule).toContain("animation:");
  });

  it("does not hold its end state, so a finished panel is not a layer", () => {
    const fill = /animation:[^;]*;/.exec(rule)?.[0] ?? "";
    expect(fill).not.toMatch(/\b(both|forwards)\b/);
  });
});

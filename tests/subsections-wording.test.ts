import { describe, expect, it } from "vitest";
import {
  USE_SUBSECTIONS_LABEL,
  USE_SUBSECTIONS_NOTE,
  showsSubsections,
  subsectionsSavedDetail,
  subsectionsSavedTitle,
} from "@/lib/performance/subsections-wording";

/**
 * The Use subsections switch's words, and the one rule every screen reads it by.
 *
 * `null` is "the server did not say", and a screen never reads it as off: hiding what a server that cannot
 * say has would change what somebody sees for nothing.
 */
describe("whether screens list subsections", () => {
  it("lists them while the company uses them", () => {
    expect(showsSubsections(true)).toBe(true);
  });
  it("stops listing them only when the server says the company does not use them", () => {
    expect(showsSubsections(false)).toBe(false);
  });
  it("reads a server that did not say as on, never as off", () => {
    expect(showsSubsections(null)).toBe(true);
  });
});

describe("the switch's words", () => {
  it("is called Use subsections, which the plan, the table and the API all say", () => {
    expect(USE_SUBSECTIONS_LABEL).toBe("Use subsections");
  });
  it("says that turning it off deletes nothing and keeps the questions filed under them", () => {
    expect(USE_SUBSECTIONS_NOTE).toMatch(/deletes nothing/);
    expect(USE_SUBSECTIONS_NOTE).toMatch(/questions filed under them/);
  });
  it("says the same thing in the toast as in the note, and the toast says nothing was deleted when it is turned off", () => {
    expect(subsectionsSavedTitle(true)).toBe("Subsections are on");
    expect(subsectionsSavedTitle(false)).toBe("Subsections are off");
    expect(subsectionsSavedDetail(false)).toBe("Nothing was deleted.");
    expect(subsectionsSavedDetail(true)).toMatch(/hold subsections/);
  });
});

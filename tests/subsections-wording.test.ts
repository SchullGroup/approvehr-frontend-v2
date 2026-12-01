import { describe, expect, it } from "vitest";
import {
  TURN_OFF_SUBSECTIONS_BODY,
  TURN_OFF_SUBSECTIONS_TITLE,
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
    expect(subsectionsSavedDetail(false)).toMatch(/Nothing was deleted\./);
    expect(subsectionsSavedDetail(true)).toMatch(/hold subsections/);
  });
  it("says that off is real: no competency is asked or counted, and a section is scored from its questions", () => {
    expect(USE_SUBSECTIONS_NOTE).toMatch(/No competency is asked on a form/);
    expect(USE_SUBSECTIONS_NOTE).toMatch(/none counts/);
    expect(USE_SUBSECTIONS_NOTE).toMatch(/questions under it that count/);
  });
  it("no longer says the switch only hides screens", () => {
    expect(USE_SUBSECTIONS_NOTE).not.toMatch(
      /the places that offer a subsection do not/,
    );
  });
  it("says in the toast that drafts stop asking competencies, which is what the server does", () => {
    expect(subsectionsSavedDetail(false)).toMatch(
      /Draft periods stop asking competencies/,
    );
  });
});

describe("the question asked before it is turned off", () => {
  it("names the act and says what stops, what is kept and what is not touched", () => {
    expect(TURN_OFF_SUBSECTIONS_TITLE).toBe("Turn off subsections?");
    expect(TURN_OFF_SUBSECTIONS_BODY).toMatch(
      /Competencies stop being asked and stop counting/,
    );
    expect(TURN_OFF_SUBSECTIONS_BODY).toMatch(/Draft periods stop asking them/);
    expect(TURN_OFF_SUBSECTIONS_BODY).toMatch(
      /new periods do not start with them/,
    );
    expect(TURN_OFF_SUBSECTIONS_BODY).toMatch(
      /Periods that have already started keep what they started with/,
    );
    expect(TURN_OFF_SUBSECTIONS_BODY).toMatch(/Nothing is deleted/);
  });
  it("says a draft does not get its competencies back on its own", () => {
    expect(TURN_OFF_SUBSECTIONS_BODY).toMatch(
      /does not get its competencies back/,
    );
  });
  it("quotes no figure, because how many drafts held competencies is the server's to know", () => {
    expect(TURN_OFF_SUBSECTIONS_BODY).not.toMatch(/\d/);
  });
});

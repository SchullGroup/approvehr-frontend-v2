import { describe, expect, it } from "vitest";
import {
  MANAGER_WORDING_TOO_LONG,
  MANAGER_WORDING_TOO_SHORT,
  keepsWording,
  managerPromptOfNew,
  managerPromptPatch,
  managerWordingProblem,
  savedManagerWording,
  wordingNotKept,
  wordingOffered,
} from "@/lib/performance/manager-wording";

/**
 * The second wording of a question, shown only to the manager: the pure half.
 *
 * What these hold: when a form offers the switch, what a save sends (and, as important, what it does
 * not), what is wrong with a wording in the server's sentence, and how a form tells that an older
 * server did not keep the one it was sent. The server holds every rule; none is worked out here, so a
 * disagreement between this and the server shows as the server's own sentence on the form.
 */

describe("what is wrong with a wording", () => {
  it("is the server's sentence for one under 5 characters, trimmed", () => {
    expect(managerWordingProblem("")).toBe(MANAGER_WORDING_TOO_SHORT);
    expect(managerWordingProblem("     ")).toBe(MANAGER_WORDING_TOO_SHORT);
    expect(managerWordingProblem("Four")).toBe(MANAGER_WORDING_TOO_SHORT);
    expect(managerWordingProblem("  Four  ")).toBe(MANAGER_WORDING_TOO_SHORT);
    expect(MANAGER_WORDING_TOO_SHORT).toBe("Write the manager's wording out.");
  });

  it("is the server's sentence for one over 300, and accepts both edges", () => {
    expect(managerWordingProblem("Five!")).toBeNull();
    expect(managerWordingProblem("x".repeat(300))).toBeNull();
    expect(managerWordingProblem(`  ${"x".repeat(300)}  `)).toBeNull();
    expect(managerWordingProblem("x".repeat(301))).toBe(
      MANAGER_WORDING_TOO_LONG,
    );
    expect(MANAGER_WORDING_TOO_LONG).toBe(
      "Keep the manager's wording short enough to read on a phone.",
    );
  });
});

describe("when the switch is offered", () => {
  it.each([
    [[], true],
    [["SELF", "MANAGER"], true],
    [["MANAGER", "PEER"], true],
    [["REPORT", "MANAGER"], true],
    [["MANAGER", "SELF", "PEER"], true],
    [["MANAGER"], false],
    [["SELF"], false],
    [["PEER"], false],
    [["SELF", "PEER"], false],
    [["REPORT"], false],
  ] as const)("for a question asked of %j: %s", (askedOf, expected) => {
    expect(wordingOffered(askedOf)).toBe(expected);
  });

  it("is not offered on a question a manager wrote, whoever it is asked of", () => {
    expect(wordingOffered([], "MANAGER")).toBe(false);
    expect(wordingOffered(["SELF", "MANAGER"], "MANAGER")).toBe(false);
    expect(wordingOffered(["SELF", "MANAGER"], "HR")).toBe(true);
  });

  it("is drawn for a server that has not said, and not for one whose questions came back without the field", () => {
    /* No question yet: not known, so drawn (a save says if it was not kept). */
    expect(keepsWording([])).toBe(true);
    /* A server that keeps one sends the key on every question, null included. */
    expect(keepsWording([{ managerPrompt: null }])).toBe(true);
    expect(keepsWording([{ managerPrompt: "For them" }])).toBe(true);
    /* One deploy behind sends none of it. */
    expect(keepsWording([{}])).toBe(false);
    expect(keepsWording([{}, {}])).toBe(false);
  });
});

describe("the wording a saved question carries", () => {
  it("is the text, and nothing for none, a blank, or a server that did not say", () => {
    expect(savedManagerWording({ managerPrompt: "For them" })).toBe("For them");
    expect(savedManagerWording({ managerPrompt: null })).toBeNull();
    expect(savedManagerWording({ managerPrompt: "" })).toBeNull();
    expect(savedManagerWording({ managerPrompt: "   " })).toBeNull();
    expect(savedManagerWording({})).toBeNull();
    expect(savedManagerWording(null)).toBeNull();
    expect(savedManagerWording(undefined)).toBeNull();
  });
});

describe("what a new question sends", () => {
  const typed = "  How well did they deliver?  ";

  it("sends the wording trimmed, only when it is offered, on and typed", () => {
    expect(
      managerPromptOfNew({ offered: true, on: true, text: typed }),
    ).toEqual({ managerPrompt: "How well did they deliver?" });
  });

  it.each([
    ["not offered", { offered: false, on: true, text: typed }],
    ["switched off", { offered: true, on: false, text: typed }],
    ["nothing typed", { offered: true, on: true, text: "" }],
    ["only spaces typed", { offered: true, on: true, text: "    " }],
  ])("sends nothing when %s", (_label, input) => {
    expect(managerPromptOfNew(input)).toEqual({});
  });
});

describe("what a change to a saved question sends", () => {
  const saved = "How well did they deliver?";

  it("sends a new or changed wording, and nothing when it is what is saved", () => {
    expect(
      managerPromptPatch({
        offered: true,
        on: true,
        text: "New words",
        saved: null,
      }),
    ).toEqual({ managerPrompt: "New words" });
    expect(
      managerPromptPatch({
        offered: true,
        on: true,
        text: "  New words  ",
        saved,
      }),
    ).toEqual({ managerPrompt: "New words" });
    expect(
      managerPromptPatch({ offered: true, on: true, text: saved, saved }),
    ).toEqual({});
    expect(
      managerPromptPatch({
        offered: true,
        on: true,
        text: ` ${saved} `,
        saved,
      }),
    ).toEqual({});
  });

  it("takes a saved wording off with null when the switch is off or the question no longer has two sides", () => {
    expect(
      managerPromptPatch({ offered: true, on: false, text: saved, saved }),
    ).toEqual({ managerPrompt: null });
    expect(
      managerPromptPatch({ offered: false, on: true, text: saved, saved }),
    ).toEqual({ managerPrompt: null });
  });

  it("sends nothing about it where there was none, so a server that does not know the field is never sent one", () => {
    expect(
      managerPromptPatch({ offered: true, on: false, text: "", saved: null }),
    ).toEqual({});
    expect(
      managerPromptPatch({ offered: false, on: false, text: "", saved: null }),
    ).toEqual({});
    /* On with nothing typed is a form problem the caller refuses first; it sends nothing here. */
    expect(
      managerPromptPatch({ offered: true, on: true, text: "  ", saved: null }),
    ).toEqual({});
  });
});

describe("whether the server kept what it was sent", () => {
  it("says it did not when the answer has no such key", () => {
    expect(wordingNotKept({ managerPrompt: "For them" }, { id: "q1" })).toBe(
      true,
    );
    expect(wordingNotKept({ managerPrompt: null }, { id: "q1" })).toBe(true);
  });

  it("is quiet when the answer carries the key, null or text", () => {
    expect(
      wordingNotKept(
        { managerPrompt: "For them" },
        { managerPrompt: "For them" },
      ),
    ).toBe(false);
    expect(
      wordingNotKept({ managerPrompt: null }, { managerPrompt: null }),
    ).toBe(false);
  });

  it("is quiet when nothing about the wording was sent, whatever came back", () => {
    expect(wordingNotKept({}, { id: "q1" })).toBe(false);
    expect(wordingNotKept({}, undefined)).toBe(false);
  });

  it("claims nothing about an answer it was not given", () => {
    expect(wordingNotKept({ managerPrompt: "For them" }, undefined)).toBe(
      false,
    );
    expect(wordingNotKept({ managerPrompt: "For them" }, null)).toBe(false);
    expect(wordingNotKept({ managerPrompt: "For them" }, "ok")).toBe(false);
  });
});

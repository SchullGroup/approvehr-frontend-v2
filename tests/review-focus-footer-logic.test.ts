import { describe, expect, it } from "vitest";
import {
  footerAction,
  keyboardHint,
  neededWords,
} from "@/app/(focus)/performance/reviews/[id]/answer/focus-logic";

/**
 * What the footer of the answer form offers, decided in one place.
 *
 * There is always one button. Next on a page that is not finished says what it
 * needs, the last page walks to the answers still missing before it offers Send,
 * and a form the server holds closed offers only the way out. These are the decisions on their own; the form that applies
 * them is read in `focus-form-footer.test.tsx`.
 */

const base = {
  resumed: false,
  needs: null,
  skippable: false,
  left: 0,
  editing: false,
  sendClosed: false,
} as const;

describe("footerAction", () => {
  it("starts a form, and continues one that was opened again", () => {
    expect(footerAction({ ...base, page: "intro" })).toEqual({
      kind: "go",
      label: "Start",
      needs: null,
    });
    expect(footerAction({ ...base, page: "intro", resumed: true })).toEqual({
      kind: "go",
      label: "Continue",
      needs: null,
    });
  });

  it("goes on with Next, or Skip where the page is optional and empty", () => {
    expect(footerAction({ ...base, page: "question" })).toEqual({
      kind: "go",
      label: "Next",
      needs: null,
    });
    expect(footerAction({ ...base, page: "summary", skippable: true })).toEqual(
      { kind: "go", label: "Skip", needs: null },
    );
  });

  it("keeps Next on a page that cannot be left yet, with what it needs", () => {
    for (const page of ["question", "mark", "potential"] as const) {
      expect(
        footerAction({ ...base, page, needs: neededWords("pick") }),
      ).toEqual({
        kind: "go",
        label: "Next",
        needs: "Pick an answer to go on.",
      });
    }
  });

  it("says Done on an answer opened from the last page to change it", () => {
    expect(
      footerAction({
        ...base,
        page: "question",
        editing: true,
        skippable: true,
      }),
    ).toEqual({ kind: "go", label: "Done", needs: null });
  });

  it("sends from the preview when nothing is in the way", () => {
    expect(footerAction({ ...base, page: "check" })).toEqual({ kind: "send" });
  });

  it("offers neither Start nor Send while the server holds the form closed", () => {
    for (const page of ["intro", "check"] as const) {
      expect(footerAction({ ...base, page, sendClosed: true })).toEqual({
        kind: "leave",
      });
    }
  });

  it("puts the way to the missing answers in Send's place, closed or not", () => {
    for (const sendClosed of [false, true]) {
      expect(
        footerAction({ ...base, page: "check", left: 2, sendClosed }),
      ).toEqual({ kind: "answer", label: "Answer 2 more" });
    }
  });
});

describe("keyboardHint", () => {
  it("is nowhere on the first screen or the preview, where no key does anything", () => {
    expect(keyboardHint("intro", false, "⌘ Enter")).toBeNull();
    expect(keyboardHint("check", false, "⌘ Enter")).toBeNull();
  });

  it("names the key beside an option where a page is answered by one", () => {
    expect(keyboardHint("question", true, "⌘ Enter")).toMatch(
      /Press an answer's key/,
    );
    expect(keyboardHint("mark", true, "Ctrl Enter")).toMatch(
      /Press an answer's key/,
    );
  });

  it("names the machine's own shortcut where a page is written", () => {
    expect(keyboardHint("question", false, "⌘ Enter")).toBe(
      "⌘ Enter goes on. Esc saves and closes.",
    );
    expect(keyboardHint("summary", false, "Ctrl Enter")).toBe(
      "Ctrl Enter goes on. Esc saves and closes.",
    );
  });
});

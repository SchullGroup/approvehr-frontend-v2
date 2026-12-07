import { describe, expect, it } from "vitest";
import {
  ARCHIVE_BODY,
  archiveOffer,
  archivedToast,
  canEndEarly,
  endEarlyBody,
  endEarlyTitle,
  endedWords,
  restoredToast,
} from "@/lib/performance/period-end";

/**
 * Ending a period early, and putting one away: what is offered when, and what is honestly said.
 *
 * Nothing about these is visible to `tsc`. A wrong stage offering "Archive" on a running period
 * is a button whose only outcome is a refusal, and a sentence that says a form was "deleted"
 * claims something the database does not do.
 */

describe("which stages can be ended early", () => {
  it("offers it from self-review and manager review, where Publish is not offered", () => {
    expect(canEndEarly("SELF")).toBe(true);
    expect(canEndEarly("MANAGER")).toBe(true);
  });

  it("does not offer it at score review (that is Publish), before a start or after the end", () => {
    expect(canEndEarly("CALIBRATION")).toBe(false);
    expect(canEndEarly("DRAFT")).toBe(false);
    expect(canEndEarly("PUBLISHED")).toBe(false);
    expect(canEndEarly(undefined)).toBe(false);
  });
});

describe("what can be archived or restored", () => {
  it("archives a draft and a published period", () => {
    expect(archiveOffer({ stage: "DRAFT", archivedAt: null })).toBe("archive");
    expect(archiveOffer({ stage: "PUBLISHED", archivedAt: null })).toBe(
      "archive",
    );
  });

  it("offers nothing for a period that is running: end it first", () => {
    for (const stage of ["SELF", "MANAGER", "CALIBRATION"] as const) {
      expect(archiveOffer({ stage, archivedAt: null })).toBeNull();
    }
  });

  it("offers a restore for anything that has been put away, whatever its stage", () => {
    for (const stage of ["DRAFT", "PUBLISHED"] as const) {
      expect(
        archiveOffer({ stage, archivedAt: "2026-12-07T10:00:00.000Z" }),
      ).toBe("restore");
    }
  });

  it("offers nothing where the server does not say: absent is not 'not archived'", () => {
    expect(archiveOffer({ stage: "DRAFT" })).toBeNull();
    expect(archiveOffer({ stage: "PUBLISHED" })).toBeNull();
  });
});

describe("the question before a period is ended", () => {
  it("names the period", () => {
    expect(endEarlyTitle("H2 2026 Appraisal")).toBe(
      "End H2 2026 Appraisal now?",
    );
  });

  it("says it is final and publishes from what has been sent", () => {
    const text = endEarlyBody(3).join(" ");
    expect(text).toMatch(/publishes the results now/);
    expect(text).toMatch(/cannot be undone/);
  });

  it("counts the people who still owe something, in the singular and the plural", () => {
    expect(endEarlyBody(1).join(" ")).toMatch(
      /1 person has not sent everything/,
    );
    expect(endEarlyBody(4).join(" ")).toMatch(
      /4 people have not sent everything/,
    );
  });

  it("says what happens to a form that was not sent: left out, never deleted", () => {
    const text = endEarlyBody(2).join(" ");
    expect(text).toMatch(/left out/);
    expect(text).toMatch(/Nobody can fill them in after this/);
    expect(text).toMatch(/count towards nobody's score/);
    for (const owing of [null, 0, 1, 5]) {
      expect(endEarlyBody(owing).join(" ")).not.toMatch(/delet|discard/i);
    }
  });

  it("does not talk of late people when everything is in", () => {
    const text = endEarlyBody(0).join(" ");
    expect(text).toMatch(/Everything that was asked for has been sent/);
    expect(text).not.toMatch(/not sent everything/);
  });

  it("names no number when this reader cannot see who owes what: zero would read as nobody being late", () => {
    const text = endEarlyBody(null).join(" ");
    expect(text).toMatch(/Any form not sent by now is left out/);
    expect(text).not.toMatch(/\d+ (person|people)/);
    expect(text).not.toMatch(/Everything that was asked for/);
  });

  it("says who is told, and what an unscored person finishes with", () => {
    const text = endEarlyBody(1).join(" ");
    expect(text).toMatch(/whose manager has sent a review is told/);
    expect(text).toMatch(/Anybody with no score finishes with none/);
  });
});

describe("what is said afterwards", () => {
  it("names the people who finish with no score", () => {
    const words = endedWords("H2 2026", ["Ada Eze", "Bola Ade"]);
    expect(words.title).toBe("H2 2026 ended and published");
    expect(words.detail).toBe(
      "2 people finish with no score: Ada Eze, Bola Ade.",
    );
  });

  it("uses the singular for one", () => {
    expect(endedWords("H2", ["Ada Eze"]).detail).toBe(
      "1 person finishes with no score: Ada Eze.",
    );
  });

  it("says people can read their reviews when nobody is left without a score", () => {
    expect(endedWords("H2", []).detail).toMatch(/People can now read/);
  });
});

describe("archiving says what it does and does not do", () => {
  it("keeps the forms and scores, keeps the link working and says where to restore it", () => {
    expect(ARCHIVE_BODY).toMatch(
      /leaves the list of periods and nothing else changes/,
    );
    expect(ARCHIVE_BODY).toMatch(/forms and scores are kept/);
    expect(ARCHIVE_BODY).toMatch(/a link to it still opens it/);
    expect(ARCHIVE_BODY).toMatch(/Archived on the Periods tab/);
  });

  it("does not claim a deletion", () => {
    expect(ARCHIVE_BODY).not.toMatch(/delet|remov/i);
    expect(archivedToast("H2").detail).not.toMatch(/delet/i);
  });

  it("says where it went, and that it is back", () => {
    expect(archivedToast("H2 2026").title).toBe("H2 2026 archived");
    expect(archivedToast("H2 2026").detail).toMatch(
      /Archived on the Periods tab/,
    );
    expect(restoredToast("H2 2026")).toBe("H2 2026 is back in the list");
  });
});

import { describe, expect, it } from "vitest";
import { inOurWords, sharedNote } from "@/lib/performance/follow-up-words";

const written = (employeeName: string) => ({
  employeeName,
  note: `${employeeName}'s review has been written but not finalised, so they have not been told their rating.`,
});

describe("a follow-up list's sentence", () => {
  it("is said once, about them, where every row says the same thing", () => {
    expect(sharedNote([written("Ada Obi"), written("Bola Ade")])).toBe(
      "Their appraisal has been written but not finalised, so they have not been told their rating.",
    );
  });

  it("agrees with its verb where the name was the subject", () => {
    expect(
      sharedNote([
        {
          employeeName: "Ada Obi",
          note: "Ada Obi has not acknowledged or disputed their rating yet.",
        },
      ]),
    ).toBe("They have not acknowledged or disputed their rating yet.");
  });

  it("is left to each row where the rows say different things", () => {
    expect(
      sharedNote([
        written("Ada Obi"),
        { employeeName: "Bola Ade", note: "Bola Ade joined last week." },
      ]),
    ).toBeNull();
    expect(sharedNote([])).toBeNull();
  });

  it("uses the module's own words for a period and a score", () => {
    expect(
      inOurWords("They have no mark. They would finish this cycle unscored."),
    ).toBe("They have no score. They would finish this period unscored.");
  });
});

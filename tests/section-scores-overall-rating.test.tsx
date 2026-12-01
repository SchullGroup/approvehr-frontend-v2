import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { ApiSectionScore, ApiSectionScores } from "@/lib/api/performance";
import { SectionScores } from "@/components/performance/section-scores";

/**
 * A section worked out from its own overall rating, in a person's score by section (Phase 4c).
 *
 * Its figure is the rating and nothing under it: the server sends one row for it like any section, with
 * the rating as its figure and the number of ratings it was made from as its count, or no figure and its
 * own sentence when nobody has rated it. The screen draws exactly that. A section with no rating is never
 * drawn as 0%, and nothing here works out a figure.
 */

const row = (over: Partial<ApiSectionScore>): ApiSectionScore => ({
  sectionId: "s-beh",
  name: "Behavioural competency",
  order: 1,
  component: null,
  asked: true,
  scoreBp: 7500,
  evidenceCount: 1,
  reason: null,
  note: null,
  subsections: null,
  ...over,
});

const draw = (manager: ApiSectionScore[], self: ApiSectionScore[] = []) =>
  render(<SectionScores sections={{ manager, self } as ApiSectionScores} />);

const side = (title: string) => screen.getByRole("list", { name: title });

describe("a section worked out from its overall rating", () => {
  it("shows the rating the server sends as its figure, with how many it was made from", () => {
    draw([row({})]);
    const manager = side("Recorded by the manager");
    expect(within(manager).getByText("Behavioural competency")).toBeVisible();
    expect(within(manager).getByText("4.0 out of 5")).toBeVisible();
    expect(within(manager).getByText("1 answer")).toBeVisible();
  });

  it("counts the appraisers' ratings it was made from, as the server says", () => {
    draw([row({ evidenceCount: 3 })]);
    expect(
      within(side("Recorded by the manager")).getByText("3 answers"),
    ).toBeVisible();
  });

  it("says nothing was recorded, in the server's sentence, and draws no figure, when nobody has rated it", () => {
    draw([
      row({
        scoreBp: null,
        evidenceCount: 0,
        reason: "NO_DATA",
        note: "Nothing recorded.",
      }),
    ]);
    const manager = side("Recorded by the manager");
    expect(within(manager).getByText("Nothing recorded.")).toBeVisible();
    expect(within(manager).queryByText(/out of 5/)).toBeNull();
    expect(within(manager).queryByText(/%/)).toBeNull();
    expect(within(manager).queryByRole("progressbar")).toBeNull();
  });

  it("keeps the two sides apart: the person's own rating is theirs and the manager's is the manager's", () => {
    draw([row({ scoreBp: 10000 })], [row({ scoreBp: 5000, evidenceCount: 1 })]);
    expect(side("Recorded by the manager")).toBeInTheDocument();
    expect(side("Answered by the employee")).toBeInTheDocument();
  });
});

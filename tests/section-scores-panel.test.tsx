import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { ApiSectionScore, ApiSectionScores } from "@/lib/api/performance";
import { SectionScores } from "@/components/performance/section-scores";

/**
 * A person's score by section, under the parts of the score.
 *
 * It moves no mark and writes no sentence: a figure is the server's, a section
 * with no figure is the server's own sentence and no number, and a figure that
 * was never produced is never drawn as 0%. Two sides, kept apart.
 */

const section = (over: Partial<ApiSectionScore>): ApiSectionScore => ({
  sectionId: "s1",
  name: "Core competency",
  order: 0,
  component: "CORE_COMPETENCY",
  asked: true,
  scoreBp: 7500,
  evidenceCount: 4,
  reason: null,
  note: null,
  subsections: null,
  ...over,
});

const NOT_ASKED = '"Reflection" is not asked of the person.';
const LEADS_NOBODY =
  '"Leadership" is only for people who lead others, and Ada Tester leads nobody. 2 recorded answers are not counted.';
const WRITTEN =
  "A written answer is read by people and never counts towards the score.";

const sections: ApiSectionScores = {
  manager: [
    section({ sectionId: "m1", name: "Core competency", scoreBp: 7500 }),
    section({
      sectionId: "m2",
      name: "Behavioural competency",
      scoreBp: null,
      evidenceCount: 0,
      reason: "NO_DATA",
      note: "Nothing recorded.",
    }),
    section({
      sectionId: "m3",
      name: "Leadership",
      asked: false,
      scoreBp: null,
      evidenceCount: 2,
      reason: "MANAGERS_ONLY",
      note: LEADS_NOBODY,
    }),
  ],
  self: [
    section({ sectionId: "s1", name: "Core competency", scoreBp: 5000 }),
    section({
      sectionId: "s2",
      name: "Reflection",
      asked: false,
      scoreBp: null,
      evidenceCount: 0,
      reason: "NOT_ASKED_OF_THIS_SIDE",
      note: NOT_ASKED,
    }),
  ],
};

const sideOf = (title: string) => screen.getByRole("list", { name: title });

describe("SectionScores", () => {
  it("draws nothing where the server sent no sections", () => {
    const { container } = render(<SectionScores sections={undefined} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("draws nothing where both sides are empty", () => {
    const { container } = render(
      <SectionScores sections={{ manager: [], self: [] }} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("keeps what the manager recorded apart from what the person answered", () => {
    render(<SectionScores sections={sections} />);
    const manager = sideOf("Recorded by the manager");
    const self = sideOf("Answered by the employee");
    expect(within(manager).getByText("Leadership")).toBeInTheDocument();
    expect(within(self).queryByText("Leadership")).toBeNull();
    expect(within(self).getByText("Reflection")).toBeInTheDocument();
    expect(within(manager).queryByText("Reflection")).toBeNull();
  });

  it("gives a section's figure out of 5 and what it is over", () => {
    render(<SectionScores sections={sections} />);
    const manager = sideOf("Recorded by the manager");
    // 7500 basis points is 4.0 on the 1.0 to 5.0 scale.
    expect(within(manager).getByText("4.0 out of 5")).toBeInTheDocument();
    expect(within(manager).getByText("4 answers")).toBeInTheDocument();
    expect(
      within(manager).getByRole("progressbar", { name: "Core competency" }),
    ).toHaveAttribute("aria-valuenow", "7500");
  });

  it("says why in the server's own sentence, with no figure, for a section nothing was recorded in", () => {
    render(<SectionScores sections={sections} />);
    const manager = sideOf("Recorded by the manager");
    expect(within(manager).getByText("Nothing recorded.")).toBeInTheDocument();
    expect(
      within(manager).queryByRole("progressbar", {
        name: "Behavioural competency",
      }),
    ).toBeNull();
  });

  it("never draws an absence as 0%", () => {
    render(<SectionScores sections={sections} />);
    expect(screen.queryByText(/0%/)).toBeNull();
    expect(screen.queryByText(/^0(\.0)? out of 5$/)).toBeNull();
    // Three sections have no figure on the manager side and one on the self side.
    expect(screen.getAllByRole("progressbar")).toHaveLength(2);
  });

  it("draws a section that is not asked as the server's sentence and no figure", () => {
    render(<SectionScores sections={sections} />);
    expect(screen.getByText(LEADS_NOBODY)).toBeInTheDocument();
    expect(screen.getByText(NOT_ASKED)).toBeInTheDocument();
    expect(
      screen.queryByRole("progressbar", { name: "Leadership" }),
    ).toBeNull();
    expect(
      screen.queryByRole("progressbar", { name: "Reflection" }),
    ).toBeNull();
  });

  it("draws no subsection lines where the company does not use subsections", () => {
    render(<SectionScores sections={sections} />);
    expect(screen.queryByText("Teamwork")).toBeNull();
  });

  it("draws the subsections under their section where the server sends them", () => {
    render(
      <SectionScores
        sections={{
          manager: [
            section({
              subsections: [
                {
                  competencyId: "c1",
                  name: "Teamwork",
                  answerKind: "RATING",
                  scoreBp: 10000,
                  evidenceCount: 1,
                  asked: true,
                  reason: null,
                  note: null,
                },
                {
                  competencyId: "c2",
                  name: "Reflection",
                  answerKind: "TEXT",
                  scoreBp: null,
                  evidenceCount: 1,
                  asked: true,
                  reason: "WRITTEN",
                  note: WRITTEN,
                },
                {
                  competencyId: "c3",
                  name: "Initiative",
                  answerKind: "RATING",
                  scoreBp: null,
                  evidenceCount: 0,
                  asked: true,
                  reason: "NO_DATA",
                  note: "Nothing recorded.",
                },
              ],
            }),
          ],
          self: [],
        }}
      />,
    );
    expect(screen.getByText("Teamwork")).toBeInTheDocument();
    expect(screen.getByText("5.0 out of 5")).toBeInTheDocument();
    // A written answer is read, not scored, in the server's words.
    expect(screen.getByText(WRITTEN)).toBeInTheDocument();
    expect(screen.getByText("Nothing recorded.")).toBeInTheDocument();
    expect(screen.queryByText(/0%/)).toBeNull();
  });

  it("leaves out a side the server listed nothing for", () => {
    render(
      <SectionScores sections={{ manager: sections.manager, self: [] }} />,
    );
    expect(
      screen.queryByRole("list", { name: "Answered by the employee" }),
    ).toBeNull();
    expect(sideOf("Recorded by the manager")).toBeInTheDocument();
  });
});

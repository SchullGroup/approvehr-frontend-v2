import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { ApiSectionScore, ApiSectionScores } from "@/lib/api/performance";
import { SectionScores } from "@/components/performance/section-scores";

/**
 * A person's score by section, under the parts of the score.
 *
 * One table: a row for each section somebody recorded something in, a column for
 * the manager and one for the employee. It moves no mark and writes no sentence:
 * a figure is the server's, a section with none is named in one tooltip with the
 * server's own sentence, and a figure that was never produced is an empty cell
 * and never a 0.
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

/** A section's cells, by column: [manager, employee]. */
const row = (name: string) => {
  const found = screen.getByRole("rowheader", { name }).closest("tr");
  return within(found as HTMLElement)
    .getAllByRole("cell")
    .map((cell) => cell.textContent);
};
const columns = () =>
  screen.getAllByRole("columnheader").map((one) => one.textContent);
const left = async () => {
  await userEvent.click(
    screen.getByRole("button", { name: "Sections not in this list" }),
  );
  return document.body;
};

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

  it("draws nothing where nobody recorded a figure for any of them", () => {
    const { container } = render(
      <SectionScores
        sections={{
          manager: [
            section({ scoreBp: null, evidenceCount: 0, reason: "NO_DATA" }),
          ],
          self: [],
        }}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("keeps what the manager recorded apart from what the person answered", () => {
    render(
      <SectionScores
        sections={{
          manager: [
            section({ scoreBp: 7500 }),
            section({ sectionId: "s2", name: "Craft", scoreBp: 10000 }),
          ],
          self: [section({ scoreBp: 5000 })],
        }}
      />,
    );
    expect(columns().slice(1)).toEqual(["Manager", "Employee"]);
    // 7500 basis points is 4.0 on the 1.0 to 5.0 scale.
    expect(row("Core competency")).toEqual(["4.0", "3.0"]);
    /* The person was not asked about it: an empty cell, never a 0. */
    expect(row("Craft")).toEqual(["5.0", ""]);
  });

  it("names a section with no figure once, with the server's own sentence, and never as a row or a 0", async () => {
    render(<SectionScores sections={sections} />);
    for (const name of ["Behavioural competency", "Leadership", "Reflection"]) {
      expect(screen.queryByRole("rowheader", { name })).toBeNull();
    }
    expect(screen.queryByText(/0%/)).toBeNull();
    expect(screen.queryByText(/^0(\.0)?$/)).toBeNull();
    const said = await left();
    expect(said).toHaveTextContent("Behavioural competency: Nothing recorded.");
    expect(said).toHaveTextContent(LEADS_NOBODY);
    expect(said).toHaveTextContent(NOT_ASKED);
  });

  it("draws no subsection lines where the company does not use subsections", () => {
    render(<SectionScores sections={sections} />);
    expect(screen.queryByText("Teamwork")).toBeNull();
  });

  it("draws the subsections under their section where the server sends them", async () => {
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
    expect(row("Teamwork")).toEqual(["5.0"]);
    // A written answer is read, not scored, in the server's words.
    const said = await left();
    expect(said).toHaveTextContent(WRITTEN);
    expect(said).toHaveTextContent("Initiative: Nothing recorded.");
    expect(screen.queryByText(/0%/)).toBeNull();
  });

  it("leaves out a side the server listed nothing for", () => {
    render(
      <SectionScores sections={{ manager: sections.manager, self: [] }} />,
    );
    expect(columns().slice(1)).toEqual(["Manager"]);
  });
});

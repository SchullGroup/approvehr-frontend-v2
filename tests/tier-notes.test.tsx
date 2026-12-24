import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TierNotes } from "@/components/performance/tier-notes";
import { IDS } from "./appraiser-tiers-fixtures";

/**
 * How a person's figures were combined across the tiers, in the server's words.
 *
 * The sentence is the server's and is drawn as it came. Under it each tier's share, what it counted for once a tier
 * nobody answered had dropped out, and how many answered. A tier nobody answered is a line that says so and never a
 * 0%. Nothing at all where the server sent nothing readable.
 */

const explanation = {
  kind: "SECTION",
  sectionId: IDS.behaviour,
  questionId: null,
  name: "Behavioural competency",
  sentence:
    "Behavioural competency is split across Manager 30%, Team lead 30% and Management 40%. Team lead has not answered, so its share is spread over Manager and Management, in proportion to their own.",
  lines: [
    {
      tier: "MANAGER",
      label: "Manager",
      shareBp: 3000,
      countedBp: 4286,
      answers: 1,
    },
    {
      tier: "TEAM_LEAD",
      label: "Team lead",
      shareBp: 3000,
      countedBp: 0,
      answers: 0,
    },
    {
      tier: "MANAGEMENT",
      label: "Management",
      shareBp: 4000,
      countedBp: 5714,
      answers: 2,
    },
  ],
};

describe("how the tiers counted", () => {
  it("draws the server's sentence and each tier's line", () => {
    render(<TierNotes explanations={[explanation]} />);
    expect(
      screen.getByRole("heading", { name: "How the tiers counted" }),
    ).toBeInTheDocument();
    expect(screen.getByText(explanation.sentence)).toBeInTheDocument();
    expect(
      screen.getByText("Manager 30% · counted for 42.86% · 1 answered"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Management 40% · counted for 57.14% · 2 answered"),
    ).toBeInTheDocument();
  });

  it("says a tier nobody answered did, and never reads it as 0%", () => {
    render(<TierNotes explanations={[explanation]} />);
    expect(
      screen.getByText("Team lead 30% · nobody has answered"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Team lead 30% · counted for 0%/)).toBeNull();
  });

  it("names a question that carries a split of its own beside its section", () => {
    render(
      <TierNotes
        explanations={[
          explanation,
          {
            ...explanation,
            kind: "QUESTION",
            questionId: "q1",
            name: "Do they communicate clearly?",
            sentence:
              '"Do they communicate clearly?" is split across Manager 70% and Management 30%. Every tier answered.',
            lines: [],
          },
        ]}
      />,
    );
    expect(
      screen.getByText(
        '"Do they communicate clearly?" is split across Manager 70% and Management 30%. Every tier answered.',
      ),
    ).toBeInTheDocument();
  });

  it("draws nothing where the server sent none, or sent something it cannot be read from", () => {
    const { container, rerender } = render(
      <TierNotes explanations={undefined} />,
    );
    expect(container).toBeEmptyDOMElement();
    rerender(<TierNotes explanations={[]} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<TierNotes explanations={[{ kind: "SECTION" }]} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<TierNotes explanations="nonsense" />);
    expect(container).toBeEmptyDOMElement();
  });
});

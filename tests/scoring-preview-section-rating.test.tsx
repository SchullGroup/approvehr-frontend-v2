import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ApiScoringPreview } from "@/lib/api/performance";

/**
 * A section worked out from its own overall rating, in the preview of what counts (Phase 4c).
 *
 * Under such a section the server lists one item instead of its questions: the whole section is
 * worked out from one rating, and what is under it is asked and not scored. The preview says exactly
 * that and lists no question under it, because a list of questions would read as counting.
 */

const { ScoringPreviewCard } =
  await import("@/components/performance/scoring-preview");

const preview = (): ApiScoringPreview => ({
  basis: { cycleId: "c1", cycleName: "H2 2026 appraisal", stage: "DRAFT" },
  from: "saved",
  problems: [],
  appraisals: [
    {
      appraisal: "MANAGER",
      label: "Manager appraisal",
      weightBp: 4000,
      workedOutFrom: "QUESTIONS",
      counts: true,
      warning: null,
      parts: [],
      overallRating: false,
      sections: [
        {
          sectionId: "s-beh",
          name: "Behavioural competency",
          weightBp: 5000,
          mark: null,
          items: [
            {
              kind: "SECTION_OVERALL_RATING",
              sectionId: "s-beh",
              name: "Behavioural competency",
            },
          ],
        },
        {
          sectionId: "s-core",
          name: "Core competencies",
          weightBp: 5000,
          mark: null,
          items: [
            {
              kind: "OTHER_QUESTIONS",
              weightBp: null,
              questions: [
                {
                  questionId: "q1",
                  prompt: "How was the handover?",
                  kind: "RATING",
                },
              ],
            },
          ],
        },
      ],
    },
  ],
});

const draw = () =>
  render(
    <ScoringPreviewCard
      result={{
        preview: preview(),
        loading: false,
        error: null,
        predates: false,
        reload: vi.fn(),
      }}
    />,
  );

describe("a section worked out from its overall rating", () => {
  it("says it is worked out from its overall rating, under its own name", () => {
    draw();
    const manager = screen.getByRole("region", { name: "Manager appraisal" });
    expect(
      within(manager).getByText("Worked out from its overall rating."),
    ).toBeInTheDocument();
    expect(
      within(manager).getByText("Behavioural competency"),
    ).toBeInTheDocument();
  });

  it("does not say the section's name a second time under itself", () => {
    draw();
    const manager = screen.getByRole("region", { name: "Manager appraisal" });
    expect(within(manager).getAllByText("Behavioural competency")).toHaveLength(
      1,
    );
  });

  it("lists no question under it, and still lists the questions of a section that scores them", () => {
    draw();
    const manager = screen.getByRole("region", { name: "Manager appraisal" });
    expect(
      within(manager).getByText("How was the handover?"),
    ).toBeInTheDocument();
  });

  it("does not break the list for an item of a kind it has not heard of", () => {
    const odd = preview();
    odd.appraisals[0]!.sections[0]!.items = [
      { kind: "SECTION_OVERALL_RATING", sectionId: "a", name: "A" },
      { kind: "SECTION_OVERALL_RATING", sectionId: "b", name: "B" },
    ];
    render(
      <ScoringPreviewCard
        result={{
          preview: odd,
          loading: false,
          error: null,
          predates: false,
          reload: vi.fn(),
        }}
      />,
    );
    expect(
      screen.getAllByText("Worked out from its overall rating."),
    ).toHaveLength(2);
  });
});

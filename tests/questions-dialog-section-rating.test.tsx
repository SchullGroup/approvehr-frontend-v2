import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { QuestionsDialog } from "@/app/(app)/performance/period-dialogs";
import type { ApiQuestion } from "@/lib/api/performance";

/**
 * The questions of a period that has started, with a section's overall rating asked on its form
 * (Phase 4c). It is not a question somebody wrote: its prompt is the section's name and who is asked is
 * changed from the period's Questions tab, so this list leaves it out, as it leaves out a subsection.
 */

const listed: ApiQuestion[] = [];

vi.mock("@/lib/store/performance", () => ({
  useCycleQuestions: () => ({
    questions: listed,
    loading: false,
    reload: vi.fn(),
  }),
  useFramework: () => ({
    competencies: [],
    groups: [],
    loading: false,
    error: null,
    source: "api",
  }),
}));

const question = (
  id: string,
  prompt: string,
  over: Partial<ApiQuestion> = {},
): ApiQuestion => ({
  id,
  reviewCycleId: "c-1",
  competencyId: null,
  prompt,
  kind: "TEXT",
  askedOf: ["SELF"],
  required: true,
  options: [],
  allowCustom: false,
  order: 1,
  source: "MANAGER",
  departmentIds: [],
  ...over,
});

describe("a section's overall rating in the questions of a started period", () => {
  it("is left out of the list, and the questions somebody wrote stay", () => {
    listed.length = 0;
    listed.push(
      question("q-1", "What went well?"),
      question("q-2", "Behavioural competency", {
        kind: "RATING",
        answersSection: true,
        sectionId: "s-beh",
        askedOf: ["SELF", "MANAGER"],
      }),
    );
    render(
      <QuestionsDialog
        open
        cycleId="c-1"
        onClose={vi.fn()}
        onUpdate={vi.fn()}
        onRemove={vi.fn()}
      />,
    );
    expect(screen.getByText("What went well?")).toBeInTheDocument();
    expect(screen.queryByText("Behavioural competency")).toBeNull();
  });
});

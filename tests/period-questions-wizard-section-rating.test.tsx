import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiQuestion } from "@/lib/api/performance";

/**
 * Add questions, with a section's overall rating among the period's questions (Phase 4c).
 *
 * The question is on its section's page like any other, so it is not lost, but it is not an ordinary
 * question: its prompt is the section's name and who is asked is changed from the period's Questions tab.
 * It carries a plain label saying what it is, and none of Edit, Move up, Move down or Remove, because
 * each would be refused.
 */

const state = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  questions: [] as unknown[],
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: state.push, replace: state.replace }),
}));
vi.mock("@/lib/permissions", () => ({ useCan: () => true }));
vi.mock("@/lib/store/features", () => ({ useShowsSubsections: () => true }));
vi.mock("@/lib/store/departments", () => ({
  useDepartments: () => ({ flat: [], loading: false, error: null }),
}));
vi.mock("@/lib/store/performance", () => ({
  useAppraisals: () => ({ cycles: [{ id: "c1", name: "H2", stage: "DRAFT" }] }),
  useCycleQuestions: () => ({
    questions: state.questions,
    loading: false,
    error: null,
    reload: vi.fn(),
  }),
  useNothingCounts: () => new Map(),
  useFramework: () => ({ competencies: [] }),
  useSections: () => ({
    loading: false,
    sections: [
      {
        id: "s-beh",
        name: "Behavioural competency",
        order: 0,
        component: null,
        askedOf: ["SELF", "MANAGER"],
        managersOnly: false,
      },
    ],
  }),
  useCycleMutations: () => ({
    addQuestion: vi.fn(),
    updateQuestion: vi.fn(),
    removeQuestion: vi.fn(),
    reorderQuestions: vi.fn(),
  }),
}));

const q = (over: Partial<ApiQuestion> & { id: string }): ApiQuestion =>
  ({
    reviewCycleId: "c1",
    competencyId: null,
    sectionId: null,
    prompt: over.id,
    kind: "RATING",
    askedOf: ["SELF"],
    required: true,
    options: [],
    allowCustom: false,
    order: 0,
    source: "HR",
    departmentIds: [],
    ...over,
  }) as ApiQuestion;

const { QuestionsWizard } =
  await import("@/app/(app)/performance/periods/[id]/questions/questions-wizard");

beforeEach(() => {
  state.questions = [
    q({
      id: "Behavioural competency",
      sectionId: "s-beh",
      askedOf: ["SELF", "MANAGER"],
      answersSection: true,
    }),
    q({ id: "How was the teamwork?", sectionId: "s-beh" }),
  ];
});

const toThePage = async () => {
  render(<QuestionsWizard cycleId="c1" />);
  await userEvent.click(screen.getByRole("button", { name: "Continue" }));
};

describe("a section's overall rating on its section's page", () => {
  it("is listed, with a label saying what it is", async () => {
    await toThePage();
    expect(
      screen.getByRole("heading", { name: "Behavioural competency" }),
    ).toBeInTheDocument();
    const row = screen
      .getByText("Behavioural competency", {
        selector: "p.break-words",
      })
      .closest("li") as HTMLElement;
    expect(
      within(row).getByText(/Overall rating of the section/),
    ).toBeVisible();
  });

  it("has no Edit, Move up, Move down or Remove, since each would be refused", async () => {
    await toThePage();
    const row = screen
      .getByText("Behavioural competency", {
        selector: "p.break-words",
      })
      .closest("li") as HTMLElement;
    expect(within(row).queryByRole("button", { name: "Edit" })).toBeNull();
    expect(within(row).queryByRole("button", { name: "Move up" })).toBeNull();
    expect(within(row).queryByRole("button", { name: "Move down" })).toBeNull();
    expect(within(row).queryByRole("button", { name: /^Remove/ })).toBeNull();
  });

  it("leaves every one of those on an ordinary question beside it", async () => {
    await toThePage();
    const row = screen
      .getByText("How was the teamwork?")
      .closest("li") as HTMLElement;
    expect(
      within(row).getByRole("button", { name: "Edit" }),
    ).toBeInTheDocument();
    expect(
      within(row).getByRole("button", { name: "Move up" }),
    ).toBeInTheDocument();
    expect(
      within(row).getByRole("button", { name: /^Remove/ }),
    ).toBeInTheDocument();
    expect(within(row).queryByText(/Overall rating of the section/)).toBeNull();
  });
});

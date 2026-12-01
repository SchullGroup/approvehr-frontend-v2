import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The period's Questions tab, with a section's overall rating asked on its form (Phase 4c).
 *
 * A section's own question is not an ordinary question and not a subsection: its prompt is the
 * section's name and who is asked is changed from the section. So it is left out of the questions
 * somebody wrote, and drawn in its own card, with the control on a draft and as plain words on a period
 * that has started or for a reader who may not change it.
 */

const state = vi.hoisted(() => ({
  questions: [] as unknown[],
  connected: true as boolean | null,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/performance/periods/c1",
}));
vi.mock("@/lib/store/features", () => ({
  useShowsSubsections: () => true,
}));
vi.mock("@/lib/store/item-ratings", () => ({
  usePeriodSections: () => ({
    sections: [
      {
        id: "s-beh",
        name: "Behavioural competency",
        order: 1,
        competencyCount: 0,
        component: null,
        weightBp: null,
        workedOutFrom: "OVERALL_RATING",
        askedOf: ["SELF", "MANAGER"],
      },
    ],
    loading: false,
    error: null,
    reload: () => {},
  }),
  useSectionAsk: () => ({ editable: true, ask: vi.fn(), stop: vi.fn() }),
}));
vi.mock("@/lib/store/performance", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/store/performance")>()),
  useCycleQuestions: () => ({
    questions: state.questions,
    loading: false,
    error: null,
    reload: () => {},
  }),
  useCycleMutations: () => ({
    askSubsection: vi.fn(),
    stopAskingSubsection: vi.fn(),
  }),
  useFrameworkActions: () => ({ editable: state.connected }),
  useFramework: () => ({
    competencies: [],
    groups: [],
    loading: false,
    error: null,
    source: "api",
    reload: () => {},
  }),
}));

const { QuestionsPanel } =
  await import("@/app/(app)/performance/periods/[id]/period-questions");
const { ToastProvider } = await import("@/components/ui");

const own = {
  id: "q1",
  prompt: "What went well?",
  askedOf: ["SELF"],
  competencyId: null,
};
const overall = {
  id: "q2",
  prompt: "Behavioural competency",
  askedOf: ["MANAGER"],
  competencyId: null,
  answersSection: true,
  sectionId: "s-beh",
  sectionName: "Behavioural competency",
};

const draw = (props: { editable?: boolean; draft?: boolean } = {}) =>
  render(
    <ToastProvider>
      <QuestionsPanel
        cycleId="c1"
        editable={props.editable ?? true}
        draft={props.draft ?? true}
        onEdit={vi.fn()}
      />
    </ToastProvider>,
  );

beforeEach(() => {
  state.connected = true;
  state.questions = [own, overall];
});

describe("a section's overall rating is not an ordinary question", () => {
  it("is left out of the list of questions somebody wrote", () => {
    draw();
    const written = screen.getByText("What went well?").closest("ul");
    expect(written).not.toBeNull();
    expect(
      within(written as HTMLElement).queryByText("Behavioural competency"),
    ).toBeNull();
  });

  it("is a row of its own card on a draft, with the control and who is asked as it is saved", () => {
    draw();
    expect(screen.getByText("Overall ratings")).toBeInTheDocument();
    expect(
      screen.getByRole("combobox", {
        name: "Who is asked for the overall rating of Behavioural competency",
      }),
    ).toHaveValue("manager");
  });

  it("is plain words once the period has started, with nothing to press", () => {
    draw({ draft: false });
    expect(screen.getByText("Overall ratings")).toBeInTheDocument();
    expect(screen.getByText("Manager")).toBeInTheDocument();
    expect(
      screen.queryByRole("combobox", {
        name: /overall rating of Behavioural competency/,
      }),
    ).toBeNull();
  });

  it("is plain words for somebody who may not change the period", () => {
    draw({ editable: false });
    expect(
      screen.queryByRole("combobox", {
        name: /overall rating of Behavioural competency/,
      }),
    ).toBeNull();
    expect(screen.getByText("Overall ratings")).toBeInTheDocument();
  });

  it("is plain words without a server, where the control could not save", () => {
    state.connected = false;
    draw();
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.getByText("Overall ratings")).toBeInTheDocument();
  });

  it("draws no card for a period that asks none", () => {
    state.questions = [own];
    draw({ draft: false });
    expect(screen.queryByText("Overall ratings")).toBeNull();
  });
});

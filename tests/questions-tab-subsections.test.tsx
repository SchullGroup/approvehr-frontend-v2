import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The period's Questions tab while the company does or does not use subsections.
 *
 * The rows that offer a competency to ask are the one place this page offers a subsection, so they are
 * not drawn while the company does not use them. Nothing is deleted: a competency the period already asks
 * stays listed as plain text, because a list of what the form asks is not an offer. A server that has not
 * said reads as on.
 */

const state = vi.hoisted(() => ({
  questions: [] as unknown[],
  subsections: true,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/performance/periods/c1",
}));
vi.mock("@/lib/store/features", () => ({
  useShowsSubsections: () => state.subsections,
}));
const competencies = [
  {
    id: "k1",
    name: "Integrity",
    sectionId: "s1",
    sectionName: "Behavioural competency",
    active: true,
    archived: false,
    ratingCount: 0,
    scaleMax: 5,
  },
  {
    id: "k2",
    name: "Teamwork",
    sectionId: "s1",
    sectionName: "Behavioural competency",
    active: true,
    archived: false,
    ratingCount: 0,
    scaleMax: 5,
  },
];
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
  useFrameworkActions: () => ({ editable: true }),
  useFramework: () => ({
    competencies,
    groups: [
      {
        sectionId: "s1",
        sectionName: "Behavioural competency",
        competencies,
      },
    ],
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
  answersSubsection: false,
  competencyId: null,
};
const asked = {
  id: "q2",
  prompt: "Integrity",
  askedOf: ["SELF", "MANAGER"],
  answersSubsection: true,
  competencyId: "k1",
};

const draw = (draft = true) =>
  render(
    <ToastProvider>
      <QuestionsPanel cycleId="c1" editable draft={draft} onEdit={vi.fn()} />
    </ToastProvider>,
  );

beforeEach(() => {
  state.subsections = true;
  state.questions = [own, asked];
});

describe("the competency rows", () => {
  it("are drawn, one control on each, while the company uses subsections", () => {
    draw();
    expect(
      screen.getByRole("combobox", { name: "Who is asked about Teamwork" }),
    ).toBeInTheDocument();
  });

  it("are not drawn once it does not, and a draft lists no competency at all, however it came to hold one", () => {
    state.subsections = false;
    draw();
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.queryByText("Teamwork")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Competencies" })).toBeNull();
    expect(screen.queryByText("Integrity")).toBeNull();
    expect(screen.getByText("What went well?")).toBeInTheDocument();
  });

  it("stay listed as plain text on a period that has started, because that is what its forms ask", () => {
    state.subsections = false;
    draw(false);
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(
      screen.getByRole("heading", { name: "Competencies" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Integrity")).toBeInTheDocument();
  });

  it("are listed on a draft while the company uses subsections", () => {
    state.subsections = true;
    draw();
    expect(
      screen.getByRole("heading", { name: "Competencies" }),
    ).toBeInTheDocument();
  });

  it("leave no Competencies card at all when subsections are off and nothing is asked", () => {
    state.subsections = false;
    state.questions = [own];
    draw();
    expect(screen.queryByRole("heading", { name: "Competencies" })).toBeNull();
  });
});

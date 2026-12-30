import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  ApiCycle,
  ApiScoringWeights,
  WeightSet,
} from "@/lib/api/performance";

/**
 * A draft period's own weights are read at Start only until the company has saved its own scoring
 * structure. From then on the server ignores them, so the card ("How the mark is made up") and the
 * same editor on the assistant's first page would be a control that looks saved and moves no score.
 *
 * Only a clear `edited` hides them. Still reading (null), a server that does not say (null) and
 * every other origin leave both exactly as they were, and a period that has started keeps its
 * frozen weights whatever the company has done since. Typed weights are not sent once the editor
 * is hidden: a person cannot be sending something they cannot see.
 */

const defaults: ApiScoringWeights = {
  source: "default",
  rows: [
    {
      component: "OBJECTIVES",
      label: "Delivery against objectives",
      weightBp: 4000,
    },
    { component: "TASKS", label: "Weekly tasks", weightBp: 0 },
    {
      component: "CORE_COMPETENCY",
      label: "Core competencies",
      weightBp: 2500,
    },
    {
      component: "BEHAVIOURAL_COMPETENCY",
      label: "Behavioural competencies",
      weightBp: 2000,
    },
    { component: "LEADERSHIP", label: "Leadership", weightBp: 1500 },
    { component: "SELF_ASSESSMENT", label: "Self-assessment", weightBp: 0 },
  ],
  totalBp: 10000,
  selfAssessmentNote: "",
};

let companySet: { weights: ApiScoringWeights | null; error: unknown } = {
  weights: defaults,
  error: null,
};
/* What the origin hook answers, and what it was asked: whether it was switched on. */
let origin: "edited" | "converted" | "default" | null = null;
const asked: boolean[] = [];

const createCycle = vi.fn();
const updateCycle = vi.fn();

vi.mock("@/lib/permissions", () => ({ useCan: () => true }));
vi.mock("@/lib/demo", () => ({ sourceNote: () => null }));
vi.mock("@/hooks/use-url-tab", () => ({
  useUrlTab: (initial: string) => [initial, () => undefined],
}));
vi.mock("@/components/portal/shell", () => ({
  PageHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
  PageBody: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));
vi.mock("@/components/portal/load-failure", () => ({
  LoadFailure: () => null,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/ui", async (original) => ({
  ...(await original<typeof import("@/components/ui")>()),
  useToast: () => ({ push: vi.fn() }),
}));
vi.mock("@/lib/store/structure-origin", () => ({
  useStructureOrigin: (enabled = true) => {
    asked.push(enabled);
    return origin;
  },
}));
vi.mock("@/lib/store/ai", () => {
  const outcome = {
    available: true,
    suggestions: [],
    groundedIn: { summary: "the description", facts: [] },
  };
  return {
    useAssistantAvailable: () => ({
      loading: false,
      available: true,
      reason: null,
    }),
    usePeriodGoalDraft: () => ({
      loading: false,
      error: null,
      outcome,
      ask: vi.fn().mockResolvedValue(undefined),
    }),
    usePeriodQuestionDraft: () => ({
      loading: false,
      error: null,
      outcome,
      ask: vi.fn().mockResolvedValue(undefined),
    }),
  };
});
vi.mock("@/lib/store/performance", () => ({
  useScoringWeights: () => ({
    weights: companySet.weights,
    loading: false,
    error: companySet.error,
    source: "api",
    editable: true,
    refusal: "",
    save: vi.fn(),
    reload: vi.fn(),
  }),
  useCycleMutations: () => ({ createCycle, updateCycle, addQuestion: vi.fn() }),
  useKpiMutations: () => ({ createGoal: vi.fn(), addKeyResult: vi.fn() }),
}));

const { DraftPeriodWizard } =
  await import("@/app/(app)/performance/periods/new/draft-wizard");
const { PeriodWeightsSection } =
  await import("@/app/(app)/performance/periods/[id]/period-weights-section");

beforeEach(() => {
  vi.clearAllMocks();
  companySet = { weights: defaults, error: null };
  origin = null;
  asked.length = 0;
  createCycle.mockResolvedValue({ id: "c-1" });
  updateCycle.mockResolvedValue({});
});

const BP: WeightSet = {
  OBJECTIVES: 4000,
  TASKS: 0,
  CORE_COMPETENCY: 2500,
  BEHAVIOURAL_COMPETENCY: 2000,
  LEADERSHIP: 1500,
  SELF_ASSESSMENT: 0,
};
const cycle = (over: Partial<ApiCycle> = {}): ApiCycle =>
  ({
    id: "c-9",
    name: "H1 2027",
    stage: "DRAFT",
    weights: { values: BP, basis: "company" },
    ...over,
  }) as unknown as ApiCycle;

const ORIGINS_THAT_KEEP_IT = [null, "converted", "default"] as const;

describe("the draft period's own weights card", () => {
  it("is not there once the company has saved its own structure", () => {
    origin = "edited";
    const { container } = render(
      <PeriodWeightsSection period={cycle()} onChanged={() => undefined} />,
    );
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByLabelText("Weekly tasks")).toBeNull();
  });

  it.each(ORIGINS_THAT_KEEP_IT)(
    "is there as it always was where the origin is %s (not edited, not said, or still being read)",
    (value) => {
      origin = value;
      render(
        <PeriodWeightsSection period={cycle()} onChanged={() => undefined} />,
      );
      expect(screen.getByLabelText("Weekly tasks")).toBeInTheDocument();
      expect(
        screen.getByLabelText("Delivery against objectives"),
      ).toBeInTheDocument();
    },
  );

  it("goes the moment the origin turns out to be edited, and does not come back for a refresh that says the same", () => {
    const view = render(
      <PeriodWeightsSection period={cycle()} onChanged={() => undefined} />,
    );
    expect(screen.getByLabelText("Weekly tasks")).toBeInTheDocument();
    origin = "edited";
    view.rerender(
      <PeriodWeightsSection period={cycle()} onChanged={() => undefined} />,
    );
    expect(view.container).toBeEmptyDOMElement();
    view.rerender(
      <PeriodWeightsSection
        period={cycle({ name: "Renamed" })}
        onChanged={() => undefined}
      />,
    );
    expect(view.container).toBeEmptyDOMElement();
  });

  it("keeps the frozen weights of a period that has started, whatever the origin says", () => {
    origin = "edited";
    render(
      <PeriodWeightsSection
        period={cycle({
          stage: "SELF",
          weights: {
            values: { ...BP, TASKS: 1500, OBJECTIVES: 2500 },
            basis: "frozen",
          },
        })}
        onChanged={() => undefined}
      />,
    );
    expect(
      screen.getByText("Locked when this period started."),
    ).toBeInTheDocument();
    const row = screen
      .getByText("Weekly tasks")
      .closest("[data-weight-row]") as HTMLElement;
    expect(within(row).getByText("15%")).toBeInTheDocument();
    /* Read only: nothing to type into and nothing to save. */
    expect(screen.queryAllByRole("spinbutton")).toHaveLength(0);
    expect(
      screen.queryByRole("button", { name: /Save the weights/ }),
    ).toBeNull();
  });

  it("asks for the origin only for a draft", () => {
    render(
      <PeriodWeightsSection period={cycle()} onChanged={() => undefined} />,
    );
    expect(asked.every((on) => on === true)).toBe(true);
    asked.length = 0;
    render(
      <PeriodWeightsSection
        period={cycle({ stage: "SELF" })}
        onChanged={() => undefined}
      />,
    );
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.every((on) => on === false)).toBe(true);
  });
});

describe("the same editor on the assistant's first page", () => {
  const describePeriod = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.type(
      screen.getByPlaceholderText("H1 2027 appraisal"),
      "H1 2027",
    );
    await user.type(
      screen.getByPlaceholderText(/Half-year review/),
      "Half-year review for the whole company, delivery first.",
    );
  };
  const createIt = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(screen.getByRole("button", { name: /Draft it/ }));
    for (const label of [/Next|Continue|Questions/i, /Next|Continue|Review/i]) {
      await user.click(await screen.findByRole("button", { name: label }));
    }
    await user.click(
      await screen.findByRole("button", { name: /^Create period/ }),
    );
    await waitFor(() => expect(createCycle).toHaveBeenCalledTimes(1));
  };

  it("is not drawn once the company has saved its own structure", async () => {
    origin = "edited";
    const user = userEvent.setup();
    render(<DraftPeriodWizard />);
    await describePeriod(user);
    expect(screen.queryByLabelText("Weekly tasks")).toBeNull();
    expect(screen.queryByLabelText("Delivery against objectives")).toBeNull();
    /* Nothing to refuse, so the draft is not held up. */
    await createIt(user);
  });

  it("says nothing about weights that did not load, when it is not drawing any", async () => {
    origin = "edited";
    companySet = { weights: null, error: null };
    const user = userEvent.setup();
    render(<DraftPeriodWizard />);
    await describePeriod(user);
    expect(screen.queryByText("The weights have not loaded.")).toBeNull();
  });

  it.each(ORIGINS_THAT_KEEP_IT)(
    "is drawn as it always was where the origin is %s",
    async (value) => {
      origin = value;
      const user = userEvent.setup();
      render(<DraftPeriodWizard />);
      await describePeriod(user);
      expect(screen.getByLabelText("Weekly tasks")).toBeInTheDocument();
    },
  );

  it("sends the typed weights where the editor is drawn", async () => {
    origin = "converted";
    const user = userEvent.setup();
    render(<DraftPeriodWizard />);
    await describePeriod(user);
    await user.clear(screen.getByLabelText("Delivery against objectives"));
    await user.type(screen.getByLabelText("Delivery against objectives"), "25");
    await user.clear(screen.getByLabelText("Weekly tasks"));
    await user.type(screen.getByLabelText("Weekly tasks"), "15");
    await createIt(user);
    expect(createCycle.mock.calls[0]![2]).toMatchObject({
      weights: { OBJECTIVES: 2500, TASKS: 1500 },
    });
  });

  it("sends no weights for a set typed before the origin arrived and the editor went", async () => {
    const user = userEvent.setup();
    const view = render(<DraftPeriodWizard />);
    await describePeriod(user);
    await user.clear(screen.getByLabelText("Delivery against objectives"));
    await user.type(screen.getByLabelText("Delivery against objectives"), "25");
    await user.clear(screen.getByLabelText("Weekly tasks"));
    await user.type(screen.getByLabelText("Weekly tasks"), "15");
    origin = "edited";
    view.rerender(<DraftPeriodWizard />);
    expect(screen.queryByLabelText("Weekly tasks")).toBeNull();
    await createIt(user);
    expect(createCycle.mock.calls[0]![2] ?? {}).not.toHaveProperty("weights");
  });

  it("does not hold the draft up over a set that is no longer drawn", async () => {
    const user = userEvent.setup();
    const view = render(<DraftPeriodWizard />);
    await describePeriod(user);
    await user.clear(screen.getByLabelText("Weekly tasks"));
    await user.type(screen.getByLabelText("Weekly tasks"), "10");
    await user.click(screen.getByRole("button", { name: /Draft it/ }));
    expect(screen.getByRole("alert")).toHaveTextContent(/100/);
    origin = "edited";
    view.rerender(<DraftPeriodWizard />);
    expect(screen.queryByRole("alert")).toBeNull();
    await createIt(user);
  });
});

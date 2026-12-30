import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/client";
import type { ApiCycle, ApiReview } from "@/lib/api/performance";

/**
 * The Performance page, as each kind of reader meets it: one thing to do next,
 * then where things stand. The order itself is pinned in
 * `performance-overview-steps.test.ts`.
 *
 * Also here, because they are decided on this page: whether a company with no
 * period is offered the set-up or its first appraisal, and that nothing claims
 * to be empty before it has been asked for.
 */

type Origin = "converted" | "default" | "edited";
const state = vi.hoisted(() => ({
  can: [] as string[],
  manager: false,
  appraisals: true,
  cycles: [] as unknown[],
  toComplete: [] as unknown[],
  aboutMe: [] as unknown[],
  written: [] as unknown[],
  loading: false,
  error: null as unknown,
  weightsSource: "default" as "default" | "saved",
  structure: null as { origin: Origin } | null,
  structureLoading: false,
  rounds: [] as unknown[] | null,
  roundsLoading: false,
  reload: vi.fn(),
  reloadStructure: vi.fn(),
  reloadWeights: vi.fn(),
  reportAsked: [] as [string, boolean][],
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/performance",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/permissions", () => ({
  useCan: (permission: string) => state.can.includes(permission),
  useIsManager: () => state.manager,
}));
vi.mock("@/lib/store/features", () => ({
  useFeatures: () => ({ loading: false, appraisals: state.appraisals }),
}));
vi.mock("@/lib/store/departments", () => ({
  useHeadedDepartmentIds: () => new Set<string>(),
}));
vi.mock("@/lib/store/session", () => ({
  useSession: () => ({ isConnected: true, actingId: "me", employeeId: "me" }),
  useOrgTimezone: () => "Africa/Lagos",
}));
vi.mock("@/lib/store/review-rounds", () => ({
  useMyRounds: () => ({ rounds: state.rounds, loading: state.roundsLoading }),
}));
vi.mock("@/lib/store/performance", () => ({
  useAppraisals: () => ({
    cycles: state.cycles,
    mine: {
      toComplete: state.toComplete,
      aboutMe: state.aboutMe,
      peerFeedback: [],
    },
    loading: state.loading,
    error: state.error,
    mineError: null,
    source: "api",
    reload: state.reload,
  }),
  useAppraisalProgress: () => ({ progress: null }),
  useArchivedPeriods: () => ({ periods: [], loading: false, error: null }),
  useCycleReport: (id: string, enabled: boolean) => {
    state.reportAsked.push([id, enabled]);
    return { report: null, loading: false };
  },
  useKpis: () => ({ goals: [], loading: false }),
  useMyAppraisers: () => ({ row: null }),
  useObjectiveApprovals: () => ({ queue: [], loading: false }),
  useRatingScale: () => ({ scale: { levels: null }, loading: false }),
  useReviewsIWrote: () => ({ reviews: state.written }),
  useScoringWeights: () => ({
    weights: { source: state.weightsSource },
    loading: false,
    reload: state.reloadWeights,
  }),
  useScoringStructure: () => ({
    structure: state.structure,
    loading: state.structureLoading,
    reload: state.reloadStructure,
  }),
}));
vi.mock("@/components/portal/shell", () => ({
  PageHeader: ({ action }: { action?: React.ReactNode }) => <>{action}</>,
  PageBody: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/app/(app)/performance/manager-question", () => ({
  ManagerQuestionDialog: () => null,
}));
vi.mock("@/app/(app)/performance/overview/how-scores", () => ({
  ScoringSettingsBody: () => <p>The weights</p>,
}));
vi.mock("@/app/(app)/performance/setup/setup-wizard", () => ({
  SetupWizard: ({ onDone }: { onDone: (start: boolean) => void }) => (
    <button onClick={() => onDone(false)}>Finish later</button>
  ),
}));
vi.mock("@/app/(app)/performance/start-period", () => ({
  StartPeriodButton: ({ label = "New appraisal period" }) =>
    state.can.includes("MANAGE_SETTINGS") ? <button>{label}</button> : null,
  StartPeriodDialog: () => null,
}));

const { PerformanceScreen } =
  await import("@/app/(app)/performance/performance-screen");

const period = (over: Partial<ApiCycle> = {}): ApiCycle =>
  ({
    id: "c1",
    name: "Q3 2026",
    stage: "MANAGER",
    dueDate: "2099-01-14",
    periodStart: null,
    periodEnd: null,
    managersCanAddQuestions: false,
    ...over,
  }) as ApiCycle;

const review = (over: Partial<ApiReview> = {}): ApiReview =>
  ({
    id: "r1",
    cycleId: "c1",
    cycleName: "Q3 2026",
    kind: "SELF",
    dueDate: "2099-01-14",
    subjectId: "me",
    subjectName: "Chidi Nwosu",
    authorId: "me",
    authorName: "Chidi Nwosu",
    rating: null,
    submitted: false,
    answerCount: 0,
    finalised: false,
    finalisedAt: null,
    acknowledged: false,
    disputed: false,
    periodStart: null,
    periodEnd: null,
    ...over,
  }) as ApiReview;

const HR = ["EDIT_RECORDS", "MANAGE_SETTINGS"];

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(state, {
    can: [],
    manager: false,
    appraisals: true,
    cycles: [period()],
    toComplete: [],
    aboutMe: [],
    written: [],
    loading: false,
    error: null,
    weightsSource: "default",
    structure: null,
    structureLoading: false,
    rounds: [],
    roundsLoading: false,
    reportAsked: [],
  });
});

/** The first thing on the page: the lead. */
const lead = () => screen.getAllByRole("region")[0] as HTMLElement;

describe("an employee", () => {
  it("opens on their one next step, with one button to it", () => {
    state.toComplete = [review()];
    render(<PerformanceScreen />);
    expect(
      within(lead()).getByText("Write your self-appraisal"),
    ).toBeInTheDocument();
    expect(within(lead()).getByText("Due 14 Jan 2099")).toBeInTheDocument();
    expect(within(lead()).getByRole("link", { name: "Start" })).toHaveAttribute(
      "href",
      "/performance/reviews/r1/answer",
    );
    expect(screen.queryByText("Appraisal periods")).toBeNull();
    expect(screen.queryByText("Your team")).toBeNull();
  });

  it("says who has it once theirs is sent, and nothing to press", () => {
    state.aboutMe = [review({ submitted: true })];
    render(<PerformanceScreen />);
    expect(
      within(lead()).getByText("Your appraisal is with your manager"),
    ).toBeInTheDocument();
    expect(within(lead()).queryByRole("link")).toBeNull();
  });

  it("is told when HR has a question for them, and it opens the page that answers it", () => {
    state.rounds = [
      { id: "h1", cycleName: "Q3 2026", reference: "RR-7", sentAt: null },
    ];
    render(<PerformanceScreen />);
    expect(
      within(lead()).getByText("Answer HR about your appraisal"),
    ).toBeInTheDocument();
    expect(within(lead()).getByText("Reference RR-7")).toBeInTheDocument();
    expect(within(lead()).getByRole("link")).toHaveAttribute(
      "href",
      "/performance/review-rounds/h1",
    );
  });

  it("does not say nothing is waiting while HR's questions have not answered", () => {
    state.rounds = null;
    state.roundsLoading = true;
    render(<PerformanceScreen />);
    expect(screen.queryByText("Nothing is waiting for you")).toBeNull();
  });

  it("reads the score of record in their list, never the appraiser's mark", () => {
    state.aboutMe = [
      review({
        id: "mgr",
        kind: "MANAGER",
        authorName: "Adaeze Okonkwo",
        rating: 4,
        submitted: true,
        finalised: true,
        outcome: { bandLabel: "Meets Expectations", scoreOutOf5: 3.1 },
      }),
    ];
    render(<PerformanceScreen />);
    expect(screen.getByText("Meets Expectations · 3.1")).toBeInTheDocument();
    expect(screen.queryByText(/Exceeds/)).toBeNull();
    expect(screen.getByRole("link", { name: "Q3 2026" })).toHaveAttribute(
      "href",
      "/performance/reviews/mgr",
    );
  });
});

describe("a manager", () => {
  const form = (id: string, name: string) =>
    review({ id, kind: "MANAGER", subjectId: id, subjectName: name });

  beforeEach(() => {
    state.manager = true;
  });

  it("opens on who is waiting for them, with their own appraisal under it", () => {
    state.toComplete = [
      review(),
      form("a", "Aisha Bello"),
      form("z", "Zed Obi"),
    ];
    render(<PerformanceScreen />);
    expect(
      within(lead()).getByText("2 people are waiting for your appraisal"),
    ).toBeInTheDocument();
    expect(
      within(lead()).getByRole("link", { name: "Start with Aisha" }),
    ).toHaveAttribute("href", "/performance/reviews/a/answer");
    expect(
      screen.getByRole("link", { name: "Write your self-appraisal" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Zed Obi" })).toHaveAttribute(
      "href",
      "/performance/reviews/z/answer",
    );
  });

  it("does their own first while the period is still at the self-appraisals", () => {
    state.cycles = [period({ stage: "SELF" })];
    state.toComplete = [review(), form("a", "Aisha Bello")];
    render(<PerformanceScreen />);
    expect(
      within(lead()).getByText("Write your self-appraisal"),
    ).toBeInTheDocument();
  });

  it("shows their own mark on a sent one, as theirs", () => {
    state.written = [
      { ...form("a", "Aisha Bello"), submitted: true, rating: 4 },
    ];
    render(<PerformanceScreen />);
    expect(screen.getByText("Your rating")).toBeInTheDocument();
    expect(screen.getByText("Exceeds Expectations")).toBeInTheDocument();
  });
});

describe("HR", () => {
  beforeEach(() => {
    state.can = HR;
  });

  it("opens on a large card for each open period, the one due soonest first", () => {
    state.cycles = [
      period({ id: "d", name: "Next year", stage: "DRAFT" }),
      period(),
    ];
    render(<PerformanceScreen />);
    const cards = screen
      .getAllByRole("link")
      .filter((link) =>
        link.getAttribute("href")?.startsWith("/performance/periods/"),
      );
    expect(cards.map((card) => card.getAttribute("href"))).toEqual([
      "/performance/periods/c1",
      "/performance/periods/d",
    ]);
    expect(cards[0]).toHaveTextContent("Q3 2026");
    expect(cards[0]).toHaveTextContent("Due 14 Jan 2099");
    expect(screen.getAllByRole("progressbar")).toHaveLength(2);
  });

  it("keeps their own waiting work under the periods", () => {
    state.toComplete = [review()];
    render(<PerformanceScreen />);
    expect(screen.getByText("Waiting for you")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Write your self-appraisal" }),
    ).toBeInTheDocument();
  });

  it("asks for a running period's figures, and not a draft's", () => {
    state.cycles = [period({ id: "d", stage: "DRAFT" }), period()];
    render(<PerformanceScreen />);
    expect(state.reportAsked).toContainEqual(["c1", true]);
    expect(state.reportAsked).not.toContainEqual(["d", true]);
  });

  it("asks for no figures for somebody who may not see the company's", () => {
    state.can = ["MANAGE_SETTINGS"];
    render(<PerformanceScreen />);
    expect(state.reportAsked.some(([, enabled]) => enabled)).toBe(false);
  });

  it("finds how scores are made in the menu", async () => {
    const user = userEvent.setup();
    render(<PerformanceScreen />);
    await user.click(
      screen.getByRole("button", { name: "More for Performance" }),
    );
    await user.click(
      screen.getByRole("menuitem", { name: "How scores are made" }),
    );
    expect(screen.getByText("The weights")).toBeInTheDocument();
  });
});

describe("a company with no period", () => {
  const setUp = () => screen.queryByText("Choose what a score is made of");
  const first = () => screen.queryByText("No appraisal is open");

  beforeEach(() => {
    state.can = HR;
    state.cycles = [];
  });

  it.each([
    [{ origin: "default" }, "saved", true],
    [{ origin: "edited" }, "default", false],
    [{ origin: "converted" }, "default", false],
    /* An older server, or the demo: decided by the old weights. */
    [null, "saved", false],
    [null, "default", true],
  ] as const)(
    "with structure %j and %s weights, is offered the set-up: %s",
    (structure, weights, offered) => {
      state.structure = structure;
      state.weightsSource = weights;
      render(<PerformanceScreen />);
      expect(setUp() !== null).toBe(offered);
      expect(first() !== null).toBe(!offered);
    },
  );

  it("shows neither while the structure is on its way, so one never flashes", () => {
    state.structureLoading = true;
    render(<PerformanceScreen />);
    expect(setUp()).toBeNull();
    expect(first()).toBeNull();
  });

  it("reads the structure again when the set-up finishes", async () => {
    const user = userEvent.setup();
    state.structure = { origin: "default" };
    render(<PerformanceScreen />);
    await user.click(screen.getByRole("button", { name: "Get started" }));
    await user.click(screen.getByRole("button", { name: "Finish later" }));
    expect(state.reloadStructure).toHaveBeenCalledTimes(1);
    expect(state.reloadWeights).toHaveBeenCalledTimes(1);
    expect(state.reload).toHaveBeenCalledTimes(1);
  });
});

describe("what it may claim", () => {
  it("says nothing is open only once it has asked, and never after a failure", () => {
    state.cycles = [];
    state.loading = true;
    const { unmount } = render(<PerformanceScreen />);
    expect(screen.queryByText("No appraisal is open")).toBeNull();
    unmount();
    state.loading = false;
    state.error = new ApiError(500, "internal", "Something went wrong.");
    render(<PerformanceScreen />);
    expect(screen.queryByText("No appraisal is open")).toBeNull();
    expect(
      screen.getByText("The appraisal periods did not load"),
    ).toBeInTheDocument();
  });

  it("shows no period, form or score where appraisals are switched off", () => {
    state.appraisals = false;
    state.toComplete = [review()];
    state.aboutMe = [review({ submitted: true })];
    render(<PerformanceScreen />);
    expect(screen.getByText("Appraisals are switched off")).toBeInTheDocument();
    expect(screen.queryByText("Write your self-appraisal")).toBeNull();
    expect(screen.queryByText("Your appraisals")).toBeNull();
  });
});

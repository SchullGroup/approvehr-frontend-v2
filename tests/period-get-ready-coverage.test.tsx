import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A draft period says who it covers before it is started.
 *
 * "Who appraises whom" in Get ready said the same line whoever the period covered, and the question under
 * Start said "Everyone gets their form today" for a round limited to three managers. Only the server's
 * refusal said that a period covered nobody. The step now carries the appraiser map's own count; a period
 * that covers nobody is not ready (Start is shut, and the step opens the Settings tab); and the question
 * under Start says how many people get a form. Where the count is not known (a reader without the map, a
 * server that sends none) the step reads exactly as it did and the question never says "everyone" of a
 * period that narrows.
 */

let people: number | null = 9;
let cycleOver: Record<string, unknown> = {};

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/performance/periods/cycle-1",
}));
vi.mock("@/lib/permissions", () => ({
  useCan: () => true,
  usePermissions: () => ({ loading: false }),
}));
vi.mock("@/lib/store/performance", async (original) => ({
  ...(await original<typeof import("@/lib/store/performance")>()),
  useKpis: () => ({
    goals: [],
    cascade: [],
    loading: false,
    error: null,
    reload: () => {},
  }),
  outstandingIn: () => [],
  useCycleQuestions: () => ({
    questions: [],
    loading: false,
    error: null,
    reload: vi.fn(),
  }),
  useRatingScale: () => ({ scale: { levels: [], max: 5, source: "default" } }),
  useReviewFlags: () => ({
    flags: null,
    loading: false,
    error: null,
    reload: vi.fn(),
  }),
  useCycleRegister: () => ({
    cycle: {
      id: "cycle-1",
      name: "Managers round",
      stage: "DRAFT",
      stageLabel: "not started",
      scoringFrozen: false,
      departmentIds: [],
      periodStart: null,
      periodEnd: null,
      managersCanAddQuestions: false,
      appraiseOwner: false,
      appraiseHrManager: false,
      questionCount: 6,
      reviewCount: 0,
      ...cycleOver,
    },
    participants: null,
    register: null,
    exceptions:
      people === null
        ? null
        : {
            cycleId: "cycle-1",
            started: false,
            rows: [],
            counts: { people },
          },
    revisionRequests: [],
    revisionsUnavailable: false,
    available: true,
    refusal: null,
    loading: false,
    error: null,
    reload: vi.fn(),
  }),
  useCycleMutations: () => ({ updateCycle: vi.fn(), advanceCycle: vi.fn() }),
}));
vi.mock("@/lib/store/job-roles", () => ({
  useJobRoles: () => ({ roles: [] }),
}));
vi.mock("@/lib/store/teams", () => ({ useTeams: () => ({ teams: [] }) }));
vi.mock("@/app/(app)/performance/period-dialogs", () => ({
  QuestionsDialog: () => null,
}));
vi.mock("@/app/(app)/performance/sections-dialog", () => ({
  SectionsDialog: () => null,
}));
vi.mock("@/app/(app)/performance/periods/[id]/ask-peers", () => ({
  AskPeersButton: () => null,
}));
vi.mock(
  "@/app/(app)/performance/periods/[id]/fairness/calibration-audit",
  () => ({ CalibrationAudit: () => null }),
);
vi.mock(
  "@/app/(app)/performance/periods/[id]/fairness/fairness-status",
  () => ({ FairnessStatus: () => null, publishLock: () => null }),
);
vi.mock("@/app/(app)/performance/periods/[id]/period-weights-section", () => ({
  PeriodWeightsSection: () => null,
}));
vi.mock("@/components/performance/calibrate-dialog", () => ({
  CalibrateDialog: () => null,
}));

const { PeriodScreen } =
  await import("@/app/(app)/performance/periods/[id]/period-screen");
const { ToastProvider } = await import("@/components/ui");
const { forgetOpenLists } =
  await import("@/app/(app)/performance/periods/[id]/period-group");

beforeEach(() => {
  people = 9;
  cycleOver = {};
  forgetOpenLists();
});

const mount = () =>
  render(
    <ToastProvider>
      <PeriodScreen cycleId="cycle-1" />
    </ToastProvider>,
  );

async function getReady() {
  const user = userEvent.setup();
  mount();
  await user.click(
    screen.getByRole("button", { name: /Get ready: .* ready|Get ready/ }),
  );
  const step = screen
    .getByText("Who appraises whom")
    .closest("li") as HTMLElement;
  return { user, step: within(step) };
}

describe("the Who appraises whom step of Get ready", () => {
  it("says how many people the period gives a form to, then the line it always had", async () => {
    const { step } = await getReady();
    expect(
      step.getByText(
        "9 people get a form. From the reporting line. Change anyone if you like.",
      ),
    ).toBeInTheDocument();
  });

  it("says it for one person, in the singular", async () => {
    people = 1;
    const { step } = await getReady();
    expect(step.getByText(/^1 person gets a form\./)).toBeInTheDocument();
  });

  it("says where the limit is set when the period is limited to a group", async () => {
    people = 3;
    cycleOver = {
      appraiseManagersOnly: true,
      jobRoleIds: [],
      teamIds: [],
    };
    const { step } = await getReady();
    expect(
      step.getByText(
        /^3 people get a form, as limited under Who is appraised on the Settings tab\./,
      ),
    ).toBeInTheDocument();
  });

  it("says where the limit is set when the period is limited to departments", async () => {
    people = 4;
    cycleOver = { departmentIds: ["d1"] };
    const { step } = await getReady();
    expect(
      step.getByText(/as limited under Who is appraised/),
    ).toBeInTheDocument();
  });

  it("is exactly what it was where the count is not known to this reader", async () => {
    people = null;
    const { step } = await getReady();
    expect(
      step.getByText("From the reporting line. Change anyone if you like."),
    ).toBeInTheDocument();
    expect(step.queryByText(/people get a form/)).toBeNull();
    expect(step.queryByText(/Nobody would get/)).toBeNull();
  });

  it("is not ready when the period covers nobody, and says what most often does it", async () => {
    people = 0;
    cycleOver = { appraiseManagersOnly: true, jobRoleIds: ["r1"], teamIds: [] };
    const { step } = await getReady();
    expect(step.getByText(/^Nobody would get a form\./)).toBeInTheDocument();
    expect(
      step.getByText(
        /The HR manager and the Owner are left out unless you switch them on/,
      ),
    ).toBeInTheDocument();
    expect(step.queryByRole("link", { name: "Review" })).toBeNull();
    expect(
      step.getByRole("button", { name: "Open settings" }),
    ).toBeInTheDocument();
  });

  it("shuts Start while the period covers nobody: a button whose only outcome is a refusal", async () => {
    people = 0;
    mount();
    expect(screen.getByRole("button", { name: "Start period" })).toBeDisabled();
  });

  it("opens the Settings tab from the step, where the group is set", async () => {
    people = 0;
    const { user, step } = await getReady();
    await user.click(step.getByRole("button", { name: "Open settings" }));
    expect(await screen.findByText("Who is appraised")).toBeInTheDocument();
  });
});

describe("the question under Start", () => {
  async function startQuestion() {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("button", { name: "Start period" }));
    return within(screen.getByRole("dialog"));
  }

  it("says how many people get a form", async () => {
    people = 9;
    const dialog = await startQuestion();
    expect(
      dialog.getByText(
        "9 people get their form today, and the questions cannot be changed once it starts, so add any more first.",
      ),
    ).toBeInTheDocument();
  });

  it("says it in the singular for one person", async () => {
    people = 1;
    const dialog = await startQuestion();
    expect(
      dialog.getByText(/^1 person gets their form today/),
    ).toBeInTheDocument();
  });

  it("does not say 'everyone' of a period that narrows when the count is not known", async () => {
    people = null;
    cycleOver = { appraiseManagersOnly: true, jobRoleIds: [], teamIds: [] };
    const dialog = await startQuestion();
    expect(
      dialog.getByText(/^Everyone it covers gets their form today/),
    ).toBeInTheDocument();
    expect(dialog.queryByText(/^Everyone gets their form today/)).toBeNull();
  });

  it("keeps the old sentence for a period that narrows nothing when the count is not known", async () => {
    people = null;
    const dialog = await startQuestion();
    expect(
      dialog.getByText(/^Everyone gets their form today/),
    ).toBeInTheDocument();
  });
});

import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { wireRead } from "./advanced-settings-fixtures";

/**
 * A period's Advanced settings on its own page: the button, and what Start would say.
 *
 * The button is for anybody who can open the page, and it is drawn only where the server has the
 * settings (a server that has none draws no button: absent is not off). The Get ready step says what
 * pressing Start would say in the server's own words, so the sentence is read there and not for the
 * first time in a refusal, and Start stays shut while it stands.
 */

type State = {
  read: ReturnType<typeof wireRead> | null;
  oldMaths: string | null;
  error: Error | null;
  predates: boolean;
};
const state: { current: State } = {
  current: { read: null, oldMaths: null, error: null, predates: false },
};
const reloadAdvanced = vi.fn();
const dialog = vi.fn<(props: { open: boolean }) => null>(() => null);
let stage: "DRAFT" | "SELF" = "DRAFT";
let canManage = true;

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/performance/periods/cycle-1",
}));
vi.mock("@/lib/permissions", () => ({
  useCan: (permission: string) =>
    permission === "MANAGE_SETTINGS" ? canManage : true,
  usePermissions: () => ({ loading: false }),
}));
vi.mock("@/lib/store/advanced-settings", () => ({
  useAdvancedSettings: () => ({
    ...state.current,
    loading: false,
    reload: reloadAdvanced,
    check: vi.fn(),
    save: vi.fn(),
    reset: vi.fn(),
  }),
  useHowItWorks: () => ({
    data: null,
    loading: false,
    error: null,
    absent: true,
    reload: vi.fn(),
  }),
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
      name: "H1 2027",
      stage,
      stageLabel: "not started",
      scoringFrozen: false,
      departmentIds: [],
      periodStart: null,
      periodEnd: null,
      managersCanAddQuestions: false,
      appraiseOwner: false,
      appraiseHrManager: false,
      questionCount: 4,
      reviewCount: 0,
    },
    participants: null,
    register: null,
    revisionRequests: [],
    revisionsUnavailable: false,
    available: false,
    refusal: "Offline.",
    loading: false,
    error: null,
    reload: vi.fn(),
  }),
  useCycleMutations: () => ({ updateCycle: vi.fn() }),
}));
vi.mock("@/app/(app)/performance/period-dialogs", () => ({
  QuestionsDialog: () => null,
}));
vi.mock("@/app/(app)/performance/periods/[id]/ask-peers", () => ({
  AskPeersButton: () => null,
}));
vi.mock(
  "@/app/(app)/performance/periods/[id]/fairness/calibration-audit",
  () => ({ CalibrationAudit: () => null }),
);
vi.mock("@/app/(app)/performance/periods/[id]/period-weights-section", () => ({
  PeriodWeightsSection: () => null,
}));
vi.mock("@/components/performance/calibrate-dialog", () => ({
  CalibrateDialog: () => null,
}));
vi.mock(
  "@/app/(app)/performance/periods/[id]/advanced-settings-dialog",
  () => ({
    AdvancedSettingsDialog: (props: { open: boolean }) => {
      dialog(props);
      return props.open ? (
        <div role="dialog" aria-label="Advanced settings dialog" />
      ) : null;
    },
  }),
);

const { PeriodScreen } =
  await import("@/app/(app)/performance/periods/[id]/period-screen");
const { ToastProvider } = await import("@/components/ui");

const show = () =>
  render(
    <ToastProvider>
      <PeriodScreen cycleId="cycle-1" />
    </ToastProvider>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  stage = "DRAFT";
  canManage = true;
  state.current = { read: null, oldMaths: null, error: null, predates: false };
});

describe("the Advanced settings button", () => {
  it("is on the page where the server has the settings, and opens the popup", async () => {
    state.current.read = wireRead();
    show();
    expect(screen.queryByRole("dialog")).toBeNull();
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "Advanced settings" }));
    expect(
      screen.getByRole("dialog", { name: "Advanced settings dialog" }),
    ).toBeInTheDocument();
  });

  it("is drawn for a reader who may not manage settings, who gets the popup read only", () => {
    canManage = false;
    state.current.read = wireRead({ editable: false });
    show();
    expect(
      screen.getByRole("button", { name: "Advanced settings" }),
    ).toBeInTheDocument();
  });

  it("is drawn after Start, because the popup then says why nothing can change", () => {
    stage = "SELF";
    state.current.read = wireRead({ stage: "SELF" });
    show();
    expect(
      screen.getByRole("button", { name: "Advanced settings" }),
    ).toBeInTheDocument();
  });

  it("is drawn for a started period on the old maths, whose popup carries the server's sentence", () => {
    stage = "SELF";
    state.current.oldMaths =
      "This period was scored before the new structure existed.";
    show();
    expect(
      screen.getByRole("button", { name: "Advanced settings" }),
    ).toBeInTheDocument();
  });

  it("is drawn when the read failed, so the popup can say so and offer a retry", () => {
    state.current.error = new Error("Boom");
    show();
    expect(
      screen.getByRole("button", { name: "Advanced settings" }),
    ).toBeInTheDocument();
  });

  it("is not drawn by a server that has no settings: absent is not off", () => {
    state.current.predates = true;
    show();
    expect(
      screen.queryByRole("button", { name: "Advanced settings" }),
    ).toBeNull();
  });
});

describe("what Start would say", () => {
  const SAID =
    "Manager appraisal is 40% of the score and nothing counts towards it. Add a question that counts, or set its weight to 0%.";

  const step = async () => {
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole("button", { name: /Get ready: .*/ }));
    return within(
      screen.getByText("How the score is made up").closest("li") as HTMLElement,
    );
  };

  it("is read in the Get ready step in the server's words, and keeps Start shut", async () => {
    state.current.read = wireRead({ startRefusal: SAID });
    const row = await step();
    expect(row.getByText(SAID)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Start period/ })).toBeDisabled();
  });

  it("says the period follows the company when nothing is changed, and leaves Start open", async () => {
    state.current.read = wireRead();
    const row = await step();
    expect(
      row.getByText("Follows the company's settings."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Start period/ })).toBeEnabled();
  });

  it("counts what is changed for this period", async () => {
    state.current.read = wireRead({
      changed: { appraisalWeights: {}, resultsSplit: {} },
    });
    const row = await step();
    expect(
      row.getByText("2 settings are changed for this period."),
    ).toBeInTheDocument();
  });

  it("says one setting in the singular", async () => {
    state.current.read = wireRead({ changed: { appraisalWeights: {} } });
    const row = await step();
    expect(
      row.getByText("1 setting is changed for this period."),
    ).toBeInTheDocument();
  });

  it("opens the popup from Review while the step is not done", async () => {
    state.current.read = wireRead({ startRefusal: SAID });
    const user = userEvent.setup();
    const row = await step();
    await user.click(row.getByRole("button", { name: "Review" }));
    expect(
      screen.getByRole("dialog", { name: "Advanced settings dialog" }),
    ).toBeInTheDocument();
  });
});

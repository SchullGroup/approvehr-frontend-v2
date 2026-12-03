import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiTierMap } from "@/lib/api/appraiser-tiers";
import { TiersLinkCard } from "@/components/performance/tiers-link-card";
import { mapView } from "./appraiser-tiers-fixtures";

/**
 * The way from a period to who is in each tier for each person.
 *
 * The sidebar's own entry for Who appraises whom belongs to the switch for several appraisers per person, and
 * the tiers need no such switch, so the period's own Settings tab links to it. The link is drawn only where the
 * server says the period uses tiers, for somebody who may manage it, and for a period that is running as well as
 * a draft: the tiers can still be changed while it runs.
 */

describe("the card", () => {
  it("links to the tiers for this period and says what the server says about empty spots", () => {
    render(
      <TiersLinkCard
        cycleId="cycle-1"
        summary="Ada has nobody in a tier. This never stops the period from starting."
      />,
    );
    expect(
      screen.getByText(
        "Ada has nobody in a tier. This never stops the period from starting.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Review who appraises whom" }),
    ).toHaveAttribute("href", "/performance/appraisers?period=cycle-1");
  });

  it("says nothing of its own about a spot when every spot is filled", () => {
    render(<TiersLinkCard cycleId="cycle-1" summary={null} />);
    expect(
      screen.getByText(
        "Each person's tiers come from the reporting line. Change anyone if you like.",
      ),
    ).toBeInTheDocument();
  });
});

/* ---- the period page ---- */

let stage: "DRAFT" | "SELF" | "PUBLISHED" = "DRAFT";
let canManage = true;
let tiers: { map: ApiTierMap | null } = { map: null };
const asked: (string | null)[] = [];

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
    read: null,
    oldMaths: null,
    error: null,
    predates: true,
    loading: false,
    reload: vi.fn(),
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
vi.mock("@/lib/store/appraiser-tiers", () => ({
  useAppraiserTiers: (cycleId: string | null) => {
    asked.push(cycleId);
    return { ...tiers, loading: false, error: null, predates: false };
  },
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
  () => ({ AdvancedSettingsDialog: () => null }),
);

const { PeriodScreen } =
  await import("@/app/(app)/performance/periods/[id]/period-screen");
const { ToastProvider } = await import("@/components/ui");

const openSettings = async () => {
  render(
    <ToastProvider>
      <PeriodScreen cycleId="cycle-1" />
    </ToastProvider>,
  );
  await userEvent.setup().click(screen.getByRole("tab", { name: "Settings" }));
};

beforeEach(() => {
  vi.clearAllMocks();
  stage = "DRAFT";
  canManage = true;
  tiers = { map: mapView() };
  asked.length = 0;
});

const whoAppraisesStep = async () => {
  render(
    <ToastProvider>
      <PeriodScreen cycleId="cycle-1" />
    </ToastProvider>,
  );
  await userEvent
    .setup()
    .click(screen.getByRole("button", { name: /Get ready: .* ready/ }));
  return within(
    screen.getByText("Who appraises whom").closest("li") as HTMLElement,
  );
};

describe("the Get ready list", () => {
  it("says what the server says about an empty tier, where the period uses tiers", async () => {
    const step = await whoAppraisesStep();
    expect(
      step.getByText(/Bo Test has nobody in a tier\. A tier with nobody in it/),
    ).toBeInTheDocument();
  });

  it("says the tiers come from the reporting line when the server has no empty tier to name", async () => {
    tiers = { map: mapView({ summary: null }) };
    const step = await whoAppraisesStep();
    expect(
      step.getByText(
        "By tier, from the reporting line. Change anyone if you like.",
      ),
    ).toBeInTheDocument();
  });

  it("keeps its older line for a period that uses no tiers, or where the server has none", async () => {
    tiers = { map: mapView({ inUse: false }) };
    const step = await whoAppraisesStep();
    expect(
      step.getByText("From the reporting line. Change anyone if you like."),
    ).toBeInTheDocument();
    expect(step.queryByText(/has nobody in a tier/)).toBeNull();
  });
});

describe("the period's Settings tab", () => {
  it("links to the tiers of a draft that uses them, with the server's sentence", async () => {
    await openSettings();
    expect(
      screen.getByRole("link", { name: "Review who appraises whom" }),
    ).toHaveAttribute("href", "/performance/appraisers?period=cycle-1");
  });

  it("links to the tiers of a period that is running, because they can still change", async () => {
    stage = "SELF";
    await openSettings();
    expect(
      screen.getByRole("link", { name: "Review who appraises whom" }),
    ).toBeInTheDocument();
    expect(asked).toContain("cycle-1");
  });

  it("draws no link for a period that uses no tiers", async () => {
    tiers = { map: mapView({ inUse: false }) };
    await openSettings();
    expect(
      screen.queryByRole("link", { name: "Review who appraises whom" }),
    ).toBeNull();
  });

  it("draws no link while the read is on its way, or where the server has no tiers", async () => {
    tiers = { map: null };
    await openSettings();
    expect(
      screen.queryByRole("link", { name: "Review who appraises whom" }),
    ).toBeNull();
  });

  it("asks nothing of the server for somebody who may not manage the period", () => {
    canManage = false;
    render(
      <ToastProvider>
        <PeriodScreen cycleId="cycle-1" />
      </ToastProvider>,
    );
    expect(asked.every((id) => id === null)).toBe(true);
  });
});

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Whether the Performance page offers the set-up, or goes straight to starting the first appraisal.
 *
 * Where the server has a scoring structure, whether a company has set up is where the structure came
 * from: its own default means nobody has chosen anything, and anything else means somebody has (it
 * was converted from the weights the company had, or saved since). The old weights say nothing about
 * it there: a company that has just finished the set-up would otherwise be offered it again. A server
 * that has no structure, and the demo, are decided by the old weights as they always were.
 */

type Origin = "converted" | "default" | "edited";

const state = vi.hoisted(() => ({
  periods: [] as { id: string }[],
  weightsSource: "default" as "default" | "saved",
  weightsLoading: false,
  structure: null as { origin: Origin } | null,
  structureLoading: false,
  reloadStructure: vi.fn(),
  reloadWeights: vi.fn(),
  reloadPeriods: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/permissions", () => ({
  useCan: () => true,
  useIsManager: () => false,
}));
vi.mock("@/lib/store/performance", () => ({
  useAppraisals: () => ({
    cycles: state.periods,
    loading: false,
    error: null,
    reload: state.reloadPeriods,
  }),
  useScoringWeights: () => ({
    weights: { source: state.weightsSource },
    loading: state.weightsLoading,
    reload: state.reloadWeights,
  }),
  useScoringStructure: () => ({
    structure: state.structure,
    loading: state.structureLoading,
    reload: state.reloadStructure,
  }),
}));
vi.mock("@/components/portal/shell", () => ({
  PageHeader: () => null,
  PageBody: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/components/performance/your-appraisal", () => ({
  YourAppraisal: () => null,
}));
vi.mock("@/app/(app)/performance/now", () => ({ WhatNeedsYouTab: () => null }));
vi.mock("@/app/(app)/performance/periods", () => ({
  PeriodsTab: () => <p>Period cards</p>,
}));
vi.mock("@/app/(app)/performance/setup/setup-wizard", () => ({
  SetupWizard: ({ onDone }: { onDone: (start: boolean) => void }) => (
    <div>
      <p>The wizard</p>
      <button onClick={() => onDone(false)}>Finish later</button>
    </div>
  ),
}));
vi.mock("@/app/(app)/performance/start-period", () => ({
  StartPeriodButton: () => null,
  StartPeriodDialog: () => null,
}));

const { PerformanceScreen } =
  await import("@/app/(app)/performance/performance-screen");

beforeEach(() => {
  vi.clearAllMocks();
  state.periods = [];
  state.weightsSource = "default";
  state.weightsLoading = false;
  state.structure = null;
  state.structureLoading = false;
});

const setUp = () => screen.queryByText("Set up appraisals");
const first = () => screen.queryByText("Start your first appraisal");

describe("where the server has a scoring structure", () => {
  it("offers the set-up to a company still on the structure's own default", () => {
    state.structure = { origin: "default" };
    render(<PerformanceScreen />);
    expect(setUp()).toBeInTheDocument();
    expect(first()).toBeNull();
  });

  it("does not offer it to a company that has finished it, whatever the old weights say", () => {
    state.structure = { origin: "edited" };
    state.weightsSource = "default";
    render(<PerformanceScreen />);
    expect(first()).toBeInTheDocument();
    expect(setUp()).toBeNull();
  });

  it("does not offer it to a company whose weights were converted", () => {
    state.structure = { origin: "converted" };
    state.weightsSource = "default";
    render(<PerformanceScreen />);
    expect(first()).toBeInTheDocument();
    expect(setUp()).toBeNull();
  });

  it("offers it again to a company on the default even if the old weights were once saved", () => {
    state.structure = { origin: "default" };
    state.weightsSource = "saved";
    render(<PerformanceScreen />);
    expect(setUp()).toBeInTheDocument();
  });

  it("shows neither card while the structure is on its way, so one never flashes and is replaced", () => {
    state.structureLoading = true;
    render(<PerformanceScreen />);
    expect(setUp()).toBeNull();
    expect(first()).toBeNull();
  });

  it("goes straight to the period cards once there is a period", () => {
    state.structure = { origin: "default" };
    state.periods = [{ id: "p1" }];
    render(<PerformanceScreen />);
    expect(screen.getByText("Period cards")).toBeInTheDocument();
    expect(setUp()).toBeNull();
  });

  it("reads the structure again when the set-up finishes, so the card changes at once", async () => {
    const user = userEvent.setup();
    state.structure = { origin: "default" };
    render(<PerformanceScreen />);
    await user.click(screen.getByRole("button", { name: "Get started" }));
    await user.click(screen.getByRole("button", { name: "Finish later" }));
    expect(state.reloadStructure).toHaveBeenCalledTimes(1);
    expect(state.reloadWeights).toHaveBeenCalledTimes(1);
    expect(state.reloadPeriods).toHaveBeenCalledTimes(1);
  });
});

describe("where there is no scoring structure (an older server, or the demo)", () => {
  it("is decided by the old weights: saved means set up", () => {
    state.weightsSource = "saved";
    render(<PerformanceScreen />);
    expect(first()).toBeInTheDocument();
    expect(setUp()).toBeNull();
  });

  it("is decided by the old weights: the built-in weights mean not set up", () => {
    state.weightsSource = "default";
    render(<PerformanceScreen />);
    expect(setUp()).toBeInTheDocument();
  });
});

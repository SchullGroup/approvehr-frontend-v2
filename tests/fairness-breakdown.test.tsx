import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DumbbellRows } from "@/app/(app)/performance/periods/[id]/fairness/visuals";
import { BreakdownModal } from "@/app/(app)/performance/periods/[id]/fairness/breakdown-modal";
import type { ApiFlagBreakdown } from "@/lib/api/performance";

const requested = vi.fn();

const data: ApiFlagBreakdown = {
  employee: { id: "e1", name: "Ada Obi" },
  cycle: { id: "c1", name: "H2 2026", periodStart: null, periodEnd: null },
  mark: { markBp: 8000, expectedBp: 6000, gapBp: 2000, calibration: null },
  components: [
    {
      key: "obj",
      label: "Objectives",
      scoreBp: 7000,
      weightBp: 6000,
      effectiveWeightBp: 6000,
      included: true,
      whyLeftOut: null,
    },
    {
      key: "peer",
      label: "Peer feedback",
      scoreBp: null,
      weightBp: 4000,
      effectiveWeightBp: 0,
      included: false,
      whyLeftOut: "Fewer than 3 responses",
    },
  ],
  areas: [
    {
      id: "a1",
      name: "Delivery",
      managerBp: 8000,
      evidence: {
        source: "objectives",
        label: "Objectives",
        bp: 5000,
        detail: null,
      },
      gapBp: 3000,
    },
  ],
  objectives: [
    {
      id: "o1",
      title: "Ship the portal",
      status: "ACTIVE",
      progressBp: 5000,
      finished: 3,
      keyResults: [
        {
          id: "k1",
          title: "Pages live",
          startValue: 0,
          currentValue: 5,
          targetValue: 10,
          lowerIsBetter: false,
          doneBp: 5000,
          lastReadAt: null,
          confirmedByName: "Tolu",
        },
      ],
    },
  ],
  work: {
    totals: { finished: 3, onTime: 2, late: 1, linkedToObjective: 3 },
    weeks: [],
    byObjective: [],
    tally: null,
  },
  history: { periods: [], companyAverageBp: 6500 },
  peers: null,
};

let projectsOn = true;
vi.mock("@/lib/store/project-session", () => ({
  useProjectsGate: () => ({ enabled: projectsOn, loading: false }),
}));

vi.mock("@/lib/store/performance", () => ({
  useFlagBreakdown: (_c: string, _e: string, open: boolean) => {
    if (open) requested();
    return {
      breakdown: open ? data : null,
      loading: false,
      error: null,
      reload: vi.fn(),
    };
  },
  useFlagBreakdownWork: () => ({
    items: [],
    hasMore: false,
    loading: false,
    error: null,
    pageError: null,
    paging: false,
    showMore: vi.fn(),
    reload: vi.fn(),
  }),
}));

function modal(open: boolean) {
  return (
    <BreakdownModal
      cycleId="c1"
      employeeId="e1"
      name="Ada Obi"
      open={open}
      onClose={() => undefined}
    />
  );
}

describe("BreakdownModal", () => {
  beforeEach(() => requested.mockClear());

  it("is closed by default and asks for nothing", () => {
    render(modal(false));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(requested).not.toHaveBeenCalled();
  });

  it("opens on manager vs evidence, with no mark-built tab", () => {
    render(modal(true));
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(
      screen.getByRole("tab", { name: "Manager vs evidence" }),
    ).toBeTruthy();
    expect(
      screen.queryByRole("tab", { name: /How the mark was built/ }),
    ).toBeNull();
  });

  it("hides the work tab where Projects is off", () => {
    projectsOn = false;
    render(modal(true));
    expect(screen.queryByRole("tab", { name: "Work done" })).toBeNull();
    expect(screen.getByRole("tab", { name: "Objectives" })).toBeTruthy();
    projectsOn = true;
  });

  it("switches tabs", () => {
    render(modal(true));
    fireEvent.click(screen.getByRole("tab", { name: "Over time and peers" }));
    expect(screen.getAllByText("Fewer than 3 peer responses").length).toBe(1);
    expect(screen.getByText(/Company average 3\.6/)).toBeTruthy();
  });

  it("drills into an objective and back", () => {
    render(modal(true));
    fireEvent.click(screen.getByRole("tab", { name: "Objectives" }));
    fireEvent.click(screen.getByRole("button", { name: /Ship the portal/ }));
    expect(screen.getByText("Pages live")).toBeTruthy();
    expect(screen.getByText(/Confirmed by Tolu/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("tab", { name: "Objectives" })).toBeTruthy();
    expect(screen.queryByText("Pages live")).toBeNull();
  });

  it("opens the objectives from a Manager vs evidence row", () => {
    render(modal(true));
    fireEvent.click(screen.getByRole("tab", { name: "Manager vs evidence" }));
    fireEvent.click(screen.getByRole("button", { name: /Delivery/ }));
    expect(screen.getByText("Pages live")).toBeTruthy();
  });
});

describe("DumbbellRows", () => {
  it("shows both markers and the stretch between them from 0.4", () => {
    render(
      <DumbbellRows
        caption="Test"
        rows={[
          {
            id: "a",
            label: "Wide",
            managerBp: 8000,
            evidenceBp: 6000,
            evidenceLabel: "Objectives",
          },
        ]}
      />,
    );
    expect(screen.getByTestId("dumbbell-manager")).toBeTruthy();
    expect(screen.getByTestId("dumbbell-evidence")).toBeTruthy();
    expect(screen.getByTestId("dumbbell-gap")).toBeTruthy();
    expect(screen.getByText("Objectives 3.4")).toBeTruthy();
  });

  it("stays plain when they are closer than that", () => {
    render(
      <DumbbellRows
        caption="Test"
        rows={[{ id: "a", label: "Close", managerBp: 7000, evidenceBp: 6100 }]}
      />,
    );
    expect(screen.queryByTestId("dumbbell-gap")).toBeNull();
    expect(screen.getByTestId("dumbbell-evidence")).toBeTruthy();
  });

  it("shows the manager alone when there is no evidence", () => {
    render(
      <DumbbellRows
        caption="Test"
        rows={[{ id: "a", label: "Bare", managerBp: 7000, evidenceBp: null }]}
      />,
    );
    expect(screen.getByTestId("dumbbell-manager")).toBeTruthy();
    expect(screen.queryByTestId("dumbbell-evidence")).toBeNull();
    expect(screen.getByText("No evidence to compare")).toBeTruthy();
  });
});

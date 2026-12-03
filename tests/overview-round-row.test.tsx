import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiCycle } from "@/lib/api/performance";
import type { ApiMyRound } from "@/lib/api/review-rounds";

/**
 * A request from HR about the person's own appraisal, on the Overview's "Waiting on you".
 *
 * What is proved: each request is one row with the period and the reference and a button that leads to
 * the page where it is answered; the tab counts them; "Nothing needs you" is not said while one is
 * waiting; and a read that has not answered, or cannot be read, draws nothing and never says there are
 * none.
 */

const state = vi.hoisted(() => ({
  rounds: null as unknown,
  loading: false,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/performance",
}));
vi.mock("@/lib/permissions", () => ({ useCan: () => false }));
vi.mock("@/lib/store/departments", () => ({
  useHeadedDepartmentIds: () => new Set<string>(),
}));
vi.mock("@/lib/store/features", () => ({
  useFeatures: () => ({ appraisals: true, loading: false }),
}));
vi.mock("@/lib/store/session", () => ({
  useSession: () => ({ isConnected: true, actingId: "p1", employeeId: "e1" }),
}));
vi.mock("@/lib/store/review-rounds", () => ({
  useMyRounds: () => ({
    rounds: state.rounds,
    loading: state.loading,
    error: null,
  }),
}));
vi.mock("@/lib/store/performance", () => ({
  useAppraisals: () => ({
    cycles: [open],
    mine: { toComplete: [], aboutMe: [], peerFeedback: [], peerToGive: [] },
    loading: false,
    error: null,
    reload: vi.fn(),
  }),
  useObjectiveApprovals: () => ({ queue: [], loading: false, error: null }),
  useKpis: () => ({ goals: [], loading: false, error: null }),
  useMyAppraisers: () => ({ row: null, loading: false }),
  useReviewsIWrote: () => ({ reviews: [], loading: false }),
  useRatingScale: () => ({
    scale: { levels: [{ level: 1, label: "Poor" }] },
    loading: false,
  }),
  useScoringWeights: () => ({
    loading: false,
    weights: { source: "saved", rows: [] },
  }),
}));
vi.mock("@/app/(app)/performance/period-status", () => ({
  PeriodStatus: () => null,
  PeriodExceptionNotice: () => null,
}));
vi.mock("@/app/(app)/performance/start-period", () => ({
  StartPeriodButton: () => null,
}));
vi.mock("@/app/(app)/performance/manager-question", () => ({
  ManagerQuestionButton: () => null,
}));
vi.mock("@/app/(app)/performance/appraiser-map", () => ({
  AppraisersDialog: () => null,
}));
vi.mock("@/components/performance/your-appraisal", () => ({
  YourAppraisal: () => null,
}));

const open = {
  id: "c1",
  name: "H2 2026 Appraisal",
  stage: "SELF",
  stageLabel: "self-review",
  questionCount: 10,
  reviewCount: 18,
  dueDate: "2027-01-14",
  departmentIds: [],
  managersCanAddQuestions: false,
} as unknown as ApiCycle;

const { WhatNeedsYouTab } = await import("@/app/(app)/performance/now");

const waiting: ApiMyRound = {
  id: "round-1",
  number: 1,
  reference: "RR-4F2A91",
  cycleId: "c1",
  cycleName: "H2 2026 Appraisal",
  sentAt: "2026-12-02T09:00:00.000Z",
};

const mount = async () => {
  render(<WhatNeedsYouTab canSeeCompany={false} isManager={false} />);
  await userEvent.click(screen.getByRole("tab", { name: /Waiting on you/ }));
};

beforeEach(() => {
  state.rounds = null;
  state.loading = false;
});

describe("a request from HR on the Overview", () => {
  it("is a row with the period and the reference, and a button to the page that answers it", async () => {
    state.rounds = [waiting];
    await mount();
    /* The period's own name is in the line under, so a name that already ends in "appraisal" is not
       followed by another one. */
    expect(
      screen.getByText("HR asked you about your appraisal"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "H2 2026 Appraisal. Reference RR-4F2A91, sent 2 Dec 2026.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/appraisal appraisal/i)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Respond" })).toHaveAttribute(
      "href",
      "/performance/review-rounds/round-1",
    );
    expect(screen.queryByText("Nothing needs you")).not.toBeInTheDocument();
  });

  it("is counted on the tab, one for each", async () => {
    state.rounds = [
      waiting,
      { ...waiting, id: "round-2", reference: "RR-BBBBBB" },
    ];
    render(<WhatNeedsYouTab canSeeCompany={false} isManager={false} />);
    expect(
      screen.getByRole("tab", { name: /Waiting on you/ }),
    ).toHaveTextContent("2");
  });

  it("says nothing needs you when the server says there is none", async () => {
    state.rounds = [];
    await mount();
    expect(screen.getByText("Nothing needs you")).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Respond" }),
    ).not.toBeInTheDocument();
  });

  it("does not say nothing needs you while the requests have not answered", async () => {
    state.rounds = null;
    state.loading = true;
    await mount();
    expect(screen.queryByText("Nothing needs you")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Respond" }),
    ).not.toBeInTheDocument();
  });

  it("draws no request when they cannot be read", async () => {
    state.rounds = null;
    await mount();
    expect(
      screen.queryByRole("link", { name: "Respond" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/HR asked you/)).not.toBeInTheDocument();
  });
});

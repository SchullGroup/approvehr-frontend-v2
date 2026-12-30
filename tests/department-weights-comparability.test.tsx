import userEvent from "@testing-library/user-event";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  ApiCycleReport,
  ApiEmployeeScore,
  ApiFormQuestion,
  ApiReviewDetail,
  ApiScoreRegister,
} from "@/lib/api/performance";

/**
 * Where the server says scores are less comparable across departments.
 *
 * It sends a sentence in three places: on a score row, on a register, and on a period's report. Each is
 * drawn **as it came**, in plain words (a small mark beside a row in a dense table), and only where the
 * server sent one. A server that sends none draws none. Nothing here compares or ranks departments, and
 * a figure that differs is never explained by us.
 */

const state = vi.hoisted(() => ({
  review: null as unknown,
  self: null as unknown,
  score: null as unknown,
  permissions: new Set<string>(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/performance/reviews/r-1",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/permissions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/permissions")>()),
  useCan: (permission: string) => state.permissions.has(permission),
}));
vi.mock("@/lib/store/session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/store/session")>()),
  useSession: () => ({ actingId: "emp-viewer", isConnected: true }),
}));
vi.mock("@/components/performance/work-evidence", () => ({
  WorkEvidence: () => null,
}));
vi.mock("@/lib/store/work-flags", () => ({
  useWorkFlags: () => ({
    on: false,
    flags: null,
    flag: vi.fn(),
    unflag: vi.fn(),
  }),
}));
vi.mock("@/lib/store/performance", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/store/performance")>()),
  useReview: () => ({
    review: state.review,
    loading: false,
    error: null,
    reload: () => {},
  }),
  useSubjectSelfReview: () => ({ selfReview: state.self, loading: false }),
  useEmployeeScore: () => ({
    score: state.score,
    loading: false,
    available: true,
    error: null,
    refusal: "",
    reload: () => {},
  }),
  useReviewFlag: () => ({ flag: null, claims: [] }),
  useCycleMutations: () => ({ requestRevision: vi.fn() }),
  useSignOff: () => ({
    canFinalise: true,
    finaliseRefusal: "",
    acknowledge: vi.fn(),
    finalise: vi.fn(),
  }),
}));
vi.mock("@/app/(app)/performance/periods/[id]/ask-peers", () => ({
  AskPeersDialog: () => null,
}));
vi.mock("@/components/performance/calibrate-dialog", () => ({
  CalibrateDialog: () => null,
}));

import { ReviewScreen } from "@/app/(app)/performance/reviews/[id]/review-screen";
import { ReportTabs } from "@/app/(app)/performance/periods/[id]/report/report-screen";

const ROW =
  "Scored on the weights set for Sales, which differ from the company's.";
const KEPT =
  "Scored on the weights of Sales, the department they were in when the period started, which differ from the company's.";
const LESS =
  "Scores are less comparable across departments here. Sales is scored on weights that differ from the company's, so the same answers can come to a different score there than elsewhere.";

const text = (id: string): ApiFormQuestion => ({
  id,
  competencyId: null,
  prompt: "How did the period go?",
  kind: "TEXT",
  required: true,
  options: [],
  allowCustom: false,
  order: 1,
  answer: {
    ratingValue: null,
    textValue: "Steady.",
    choiceValue: null,
    boolValue: null,
    attachment: null,
    answeredAt: "2026-10-12T09:00:00.000Z",
  },
});

const review = (): ApiReviewDetail =>
  ({
    id: "r-1",
    cycleId: "c-1",
    cycleName: "H2 2026 Appraisal",
    cycleStage: "CALIBRATION",
    dueDate: null,
    periodStart: null,
    periodEnd: null,
    kind: "MANAGER",
    kindLabel: "Manager review",
    anonymous: false,
    subjectId: "emp-subject",
    subjectName: "Femi Balogun",
    authorId: "emp-author",
    authorName: "Chidinma Ipoola",
    rating: null,
    summary: "Fine.",
    submitted: true,
    submittedAt: "2026-10-14T08:00:00.000Z",
    answerCount: 1,
    finalised: false,
    finalisedAt: null,
    acknowledged: false,
    acknowledgedAt: null,
    disputed: false,
    disputedAt: null,
    employeeComment: null,
    hrRecommendation: null,
    mine: false,
    questions: [text("q1")],
    outstanding: [],
    instructions: null,
    guideUrl: null,
  }) as unknown as ApiReviewDetail;

const parts = (extra: Partial<ApiEmployeeScore>): ApiEmployeeScore =>
  ({
    scoreBp: 5938,
    weightsFrom: "snapshot",
    appraiserMark: { ratingBp: null, appraisers: 1, submittedWeightBp: 10000 },
    objectives: { agreed: 0, measured: 0, awaitingApproval: 0 },
    components: [
      {
        component: "CORE_COMPETENCY",
        label: "Core competencies",
        scoreBp: 7500,
        weightBp: 5000,
        effectiveWeightBp: 5000,
        included: true,
        excludedBecause: null,
        excludedNote: null,
        evidenceCount: 3,
      },
    ],
    unmappedRatings: 0,
    exceptions: [],
    ...extra,
  }) as unknown as ApiEmployeeScore;

beforeEach(() => {
  vi.clearAllMocks();
  state.review = review();
  state.self = null;
  state.score = parts({});
  state.permissions = new Set(["EDIT_RECORDS"]);
});
afterEach(cleanup);

/** What the score is made of sits on its own tab, behind the answers. */
const openScore = async () =>
  userEvent.click(screen.getByRole("tab", { name: "Score" }));

describe("a score row on the record of a rating", () => {
  it("draws the server's sentence as it came, in plain words", async () => {
    state.score = parts({
      departmentWeights: { departmentId: "d1", name: "Sales", sentence: ROW },
    });
    render(<ReviewScreen reviewId="r-1" />);
    await openScore();
    expect(screen.getByText(ROW)).toBeInTheDocument();
  });

  it("draws the other sentence for a person kept on the department they started in, as it came", async () => {
    state.score = parts({
      departmentWeights: { departmentId: "d1", name: "Sales", sentence: KEPT },
    });
    render(<ReviewScreen reviewId="r-1" />);
    await openScore();
    expect(screen.getByText(KEPT)).toBeInTheDocument();
  });

  it("draws none where the server sent none: absent is not the company's", () => {
    render(<ReviewScreen reviewId="r-1" />);
    expect(screen.queryByText(/Scored on the weights/)).toBeNull();
    expect(screen.queryByText(/differ from the company/)).toBeNull();
    /* Not an empty line standing in for one, either. */
    expect(document.querySelectorAll("p:empty")).toHaveLength(0);
  });

  it("draws none for a blank sentence", () => {
    state.score = parts({
      departmentWeights: { departmentId: "d1", name: "Sales", sentence: "  " },
    });
    render(<ReviewScreen reviewId="r-1" />);
    expect(screen.queryByText(/Scored on the weights/)).toBeNull();
    expect(document.querySelectorAll("p:empty")).toHaveLength(0);
  });

  it("is not drawn while the score is not in", () => {
    state.score = null;
    render(<ReviewScreen reviewId="r-1" />);
    expect(screen.queryByText(/Scored on the weights/)).toBeNull();
  });
});

const registerOf = (over: Partial<ApiScoreRegister> = {}) =>
  ({
    cycleId: "c-1",
    weightsFrom: "snapshot",
    weightsTotalBp: 10000,
    rows: [],
    counts: {},
    ...over,
  }) as unknown as ApiScoreRegister;

const reportOf = (over: Partial<ApiCycleReport> = {}) =>
  ({
    marks: { people: 2 },
    published: false,
    distribution: { bands: [], scored: 0, unscored: 0 },
    components: [],
    unscored: [],
    unfinalised: [],
    awaitingAcknowledgement: [],
    disputed: [],
    ...over,
  }) as unknown as ApiCycleReport;

describe("the period's report", () => {
  it("draws the report's sentence on the Scores tab, as it came", () => {
    render(
      <ReportTabs
        report={reportOf({
          departmentWeights: {
            keepStartingDepartment: true,
            differing: [{ departmentId: "d1", name: "Sales" }],
            sentence: LESS,
            mover: "x",
          },
        })}
        register={null}
        tab="marks"
        onTab={() => {}}
        cycleId="cycle-1"
        periodName="H2 2026 appraisal"
        canExport={false}
      />,
    );
    expect(screen.getByText(LESS)).toBeInTheDocument();
  });

  it("draws it on the Parts of the score tab too, where the weights are", () => {
    render(
      <ReportTabs
        report={reportOf({
          departmentWeights: {
            keepStartingDepartment: true,
            differing: [{ departmentId: "d1", name: "Sales" }],
            sentence: LESS,
            mover: "x",
          },
        })}
        register={null}
        tab="parts"
        onTab={() => {}}
        cycleId="cycle-1"
        periodName="H2 2026 appraisal"
        canExport={false}
      />,
    );
    expect(screen.getByText(LESS)).toBeInTheDocument();
  });

  it("reads the register's when the report sent none, and says it once", () => {
    render(
      <ReportTabs
        report={reportOf()}
        register={registerOf({
          departmentWeights: {
            keepStartingDepartment: true,
            differing: [{ departmentId: "d1", name: "Sales" }],
            sentence: LESS,
            mover: "x",
          },
        })}
        tab="marks"
        onTab={() => {}}
        cycleId="cycle-1"
        periodName="H2 2026 appraisal"
        canExport={false}
      />,
    );
    expect(screen.getAllByText(LESS)).toHaveLength(1);
  });

  it("draws none where neither sent one", () => {
    render(
      <ReportTabs
        report={reportOf()}
        register={registerOf()}
        tab="marks"
        onTab={() => {}}
        cycleId="cycle-1"
        periodName="H2 2026 appraisal"
        canExport={false}
      />,
    );
    expect(screen.queryByText(/less comparable/)).toBeNull();
  });

  it("is not on the follow-up tab, which is about people and not about scores", () => {
    render(
      <ReportTabs
        report={reportOf({
          disputed: [
            {
              employeeId: "e1",
              employeeName: "Ada",
              jobTitle: "",
              departmentName: "",
              note: "x",
              reviewId: null,
              employeeComment: null,
            },
          ] as never,
          departmentWeights: {
            keepStartingDepartment: true,
            differing: [],
            sentence: LESS,
            mover: "x",
          },
        })}
        register={null}
        tab="follow-up"
        onTab={() => {}}
        cycleId="cycle-1"
        periodName="H2 2026 appraisal"
        canExport={false}
      />,
    );
    expect(within(document.body).queryByText(LESS)).toBeNull();
  });
});

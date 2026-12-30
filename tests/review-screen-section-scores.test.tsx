import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  ApiEmployeeScore,
  ApiFormQuestion,
  ApiReviewDetail,
} from "@/lib/api/performance";
import { ReviewScreen } from "@/app/(app)/performance/reviews/[id]/review-screen";

/**
 * The score by section on the record of a rating (Phase 2, display only).
 *
 * The record's score panel lists what the score is made of, and under it, where
 * the server sends them, the sections the company has: what the manager recorded
 * and what the person answered, kept apart, in the server's order. A section that
 * is not asked is the server's own sentence and no figure; one nothing was
 * recorded in is never a nought. A server that sends no sections gets exactly the
 * panel it had.
 */

const state = vi.hoisted(() => ({
  review: null as unknown,
  self: null as unknown,
  score: null as unknown,
  permissions: new Set<string>(),
  finalise: vi.fn<
    (
      id: string,
      recommendation?: string,
    ) => Promise<{ subjectNotified: boolean }>
  >(async () => ({ subjectNotified: true })),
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
/* The panels read the person's flags through their own hook. Flags are not what this file is
   about, so the server never says they are on; tests/work-flags-panels.test.tsx covers them. */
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
  useSignOff: () => ({
    canFinalise: true,
    finaliseRefusal: "",
    acknowledge: vi.fn(),
    finalise: state.finalise,
  }),
}));

const text = (
  id: string,
  prompt: string,
  value: string,
  order = 0,
): ApiFormQuestion => ({
  id,
  competencyId: null,
  prompt,
  kind: "TEXT",
  required: true,
  options: [],
  allowCustom: false,
  order,
  answer: {
    ratingValue: null,
    textValue: value,
    choiceValue: null,
    boolValue: null,
    attachment: null,
    answeredAt: "2026-10-12T09:00:00.000Z",
  },
});

const review = (over: Partial<ApiReviewDetail> = {}): ApiReviewDetail =>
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
    summary: "Recommend the team lead role.",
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
    /* What a server that keeps a recommendation sends when there is none. */
    hrRecommendation: null,
    mine: false,
    questions: [text("q1", "How did the period go?", "Steady.", 1)],
    outstanding: [],
    instructions: null,
    guideUrl: null,
    ...over,
  }) as ApiReviewDetail;

const selfReview = (over: Partial<ApiReviewDetail> = {}): ApiReviewDetail =>
  review({
    id: "r-self",
    kind: "SELF",
    kindLabel: "Self-review",
    authorId: "emp-subject",
    authorName: "Femi Balogun",
    summary: null,
    questions: [text("q1", "How did the period go?", "A good one.", 1)],
    ...over,
  });

const score = {
  scoreBp: 5938,
  weightsFrom: "snapshot",
  appraiserMark: { ratingBp: null, appraisers: 1, submittedWeightBp: 10000 },
  objectives: { agreed: 0, measured: 0, awaitingApproval: 0 },
  components: [],
  unmappedRatings: 0,
  exceptions: [],
} as unknown as ApiEmployeeScore;

const mount = () => render(<ReviewScreen reviewId="r-1" />);

beforeEach(() => {
  vi.clearAllMocks();
  state.review = review();
  state.self = selfReview();
  state.score = score;
  state.permissions = new Set(["EDIT_RECORDS"]);
});
afterEach(cleanup);

const LEADS_NOBODY =
  '"Leadership" is only for people who lead others, and Femi Balogun leads nobody.';

const withParts = (extra: Partial<ApiEmployeeScore>): ApiEmployeeScore =>
  ({
    ...score,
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
    ...extra,
  }) as ApiEmployeeScore;

const sections = {
  manager: [
    {
      sectionId: "s-core",
      name: "Core competency",
      order: 0,
      component: "CORE_COMPETENCY",
      asked: true,
      scoreBp: 7500,
      evidenceCount: 3,
      reason: null,
      note: null,
      subsections: null,
    },
    {
      sectionId: "s-lead",
      name: "Leadership",
      order: 1,
      component: "LEADERSHIP",
      asked: false,
      scoreBp: null,
      evidenceCount: 0,
      reason: "MANAGERS_ONLY",
      note: LEADS_NOBODY,
      subsections: null,
    },
  ],
  self: [
    {
      sectionId: "s-core",
      name: "Core competency",
      order: 0,
      component: "CORE_COMPETENCY",
      asked: true,
      scoreBp: null,
      evidenceCount: 0,
      reason: "NO_DATA",
      note: "Nothing recorded.",
      subsections: null,
    },
  ],
};

/** What the score is made of sits on its own tab, behind the answers. */
const openScore = async () =>
  userEvent.click(screen.getByRole("tab", { name: "Score" }));

const parts = () =>
  within(screen.getByRole("table", { name: "What the score is made of" }));
const bySection = () =>
  within(screen.getByRole("table", { name: "Score by section, out of 5" }));

describe("the score by section on the record", () => {
  it("lists the sections under the parts, from the server's lines", async () => {
    state.score = withParts({ sections } as Partial<ApiEmployeeScore>);
    mount();
    await openScore();
    /* One figure on the manager side and none on the person's, so one column. */
    expect(
      bySection()
        .getAllByRole("columnheader")
        .map((one) => one.textContent),
    ).toEqual(["Section", "Manager"]);
    expect(
      bySection().getByRole("rowheader", { name: "Core competency" }),
    ).toBeInTheDocument();
    expect(bySection().getByText("4.0")).toBeInTheDocument();
  });

  it("names a section with no figure in the tooltip, in the server's words, and never as 0", async () => {
    state.score = withParts({ sections } as Partial<ApiEmployeeScore>);
    mount();
    await openScore();
    expect(bySection().queryByText(/^0/)).toBeNull();
    expect(bySection().queryByText("Leadership")).toBeNull();
    await userEvent.click(
      screen.getByRole("button", { name: "Sections not in this list" }),
    );
    expect(document.body).toHaveTextContent(LEADS_NOBODY);
  });

  it("leaves the parts of the score as they were", async () => {
    state.score = withParts({ sections } as Partial<ApiEmployeeScore>);
    mount();
    await openScore();
    expect(parts().getAllByText("Core competencies")).toHaveLength(1);
  });

  it("says nothing about sections from a server that sent none", async () => {
    state.score = withParts({});
    mount();
    await openScore();
    expect(screen.queryByRole("heading", { name: "By section" })).toBeNull();
    expect(parts().getAllByText("Core competencies")).toHaveLength(1);
  });

  it("says nothing about sections while the score is not in", () => {
    state.score = null;
    mount();
    expect(screen.queryByRole("heading", { name: "By section" })).toBeNull();
  });
});

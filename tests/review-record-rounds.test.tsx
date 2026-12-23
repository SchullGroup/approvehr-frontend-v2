import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import type { ApiReviewDetail } from "@/lib/api/performance";
import type { ApiReviewRounds, ApiRound } from "@/lib/api/review-rounds";
import { ReviewScreen } from "@/app/(app)/performance/reviews/[id]/review-screen";

/**
 * Sending a manager's appraisal to the person it is about, on the record of that appraisal.
 *
 * What is proved: HR gets a Send to employee button only where the server says a send is open, and the
 * dialog opens from it; a tab of what was sent is there only when something was, and is named for who
 * is reading it (HR reads "Sent to employee", the author reads "From HR"); a response waiting on HR
 * says so as the one next step and the button leads to the tab; the author is told HR returned it; and
 * nobody else (the person it is about, a reader the server gave nothing) is shown any of it.
 */

const state = vi.hoisted(() => ({
  actingId: "emp-viewer",
  review: null as unknown,
  rounds: null as unknown,
  permissions: new Set<string>(),
  canFinalise: false,
  roundsLoading: false,
  reloadRounds: vi.fn(),
  asked: [] as unknown[],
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
  useSession: () => ({ actingId: state.actingId, isConnected: true }),
}));
vi.mock("@/components/performance/work-evidence", () => ({
  WorkEvidence: () => null,
}));
vi.mock("@/components/performance/kept-work", () => ({
  WorkBehindTheMark: () => null,
}));
vi.mock("@/components/performance/record-check", () => ({
  RecordCheck: () => null,
  StatusBadge: () => null,
}));
vi.mock("@/lib/store/project-session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/store/project-session")>()),
  useProjectsGate: () => ({ enabled: false, loading: false }),
}));
vi.mock("@/lib/store/work-trackers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/store/work-trackers")>()),
  useWorkEvidence: () => ({
    evidence: null,
    loading: false,
    error: null,
    reload: () => {},
    connected: false,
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
  useSubjectSelfReview: () => ({ selfReview: null, loading: false }),
  useEmployeeScore: () => ({
    score: null,
    loading: false,
    available: false,
    error: null,
    refusal: "",
    reload: () => {},
  }),
  useReviewFlag: () => ({ flag: null, claims: [] }),
  useSignOff: () => ({
    canFinalise: state.canFinalise,
    finaliseRefusal: "",
    acknowledge: vi.fn(),
    finalise: vi.fn(),
  }),
  useRatingScale: () => ({
    scale: {
      levels: [
        { level: 1, label: "Unsatisfactory" },
        { level: 2, label: "Below Expectations" },
        { level: 3, label: "Meets Expectations" },
      ],
    },
    loading: false,
  }),
}));
vi.mock("@/lib/store/review-rounds", () => ({
  useReviewRounds: (reviewId: string | null, enabled: boolean) => {
    state.asked.push({ reviewId, enabled });
    return {
      rounds: enabled && !state.roundsLoading ? state.rounds : null,
      loading: enabled && state.roundsLoading,
      error: null,
      reload: state.reloadRounds,
    };
  },
  useRoundActions: () => ({
    readOnly: false,
    send: vi.fn(),
    sendAgain: vi.fn(),
    forward: vi.fn(),
    close: vi.fn(),
    fileContent: vi.fn(),
  }),
}));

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
    rating: 2,
    summary: null,
    submitted: true,
    submittedAt: "2026-09-03T08:00:00.000Z",
    answerCount: 0,
    finalised: false,
    finalisedAt: null,
    acknowledged: false,
    acknowledgedAt: null,
    disputed: false,
    disputedAt: null,
    employeeComment: null,
    hrRecommendation: null,
    mine: false,
    questions: [
      {
        id: "q1",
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
          answeredAt: "2026-09-03T08:00:00.000Z",
        },
      },
    ],
    outstanding: [],
    instructions: null,
    guideUrl: null,
    ...over,
  }) as ApiReviewDetail;

const round = (over: Partial<ApiRound> = {}): ApiRound => ({
  id: "round-1",
  reviewId: "r-1",
  number: 1,
  reference: "RR-4F2A91",
  statusLabel: "Back with HR",
  status: "RETURNED",
  open: true,
  sentAt: "2026-12-02T09:00:00.000Z",
  sentByName: "Hira Tester",
  note: "Please explain how this rating was reached.",
  showRating: false,
  rating: null,
  ratingMax: null,
  holdScore: false,
  holdSentence: null,
  response: {
    comment: "My side of it.",
    respondedAt: "2026-12-03T10:00:00.000Z",
  },
  files: [],
  decision: null,
  ...over,
});

const forHr = (over: Partial<ApiReviewRounds> = {}): ApiReviewRounds => ({
  reviewId: "r-1",
  reader: "HR",
  limit: 2,
  used: 0,
  openRoundId: null,
  can: { send: true, sendAgain: false, forward: false, close: false },
  sendBlockedBy: null,
  rounds: [],
  ...over,
});

const mount = () =>
  render(
    <ToastProvider>
      <ReviewScreen reviewId="r-1" />
    </ToastProvider>,
  );

const tabs = () => screen.queryAllByRole("tab").map((tab) => tab.textContent);

beforeEach(() => {
  vi.clearAllMocks();
  state.actingId = "emp-viewer";
  state.review = review();
  state.rounds = null;
  state.permissions = new Set(["MANAGE_SETTINGS"]);
  state.canFinalise = false;
  state.roundsLoading = false;
  state.asked = [];
});
afterEach(cleanup);

describe("HR sends it to the person", () => {
  it("offers Send to employee in the menu where the server says a send is open, and it opens the dialog", async () => {
    state.rounds = forHr();
    mount();
    await userEvent.click(
      screen.getByRole("button", { name: "More for this appraisal" }),
    );
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Send to employee" }),
    );
    expect(
      screen.getByRole("heading", { name: "Send to Femi" }),
    ).toBeInTheDocument();
    /* The rating the review carries is the one it would show, in the company's words. */
    expect(
      screen.getByText(/It reads "Below Expectations"/),
    ).toBeInTheDocument();
  });

  it("has nothing to send where the server says a send is not open, and says nothing in its place", () => {
    state.rounds = forHr({
      can: { send: false, sendAgain: false, forward: false, close: false },
      sendBlockedBy: "Femi's rating is final.",
    });
    mount();
    /* Nothing else to offer either, so there is no menu to open. */
    expect(
      screen.queryByRole("button", { name: "More for this appraisal" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/rating is final/)).not.toBeInTheDocument();
  });

  it("has no button where the server said nothing at all", () => {
    state.rounds = null;
    mount();
    /* Nothing else to offer either, so there is no menu to open. */
    expect(
      screen.queryByRole("button", { name: "More for this appraisal" }),
    ).not.toBeInTheDocument();
    /* One tab draws no strip at all. */
    expect(tabs()).toEqual([]);
  });

  it("is not asked of somebody who cannot send or write the review", () => {
    state.permissions = new Set();
    state.rounds = forHr();
    mount();
    expect(
      state.asked.every(
        (call) => (call as { enabled: boolean }).enabled === false,
      ),
    ).toBe(true);
    /* Nothing else to offer either, so there is no menu to open. */
    expect(
      screen.queryByRole("button", { name: "More for this appraisal" }),
    ).not.toBeInTheDocument();
  });

  it("is not asked of the person it is about, who reads their own request on its own page", () => {
    state.actingId = "emp-subject";
    state.rounds = forHr();
    mount();
    expect(
      state.asked.every(
        (call) => (call as { enabled: boolean }).enabled === false,
      ),
    ).toBe(true);
    /* Nothing else to offer either, so there is no menu to open. */
    expect(
      screen.queryByRole("button", { name: "More for this appraisal" }),
    ).not.toBeInTheDocument();
  });

  it("is asked of the review's author, who reads what HR forwarded", () => {
    state.permissions = new Set();
    state.review = review({ mine: true });
    state.rounds = {
      reviewId: "r-1",
      reader: "MANAGER",
      limit: null,
      used: null,
      openRoundId: null,
      can: null,
      sendBlockedBy: null,
      rounds: [],
    } satisfies ApiReviewRounds;
    mount();
    expect(
      state.asked.some(
        (call) => (call as { enabled: boolean }).enabled === true,
      ),
    ).toBe(true);
  });
});

describe("what was sent", () => {
  it("is a tab for HR once there is a round, and says one next step when it has come back", async () => {
    state.rounds = forHr({
      used: 1,
      openRoundId: "round-1",
      can: { send: false, sendAgain: true, forward: true, close: true },
      rounds: [round()],
    });
    mount();
    expect(tabs()).toEqual(["Answers", "Sent to employee"]);
    await userEvent.click(
      screen.getByRole("button", { name: "Read Femi's response" }),
    );
    expect(
      screen.getByRole("heading", { name: "Request 1" }),
    ).toBeInTheDocument();
    expect(screen.getByText("My side of it.")).toBeInTheDocument();
  });

  it("has no tab and no next step before anything was sent", () => {
    state.rounds = forHr();
    mount();
    /* One tab draws no strip at all. */
    expect(tabs()).toEqual([]);
    expect(screen.queryByText(/response$/)).not.toBeInTheDocument();
  });

  it("does not say it has come back while it is still with the person", () => {
    state.rounds = forHr({
      used: 1,
      openRoundId: "round-1",
      can: { send: false, sendAgain: false, forward: false, close: true },
      rounds: [
        round({
          status: "WITH_EMPLOYEE",
          statusLabel: "With the employee",
          response: null,
        }),
      ],
    });
    mount();
    expect(tabs()).toEqual(["Answers", "Sent to employee"]);
    expect(screen.queryByText("Read Femi's response")).not.toBeInTheDocument();
  });

  it("is a tab named From HR for the author, with one next step saying HR returned it", async () => {
    state.permissions = new Set();
    /* HR forwarded it, so the review is unsent again: that is when HR's note is the next thing to read. */
    state.review = review({ mine: true, submitted: false, submittedAt: null });
    state.rounds = {
      reviewId: "r-1",
      reader: "MANAGER",
      limit: null,
      used: null,
      openRoundId: null,
      can: null,
      sendBlockedBy: null,
      rounds: [
        round({
          reviewId: null,
          status: "FORWARDED",
          statusLabel: "Returned to you by HR",
          open: false,
          sentAt: null,
          sentByName: null,
          note: null,
          showRating: null,
          holdScore: null,
          response: null,
          decision: {
            at: "2026-12-04T10:00:00.000Z",
            byName: null,
            managerSeesResponse: false,
            note: "Look again at the second half.",
          },
        }),
      ],
    } satisfies ApiReviewRounds;
    mount();
    expect(tabs()).toEqual(["Answers", "From HR"]);
    expect(screen.getByText("HR sent this back to you")).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Read HR's note" }),
    );
    expect(
      screen.getByText("Look again at the second half."),
    ).toBeInTheDocument();
    /* HR's own words to the person are not on the author's page. */
    expect(
      screen.queryByText("Please explain how this rating was reached."),
    ).not.toBeInTheDocument();
  });

  it("is nothing at all for a reader the server gave nothing to", () => {
    state.rounds = {
      reviewId: "r-1",
      reader: "OTHER",
      limit: null,
      used: null,
      openRoundId: null,
      can: null,
      sendBlockedBy: null,
      rounds: [],
    } satisfies ApiReviewRounds;
    mount();
    /* One tab draws no strip at all. */
    expect(tabs()).toEqual([]);
  });
});

const forwardedTo = (over: Partial<ApiRound> = {}) =>
  ({
    reviewId: "r-1",
    reader: "MANAGER",
    limit: null,
    used: null,
    openRoundId: null,
    can: null,
    sendBlockedBy: null,
    rounds: [
      round({
        reviewId: null,
        status: "FORWARDED",
        statusLabel: "Returned to you by HR",
        open: false,
        sentAt: null,
        sentByName: null,
        note: null,
        showRating: null,
        holdScore: null,
        response: null,
        decision: {
          at: "2026-12-04T10:00:00.000Z",
          byName: null,
          managerSeesResponse: false,
          note: "Look again at the second half.",
        },
        ...over,
      }),
    ],
  }) satisfies ApiReviewRounds;

describe("making the rating final, under a round", () => {
  const makeFinal = () =>
    screen.queryByRole("button", { name: "Make it final" });

  /* HR as the seeded HR manager is: she holds both, and the records permission is what lets her make a
     rating final. Without it the button is never drawn, and a test that it is not drawn proves nothing. */
  beforeEach(() => {
    state.permissions = new Set(["MANAGE_SETTINGS", "EDIT_RECORDS"]);
  });

  it("is offered to HR when no round is open", () => {
    state.canFinalise = true;
    state.rounds = forHr();
    mount();
    expect(makeFinal()).toBeInTheDocument();
  });

  it("is not offered to HR while a round is back with HR: the server would refuse it", () => {
    state.canFinalise = true;
    state.rounds = forHr({
      used: 1,
      openRoundId: "round-1",
      can: { send: false, sendAgain: true, forward: true, close: true },
      rounds: [round()],
    });
    mount();
    expect(makeFinal()).not.toBeInTheDocument();
    /* The one next step is the response, and it is the only one. */
    expect(screen.getByText("Read Femi's response")).toBeInTheDocument();
    expect(screen.queryByText("Ready to make final")).not.toBeInTheDocument();
  });

  it("is not offered to HR while a round is with the person, and says why, with a way to the request", async () => {
    state.canFinalise = true;
    state.rounds = forHr({
      used: 1,
      openRoundId: "round-1",
      can: { send: false, sendAgain: false, forward: false, close: true },
      rounds: [
        round({
          status: "WITH_EMPLOYEE",
          statusLabel: "With the employee",
          response: null,
        }),
      ],
    });
    mount();
    expect(makeFinal()).not.toBeInTheDocument();
    expect(
      screen.getByText(
        "Waiting for Femi to answer. Close the request to make the score final.",
      ),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "See the request" }),
    );
    expect(
      screen.getByRole("heading", { name: "Request 1" }),
    ).toBeInTheDocument();
  });

  it("is offered again to HR once the round is decided", () => {
    state.canFinalise = true;
    state.rounds = forHr({
      used: 1,
      openRoundId: null,
      can: { send: true, sendAgain: false, forward: false, close: false },
      rounds: [round({ status: "CLOSED", statusLabel: "Closed", open: false })],
    });
    mount();
    expect(makeFinal()).toBeInTheDocument();
    expect(screen.queryByText(/Waiting for Femi/)).not.toBeInTheDocument();
  });

  it("is not offered to HR until the rounds have been read: it would be drawn and then taken away", () => {
    state.canFinalise = true;
    state.roundsLoading = true;
    state.rounds = forHr();
    mount();
    expect(makeFinal()).not.toBeInTheDocument();
  });

  it("is not held back for the manager who wrote it while the rounds are read: they are never told of one", () => {
    state.permissions = new Set();
    state.canFinalise = true;
    state.roundsLoading = true;
    state.review = review({ mine: true });
    state.rounds = null;
    mount();
    expect(makeFinal()).toBeInTheDocument();
  });

  it("is still offered to the manager who wrote it, who is not told of a round", () => {
    state.permissions = new Set();
    state.canFinalise = true;
    state.review = review({ mine: true });
    state.rounds = {
      reviewId: "r-1",
      reader: "MANAGER",
      limit: null,
      used: null,
      openRoundId: null,
      can: null,
      sendBlockedBy: null,
      rounds: [],
    } satisfies ApiReviewRounds;
    mount();
    expect(makeFinal()).toBeInTheDocument();
    expect(screen.queryByText(/Waiting for/)).not.toBeInTheDocument();
  });
});

describe("what the manager is told first", () => {
  it("is that HR sent it back, beside the one button that opens the form again", () => {
    state.permissions = new Set();
    state.review = review({ mine: true, submitted: false, submittedAt: null });
    state.rounds = forwardedTo();
    mount();
    expect(screen.getByText("HR sent this back to you")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Read HR's note" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Continue" })).toHaveAttribute(
      "href",
      "/performance/reviews/r-1/answer",
    );
  });

  it("is nothing about HR once they have sent the review again", () => {
    state.permissions = new Set();
    state.review = review({ mine: true });
    state.rounds = forwardedTo();
    mount();
    expect(
      screen.queryByText("HR sent this back to you"),
    ).not.toBeInTheDocument();
    /* The tab is still there, as a record of what HR said. */
    expect(tabs()).toEqual(["Answers", "From HR"]);
  });
});

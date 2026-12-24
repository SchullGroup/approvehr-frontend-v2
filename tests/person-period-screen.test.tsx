import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/client";

const state = vi.hoisted(() => ({
  score: null as unknown,
  scoreLoading: false,
  scoreError: null as unknown,
  available: true,
  reviews: null as unknown,
  reviewsLoading: false,
  reviewsError: null as unknown,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/performance/periods/c1/people/e1",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/store/performance", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/store/performance")>()),
  useEmployeeScore: () => ({
    score: state.score,
    loading: state.scoreLoading,
    error: state.scoreError,
    available: state.available,
    refusal: "Scores need the API.",
    reload: () => {},
  }),
  useRatingScale: () => ({
    scale: {
      levels: [1, 2, 3, 4, 5].map((level) => ({
        level,
        label: ["Below", "Partly", "Meets", "Exceeds", "Outstanding"][
          level - 1
        ],
      })),
    },
  }),
}));
vi.mock("@/lib/store/person-reviews", () => ({
  usePersonReviews: () => ({
    reviews: state.reviews,
    loading: state.reviewsLoading,
    error: state.reviewsError,
    reload: () => {},
  }),
}));
vi.mock("@/components/performance/rating-parts", () => ({
  RatingParts: () => <div data-testid="parts">the parts</div>,
}));

import { PersonPeriodScreen } from "@/app/(app)/performance/periods/[id]/people/[employeeId]/person-period-screen";

/**
 * One person's appraisal in one period: the score, who wrote what about them, the
 * words, and how the score is made.
 */

const SCORE = {
  employeeId: "e1",
  employeeName: "Ada Obi",
  jobTitle: "Analyst",
  departmentId: "d1",
  departmentName: "Finance",
  cycleId: "c1",
  cycleName: "H2 2026 Appraisal",
  stage: "PUBLISHED",
  weightsFrom: "snapshot",
  scoreBp: 7500,
  scoreOutOf5: 4,
  band: "EXCEEDS",
  bandLabel: "Exceeds Expectations",
  calibration: null,
  components: [],
  objectives: {
    agreed: 3,
    awaitingApproval: 1,
    draft: 0,
    needsRevision: 0,
    measured: 0,
  },
  signOff: {
    reviewId: "m1",
    submitted: true,
    finalised: true,
    finalisedAt: "2026-11-07T09:00:00Z",
    acknowledged: true,
    acknowledgedAt: "2026-11-08T09:00:00Z",
    disputed: false,
    disputedAt: null,
    employeeComment: null,
  },
};
const review = (over: Record<string, unknown>) => ({
  id: "r",
  kind: "MANAGER",
  authorName: "Chidi Eze",
  submitted: true,
  submittedAt: "2026-11-05T10:00:00Z",
  finalised: true,
  acknowledged: true,
  disputed: false,
  rating: 4,
  summary: null,
  employeeComment: null,
  ...over,
});

beforeEach(() => {
  state.score = SCORE;
  state.scoreLoading = false;
  state.scoreError = null;
  state.available = true;
  state.reviewsLoading = false;
  state.reviewsError = null;
  state.reviews = [
    review({
      id: "self",
      kind: "SELF",
      authorName: "Ada Obi",
      rating: null,
      finalised: false,
      acknowledged: false,
    }),
    review({
      id: "m1",
      summary: "A strong year.\nKeep going.",
      employeeComment: "Thank you.",
    }),
  ];
});

describe("the page", () => {
  it("names the person, their job, department and the period stage, with a way to their history", () => {
    render(<PersonPeriodScreen cycleId="c1" employeeId="e1" />);
    expect(
      screen.getByRole("heading", { level: 1, name: "Ada Obi" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Analyst, Finance")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Past scores" })).toHaveAttribute(
      "href",
      "/performance/history/e1",
    );
  });

  it("leads with the score, how far they have got and their objectives", () => {
    render(<PersonPeriodScreen cycleId="c1" employeeId="e1" />);
    expect(screen.getByText("Exceeds Expectations · 4.0")).toBeInTheDocument();
    expect(screen.getByText("On 8 Nov 2026")).toBeInTheDocument();
    expect(
      screen.getByText("3 agreed objectives, 1 not agreed yet"),
    ).toBeInTheDocument();
  });

  it("shows how the score is made through the shared breakdown", () => {
    render(<PersonPeriodScreen cycleId="c1" employeeId="e1" />);
    expect(screen.getByTestId("parts")).toBeInTheDocument();
  });

  it("says a moved score was moved, from where, by whom and why", () => {
    state.score = {
      ...SCORE,
      calibration: {
        cycleId: "c1",
        employeeId: "e1",
        originalBp: 5000,
        calibratedBp: 7500,
        reason: "Carried the launch.",
        calibratedAt: "2026-11-20T10:00:00Z",
        calibratedByName: "Fatima Bello",
      },
    };
    render(<PersonPeriodScreen cycleId="c1" employeeId="e1" />);
    expect(
      screen.getByText(
        "Moved from 3.0 to 4.0 by Fatima Bello on 20 Nov 2026. Carried the launch.",
      ),
    ).toBeInTheDocument();
  });

  it("says Not recorded when there is no score", () => {
    state.score = {
      ...SCORE,
      scoreBp: null,
      scoreOutOf5: null,
      band: null,
      bandLabel: null,
      signOff: {
        ...SCORE.signOff,
        submitted: false,
        finalised: false,
        acknowledged: false,
      },
    };
    render(<PersonPeriodScreen cycleId="c1" employeeId="e1" />);
    expect(screen.getByText("Not recorded")).toBeInTheDocument();
    expect(
      screen.queryByText("Nothing was recorded to score."),
    ).not.toBeInTheDocument();
    /* No sign-off yet, so the period's own stage says where they are. */
    expect(screen.getByText("Published")).toBeInTheDocument();
  });

  it("draws no score at all when there is nothing yet to say about it", () => {
    state.score = {
      ...SCORE,
      scoreBp: null,
      scoreOutOf5: null,
      band: null,
      bandLabel: null,
      objectives: {
        agreed: 0,
        awaitingApproval: 0,
        draft: 0,
        needsRevision: 0,
        measured: 0,
      },
      signOff: {
        ...SCORE.signOff,
        submitted: false,
        finalised: false,
        acknowledged: false,
      },
    };
    state.reviews = [];
    render(<PersonPeriodScreen cycleId="c1" employeeId="e1" />);
    expect(screen.queryByText("Score")).not.toBeInTheDocument();
    expect(screen.queryByText("Not recorded")).not.toBeInTheDocument();
    expect(
      screen.queryByText("Nothing to sign off yet"),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("Not known yet")).not.toBeInTheDocument();
  });
});

describe("the forms", () => {
  it("lists their own first, then the appraiser's, each with its status and a way in", () => {
    render(<PersonPeriodScreen cycleId="c1" employeeId="e1" />);
    const [, own, appraiser] = screen.getAllByRole("row");
    expect(own).toHaveTextContent("Ada Obi");
    expect(own).toHaveTextContent("Self-appraisal");
    expect(own).toHaveTextContent("5 Nov 2026");
    expect(appraiser).toHaveTextContent("Chidi Eze");
    expect(appraiser).toHaveTextContent("Manager appraisal");
    expect(appraiser).toHaveTextContent("Exceeds");
    expect(screen.getByRole("link", { name: "Ada Obi" })).toHaveAttribute(
      "href",
      "/performance/reviews/self",
    );
    expect(screen.getByRole("link", { name: "Chidi Eze" })).toHaveAttribute(
      "href",
      "/performance/reviews/m1",
    );
  });

  it("counts peer feedback and names nobody and offers no link", () => {
    state.reviews = [
      review({ id: "p1", kind: "PEER", authorName: null, submitted: true }),
      review({ id: "p2", kind: "PEER", authorName: null, submitted: false }),
    ];
    render(<PersonPeriodScreen cycleId="c1" employeeId="e1" />);
    const row = screen.getByText("Colleagues").closest("tr") as HTMLElement;
    expect(screen.getByText("1 of 2 sent")).toBeInTheDocument();
    expect(within(row).getByText("Not named")).toBeInTheDocument();
    expect(within(row).queryByRole("link")).toBeNull();
  });

  it("says no form has been written, only once the list has answered", () => {
    state.reviews = [];
    render(<PersonPeriodScreen cycleId="c1" employeeId="e1" />);
    expect(
      screen.getByText("Nobody has written about them in this period"),
    ).toBeInTheDocument();
  });

  it("does not say that while the list is still on its way", () => {
    state.reviews = null;
    state.reviewsLoading = true;
    render(<PersonPeriodScreen cycleId="c1" employeeId="e1" />);
    expect(screen.queryByText(/Nobody has written/)).toBeNull();
  });

  it("says the list could not be read, keeps the score on screen, and does not call it empty", () => {
    state.reviews = null;
    state.reviewsError = new ApiError(
      500,
      "http_error",
      "The server did not answer.",
    );
    render(<PersonPeriodScreen cycleId="c1" employeeId="e1" />);
    expect(screen.queryByText(/Nobody has written/)).toBeNull();
    expect(screen.getByText("Exceeds Expectations · 4.0")).toBeInTheDocument();
  });
});

describe("what was written", () => {
  it("gives the closing note and the reply in the words of whoever wrote them, with their paragraphs", () => {
    render(<PersonPeriodScreen cycleId="c1" employeeId="e1" />);
    const section = screen
      .getByRole("heading", { name: "What was written" })
      .closest("section") as HTMLElement;
    expect(
      within(section).getByText("Chidi Eze, recommendations"),
    ).toBeInTheDocument();
    expect(within(section).getByText(/A strong year\./)).toHaveClass(
      "whitespace-pre-line",
    );
    expect(
      within(section).getByText("Their comment on the score"),
    ).toBeInTheDocument();
    expect(within(section).getByText("Thank you.")).toBeInTheDocument();
  });

  it("calls a dispute a dispute", () => {
    state.reviews = [
      review({
        disputed: true,
        acknowledged: false,
        employeeComment: "I do not accept it.",
      }),
    ];
    render(<PersonPeriodScreen cycleId="c1" employeeId="e1" />);
    expect(screen.getByText("Why they disputed the score")).toBeInTheDocument();
  });

  it("is not on the page when nobody wrote anything", () => {
    state.reviews = [review({})];
    render(<PersonPeriodScreen cycleId="c1" employeeId="e1" />);
    expect(
      screen.queryByRole("heading", { name: "What was written" }),
    ).toBeNull();
  });
});

describe("when it cannot be read", () => {
  it("shows the server's own sentence for a refusal, not an empty appraisal", () => {
    state.score = null;
    state.scoreError = new ApiError(
      403,
      "forbidden",
      "You can read an appraisal once it is final.",
    );
    render(<PersonPeriodScreen cycleId="c1" employeeId="e1" />);
    expect(
      screen.getByText("You can read an appraisal once it is final."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Not recorded")).toBeNull();
  });

  it("gives the offline sentence where the API is not there", () => {
    state.score = null;
    state.available = false;
    render(<PersonPeriodScreen cycleId="c1" employeeId="e1" />);
    expect(screen.getByText("Scores need the API.")).toBeInTheDocument();
  });

  it("shows nothing about a score while it is loading", () => {
    state.score = null;
    state.scoreLoading = true;
    render(<PersonPeriodScreen cycleId="c1" employeeId="e1" />);
    expect(screen.queryByText("Not recorded")).toBeNull();
    expect(screen.queryByText("Appraisals")).toBeNull();
  });
});

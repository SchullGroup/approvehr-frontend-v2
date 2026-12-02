import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ApiReviewDetail } from "@/lib/api/performance";

/**
 * The form wrapper asks for the person's self review on a manager's form and hands it to the
 * form, and leaves a self form and a missing self review alone.
 */

const state = vi.hoisted(() => ({
  review: null as unknown,
  self: null as unknown,
  asked: [] as unknown[],
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock("@/lib/store/features", () => ({ useShowsSubsections: () => true }));
vi.mock("@/lib/store/performance", () => ({
  useReview: () => ({ review: state.review, loading: false, error: null }),
  useSubjectSelfReview: (review: unknown) => {
    state.asked.push(review);
    return { selfReview: state.self, loading: false };
  },
}));
vi.mock("@/app/(focus)/performance/reviews/[id]/answer/focus-form", () => ({
  FocusForm: ({ selfReview }: { selfReview?: ApiReviewDetail | null }) => (
    <p data-testid="form">
      {selfReview ? `self:${selfReview.id}` : "no self review"}
    </p>
  ),
}));
vi.mock("@/app/(focus)/performance/reviews/[id]/answer/focus-sent", () => ({
  SentScreen: () => null,
}));

const { ReviewFocus } =
  await import("@/app/(focus)/performance/reviews/[id]/answer/review-focus");

const base = {
  id: "r1",
  kind: "MANAGER",
  mine: true,
  submitted: false,
  subjectName: "Femi Balogun",
  questions: [],
};

afterEach(() => {
  cleanup();
  state.asked.length = 0;
});

describe("the wrapper", () => {
  it("hands a manager's form the person's self review", async () => {
    state.review = base;
    state.self = { id: "self-1" };
    render(<ReviewFocus reviewId="r1" />);
    expect(await screen.findByTestId("form")).toHaveTextContent("self:self-1");
  });

  it("hands over nothing when there is no self review to read", async () => {
    state.review = base;
    state.self = null;
    render(<ReviewFocus reviewId="r1" />);
    expect(await screen.findByTestId("form")).toHaveTextContent(
      "no self review",
    );
  });

  it("asks about the review it is showing, so the hook can leave a self form alone", async () => {
    state.review = { ...base, kind: "SELF" };
    state.self = null;
    render(<ReviewFocus reviewId="r1" />);
    await screen.findByTestId("form");
    expect(state.asked.at(-1)).toMatchObject({ id: "r1", kind: "SELF" });
  });
});

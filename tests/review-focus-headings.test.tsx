import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiFormQuestion, ApiReviewDetail } from "@/lib/api/performance";

/**
 * The page-by-page flow is handed its form already arranged: the questions in the order the section
 * headings put them, and a subsection's name left off every question while the company does not use
 * subsections. The form itself reads neither setting, so this is the one place both are decided.
 */

const state = vi.hoisted(() => ({
  subsections: true,
  review: null as unknown,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock("@/lib/store/features", () => ({
  useShowsSubsections: () => state.subsections,
}));
vi.mock("@/lib/store/performance", () => ({
  useReview: () => ({ review: state.review, loading: false, error: null }),
  /* Asked for a manager's form only; this file is about the arrangement of a self form's questions. */
  useSubjectSelfReview: () => ({ selfReview: null, loading: false }),
}));
vi.mock("@/app/(focus)/performance/reviews/[id]/answer/focus-form", () => ({
  FocusForm: ({ review }: { review: ApiReviewDetail }) => (
    <ol>
      {review.questions.map((question) => (
        <li key={question.id}>
          {question.id}:{question.placement?.subsection?.name ?? "-"}
        </li>
      ))}
    </ol>
  ),
}));
vi.mock("@/app/(focus)/performance/reviews/[id]/answer/focus-sent", () => ({
  SentScreen: () => null,
}));

const core = { id: "s-core", name: "Core", order: 0 };
const lead = { id: "s-lead", name: "Leadership", order: 1 };
const q = (id: string, section: typeof core | null, subName?: string) =>
  ({
    id,
    prompt: id,
    kind: "TEXT",
    options: [],
    order: 0,
    answer: null,
    ...(section
      ? {
          placement: {
            section,
            subsection: subName ? { id: `k-${subName}`, name: subName } : null,
          },
        }
      : {}),
  }) as unknown as ApiFormQuestion;

const { ReviewFocus } =
  await import("@/app/(focus)/performance/reviews/[id]/answer/review-focus");

beforeEach(() => {
  state.subsections = true;
  state.review = {
    id: "r1",
    kind: "SELF",
    mine: true,
    submitted: false,
    subjectName: "Femi Balogun",
    questions: [q("lead", lead), q("team", core, "Teamwork"), q("free", null)],
  };
  /* Stands in for the browser having had its first turn, which the real store reads after hydration. */
});
afterEach(cleanup);

describe("the form the answer flow is given", () => {
  it("is in the order the headings put it, with a subsection's name while subsections are used", async () => {
    render(<ReviewFocus reviewId="r1" />);
    const items = await screen.findAllByRole("listitem");
    expect(items.map((li) => li.textContent)).toEqual([
      "free:-",
      "team:Teamwork",
      "lead:-",
    ]);
  });
  it("carries no subsection name on any question while the company does not use them, and keeps every question", async () => {
    state.subsections = false;
    render(<ReviewFocus reviewId="r1" />);
    const items = await screen.findAllByRole("listitem");
    expect(items.map((li) => li.textContent)).toEqual([
      "free:-",
      "team:-",
      "lead:-",
    ]);
  });
});

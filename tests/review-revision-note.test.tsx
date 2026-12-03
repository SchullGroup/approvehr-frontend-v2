import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  CheckStep,
  IntroStep,
  RevisionNote,
} from "@/app/(focus)/performance/reviews/[id]/answer/focus-steps";
import type { ApiRatingScale, ApiReviewDetail } from "@/lib/api/performance";

/**
 * HR sent a review back, and the author reads why on the form itself.
 *
 * The notification that tells somebody to open the form carries no reason: it is HR's feedback on their work, so
 * it is read here, behind the sign-in. The API sends the sentence ("HR sent this back on 5 Dec 2026. Their
 * reason:") and the reason, and this draws them as they come, at the top of the form and again beside Send.
 *
 * Absent means the form was not sent back, or the server predates the field: nothing is drawn, never "HR gave no
 * reason".
 */

const scale: ApiRatingScale = { source: "default", max: 5, levels: [] };

const REQUEST = {
  sentence: "HR sent this back on 5 Dec 2026. Their reason:",
  reason: "Add what you did on the billing import.\nThen send it again.",
  requestedAt: "2026-12-05T09:30:00.000Z",
};

const review = (over: Partial<ApiReviewDetail> = {}) =>
  ({
    kind: "SELF",
    kindLabel: "Self-review",
    cycleName: "H2 2026",
    subjectName: "Ada Obi",
    periodStart: null,
    periodEnd: null,
    dueDate: null,
    instructions: null,
    guideUrl: null,
    anonymous: false,
    mine: true,
    questions: [],
    ...over,
  }) as unknown as ApiReviewDetail;

const intro = (over: Partial<ApiReviewDetail> = {}) =>
  render(<IntroStep review={review(over)} onShowWork={null} />);

const preview = (over: Partial<ApiReviewDetail> = {}) =>
  render(
    <CheckStep
      review={review(over)}
      scale={scale}
      withMark={false}
      mark=""
      onRecord={() => ({})}
      summary=""
      outstanding={[]}
      onEdit={vi.fn()}
    />,
  );

describe("a review HR sent back", () => {
  it("says so at the top of the form, in the API's sentence, with HR's reason as written", () => {
    intro({ revisionRequest: REQUEST });
    expect(screen.getByText(REQUEST.sentence)).toBeInTheDocument();
    expect(document.body.textContent).toContain(
      "Add what you did on the billing import.",
    );
    expect(document.body.textContent).toContain("Then send it again.");
  });

  it("says it again on the preview, beside the Send it leads to", () => {
    preview({ revisionRequest: REQUEST });
    expect(screen.getByText(REQUEST.sentence)).toBeInTheDocument();
    expect(document.body.textContent).toContain(
      "Add what you did on the billing import.",
    );
  });

  it("keeps the reason's line breaks", () => {
    render(<RevisionNote request={REQUEST} />);
    const reason = screen.getByText(/Add what you did on the billing import/);
    expect(reason.className).toContain("whitespace-pre-line");
  });

  it("is plain words, not a banner or a button", () => {
    const { container } = render(<RevisionNote request={REQUEST} />);
    expect(container.querySelector("button")).toBeNull();
    expect(container.querySelector("[role='alert']")).toBeNull();
    expect(container.firstElementChild?.tagName).toBe("P");
  });

  it("draws nothing when the form was not sent back", () => {
    intro({});
    expect(screen.queryByText(/sent this back/)).toBeNull();
  });

  it("draws nothing on the preview when the form was not sent back", () => {
    preview({});
    expect(screen.queryByText(/sent this back/)).toBeNull();
  });
});

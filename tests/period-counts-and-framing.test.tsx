import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { ApiReviewDetail, ReviewKind } from "@/lib/api/performance";
import { IntroStep } from "@/app/(focus)/performance/reviews/[id]/answer/focus-steps";

/**
 * The message to staff is said only to the people it is for (F26).
 *
 * The period's "message to staff" was drawn above every form, so a manager writing
 * about somebody and a colleague giving feedback were asked to complete a
 * self-review. It is on the first page of a self-review, behind Read the
 * instructions, and no other form offers a way to it.
 */

const MESSAGE = "Please complete your self-review honestly.";
const GUIDE = "https://example.com/guide";
const first = async (kind: ReviewKind, over: Partial<ApiReviewDetail> = {}) => {
  const view = render(
    <IntroStep
      review={
        {
          kind,
          kindLabel: "Manager appraisal",
          subjectName: "Amara Obi",
          cycleName: "H2 2026 appraisal",
          questions: [],
          dueDate: null,
          periodStart: "2026-07-01",
          periodEnd: "2026-12-31",
          instructions: MESSAGE,
          guideUrl: GUIDE,
          ...over,
        } as unknown as ApiReviewDetail
      }
    />,
  );
  const link = screen.queryByRole("button", { name: "Read the instructions" });
  if (link) await userEvent.click(link);
  return view;
};

describe("the message to staff", () => {
  it("is on a self-review", async () => {
    await first("SELF");
    expect(screen.getByText(MESSAGE)).toBeInTheDocument();
  });

  it("is not on a manager's form or a colleague's feedback", async () => {
    for (const kind of ["MANAGER", "PEER"] as const) {
      const { unmount } = await first(kind);
      expect(screen.queryByText(MESSAGE)).not.toBeInTheDocument();
      unmount();
    }
  });

  it("still gives every form the period and the guide", async () => {
    await first("MANAGER");
    expect(screen.getByText(/For the period/)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /company's guide/ }),
    ).toHaveAttribute("href", GUIDE);
  });

  it("offers nothing to read when only the message exists and the form is not a self-review", async () => {
    await first("MANAGER", { guideUrl: null });
    expect(
      screen.queryByRole("button", { name: "Read the instructions" }),
    ).toBeNull();
  });
});

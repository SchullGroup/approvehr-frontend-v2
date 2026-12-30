import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/client";
import type { ApiReviewDetail } from "@/lib/api/performance";
import { SignOffDialog } from "@/app/(app)/performance/reviews/[id]/sign-off-dialog";
import { FinaliseDialog } from "@/app/(app)/performance/reviews/[id]/finalise-dialog";

/**
 * Acknowledging a score and making one final: the two evidential completions of
 * an appraisal.
 *
 * What `tsc` cannot see, and what each test pins: both stay in their dialog and
 * end on what was done with the next thing to do; acknowledging says it is not
 * agreement; a failure leaves either on its question and says why; and "could
 * not be told" is said only when the API said so.
 */

const owed = vi.hoisted(() => ({
  forms: [] as unknown[],
  written: [] as unknown[],
}));

vi.mock("@/lib/store/performance", async (original) => ({
  ...(await original<typeof import("@/lib/store/performance")>()),
  useAppraisals: () => ({
    mine: { toComplete: owed.forms, aboutMe: [] },
    loading: false,
  }),
  useReviewsIWrote: () => ({ reviews: owed.written, loading: false }),
}));

beforeEach(() => {
  owed.forms = [];
  owed.written = [];
});

describe("acknowledging a score", () => {
  const mount = (onConfirm: (comment?: string) => Promise<void>) => {
    const onClose = vi.fn();
    render(
      <SignOffDialog
        reviewId="review-1"
        periodName="H1 2026"
        onClose={onClose}
        onConfirm={onConfirm}
      />,
    );
    return onClose;
  };

  it("says it is not agreement, in the open, and asks for nothing but the comment", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn(async () => {});
    const onClose = mount(onConfirm);

    const dialog = within(screen.getByRole("dialog"));
    expect(
      dialog.getByRole("heading", { name: "I have seen my score" }),
    ).toBeInTheDocument();
    expect(
      dialog.getByText("This records that you saw it, not that you agree."),
    ).toBeVisible();
    expect(dialog.getAllByRole("textbox")).toHaveLength(1);

    await user.type(
      dialog.getByRole("textbox"),
      "Thanks, I will pick this up.",
    );
    await user.click(dialog.getByRole("button", { name: "I have seen it" }));
    expect(onConfirm).toHaveBeenCalledWith("Thanks, I will pick this up.");

    /* The moment, with nothing else owed: one way out. */
    expect(
      await dialog.findByRole("heading", {
        name: "Acknowledged, with your comment",
      }),
    ).toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: "Done" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("sends no comment when none was written", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn(async () => {});
    mount(onConfirm);
    await user.click(screen.getByRole("button", { name: "I have seen it" }));
    expect(onConfirm).toHaveBeenCalledWith(undefined);
    expect(
      await screen.findByRole("heading", { name: "Acknowledged" }),
    ).toBeInTheDocument();
  });

  it("offers the next form they owe, never the one just answered or one already sent", async () => {
    owed.forms = [
      {
        id: "review-1",
        kind: "MANAGER",
        subjectName: "Self",
        submitted: false,
      },
      { id: "sent", kind: "SELF", subjectName: "Self", submitted: true },
      { id: "next", kind: "MANAGER", subjectName: "Ada Obi", submitted: false },
    ];
    const user = userEvent.setup();
    mount(async () => {});
    await user.click(screen.getByRole("button", { name: "I have seen it" }));
    expect(
      await screen.findByRole("link", { name: "Appraise Ada Obi" }),
    ).toHaveAttribute("href", "/performance/reviews/next/answer");
  });

  it("stays on the form and says why when the write failed", async () => {
    const user = userEvent.setup();
    const onClose = mount(async () => {
      throw new ApiError(409, "conflict", "That score is not final yet.");
    });
    await user.click(screen.getByRole("button", { name: "I have seen it" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That score is not final yet.",
    );
    expect(
      screen.getByRole("button", { name: "I have seen it" }),
    ).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
});

const detail = {
  id: "review-1",
  subjectName: "Chidi Nwosu",
  cycleName: "H1 2026",
  rating: 3,
} as unknown as ApiReviewDetail;

describe("making a score final", () => {
  it("says what was recorded, and nothing more, when the API told them", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <FinaliseDialog
        open
        review={detail}
        onClose={onClose}
        onConfirm={async () => ({ subjectNotified: true })}
      />,
    );

    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByRole("heading", {
        name: "Make Chidi Nwosu's score final?",
      }),
    ).toBeInTheDocument();
    await user.click(
      within(dialog).getByRole("button", { name: "Make it final" }),
    );

    expect(
      await within(dialog).findByRole("heading", {
        name: "Chidi Nwosu's score is final",
      }),
    ).toBeInTheDocument();
    /* The title says it. Nothing is repeated after the act. */
    expect(within(dialog).queryByText(/has been told/)).toBeNull();
    expect(within(dialog).queryByText(/cannot be changed/)).toBeNull();
    expect(
      within(dialog).queryByRole("button", { name: "Make it final" }),
    ).toBeNull();

    await user.click(within(dialog).getByRole("button", { name: "Done" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("does not say they have been told when the API says it could not", async () => {
    const user = userEvent.setup();
    render(
      <FinaliseDialog
        open
        review={detail}
        onClose={vi.fn()}
        onConfirm={async () => ({ subjectNotified: false })}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Make it final" }));

    expect(
      await screen.findByText(
        "Chidi could not be told in the app. Tell them yourself.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/has been told/)).toBeNull();
  });

  it("stays on the question when the write failed", async () => {
    const user = userEvent.setup();
    render(
      <FinaliseDialog
        open
        review={detail}
        onClose={vi.fn()}
        onConfirm={async () => {
          throw new ApiError(409, "conflict", "HR has a request open.");
        }}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Make it final" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "HR has a request open.",
    );
    expect(
      screen.getByRole("button", { name: "Make it final" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Done" })).toBeNull();
  });

  it("goes on to the next person this author has waiting", async () => {
    owed.written = [
      {
        id: "review-1",
        subjectName: "Chidi",
        submitted: true,
        finalised: true,
      },
      { id: "done", subjectName: "Done One", submitted: true, finalised: true },
      {
        id: "unsent",
        subjectName: "Unsent",
        submitted: false,
        finalised: false,
      },
      { id: "r2", subjectName: "Ada Obi", submitted: true, finalised: false },
    ];
    const user = userEvent.setup();
    render(
      <FinaliseDialog
        open
        review={{ ...detail, mine: true }}
        onClose={vi.fn()}
        onConfirm={async () => ({ subjectNotified: true })}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Make it final" }));
    expect(
      await screen.findByRole("link", { name: "Next: Ada Obi" }),
    ).toHaveAttribute("href", "/performance/reviews/r2");
  });
});

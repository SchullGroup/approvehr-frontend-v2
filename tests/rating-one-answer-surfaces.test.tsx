import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ApiReviewDetail } from "@/lib/api/performance";

/**
 * One rating, on every screen that announces one (F42).
 *
 * A manager's overall rating is one appraiser's mark. The rating a person is told is
 * the period's score of record, and their record opens on it: "Meets Expectations ·
 * 3.1". Chidi's Overview said "Your rating is final: Exceeds Expectations", the
 * dialog that made it final said "Their rating becomes Exceeds Expectations", and the
 * receipt he kept said the same, all of them the appraiser's mark. Two screens gave
 * two different ratings for the same period. (The receipt is gone: acknowledging
 * closes the dialog and says "Acknowledged".)
 *
 * What is pinned, surface by surface: the line the person reads is the score; the
 * appraiser's mark is said as theirs where it is shown at all; and a server that does
 * not send the score, or sends none for this person, never has a figure invented.
 */

vi.mock("@/lib/store/performance", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/store/performance")>()),
  useRatingScale: () => ({
    scale: { levels: null, source: "default", max: 5 },
    loading: false,
    error: null,
  }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const { FinaliseDialog } =
  await import("@/app/(app)/performance/reviews/[id]/finalise-dialog");

afterEach(cleanup);

describe("the dialog that makes a rating final", () => {
  const detail = (over: Partial<ApiReviewDetail> = {}) =>
    ({
      id: "r1",
      subjectName: "Chidi Nwosu",
      cycleName: "Q4 2026",
      authorName: "Adaeze Okonkwo",
      rating: 4,
      overallMark: true,
      ...over,
    }) as unknown as ApiReviewDetail;

  const open = (
    over: Partial<ApiReviewDetail> = {},
    scoreNow?: string | null,
  ) =>
    render(
      <FinaliseDialog
        open
        review={detail(over)}
        {...(scoreNow === undefined ? {} : { scoreNow })}
        onClose={() => {}}
        onConfirm={async () => ({ subjectNotified: true })}
      />,
    );

  it("says the rating they will be told is the period's score, not the appraiser's mark", () => {
    open({}, "Meets Expectations · 3.1");
    const dialog = within(screen.getByRole("dialog"));
    expect(
      dialog.getByText(
        /Chidi will be told their rating, "Meets Expectations · 3\.1"\./,
      ),
    ).toBeInTheDocument();
    /* The mark the sentence used to quote as their rating. */
    expect(dialog.queryByText(/Exceeds Expectations/)).toBeNull();
  });

  it("names no figure for the score where the page could not read it, and never the appraiser's mark", () => {
    open({}, null);
    const dialog = within(screen.getByRole("dialog"));
    expect(
      dialog.getByText(/Chidi will be told their rating\./),
    ).toBeInTheDocument();
    expect(dialog.queryByText(/3\.1/)).toBeNull();
    expect(dialog.queryByText(/Exceeds Expectations/)).toBeNull();
  });

  it("is told nothing about a score by a caller that does not pass one", () => {
    open({});
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.queryByText(/Exceeds Expectations/)).toBeNull();
    expect(dialog.queryByText(/3\.1/)).toBeNull();
  });

  it("says they will read the answers where there is no overall rating and no score to quote", () => {
    open({ rating: null }, null);
    const dialog = within(screen.getByRole("dialog"));
    expect(
      dialog.getByText(/Chidi will read the answers\./),
    ).toBeInTheDocument();
  });

  it("still names the score where the form gave no overall rating", () => {
    open({ rating: null }, "Meets Expectations · 3.1");
    const dialog = within(screen.getByRole("dialog"));
    expect(
      dialog.getByText(
        /Chidi will be told their rating, "Meets Expectations · 3\.1"\./,
      ),
    ).toBeInTheDocument();
  });

  it("gives an account that is its title, and never names the appraiser's mark", async () => {
    const user = userEvent.setup();
    open({}, "Meets Expectations · 3.1");
    const dialog = within(screen.getByRole("dialog"));
    await user.click(dialog.getByRole("button", { name: "Make it final" }));

    expect(
      await dialog.findByText("Chidi Nwosu's rating is final"),
    ).toBeInTheDocument();
    expect(dialog.queryByText(/Exceeds Expectations/)).toBeNull();
  });
});

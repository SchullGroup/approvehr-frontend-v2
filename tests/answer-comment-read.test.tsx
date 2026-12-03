import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ApiFormQuestion, ApiReviewDetail } from "@/lib/api/performance";
import { ReviewFormCard } from "@/app/(app)/performance/reviews/[id]/review-form-card";
import {
  ReadAnswerBody,
  SelfAnswerLine,
  draftFrom,
} from "@/app/(app)/performance/review-parts";

/**
 * A comment read back: beside the answer it sits on, in full, with its paragraphs, on the record and in
 * the side-by-side card, where each person's comment is in that person's column. Nothing is drawn for
 * none: never "No comment", and never a comment for an answer nobody gave.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/performance/reviews/r-1",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/store/session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/store/session")>()),
  useSession: () => ({ actingId: "emp-viewer", isConnected: false }),
}));

afterEach(cleanup);

const words = (level: number | null | undefined) =>
  level === null || level === undefined
    ? null
    : (["", "One", "Two", "Three", "Four", "Five"][level] ?? null);

const rated = (
  id: string,
  prompt: string,
  level: number | null,
  comment: string | null | undefined,
  order = 0,
): ApiFormQuestion =>
  ({
    id,
    competencyId: null,
    prompt,
    kind: "RATING",
    required: true,
    options: [],
    allowCustom: false,
    order,
    commentsAllowed: true,
    answer:
      level === null
        ? null
        : {
            ratingValue: level,
            textValue: null,
            choiceValue: null,
            boolValue: null,
            ...(comment === undefined ? {} : { comment }),
            attachment: null,
            answeredAt: "2026-12-01T09:00:00.000Z",
          },
  }) as ApiFormQuestion;

const review = (over: Partial<ApiReviewDetail>): ApiReviewDetail =>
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
    summary: null,
    submitted: true,
    submittedAt: "2026-12-02T08:00:00.000Z",
    answerCount: 0,
    finalised: false,
    finalisedAt: null,
    acknowledged: false,
    acknowledgedAt: null,
    disputed: false,
    disputedAt: null,
    employeeComment: null,
    mine: false,
    questions: [],
    outstanding: [],
    instructions: null,
    guideUrl: null,
    ...over,
  }) as ApiReviewDetail;

describe("the answer, read back", () => {
  it("shows a comment under the answer, in full, with its paragraphs", () => {
    const question = rated(
      "q1",
      "How did the quarter go?",
      4,
      "Shipped the retry.\n\nLed the migration.",
    );
    render(<ReadAnswerBody question={question} held={draftFrom(question)} />);
    const first = screen.getByText(/Shipped the retry\./);
    expect(first).toHaveClass("whitespace-pre-line");
    expect(first).toHaveClass("break-words");
    expect(screen.getByText(/Led the migration\./)).toBeInTheDocument();
    expect(screen.getByText("Comment")).toBeInTheDocument();
    /* the answer itself is as it was */
    expect(screen.getByText("Exceeds Expectations")).toBeInTheDocument();
  });

  it("draws nothing for no comment: not 'No comment', not an empty box", () => {
    for (const comment of [undefined, null, "", "   "]) {
      cleanup();
      const question = rated("q1", "How did the quarter go?", 4, comment);
      render(<ReadAnswerBody question={question} held={draftFrom(question)} />);
      expect(screen.queryByText("Comment")).toBeNull();
      expect(screen.queryByText(/No comment/i)).toBeNull();
    }
  });
});

describe("the line beside a manager's control", () => {
  it("adds the person's own comment under their own answer", () => {
    render(
      <SelfAnswerLine
        words="Yes"
        comment={"It shipped on time.\n\nNo slips."}
      />,
    );
    expect(screen.getByText(/Their own answer: Yes/)).toBeInTheDocument();
    expect(
      screen.getByText(/Their comment: It shipped on time\./),
    ).toBeInTheDocument();
  });

  it("draws no comment line for none, and nothing at all where there is no answer to show", () => {
    const { container } = render(<SelfAnswerLine words="Yes" comment={null} />);
    expect(screen.queryByText(/Their comment/)).toBeNull();
    cleanup();
    render(<SelfAnswerLine words={null} comment="Orphaned." />);
    expect(screen.queryByText(/Orphaned/)).toBeNull();
    expect(container).toBeTruthy();
  });
});

describe("the side-by-side card", () => {
  const manager = review({
    questions: [
      rated(
        "q1",
        "How did the quarter go?",
        2,
        "Needs to plan further out.",
        1,
      ),
    ],
  });
  const self = review({
    id: "r-self",
    kind: "SELF",
    kindLabel: "Self-review",
    authorId: "emp-subject",
    authorName: "Femi Balogun",
    submittedAt: "2026-12-01T08:00:00.000Z",
    questions: [
      rated(
        "q1",
        "How did the quarter go?",
        4,
        "I led the migration and it shipped.",
        1,
      ),
    ],
  });

  const rows = () =>
    screen
      .getAllByRole("listitem")
      .filter((item) => within(item).queryByText("How did the quarter go?"));

  it("shows both comments, each in its own column, on the one row", () => {
    render(
      <ReviewFormCard
        review={manager}
        selfReview={self}
        selfLoading={false}
        ratingWords={words}
      />,
    );
    const row = rows()[0]!;
    /* the two comments are on the one row, the person's before the manager's, each with its label */
    const comments = within(row).getAllByText("Comment");
    expect(comments).toHaveLength(2);
    const text = row.textContent ?? "";
    expect(text.indexOf("I led the migration")).toBeLessThan(
      text.indexOf("Needs to plan further out."),
    );
  });

  it("shows only the one that was written when the other side wrote none", () => {
    render(
      <ReviewFormCard
        review={review({
          questions: [rated("q1", "How did the quarter go?", 2, null, 1)],
        })}
        selfReview={self}
        selfLoading={false}
        ratingWords={words}
      />,
    );
    const row = rows()[0]!;
    expect(within(row).getAllByText("Comment")).toHaveLength(1);
    expect(
      within(row).getByText(/I led the migration and it shipped\./),
    ).toBeInTheDocument();
    expect(within(row).queryByText(/No comment/i)).toBeNull();
  });

  it("shows a manager's own review alone with its comment, as before", () => {
    render(
      <ReviewFormCard
        review={manager}
        selfReview={null}
        selfLoading={false}
        ratingWords={words}
      />,
    );
    expect(screen.getByText("Needs to plan further out.")).toBeInTheDocument();
    expect(screen.getAllByText("Comment")).toHaveLength(1);
  });
});

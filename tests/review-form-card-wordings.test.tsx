import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ApiFormQuestion, ApiReviewDetail } from "@/lib/api/performance";
import { ReviewFormCard } from "@/app/(app)/performance/reviews/[id]/review-form-card";
import { comparisonRows } from "@/lib/performance/review-comparison";

/**
 * A question that reads one way to the employee and another to the manager, on the Answers tab.
 *
 * The server resolves `prompt` for each review, so the person's review carries the original wording
 * and the manager's carries the manager's. The card matches the two by the question's id, so it is
 * **one row**, and each column says what its own side was asked: one label over both columns would
 * tell one side the other's words. A question that reads the same to both keeps its one label, and
 * a question put to one side keeps its "Not asked".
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

const EMPLOYEE_WORDING = "Rate how well you delivered this period";
const MANAGER_WORDING = "Rate how well they delivered this period";

const words = () => null;

const text = (
  id: string,
  prompt: string,
  value: string | null,
  order = 0,
): ApiFormQuestion =>
  ({
    id,
    competencyId: null,
    prompt,
    kind: "TEXT",
    required: true,
    options: [],
    allowCustom: false,
    order,
    answer:
      value === null
        ? null
        : {
            ratingValue: null,
            textValue: value,
            choiceValue: null,
            boolValue: null,
            attachment: null,
            answeredAt: "2026-10-12T09:00:00.000Z",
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
    submittedAt: "2026-10-14T08:00:00.000Z",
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

const manager = (questions: ApiFormQuestion[]) => review({ questions });
const self = (questions: ApiFormQuestion[]) =>
  review({
    id: "r-self",
    kind: "SELF",
    kindLabel: "Self-review",
    authorId: "emp-subject",
    authorName: "Femi Balogun",
    submittedAt: "2026-10-12T08:00:00.000Z",
    questions,
  });

const mount = (managerReview: ApiReviewDetail, selfReview: ApiReviewDetail) =>
  render(
    <ReviewFormCard
      review={managerReview}
      selfReview={selfReview}
      selfLoading={false}
      ratingWords={words}
    />,
  );

afterEach(cleanup);

const rows = () => screen.getAllByRole("listitem");

describe("comparing the two reviews of a question with two wordings", () => {
  const managerQuestions = [
    text("q1", MANAGER_WORDING, "Ahead of plan.", 1),
    text("q2", "Where do they need support?", "Planning.", 2),
  ];
  const selfQuestions = [
    text("q1", EMPLOYEE_WORDING, "I think it went well.", 1),
    text("q2", "Where do they need support?", "Nothing really.", 2),
  ];

  it("is one row for the question, matched by its id, not two", () => {
    const lines = comparisonRows(managerQuestions, selfQuestions);
    expect(lines.map((line) => line.id)).toEqual(["q1", "q2"]);
    expect(lines[0]?.wordings).toEqual({
      self: EMPLOYEE_WORDING,
      manager: MANAGER_WORDING,
    });
  });

  it("has no wordings for a question that reads the same to both", () => {
    const lines = comparisonRows(managerQuestions, selfQuestions);
    expect(lines[1]?.wordings).toBeNull();
  });

  it("has none for a question put to one side only, which is still a row", () => {
    const lines = comparisonRows(
      [text("q1", MANAGER_WORDING, "Ahead.", 1)],
      [text("q9", "Only they were asked", "Yes", 2)],
    );
    expect(lines.map((line) => line.wordings)).toEqual([null, null]);
  });

  it("draws each column's own wording, and no label of the row's own", () => {
    mount(manager(managerQuestions), self(selfQuestions));
    const first = rows()[0]!;
    /* Each side reads what it was asked, once. */
    expect(within(first).getAllByText(EMPLOYEE_WORDING)).toHaveLength(1);
    expect(within(first).getAllByText(MANAGER_WORDING)).toHaveLength(1);
    expect(within(first).getByText("Ahead of plan.")).toBeInTheDocument();
    expect(
      within(first).getByText("I think it went well."),
    ).toBeInTheDocument();
  });

  it("puts each wording in its own column, with its own answer", () => {
    mount(manager(managerQuestions), self(selfQuestions));
    const first = rows()[0]!;
    const employee = within(first).getByText(EMPLOYEE_WORDING).parentElement!;
    const theirs = within(first).getByText(MANAGER_WORDING).parentElement!;
    expect(employee).not.toBe(theirs);
    expect(
      within(employee).getByText("I think it went well."),
    ).toBeInTheDocument();
    expect(within(employee).queryByText("Ahead of plan.")).toBeNull();
    expect(within(theirs).getByText("Ahead of plan.")).toBeInTheDocument();
    expect(within(theirs).queryByText("I think it went well.")).toBeNull();
  });

  it("keeps one label over both columns where the question reads the same", () => {
    mount(manager(managerQuestions), self(selfQuestions));
    const second = rows()[1]!;
    expect(
      within(second).getAllByText("Where do they need support?"),
    ).toHaveLength(1);
  });

  it("does not show the manager's wording in the person's column, or the other way round", () => {
    mount(manager(managerQuestions), self(selfQuestions));
    const first = rows()[0]!;
    const columns = first.querySelectorAll(".grid > div");
    expect(columns).toHaveLength(2);
    expect(columns[0]?.textContent).toContain(EMPLOYEE_WORDING);
    expect(columns[0]?.textContent).not.toContain(MANAGER_WORDING);
    expect(columns[1]?.textContent).toContain(MANAGER_WORDING);
    expect(columns[1]?.textContent).not.toContain(EMPLOYEE_WORDING);
  });

  it("is not two wordings for a section's own question, whose label is its heading and not its prompt", () => {
    /* A section's own overall rating is labelled by the section's heading on both forms, so two
       prompts that differ (a rename caught between the two reads) are not a second wording. */
    const own = (id: string, prompt: string): ApiFormQuestion =>
      ({
        ...text(id, prompt, null, 1),
        kind: "RATING",
        answersSection: true,
        section: { id: "s-core", name: "Core", scaleMax: 5 },
        placement: {
          section: { id: "s-core", name: "Core", order: 0 },
          subsection: null,
        },
      }) as ApiFormQuestion;
    const lines = comparisonRows(
      [own("q-sec", "Core")],
      [own("q-sec", "Core competencies")],
    );
    expect(lines).toHaveLength(1);
    expect(lines[0]?.wordings).toBeNull();
  });

  it("still says Not asked beside a question one side was not given, with its one label", () => {
    mount(
      manager([text("q1", MANAGER_WORDING, "Ahead.", 1)]),
      self([text("q9", "Only they were asked", "Yes", 2)]),
    );
    expect(screen.getAllByText("Not asked")).toHaveLength(2);
    expect(screen.getAllByText("Only they were asked")).toHaveLength(1);
    expect(screen.getAllByText(MANAGER_WORDING)).toHaveLength(1);
  });
});

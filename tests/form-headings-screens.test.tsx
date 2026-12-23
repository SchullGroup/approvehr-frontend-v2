import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as steps from "@/app/(focus)/performance/reviews/[id]/answer/focus-steps";
import { ReviewFormCard } from "@/app/(app)/performance/reviews/[id]/review-form-card";
import type {
  ApiFormQuestion,
  ApiPlacement,
  ApiRatingScale,
  ApiReviewDetail,
} from "@/lib/api/performance";

/**
 * Headings on the forms: a section's name above its questions, and a subsection's under it only while
 * the company uses subsections. The preview and the record read in the order the headings put the
 * questions, draw a heading only where it changes, and have none for a form whose server sends no
 * placement. A section with no questions has no heading, because nothing hands it one.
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

const scale: ApiRatingScale = {
  source: "default",
  max: 5,
  levels: [{ level: 3, label: "Meets Expectations", meaning: "" }],
};

const core = { id: "s-core", name: "Core competencies", order: 0 };
const lead = { id: "s-lead", name: "Leadership", order: 1 };
const teamwork = { id: "k-team", name: "Teamwork" };
const place = (
  section: ApiPlacement["section"],
  subsection: ApiPlacement["subsection"] = null,
): ApiPlacement => ({ section, subsection });

const text = (
  id: string,
  prompt: string,
  order: number,
  placement?: ApiPlacement,
  answer = "An answer.",
) =>
  ({
    id,
    competencyId: null,
    prompt,
    kind: "TEXT",
    required: true,
    options: [],
    allowCustom: false,
    order,
    ...(placement ? { placement } : {}),
    answer: {
      ratingValue: null,
      textValue: answer,
      choiceValue: null,
      boolValue: null,
      attachment: null,
      answeredAt: "2026-10-12T09:00:00.000Z",
    },
  }) as ApiFormQuestion;

const review = (questions: ApiFormQuestion[]): ApiReviewDetail =>
  ({
    id: "r-1",
    cycleId: "c-1",
    kind: "MANAGER",
    kindLabel: "Manager review",
    subjectId: "emp-subject",
    subjectName: "Femi Balogun",
    authorName: "Chidinma Ipoola",
    rating: null,
    summary: null,
    submitted: true,
    submittedAt: "2026-10-14T08:00:00.000Z",
    mine: false,
    questions,
    outstanding: [],
  }) as unknown as ApiReviewDetail;

afterEach(cleanup);

/* Handed over in the wrong order on purpose: the form is read in the order the headings put it. */
const grouped = [
  text("l1", "How do you coach?", 1, place(lead)),
  text("t1", "How do you share work?", 2, place(core, teamwork)),
  text("c1", "What did you deliver?", 3, place(core)),
  text("g1", "Anything else?", 4),
];

describe("the page-by-page flow", () => {
  const step = (placement?: ApiPlacement) =>
    render(
      <steps.QuestionStep
        question={text("q", "What did you deliver?", 1, placement)}
        progress="Question 2 of 4"
        held={{}}
        reviewId="r-1"
        scale={scale}
        savedStays={false}
        onChange={vi.fn()}
        onPick={vi.fn()}
        onBusyChange={vi.fn()}
      />,
    );

  it("names the section above a question, and the subsection after it", () => {
    step(place(core, teamwork));
    expect(
      screen.getByText("Question 2 of 4 · Core competencies · Teamwork"),
    ).toBeInTheDocument();
  });
  it("names only the section where the question sits directly under it", () => {
    step(place(core));
    expect(
      screen.getByText("Question 2 of 4 · Core competencies"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Teamwork/)).toBeNull();
  });
  it("says nothing above a question that sits in no section, or whose server sends no placement", () => {
    const { container } = step(undefined);
    expect(container.textContent).not.toMatch(/Core competencies/);
    expect(
      screen.getByRole("heading", { name: "What did you deliver?" }),
    ).toBeInTheDocument();
  });
});

describe("the preview", () => {
  const preview = (questions: ApiFormQuestion[]) =>
    render(
      <steps.CheckStep
        review={review(questions)}
        scale={scale}
        withMark={false}
        mark=""
        onRecord={(question) => ({ text: question.answer?.textValue ?? "" })}
        summary=""
        outstanding={[]}
        onEdit={vi.fn()}
      />,
    );

  it("draws a heading where the section changes, and a subsection's under it", () => {
    preview([
      text("c1", "What did you deliver?", 1, place(core)),
      text("t1", "How do you share work?", 2, place(core, teamwork)),
      text("t2", "How do you ask for help?", 3, place(core, teamwork)),
      text("l1", "How do you coach?", 4, place(lead)),
    ]);
    const headings = screen.getAllByRole("heading").map((h) => h.textContent);
    expect(headings).toEqual([
      "Check your answers",
      "Core competencies",
      "Teamwork",
      "Leadership",
    ]);
  });
  it("has no heading for a form with no placement, and the same list as ever", () => {
    preview([text("a", "First?", 1), text("b", "Second?", 2)]);
    expect(screen.getAllByRole("heading").map((h) => h.textContent)).toEqual([
      "Check your answers",
    ]);
  });
});

describe("the record", () => {
  const mount = (subsections: boolean | undefined, form = review(grouped)) =>
    render(
      <ReviewFormCard
        review={form}
        selfReview={null}
        selfLoading={false}
        ratingWords={() => null}
        {...(subsections === undefined ? {} : { subsections })}
      />,
    );
  const order = () =>
    screen
      .getAllByText(
        /What did you deliver\?|How do you share work\?|How do you coach\?|Anything else\?/,
      )
      .map((node) => node.textContent);

  it("reads in the order the headings put the questions, general first", () => {
    mount(true);
    expect(order()).toEqual([
      "Anything else?",
      "What did you deliver?",
      "How do you share work?",
      "How do you coach?",
    ]);
  });
  it("draws the section and the subsection headings while subsections are used", () => {
    mount(true);
    expect(screen.getAllByRole("heading").map((h) => h.textContent)).toEqual([
      "Core competencies",
      "Teamwork",
      "Leadership",
    ]);
  });
  it("draws no subsection heading while the company does not use them, and keeps every question", () => {
    mount(false);
    expect(screen.getAllByRole("heading").map((h) => h.textContent)).toEqual([
      "Core competencies",
      "Leadership",
    ]);
    expect(order()).toHaveLength(4);
  });
  it("uses subsections when the server has not said (the default is on)", () => {
    mount(undefined);
    expect(
      screen.getByRole("heading", { name: "Teamwork" }),
    ).toBeInTheDocument();
  });
  it("draws no headings, and keeps the list as it was, when the server sends no placement", () => {
    mount(true, review([text("a", "First?", 1), text("b", "Second?", 2)]));
    expect(screen.queryAllByRole("heading")).toHaveLength(0);
    const card = screen.getByText("First?").closest("div") as HTMLElement;
    expect(
      within(card.parentElement as HTMLElement).getByText("Second?"),
    ).toBeInTheDocument();
  });
});

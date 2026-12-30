import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiRatingScale, ApiReviewDetail } from "@/lib/api/performance";

/**
 * Where "Your work" sits in the two reviews people write.
 *
 * What is proved: the self review shows what you did and the manager review
 * shows what the person it is about did, each one press away at the top of the
 * form, under one word ("Your work", or "Ngozi's work") for the button and the
 * drawer it opens; peer feedback shows neither; and the list is handed the
 * person the review is about and the cycle it belongs to, so it can never be
 * pointed at somebody else.
 */

const scale: ApiRatingScale = {
  source: "default",
  max: 5,
  levels: [
    { level: 5, label: "Exceptional", meaning: "" },
    { level: 4, label: "Exceeds Expectations", meaning: "" },
    { level: 3, label: "Meets Expectations", meaning: "" },
    { level: 2, label: "Below Expectations", meaning: "" },
    { level: 1, label: "Unsatisfactory", meaning: "" },
  ],
};

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/store/ai", () => ({
  useDevelopmentSuggestions: () => ({
    loading: false,
    ask: vi.fn(),
    clear: vi.fn(),
  }),
}));
vi.mock("@/lib/store/performance", () => ({
  useRatingScale: () => ({ scale, editable: true }),
  useKpis: () => ({ goals: [] }),
  useReviewMutations: () => ({ save: vi.fn(), send: vi.fn() }),
  useAppraisals: () => ({ loading: false, mine: { toComplete: [] } }),
}));
vi.mock("@/app/(app)/performance/self-evidence", () => ({
  SelfEvidence: ({ subjectId }: { subjectId?: string }) => (
    <div data-testid="self-evidence" data-subject={subjectId ?? "me"} />
  ),
}));
vi.mock("@/components/performance/work-this-cycle", () => ({
  WorkThisCycle: (props: Record<string, unknown>) => (
    <div
      data-testid="work-this-cycle"
      data-subject={String(props["subjectId"])}
      data-cycle={String(props["cycleId"])}
      data-own={String(props["own"])}
    />
  ),
}));

import { FocusForm } from "@/app/(focus)/performance/reviews/[id]/answer/focus-form";

const review = (over: Partial<ApiReviewDetail> = {}): ApiReviewDetail =>
  ({
    id: "r1",
    kind: "SELF",
    kindLabel: "Self-review",
    cycleId: "c1",
    cycleName: "H2 2026",
    subjectId: "e1",
    subjectName: "Chidi Nwosu",
    periodStart: "2026-01-01",
    periodEnd: "2026-06-30",
    dueDate: null,
    instructions: null,
    guideUrl: null,
    anonymous: false,
    mine: true,
    submitted: false,
    questions: [],
    ...over,
  }) as unknown as ApiReviewDetail;

const mount = (over: Partial<ApiReviewDetail> = {}) =>
  render(
    <FocusForm review={review(over)} onSent={vi.fn()} onSending={vi.fn()} />,
  );

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
});

describe("the self review", () => {
  it("has a button for what you did, and the drawer holds the record and the panel", async () => {
    mount();
    await userEvent.click(
      screen.getAllByRole("button", { name: "Your work" })[0]!,
    );
    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByRole("heading", { name: "Your work" }),
    ).toBeInTheDocument();
    expect(within(dialog).getByTestId("self-evidence")).toBeInTheDocument();
    const panel = within(dialog).getByTestId("work-this-cycle");
    expect(panel).toHaveAttribute("data-subject", "e1");
    expect(panel).toHaveAttribute("data-cycle", "c1");
    expect(panel).toHaveAttribute("data-own", "true");
  });
});

describe("an empty drawer", () => {
  it("has one quiet line that shows only when nothing else is drawn in it", async () => {
    mount();
    await userEvent.click(
      screen.getAllByRole("button", { name: "Your work" })[0]!,
    );
    const line = within(screen.getByRole("dialog")).getByText("Not recorded");
    /* Hidden unless it is the only thing there: a drawer is never left blank, and never says it twice. */
    expect(line.className).toMatch(/\bhidden\b/);
    expect(line.className).toMatch(/only:block/);
  });

  it("has no description under its title: the button already said what it is", async () => {
    mount();
    await userEvent.click(
      screen.getAllByRole("button", { name: "Your work" })[0]!,
    );
    expect(
      within(screen.getByRole("dialog")).queryByText(
        "For reference while you answer.",
      ),
    ).toBeNull();
  });
});

describe("the manager's review", () => {
  const manager = {
    kind: "MANAGER" as const,
    kindLabel: "Manager review",
    subjectId: "e9",
    subjectName: "Ngozi Eze",
    mine: true,
  };

  it("has a button for what the person did, and the drawer holds the panel about them", async () => {
    mount(manager);
    await userEvent.click(
      screen.getAllByRole("button", { name: "Ngozi's work" })[0]!,
    );
    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByRole("heading", { name: "Ngozi's work" }),
    ).toBeInTheDocument();
    const panel = within(dialog).getByTestId("work-this-cycle");
    expect(panel).toHaveAttribute("data-subject", "e9");
    expect(panel).toHaveAttribute("data-own", "false");
  });

  it("never shows the writer's own objectives and tasks under the person's name", async () => {
    mount(manager);
    await userEvent.click(
      screen.getAllByRole("button", { name: "Ngozi's work" })[0]!,
    );
    /* The person's objectives, asked for by who they are, and never the writer's. */
    expect(screen.getByTestId("self-evidence")).toHaveAttribute(
      "data-subject",
      "e9",
    );
  });

  it("offers it once, in the same place on every page, the introduction included", async () => {
    mount(manager);
    expect(
      screen.getAllByRole("button", { name: "Ngozi's work" }),
    ).toHaveLength(1);
  });
});

describe("peer feedback", () => {
  it("has no work button and no panel", () => {
    mount({ kind: "PEER", kindLabel: "Peer feedback", mine: true });
    expect(screen.queryByRole("button", { name: /work$/i })).toBeNull();
    expect(screen.queryByTestId("work-this-cycle")).toBeNull();
  });
});

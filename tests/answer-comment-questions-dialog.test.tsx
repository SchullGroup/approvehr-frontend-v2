import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { QuestionsDialog } from "@/app/(app)/performance/period-dialogs";
import type { ApiQuestion } from "@/lib/api/performance";

/**
 * The Questions dialog of a period that has started: a question's own say on comments is what the
 * answers were given under, so it reads as saved, shut, with the reason beside it. The list tags only an
 * override that differs from the period.
 */

const listed: ApiQuestion[] = [];

vi.mock("@/lib/store/performance", () => ({
  useCycleQuestions: () => ({
    questions: listed,
    loading: false,
    reload: vi.fn(),
  }),
  useFramework: () => ({
    competencies: [],
    groups: [],
    loading: false,
    error: null,
    source: "api",
  }),
}));

const question = (
  id: string,
  prompt: string,
  over: Partial<ApiQuestion> = {},
): ApiQuestion => ({
  id,
  reviewCycleId: "c-1",
  competencyId: null,
  sectionId: "s-core",
  prompt,
  kind: "RATING",
  askedOf: ["SELF", "MANAGER"],
  required: true,
  options: [],
  allowCustom: false,
  order: 1,
  source: "HR",
  departmentIds: [],
  ...over,
});

/** `null` is a server that does not say what the period is (a default of `undefined` would be replaced). */
const draw = (questions: ApiQuestion[], periodSays: boolean | null = false) => {
  const onUpdate = vi.fn().mockResolvedValue(undefined);
  listed.length = 0;
  listed.push(...questions);
  render(
    <QuestionsDialog
      open
      cycleId="c-1"
      onClose={vi.fn()}
      onUpdate={onUpdate}
      onRemove={vi.fn().mockResolvedValue(undefined)}
      {...(periodSays === null ? {} : { periodSays })}
    />,
  );
  return { onUpdate };
};

const edit = () =>
  userEvent.click(screen.getByRole("button", { name: /^Edit "/ }));
const field = () => screen.queryByLabelText("Comments on this question");

beforeEach(() => {
  listed.length = 0;
});

describe("the question's own setting, once the period has started", () => {
  it("is shut, showing what is saved, with the reason beside it", async () => {
    draw([question("q-1", "How good was the work?", { allowComment: true })]);
    await edit();
    expect(field()).toBeDisabled();
    expect(field()).toHaveValue("allow");
    expect(
      screen.getByText("Fixed when the period started."),
    ).toBeInTheDocument();
  });

  it("shows No comments as saved", async () => {
    draw(
      [question("q-1", "How good was the work?", { allowComment: false })],
      true,
    );
    await edit();
    expect(field()).toHaveValue("none");
    expect(field()).toBeDisabled();
  });

  it("shows Follow the period for a question with no setting of its own", async () => {
    draw([question("q-1", "How good was the work?", { allowComment: null })]);
    await edit();
    expect(field()).toHaveValue("follow");
  });

  it("is not drawn for a written answer", async () => {
    draw([question("q-1", "What went well?", { kind: "TEXT" })]);
    await edit();
    expect(field()).toBeNull();
  });

  it("is not drawn where the server says nothing about it", async () => {
    draw([question("q-1", "How good was the work?")], null);
    await edit();
    expect(field()).toBeNull();
  });

  it("sends no allowComment when a question is saved: it cannot have moved", async () => {
    const { onUpdate } = draw([
      question("q-1", "How good was the work?", { allowComment: true }),
    ]);
    await edit();
    await userEvent.click(screen.getByLabelText(/It must be answered/));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onUpdate).toHaveBeenCalledTimes(1);
    const body = onUpdate.mock.calls[0]![1] as Record<string, unknown>;
    expect(body).not.toHaveProperty("allowComment");
  });
});

describe("the list", () => {
  it("tags an override that differs from the period, and is quiet otherwise", () => {
    draw(
      [
        question("q-on", "How was the pace?", { allowComment: true }),
        question("q-follow", "How was the quality?", { allowComment: null }),
        question("q-same", "How was the plan?", { allowComment: false }),
      ],
      false,
    );
    expect(screen.getAllByText(/Comments on/)).toHaveLength(1);
    expect(screen.queryByText(/No comments/)).toBeNull();
  });

  it("says nothing where the server did not say what the period is", () => {
    draw([question("q-on", "How was the pace?", { allowComment: true })], null);
    expect(screen.queryByText(/Comments on/)).toBeNull();
  });
});

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { QuestionsDialog } from "@/app/(app)/performance/period-dialogs";
import type { ApiQuestion } from "@/lib/api/performance";

/**
 * The Questions dialog of a period that has started, and what it says about scoring.
 *
 * Once a period has started which questions count, and what each choice is worth, can no longer
 * change. So the box shows what is saved, shut, with the API's reason; a counting pick question's
 * scores read as they are and its list can neither gain nor lose a choice; a label can still be
 * corrected; a counting question takes no typed answer and says why. A question that does not count
 * behaves exactly as it did.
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

const STARTED =
  "This period has started, so which questions count towards the score, and what each choice is worth, can no longer change.";
const TYPED =
  "A question that counts cannot also take a typed answer, because a typed answer has no score.";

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
  kind: "TEXT",
  askedOf: ["SELF", "MANAGER"],
  required: true,
  options: [],
  allowCustom: false,
  order: 1,
  source: "HR",
  departmentIds: [],
  ...over,
});

const countingPick = () =>
  question("q-pick", "How often did they ask for help?", {
    kind: "CHOICE",
    options: ["Rarely", "Often"],
    countsTowardsScore: true,
    scoredOptions: [
      { id: "o1", label: "Rarely", scoreBp: 10000, order: 0 },
      { id: "o2", label: "Often", scoreBp: 3333, order: 1 },
    ],
  });

const draw = (questions: ApiQuestion[]) => {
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
    />,
  );
  return { onUpdate };
};

const edit = (name: RegExp) =>
  userEvent.click(screen.getByRole("button", { name }));
const box = () =>
  screen.getByRole("checkbox", { name: /Counts towards the score/ });

beforeEach(() => {
  listed.length = 0;
});

describe("the list", () => {
  it("says which questions count, beside who is asked", () => {
    draw([countingPick(), question("q-2", "What went well?")]);
    expect(screen.getByText(/Counts towards the score/)).toBeInTheDocument();
    expect(screen.getAllByText(/Counts towards the score/)).toHaveLength(1);
  });
});

describe("the box for a question that is filed under a section", () => {
  it("is shut once the period has started, showing what is saved, with the API's reason", async () => {
    draw([
      question("q-1", "How good was the work?", {
        kind: "RATING",
        countsTowardsScore: true,
      }),
    ]);
    await edit(/^Edit "/);
    expect(box()).toBeDisabled();
    expect(box()).toBeChecked();
    expect(screen.getByText(STARTED)).toBeInTheDocument();
  });

  it("is shut and unticked for one that does not count, with the same reason", async () => {
    draw([question("q-1", "How good was the work?", { kind: "RATING" })]);
    await edit(/^Edit "/);
    expect(box()).toBeDisabled();
    expect(box()).not.toBeChecked();
    expect(screen.getByText(STARTED)).toBeInTheDocument();
  });

  it("is not drawn for a question that sits in no section", async () => {
    draw([question("q-1", "What went well?", { sectionId: null })]);
    await edit(/^Edit "/);
    expect(
      screen.queryByRole("checkbox", { name: /Counts towards the score/ }),
    ).toBeNull();
  });

  it("is not drawn when the server did not say which section it is in", async () => {
    const bare = question("q-1", "What went well?");
    delete (bare as { sectionId?: unknown }).sectionId;
    draw([bare]);
    await edit(/^Edit "/);
    expect(
      screen.queryByRole("checkbox", { name: /Counts towards the score/ }),
    ).toBeNull();
  });
});

describe("a counting pick question", () => {
  it("shows each choice's score as saved, and cannot be typed over", async () => {
    draw([countingPick()]);
    await edit(/^Edit "/);
    const first = screen.getByLabelText(
      "Score for choice 1, as a percentage",
    ) as HTMLInputElement;
    const second = screen.getByLabelText(
      "Score for choice 2, as a percentage",
    ) as HTMLInputElement;
    expect([first.value, second.value]).toEqual(["100", "33.33"]);
    expect(first).toBeDisabled();
    expect(second).toBeDisabled();
  });

  it("can neither gain nor lose a choice, but a label can still be corrected", async () => {
    draw([countingPick()]);
    await edit(/^Edit "/);
    expect(screen.queryByRole("button", { name: "Add a choice" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Remove choice/ })).toBeNull();
    expect(screen.getByLabelText("Choice 1")).toBeEnabled();
  });

  it("takes no typed answer, and says why", async () => {
    draw([countingPick()]);
    await edit(/^Edit "/);
    const typed = screen.getByRole("checkbox", {
      name: /Also let them type their own answer/,
    });
    expect(typed).toBeDisabled();
    expect(typed).not.toBeChecked();
    expect(screen.getByText(TYPED)).toBeInTheDocument();
  });

  it("sends the choices with their ids and scores when a label was corrected, and no flag", async () => {
    const { onUpdate } = draw([countingPick()]);
    await edit(/^Edit "/);
    const label = screen.getByLabelText("Choice 2");
    await userEvent.clear(label);
    await userEvent.type(label, "Quite often");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onUpdate).toHaveBeenCalled());
    const body = onUpdate.mock.calls[0]![1] as Record<string, unknown>;
    expect(body["scoredOptions"]).toEqual([
      { id: "o1", label: "Rarely", scoreBp: 10000 },
      { id: "o2", label: "Quite often", scoreBp: 3333 },
    ]);
    expect(body).not.toHaveProperty("countsTowardsScore");
    expect(body).not.toHaveProperty("options");
    expect(body["allowCustom"]).toBe(false);
  });

  it("sends neither choices nor flag when nothing about them moved", async () => {
    const { onUpdate } = draw([countingPick()]);
    await edit(/^Edit "/);
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onUpdate).toHaveBeenCalled());
    const body = onUpdate.mock.calls[0]![1] as Record<string, unknown>;
    expect(body).not.toHaveProperty("scoredOptions");
    expect(body).not.toHaveProperty("countsTowardsScore");
  });
});

describe("a pick question that does not count", () => {
  const plain = () =>
    question("q-plain", "How did the handover go?", {
      kind: "CHOICE",
      options: ["Smoothly", "With problems"],
      allowCustom: true,
    });

  it("is edited as it always was: no scores, add and remove, a typed answer allowed", async () => {
    draw([plain()]);
    await edit(/^Edit "/);
    expect(screen.queryByLabelText(/Score for choice/)).toBeNull();
    expect(screen.getByRole("button", { name: "Add a choice" })).toBeEnabled();
    expect(
      screen.getByRole("checkbox", {
        name: /Also let them type their own answer/,
      }),
    ).toBeEnabled();
  });

  it("sends options and allowCustom as it always did, and nothing about scoring", async () => {
    const { onUpdate } = draw([plain()]);
    await edit(/^Edit "/);
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onUpdate).toHaveBeenCalled());
    expect(onUpdate.mock.calls[0]![1]).toEqual({
      prompt: "How did the handover go?",
      kind: "CHOICE",
      askedOf: ["SELF", "MANAGER"],
      required: true,
      options: ["Smoothly", "With problems"],
      allowCustom: true,
    });
  });

  it("still refuses fewer than two choices with its own sentence", async () => {
    const { onUpdate } = draw([plain()]);
    await edit(/^Edit "/);
    await userEvent.clear(screen.getByLabelText("Choice 2"));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onUpdate).not.toHaveBeenCalled();
    expect(
      screen.getByText(
        "A pick-from-a-list question needs at least two choices.",
      ),
    ).toBeInTheDocument();
  });
});

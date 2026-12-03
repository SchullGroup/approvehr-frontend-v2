import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { QuestionsDialog } from "@/app/(app)/performance/period-dialogs";
import type { ApiQuestion } from "@/lib/api/performance";

/**
 * The Questions dialog: whose answer counts, and who rates a written answer.
 *
 * Drawn only for a question the server sent the two fields for; shut, with the API's reason, once the
 * period has started, showing what is saved; and a save sends only what moved.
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

const SIDES_STARTED =
  "This period has started, so whose answer counts towards the score can no longer change.";
const RATED_STARTED =
  "This period has started, so who rates a written question can no longer change.";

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

const counting = (over: Partial<ApiQuestion> = {}) =>
  question("q-1", "How good was the work?", {
    kind: "RATING",
    countsTowardsScore: true,
    countsFor: "BOTH",
    ratedBy: "NONE",
    ...over,
  });
const written = (over: Partial<ApiQuestion> = {}) =>
  question("q-2", "Describe what you delivered", {
    countsTowardsScore: false,
    countsFor: "NONE",
    ratedBy: "NONE",
    ...over,
  });

const draw = (questions: ApiQuestion[], started = false) => {
  const onUpdate = vi.fn().mockResolvedValue(undefined);
  const onClose = vi.fn();
  listed.length = 0;
  listed.push(...questions);
  render(
    <QuestionsDialog
      open
      cycleId="c-1"
      onClose={onClose}
      onUpdate={onUpdate}
      onRemove={vi.fn().mockResolvedValue(undefined)}
      started={started}
    />,
  );
  return { onUpdate, onClose };
};

const edit = () =>
  userEvent.click(screen.getByRole("button", { name: /^Edit "/ }));
const counts = () =>
  screen.queryByRole("combobox", { name: /Counts towards the score/ });
const countsSwitch = () =>
  screen.queryByRole("switch", { name: /Counts towards the score/ });
const ratedBy = () => screen.queryByRole("combobox", { name: "Rated by" });

beforeEach(() => {
  listed.length = 0;
});

describe("the list", () => {
  it("says the manager's answer alone counts, and who rates a written answer", () => {
    draw([counting({ countsFor: "MANAGER" }), written({ ratedBy: "BOTH" })]);
    expect(screen.getByText(/Manager's answer only/)).toBeInTheDocument();
    expect(screen.getByText(/Rated by both/)).toBeInTheDocument();
  });

  it("says nothing new for a question that counts for both, or from a server that sent neither field", () => {
    draw([
      counting(),
      question("q-old", "An old question", { countsTowardsScore: true }),
    ]);
    expect(screen.queryByText(/Manager's answer only/)).toBeNull();
    expect(screen.queryByText(/Rated by/)).toBeNull();
  });
});

describe("whose answer counts", () => {
  it("is three choices for a question asked of both, showing what is saved", async () => {
    draw([counting({ countsFor: "MANAGER" })]);
    await edit();
    expect(counts()).toHaveValue("MANAGER");
    expect(countsSwitch()).toBeNull();
    expect(
      screen.getByText(
        "Only the manager's answer counts. The employee is asked it too, and their answer is read and not scored.",
      ),
    ).toBeInTheDocument();
  });

  it("sends the choice when it moved, and only that", async () => {
    const { onUpdate } = draw([counting()]);
    await edit();
    await userEvent.selectOptions(counts()!, "MANAGER");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onUpdate).toHaveBeenCalledTimes(1);
    const body = onUpdate.mock.calls[0]![1] as Record<string, unknown>;
    expect(body).toMatchObject({ countsFor: "MANAGER" });
    expect(body).not.toHaveProperty("countsTowardsScore");
    expect(body).not.toHaveProperty("ratedBy");
  });

  it("sends the flag off and not at all when it is turned off", async () => {
    const { onUpdate } = draw([counting()]);
    await edit();
    await userEvent.selectOptions(counts()!, "NONE");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onUpdate.mock.calls[0]![1]).toMatchObject({
      countsTowardsScore: false,
      countsFor: "NONE",
    });
  });

  it("is the switch for a question asked of one side only", async () => {
    draw([counting({ askedOf: ["MANAGER"] })]);
    await edit();
    expect(counts()).toBeNull();
    expect(countsSwitch()).toBeInTheDocument();
  });

  it("is shut once the period has started, showing what is saved, with the API's reason", async () => {
    draw([counting({ countsFor: "MANAGER" })], true);
    await edit();
    expect(counts()).toBeDisabled();
    expect(counts()).toHaveValue("MANAGER");
    expect(screen.getByText(SIDES_STARTED)).toBeInTheDocument();
  });

  it("is the switch where the server sent neither field", async () => {
    draw([
      question("q-old", "An old question", {
        kind: "RATING",
        countsTowardsScore: true,
      }),
    ]);
    await edit();
    expect(counts()).toBeNull();
    expect(countsSwitch()).toBeInTheDocument();
    expect(ratedBy()).toBeNull();
  });
});

describe("who rates a written answer", () => {
  it("has no locked switch beside it, and keeps the switch for a written answer asked of the employee alone", async () => {
    draw([written()]);
    await edit();
    expect(ratedBy()).toBeInTheDocument();
    expect(countsSwitch()).toBeNull();
    expect(counts()).toBeNull();
    await userEvent.click(
      screen.getByRole("checkbox", { name: /Their manager/ }),
    );
    expect(ratedBy()).toBeNull();
    expect(countsSwitch()).toBeDisabled();
  });

  it("is offered for a written question, showing who rates it now", async () => {
    draw([written({ ratedBy: "MANAGER" })]);
    await edit();
    expect(ratedBy()).toHaveValue("MANAGER");
  });

  it("sends who rates it when it moved, and nothing else about scoring", async () => {
    const { onUpdate } = draw([written()]);
    await edit();
    await userEvent.selectOptions(ratedBy()!, "BOTH");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    const body = onUpdate.mock.calls[0]![1] as Record<string, unknown>;
    expect(body).toMatchObject({ ratedBy: "BOTH" });
    expect(body).not.toHaveProperty("countsFor");
    expect(body).not.toHaveProperty("countsTowardsScore");
  });

  it("sends nobody when the question stops being a written one", async () => {
    const { onUpdate } = draw([written({ ratedBy: "BOTH" })]);
    await edit();
    await userEvent.selectOptions(
      screen.getByLabelText("How they answer"),
      "RATING",
    );
    expect(ratedBy()).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onUpdate.mock.calls[0]![1]).toMatchObject({
      kind: "RATING",
      ratedBy: "NONE",
    });
  });

  it("is not drawn for a general question, or one asked of the employee alone", async () => {
    draw([written({ sectionId: null })]);
    await edit();
    expect(ratedBy()).toBeNull();
  });

  it("is not drawn once the question is narrowed to the employee alone", async () => {
    draw([written()]);
    await edit();
    expect(ratedBy()).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("checkbox", { name: /Their manager/ }),
    );
    expect(ratedBy()).toBeNull();
  });

  it("is shut once the period has started, showing what is saved, with the API's reason", async () => {
    draw([written({ ratedBy: "BOTH" })], true);
    await edit();
    expect(ratedBy()).toBeDisabled();
    expect(ratedBy()).toHaveValue("BOTH");
    expect(screen.getByText(RATED_STARTED)).toBeInTheDocument();
  });

  it("sends nothing about it for a period that has started", async () => {
    const { onUpdate } = draw([written({ ratedBy: "BOTH" })], true);
    await edit();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    const body = onUpdate.mock.calls[0]![1] as Record<string, unknown>;
    expect(body).not.toHaveProperty("ratedBy");
    expect(body).not.toHaveProperty("countsFor");
  });
});

describe("closing with a change that was not saved", () => {
  it("asks, for a change to who rates it", async () => {
    const { onClose } = draw([written()]);
    await edit();
    await userEvent.selectOptions(ratedBy()!, "MANAGER");
    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(onClose).not.toHaveBeenCalled();
    expect(
      screen.getByText("You changed this question and have not saved it."),
    ).toBeInTheDocument();
  });

  it("asks, for a change to whose answer counts", async () => {
    const { onClose } = draw([counting()]);
    await edit();
    await userEvent.selectOptions(counts()!, "MANAGER");
    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(onClose).not.toHaveBeenCalled();
  });
});

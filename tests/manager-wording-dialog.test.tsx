import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { QuestionsDialog } from "@/app/(app)/performance/period-dialogs";
import type { ApiQuestion } from "@/lib/api/performance";

/**
 * The Questions dialog of a period that has started: a second wording of a question, shown only to
 * the manager.
 *
 * The same switch and the same two boxes as the Add questions step, drawn here for a question being
 * changed. What is held: it is offered where the question is asked of the manager and somebody else
 * (everyone on the form counts), the second box and the first's new name, what a save sends and what it
 * does not, a saved wording taken off with null when it no longer applies, the sentence when a server
 * did not keep what it was sent, the quiet line in the list, and that a server which sends none of the
 * field draws none of it.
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

const EMPLOYEE = "How well did you deliver this period?";
const MANAGER = "How well did they deliver this period?";
const NOT_SAVED =
  "The question was saved, but this server has not been updated to keep a second wording for the manager, so that part was not saved.";

const question = (
  id: string,
  prompt: string,
  over: Partial<ApiQuestion> = {},
): ApiQuestion => ({
  id,
  reviewCycleId: "c-1",
  competencyId: null,
  sectionId: null,
  prompt,
  kind: "TEXT",
  askedOf: [],
  required: true,
  options: [],
  allowCustom: false,
  order: 1,
  source: "HR",
  departmentIds: [],
  managerPrompt: null,
  ...over,
});

const draw = (
  questions: ApiQuestion[],
  reply: unknown = { managerPrompt: null },
) => {
  const onUpdate = vi.fn().mockResolvedValue(reply);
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

const edit = () =>
  userEvent.click(screen.getAllByRole("button", { name: /^Edit "/ })[0]!);
const switchBox = () =>
  screen.queryByRole("switch", {
    name: "Use different wording for the manager",
  });
const managerBox = () => screen.queryByLabelText("Wording for the manager");
const save = () =>
  userEvent.click(screen.getByRole("button", { name: "Save" }));
const sent = (onUpdate: ReturnType<typeof vi.fn>) =>
  onUpdate.mock.calls[0]![1] as Record<string, unknown>;

beforeEach(() => {
  listed.length = 0;
});

describe("when the switch is drawn", () => {
  it("is offered for a question asked of everyone on the form, and starts off", async () => {
    draw([question("q-1", EMPLOYEE)]);
    await edit();
    expect(switchBox()).toBeInTheDocument();
    expect(switchBox()).not.toBeChecked();
    expect(managerBox()).toBeNull();
    expect(
      screen.getByRole("textbox", { name: /^Question/ }),
    ).toBeInTheDocument();
  });

  it.each([
    [["SELF", "MANAGER"]],
    [["MANAGER", "PEER"]],
    [["SELF", "MANAGER", "PEER"]],
  ] as const)("is offered for a question asked of %j", async (askedOf) => {
    draw([question("q-1", EMPLOYEE, { askedOf: [...askedOf] })]);
    await edit();
    expect(switchBox()).toBeInTheDocument();
  });

  it.each([[["MANAGER"]], [["SELF"]], [["PEER"]], [["SELF", "PEER"]]] as const)(
    "is not offered for a question asked of %j",
    async (askedOf) => {
      draw([question("q-1", EMPLOYEE, { askedOf: [...askedOf] })]);
      await edit();
      expect(switchBox()).toBeNull();
    },
  );

  it("is not offered for a question a manager wrote", async () => {
    draw([question("q-1", EMPLOYEE, { source: "MANAGER" })]);
    await edit();
    expect(switchBox()).toBeNull();
  });

  it("follows who is asked as it is changed on the form", async () => {
    draw([question("q-1", EMPLOYEE)]);
    await edit();
    expect(switchBox()).toBeInTheDocument();
    await userEvent.selectOptions(
      screen.getByLabelText("Who is asked"),
      "SOME",
    );
    /* Only certain people, none chosen yet: not two sides. */
    expect(switchBox()).toBeNull();
    await userEvent.click(screen.getByLabelText("The employee"));
    expect(switchBox()).toBeNull();
    await userEvent.click(screen.getByLabelText("Their manager"));
    expect(switchBox()).toBeInTheDocument();
  });
});

describe("the two boxes", () => {
  it("adds a second box and calls the first the employee's", async () => {
    draw([question("q-1", EMPLOYEE)]);
    await edit();
    await userEvent.click(switchBox()!);
    expect(managerBox()).toBeInTheDocument();
    expect(
      screen.getByRole("textbox", { name: /^Wording for the employee/ }),
    ).toHaveValue(EMPLOYEE);
  });

  it("opens with a saved wording in its box", async () => {
    draw([question("q-1", EMPLOYEE, { managerPrompt: MANAGER })]);
    await edit();
    expect(switchBox()).toBeChecked();
    expect(managerBox()).toHaveValue(MANAGER);
  });
});

describe("what a save sends", () => {
  it("sends the wording, trimmed, with the rest of what the dialog always sent", async () => {
    const { onUpdate } = draw([question("q-1", EMPLOYEE)], {
      managerPrompt: MANAGER,
    });
    await edit();
    await userEvent.click(switchBox()!);
    await userEvent.type(managerBox()!, `  ${MANAGER}  `);
    await save();
    await waitFor(() => expect(onUpdate).toHaveBeenCalled());
    expect(sent(onUpdate)["managerPrompt"]).toBe(MANAGER);
    expect(sent(onUpdate)["prompt"]).toBe(EMPLOYEE);
    expect(sent(onUpdate)["askedOf"]).toEqual([]);
  });

  it("sends nothing about it when the switch is off", async () => {
    const { onUpdate } = draw([question("q-1", EMPLOYEE)]);
    await edit();
    await save();
    await waitFor(() => expect(onUpdate).toHaveBeenCalled());
    expect(sent(onUpdate)).not.toHaveProperty("managerPrompt");
  });

  it("sends nothing when a saved wording is left as it is", async () => {
    const { onUpdate } = draw([
      question("q-1", EMPLOYEE, { managerPrompt: MANAGER }),
    ]);
    await edit();
    await save();
    await waitFor(() => expect(onUpdate).toHaveBeenCalled());
    expect(sent(onUpdate)).not.toHaveProperty("managerPrompt");
  });

  it("takes a saved wording off with null when the switch is turned off", async () => {
    const { onUpdate } = draw([
      question("q-1", EMPLOYEE, { managerPrompt: MANAGER }),
    ]);
    await edit();
    await userEvent.click(switchBox()!);
    await save();
    await waitFor(() => expect(onUpdate).toHaveBeenCalled());
    expect(sent(onUpdate)["managerPrompt"]).toBeNull();
  });

  it("takes it off with null in the same save when who is asked no longer has two sides", async () => {
    const { onUpdate } = draw([
      question("q-1", EMPLOYEE, {
        askedOf: ["SELF", "MANAGER"],
        managerPrompt: MANAGER,
      }),
    ]);
    await edit();
    await userEvent.click(screen.getByLabelText("Their manager"));
    expect(switchBox()).toBeNull();
    await save();
    await waitFor(() => expect(onUpdate).toHaveBeenCalled());
    expect(sent(onUpdate)["managerPrompt"]).toBeNull();
    expect(sent(onUpdate)["askedOf"]).toEqual(["SELF"]);
  });

  it("refuses an empty second wording with the server's sentence, and sends nothing", async () => {
    const { onUpdate } = draw([question("q-1", EMPLOYEE)]);
    await edit();
    await userEvent.click(switchBox()!);
    await save();
    expect(onUpdate).not.toHaveBeenCalled();
    expect(
      screen.getByText("Write the manager's wording out."),
    ).toBeInTheDocument();
  });

  it("counts a change to the second wording as an unsaved change when the dialog is closed", async () => {
    draw([question("q-1", EMPLOYEE, { managerPrompt: MANAGER })]);
    await edit();
    await userEvent.type(managerBox()!, " and more");
    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(
      screen.getByText("You changed this question and have not saved it."),
    ).toBeInTheDocument();
  });
});

describe("a server that did not keep what it was sent", () => {
  it("says the question was saved and the wording was not, where the answer has no such field", async () => {
    draw([question("q-1", EMPLOYEE)], { id: "q-1" });
    await edit();
    await userEvent.click(switchBox()!);
    await userEvent.type(managerBox()!, MANAGER);
    await save();
    expect(await screen.findByText(NOT_SAVED)).toBeInTheDocument();
  });

  it("is quiet when the answer carries the wording", async () => {
    const { onUpdate } = draw([question("q-1", EMPLOYEE)], {
      managerPrompt: MANAGER,
    });
    await edit();
    await userEvent.click(switchBox()!);
    await userEvent.type(managerBox()!, MANAGER);
    await save();
    await waitFor(() => expect(onUpdate).toHaveBeenCalled());
    expect(screen.queryByText(NOT_SAVED)).toBeNull();
  });

  it("claims nothing when the caller returns no answer to read", async () => {
    const { onUpdate } = draw([question("q-1", EMPLOYEE)], undefined);
    await edit();
    await userEvent.click(switchBox()!);
    await userEvent.type(managerBox()!, MANAGER);
    await save();
    await waitFor(() => expect(onUpdate).toHaveBeenCalled());
    expect(screen.queryByText(NOT_SAVED)).toBeNull();
  });
});

describe("the list", () => {
  it("shows a saved wording under the question as a quiet line, and nothing under one wording", () => {
    draw([
      question("q-1", EMPLOYEE, { managerPrompt: MANAGER }),
      question("q-2", "Plain question here"),
    ]);
    expect(screen.getByText(`For the manager: ${MANAGER}`)).toBeInTheDocument();
    expect(screen.getAllByText(/For the manager:/)).toHaveLength(1);
  });
});

describe("a server that sends none of the new field", () => {
  it("draws no switch and no line", async () => {
    /* One deploy behind: the question comes back without the key at all. */
    const old = (id: string, prompt: string) =>
      Object.fromEntries(
        Object.entries(question(id, prompt)).filter(
          ([key]) => key !== "managerPrompt",
        ),
      ) as unknown as ApiQuestion;
    const { onUpdate } = draw([
      old("q-1", EMPLOYEE),
      old("q-2", "Second one here"),
    ]);
    await edit();
    expect(switchBox()).toBeNull();
    expect(screen.queryByText(/For the manager:/)).toBeNull();
    await save();
    await waitFor(() => expect(onUpdate).toHaveBeenCalled());
    expect(sent(onUpdate)).not.toHaveProperty("managerPrompt");
  });
});

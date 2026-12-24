import { useState } from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { FormBuilder } from "@/components/hiring/form-builder";
import { FormPreview } from "@/components/hiring/form-preview";
import { KNOCKOUT_STATEMENT } from "@/components/hiring/question-dialog";
import {
  QUESTION_KINDS,
  QUESTION_KIND_INFO,
  blankQuestion,
  defaultDefinition,
  validateDefinition,
  type FormDefinition,
  type FormQuestion,
} from "@/lib/marketing/apply-form";

/**
 * The form builder, used the way a recruiter uses it.
 *
 * `Harness` holds the form in state exactly as the screen above the builder does, and
 * shows the applicant's preview beside it, so a test can press a button in the editor
 * and read what the applicant would see. Nothing reaches into the components: every
 * step is a click or keystroke on something with a name.
 */

let latest: FormDefinition = defaultDefinition();

function Harness({
  initial = defaultDefinition(),
  filesAvailable = true,
  problems = {},
  withPreview = false,
}: {
  initial?: FormDefinition;
  filesAvailable?: boolean;
  problems?: Record<string, string>;
  withPreview?: boolean;
}) {
  const [value, setValue] = useState(initial);
  const [open, setOpen] = useState<string | null>(null);
  /* Recorded when an edit is made, not while rendering. */
  const edit = (next: FormDefinition) => {
    latest = next;
    setValue(next);
  };
  return (
    <>
      <FormBuilder
        value={value}
        onChange={edit}
        open={open}
        onOpen={setOpen}
        problems={problems}
        filesAvailable={filesAvailable}
      />
      {withPreview && (
        <FormPreview
          definition={value}
          company="Acme Ltd"
          roleTitle="Payroll Analyst"
          filesAvailable={filesAvailable}
        />
      )}
    </>
  );
}

const q = (over: Partial<FormQuestion> & { kind: FormQuestion["kind"] }) => {
  const { kind, ...rest } = over;
  return { ...blankQuestion(kind, rest.id ?? "x"), ...rest };
};

const withQuestions = (...questions: FormQuestion[]): FormDefinition => ({
  ...defaultDefinition(),
  questions,
});

type User = ReturnType<typeof userEvent.setup>;

const rows = () => screen.getAllByTestId("form-question");
const pop = () => within(screen.getByRole("dialog"));

/** Press a row, as anybody would to change it. */
async function openQuestion(user: User, label: string) {
  await user.click(
    screen.getByRole("button", { name: new RegExp(`^${label}`) }),
  );
  return pop();
}

const done = (user: User) =>
  user.click(pop().getByRole("button", { name: /^(Done|Add question)$/ }));

/** The one button, then a kind. Leaves the pop-up on the question itself. */
async function start(user: User, kind: string) {
  await user.click(screen.getByRole("button", { name: "Add a question" }));
  await user.click(pop().getByRole("button", { name: new RegExp(`^${kind}`) }));
  return pop();
}

async function add(user: User, kind: string, label: string) {
  const inside = await start(user, kind);
  await user.clear(inside.getByLabelText(/^Question/));
  await user.type(inside.getByLabelText(/^Question/), label);
  await done(user);
}

async function menu(user: User, label: string, item: string) {
  await user.click(
    screen.getByRole("button", { name: `Actions for ${label}` }),
  );
  await user.click(screen.getByRole("menuitem", { name: item }));
}

describe("the list of questions", () => {
  it("is one line each: the question, its kind, whether it is required, and what flags", () => {
    render(
      <Harness
        initial={withQuestions(
          q({
            kind: "YES_NO",
            id: "a",
            label: "Right to work?",
            required: true,
            knockout: true,
          }),
          q({ kind: "LONG_TEXT", id: "b", label: "Why us?" }),
        )}
      />,
    );
    expect(rows()[0]).toHaveTextContent(
      "Right to work?Yes or no · Required · Flags No",
    );
    expect(rows()[1]).toHaveTextContent("Why us?Long answer · Optional");
    /* Nothing is open for editing until it is asked for. */
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });
});

describe("adding a question of every kind", () => {
  it("asks for the kind first, all eight, each with a line on what it is for", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: "Add a question" }));
    for (const kind of QUESTION_KINDS) {
      const info = QUESTION_KIND_INFO[kind];
      expect(
        pop().getByRole("button", { name: new RegExp(`^${info.label}`) }),
      ).toHaveTextContent(info.hint);
    }
    expect(pop().queryByRole("textbox")).not.toBeInTheDocument();
  });

  it.each(QUESTION_KINDS.map((kind) => [QUESTION_KIND_INFO[kind].label, kind]))(
    "adds %s and shows the settings that belong to it, and only those",
    async (label, kind) => {
      const user = userEvent.setup();
      render(<Harness />);
      const inside = await start(user, label as string);

      /* Every kind has a question box, helper text and a Required switch. */
      expect(inside.getByLabelText(/^Question/)).toBeInTheDocument();
      expect(inside.getByLabelText(/Helper text/)).toBeInTheDocument();
      expect(
        inside.getByRole("switch", { name: "Required" }),
      ).toBeInTheDocument();

      expect(inside.queryByLabelText(/^Word limit/) !== null).toBe(
        kind === "LONG_TEXT",
      );
      expect(
        inside.queryByRole("switch", { name: "Knockout question" }) !== null,
      ).toBe(kind === "YES_NO");
      expect(inside.queryByLabelText(/^Smallest/) !== null).toBe(
        kind === "NUMBER",
      );
      expect(inside.queryByRole("group", { name: "Options" }) !== null).toBe(
        kind === "SINGLE_CHOICE" || kind === "MULTI_CHOICE",
      );

      await user.type(inside.getByLabelText(/^Question/), "Tell us");
      if (kind === "SINGLE_CHOICE" || kind === "MULTI_CHOICE") {
        await user.type(inside.getByLabelText("Option 1"), "One");
        await user.type(inside.getByLabelText("Option 2"), "Two");
      }
      await done(user);
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(latest.questions).toHaveLength(1);
      expect(latest.questions[0]).toMatchObject({ kind, label: "Tell us" });
    },
  );

  it("starts a long answer at 150 words and a choice question with two empty options", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    expect(
      (await start(user, "Long answer")).getByLabelText(/^Word limit/),
    ).toHaveValue(150);
    await user.click(pop().getByRole("button", { name: "Cancel" }));

    expect(
      (await start(user, "Pick one")).getAllByRole("textbox", {
        name: /^Option \d/,
      }),
    ).toHaveLength(2);
  });

  it("adds nothing until it is written, and says what is missing at the box", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const inside = await start(user, "Pick one");
    await done(user);
    const words = inside.getByLabelText(/^Question/);
    expect(words).toHaveAttribute("aria-invalid", "true");
    expect(words).toHaveAccessibleDescription("Write the question.");

    await user.type(words, "Which tool?");
    await done(user);
    expect(inside.getByRole("alert")).toHaveTextContent(
      "Fill in every option, or remove the empty one.",
    );
    expect(inside.getByLabelText("Option 1")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(screen.queryAllByTestId("form-question")).toHaveLength(0);
  });

  it("leaves the form as it was on Cancel", async () => {
    const user = userEvent.setup();
    render(
      <Harness
        initial={withQuestions(
          q({ kind: "SHORT_TEXT", id: "a", label: "First" }),
        )}
      />,
    );
    const inside = await openQuestion(user, "First");
    await user.type(inside.getByLabelText(/^Question/), " and more");
    await user.click(inside.getByRole("button", { name: "Cancel" }));
    expect(rows()[0]).toHaveTextContent("FirstShort answer");
    expect(rows()[0]).not.toHaveTextContent("and more");
  });
});

describe("what each kind lets you set", () => {
  it("edits a word limit, and an empty box is no limit", async () => {
    const user = userEvent.setup();
    render(
      <Harness
        initial={withQuestions(
          q({ kind: "LONG_TEXT", id: "a", label: "Why us?", wordLimit: 150 }),
        )}
      />,
    );
    let field = (await openQuestion(user, "Why us")).getByLabelText(
      /^Word limit/,
    );
    await user.clear(field);
    await user.type(field, "80");
    await done(user);
    expect(latest.questions[0]?.wordLimit).toBe(80);

    field = (await openQuestion(user, "Why us")).getByLabelText(/^Word limit/);
    await user.clear(field);
    await done(user);
    expect(latest.questions[0]?.wordLimit).toBeNull();

    field = (await openQuestion(user, "Why us")).getByLabelText(/^Word limit/);
    await user.type(field, "0");
    await done(user);
    expect(field).toHaveAccessibleDescription(/whole number from 1 to 1000/);
    expect(latest.questions[0]?.wordLimit).toBeNull();
  });

  it("sets the bounds of a number question, and refuses a pair that crosses", async () => {
    const user = userEvent.setup();
    render(
      <Harness
        initial={withQuestions(q({ kind: "NUMBER", id: "a", label: "Years" }))}
      />,
    );
    const inside = await openQuestion(user, "Years");
    await user.type(inside.getByLabelText(/^Smallest/), "50");
    await user.type(inside.getByLabelText(/^Largest/), "40");
    await done(user);
    expect(inside.getByLabelText(/^Smallest/)).toHaveAccessibleDescription(
      "The smallest number has to be at most the largest.",
    );
    await user.clear(inside.getByLabelText(/^Smallest/));
    await user.type(inside.getByLabelText(/^Smallest/), "0");
    await done(user);
    expect(latest.questions[0]).toMatchObject({ min: 0, max: 40 });
  });

  it("adds and removes options, and never goes below two", async () => {
    const user = userEvent.setup();
    render(
      <Harness
        initial={withQuestions(
          q({
            kind: "SINGLE_CHOICE",
            id: "a",
            label: "Tool",
            options: [
              { id: "1", label: "Excel" },
              { id: "2", label: "SQL" },
            ],
          }),
        )}
      />,
    );
    const inside = await openQuestion(user, "Tool");
    expect(
      inside.queryByRole("button", { name: /^Remove option/ }),
    ).not.toBeInTheDocument();

    /* Enter in the last filled box starts the next one, and does not finish. */
    await user.type(inside.getByLabelText("Option 2"), "{Enter}");
    expect(inside.getByLabelText("Option 3")).toHaveFocus();
    await user.keyboard("Python");

    await user.click(inside.getByRole("button", { name: "Remove option 1" }));
    expect(
      inside.queryByRole("button", { name: /^Remove option/ }),
    ).not.toBeInTheDocument();
    await done(user);
    expect(latest.questions[0]?.options.map((o) => o.label)).toEqual([
      "SQL",
      "Python",
    ]);
  });

  it("keeps an option's id when its label is edited, so answers stay linked", async () => {
    const user = userEvent.setup();
    render(
      <Harness
        initial={withQuestions(
          q({
            kind: "SINGLE_CHOICE",
            id: "a",
            label: "Tool",
            options: [
              { id: "keep-me", label: "Excel" },
              { id: "2", label: "SQL" },
            ],
          }),
        )}
      />,
    );
    const first = (await openQuestion(user, "Tool")).getByLabelText("Option 1");
    await user.clear(first);
    await user.type(first, "Spreadsheets");
    await done(user);
    expect(latest.questions[0]?.options[0]).toEqual({
      id: "keep-me",
      label: "Spreadsheets",
    });
  });

  it("changes a question's kind and keeps its words", async () => {
    const user = userEvent.setup();
    render(
      <Harness
        initial={withQuestions(
          q({
            kind: "SHORT_TEXT",
            id: "a",
            label: "Notice period",
            helper: "In weeks",
            required: true,
          }),
        )}
      />,
    );
    await user.selectOptions(
      (await openQuestion(user, "Notice period")).getByLabelText(
        "Kind of answer",
      ),
      "NUMBER",
    );
    await done(user);
    expect(latest.questions[0]).toMatchObject({
      kind: "NUMBER",
      label: "Notice period",
      helper: "In weeks",
      required: true,
    });
  });

  it("will not change the kind of a question people have already answered, and says why there", async () => {
    const user = userEvent.setup();
    render(
      <Harness
        initial={withQuestions(
          q({ kind: "YES_NO", id: "a", label: "Right to work", answered: 3 }),
        )}
      />,
    );
    expect(screen.queryByText(/cannot change/)).not.toBeInTheDocument();
    const kind = (await openQuestion(user, "Right to work")).getByLabelText(
      "Kind of answer",
    );
    expect(kind).toBeDisabled();
    expect(kind).toHaveAccessibleDescription(
      /3 applications have answered this, so its kind cannot change/,
    );
    expect(kind).toHaveAccessibleDescription(
      /keep the question as it was asked/,
    );
  });
});

describe("knockout", () => {
  it("states beside the switch that it flags for a person and never turns anyone down", async () => {
    const user = userEvent.setup();
    render(
      <Harness
        initial={withQuestions(
          q({ kind: "YES_NO", id: "a", label: "Right to work" }),
        )}
      />,
    );
    const inside = await openQuestion(user, "Right to work");
    expect(
      inside.getByRole("switch", { name: "Knockout question" }),
    ).toHaveAccessibleDescription(KNOCKOUT_STATEMENT);
    expect(inside.getByText(KNOCKOUT_STATEMENT)).toBeVisible();
    expect(KNOCKOUT_STATEMENT).toBe(
      "A knockout flags the application for a person to review. It never turns anyone down.",
    );
  });

  it("chooses which answer raises the flag, and nudges if it is not required", async () => {
    const user = userEvent.setup();
    render(
      <Harness
        initial={withQuestions(
          q({ kind: "YES_NO", id: "a", label: "Right to work" }),
        )}
      />,
    );
    const inside = await openQuestion(user, "Right to work");
    const which = () =>
      inside.queryByRole("radiogroup", { name: "Flag it when the answer is" });
    expect(which()).not.toBeInTheDocument();

    await user.click(inside.getByRole("switch", { name: "Knockout question" }));
    expect(within(which()!).getByRole("radio", { name: "No" })).toBeChecked();
    expect(
      inside.getByText(/not required, so somebody can skip it/),
    ).toBeInTheDocument();

    await user.click(within(which()!).getByRole("radio", { name: "Yes" }));
    await user.click(inside.getByRole("switch", { name: "Required" }));
    expect(
      inside.queryByText(/not required, so somebody can skip it/),
    ).not.toBeInTheDocument();

    await done(user);
    expect(latest.questions[0]).toMatchObject({
      knockout: true,
      knockoutWhen: "YES",
      required: true,
    });
    expect(rows()[0]).toHaveTextContent("Flags Yes");
  });
});

describe("putting questions in order", () => {
  const three = () =>
    withQuestions(
      q({ kind: "SHORT_TEXT", id: "a", label: "First" }),
      q({ kind: "SHORT_TEXT", id: "b", label: "Second" }),
      q({ kind: "SHORT_TEXT", id: "c", label: "Third" }),
    );
  const order = () => latest.questions.map((question) => question.label);

  it("moves a question from its menu, and offers no move that goes nowhere", async () => {
    const user = userEvent.setup();
    render(<Harness initial={three()} />);
    await menu(user, "Third", "Move up");
    expect(order()).toEqual(["First", "Third", "Second"]);
    await menu(user, "First", "Move down");
    expect(order()).toEqual(["Third", "First", "Second"]);

    await user.click(screen.getByRole("button", { name: "Actions for Third" }));
    expect(
      screen.queryByRole("menuitem", { name: "Move up" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("menuitem", { name: "Move down" }),
    ).toBeInTheDocument();
  });

  it("is reachable and operable from the keyboard alone, on the handle", async () => {
    const user = userEvent.setup();
    render(<Harness initial={three()} />);
    /* Tab until the control is reached, as a keyboard user would. */
    const handle = () =>
      screen.getByRole("button", { name: /^Move Second\. Position/ });
    for (let i = 0; i < 200 && document.activeElement !== handle(); i += 1)
      await user.tab();
    expect(handle()).toHaveFocus();
    await user.keyboard("{Enter}{ArrowDown}{Enter}");
    expect(order()).toEqual(["First", "Third", "Second"]);
    expect(handle()).toHaveAccessibleName(/Position 3 of 3/);
  });
});

describe("removing a question", () => {
  it("removes it, says so, and Undo puts it back in the same place", async () => {
    const user = userEvent.setup();
    render(
      <Harness
        initial={withQuestions(
          q({ kind: "SHORT_TEXT", id: "a", label: "First" }),
          q({ kind: "SHORT_TEXT", id: "b", label: "Second" }),
          q({ kind: "SHORT_TEXT", id: "c", label: "Third" }),
        )}
      />,
    );
    await menu(user, "Second", "Delete question");
    expect(latest.questions.map((x) => x.label)).toEqual(["First", "Third"]);
    expect(screen.getByText(/^Removed “Second”\.$/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(latest.questions.map((x) => x.label)).toEqual([
      "First",
      "Second",
      "Third",
    ]);
    expect(
      screen.queryByRole("button", { name: "Undo" }),
    ).not.toBeInTheDocument();
  });

  it("says that an answered question keeps its answers when it comes off the form", async () => {
    const user = userEvent.setup();
    render(
      <Harness
        initial={withQuestions(
          q({ kind: "SHORT_TEXT", id: "a", label: "Title", answered: 4 }),
        )}
      />,
    );
    await menu(user, "Title", "Delete question");
    expect(
      screen.getByText(/Answers already given are kept/),
    ).toBeInTheDocument();
  });
});

describe("the switches for what everyone is asked", () => {
  it("sets phone, CV and note to off, optional or required", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(
      within(
        screen.getByRole("radiogroup", { name: "Phone number" }),
      ).getByRole("radio", { name: "Required" }),
    );
    await user.click(
      within(screen.getByRole("radiogroup", { name: "CV upload" })).getByRole(
        "radio",
        { name: "Off" },
      ),
    );
    await user.click(
      within(screen.getByRole("radiogroup", { name: "A note" })).getByRole(
        "radio",
        { name: "Required" },
      ),
    );
    expect(latest.standard).toEqual({
      phone: "REQUIRED",
      cv: "OFF",
      coverNote: "REQUIRED",
    });
  });

  it("says plainly where a CV cannot be taken because there is nowhere to store it", async () => {
    const user = userEvent.setup();
    render(<Harness filesAvailable={false} />);
    expect(
      screen.getByText(/File storage is not set up yet/),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Add a question" }));
    expect(
      pop().queryByRole("button", { name: /^(File|Covering letter)/ }),
    ).not.toBeInTheDocument();
    expect(pop().getByText(/until file storage is set up/)).toBeInTheDocument();
  });

  it("offers a covering-letter upload as a file question, and stops at three files", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await start(user, "Covering letter");
    await done(user);
    expect(latest.questions[0]).toMatchObject({
      kind: "FILE",
      label: "Your covering letter",
    });

    await add(user, "File", "A certificate");
    await add(user, "File", "A work sample");
    expect(latest.questions.filter((x) => x.kind === "FILE")).toHaveLength(3);

    await user.click(screen.getByRole("button", { name: "Add a question" }));
    expect(
      pop().queryByRole("button", { name: /^(File|Covering letter)/ }),
    ).not.toBeInTheDocument();
    expect(
      pop().getByText(/already asks for as many files as it can/),
    ).toBeInTheDocument();
  });

  it("says whether the privacy notice is on, and leads to the company's setting", () => {
    const on: FormDefinition = {
      ...defaultDefinition(),
      consent: {
        enabled: true,
        text: "We keep it.",
        url: null,
        ref: "default-1",
      },
    };
    const { unmount } = render(<Harness initial={on} />);
    const state = () => screen.getByTestId("consent-state");
    expect(state()).toHaveTextContent(/^On for every advert/);
    expect(within(state()).getByRole("link")).toHaveAttribute(
      "href",
      "/hiring/postings/settings",
    );
    unmount();
    render(<Harness />);
    expect(state()).toHaveTextContent(/^Off for every advert/);
  });

  it("takes no more than twenty questions, and says so", () => {
    render(
      <Harness
        initial={withQuestions(
          ...Array.from({ length: 20 }, (_, i) =>
            q({ kind: "SHORT_TEXT", id: `q${i}`, label: `Question ${i}` }),
          ),
        )}
      />,
    );
    expect(
      screen.queryByRole("button", { name: "Add a question" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText("20 questions is the most a form can hold."),
    ).toBeInTheDocument();
  });
});

describe("validation, said at the question", () => {
  it("shows what was refused on the question's row and at its box, until it is changed", async () => {
    const user = userEvent.setup();
    render(
      <Harness
        initial={withQuestions(
          q({ kind: "SHORT_TEXT", id: "a", label: "Title" }),
        )}
        problems={{ a: "Keep the question shorter." }}
      />,
    );
    expect(rows()[0]).toHaveTextContent("Keep the question shorter.");
    const input = (await openQuestion(user, "Title")).getByLabelText(
      /^Question/,
    );
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription("Keep the question shorter.");
    await user.type(input, "!");
    expect(input).not.toHaveAttribute("aria-invalid");
  });

  it("agrees with validateDefinition about what is wrong", () => {
    const bad = withQuestions(
      q({
        kind: "SINGLE_CHOICE",
        id: "a",
        label: "Tool",
        options: [{ id: "1", label: "Only" }],
      }),
      q({ kind: "LONG_TEXT", id: "b", label: "Why", wordLimit: 5000 }),
    );
    const found = validateDefinition(bad);
    expect(found.questions["a"]).toBe("Give at least 2 options.");
    expect(found.questions["b"]).toMatch(/whole number from 1 to 1000/);
  });
});

describe("the preview is the applicant's own form", () => {
  it("shows a question once it is on the form, with its helper and a required mark", async () => {
    const user = userEvent.setup();
    render(<Harness withPreview />);
    const inside = await start(user, "Short answer");
    await user.type(inside.getByLabelText(/^Question/), "Current job title");
    await user.type(inside.getByLabelText(/Helper text/), "As on your payslip");
    await user.click(inside.getByRole("switch", { name: "Required" }));
    await done(user);

    const preview = within(screen.getByTestId("form-preview"));
    const box = preview.getByLabelText(/Current job title/);
    expect(box).toBeRequired();
    expect(box).toHaveAccessibleDescription("As on your payslip");
  });

  it("changes with the kind, the limit, the options and the order, and says nothing of knockouts", async () => {
    const user = userEvent.setup();
    render(
      <Harness
        withPreview
        initial={withQuestions(
          q({ kind: "LONG_TEXT", id: "a", label: "Why us?", wordLimit: 40 }),
          q({
            kind: "YES_NO",
            id: "b",
            label: "Right to work?",
            knockout: true,
            required: true,
          }),
          q({
            kind: "MULTI_CHOICE",
            id: "c",
            label: "Tools",
            options: [
              { id: "1", label: "Excel" },
              { id: "2", label: "SQL" },
            ],
          }),
        )}
      />,
    );
    const preview = within(screen.getByTestId("form-preview"));
    expect(preview.getByTestId("q-a-count")).toHaveTextContent("0 of 40 words");
    expect(
      preview.getByRole("group", { name: /Right to work\?/ }),
    ).toBeInTheDocument();
    expect(preview.getByLabelText("SQL")).toBeInTheDocument();
    /* The applicant is never told which answer flags them. */
    expect(screen.getByTestId("form-preview")).not.toHaveTextContent(
      /knockout/i,
    );
    expect(screen.getByTestId("form-preview")).not.toHaveTextContent(/flag/i);

    const limit = (await openQuestion(user, "Why us")).getByLabelText(
      /^Word limit/,
    );
    await user.clear(limit);
    await user.type(limit, "10");
    await done(user);
    expect(preview.getByTestId("q-a-count")).toHaveTextContent("0 of 10 words");

    const tools = await openQuestion(user, "Tools");
    await user.click(tools.getByRole("button", { name: "Add option" }));
    await user.type(tools.getByLabelText("Option 3"), "Python");
    await done(user);
    expect(preview.getByLabelText("Python")).toBeInTheDocument();

    await menu(user, "Tools", "Move up");
    const text = screen.getByTestId("form-preview").textContent ?? "";
    expect(text.indexOf("Tools")).toBeLessThan(text.indexOf("Right to work?"));
  });

  it("follows the standard switches", async () => {
    const user = userEvent.setup();
    render(<Harness withPreview />);
    const preview = within(screen.getByTestId("form-preview"));
    expect(preview.getByLabelText(/Phone/)).toBeInTheDocument();
    await user.click(
      within(
        screen.getByRole("radiogroup", { name: "Phone number" }),
      ).getByRole("radio", { name: "Off" }),
    );
    expect(preview.queryByLabelText(/Phone/)).not.toBeInTheDocument();
    await user.click(
      within(screen.getByRole("radiogroup", { name: "CV upload" })).getByRole(
        "radio",
        { name: "Off" },
      ),
    );
    expect(
      document.querySelector('[data-testid=form-preview] input[type="file"]'),
    ).toBeNull();
  });

  it("carries no note about itself, and sends nothing", async () => {
    const user = userEvent.setup();
    render(<Harness withPreview />);
    /* The page calls it "Preview"; the form is left exactly as an applicant has it. */
    expect(screen.queryByTestId("apply-mode-note")).not.toBeInTheDocument();
    const preview = within(screen.getByTestId("form-preview"));
    await user.type(preview.getByLabelText(/First name/), "A");
    await user.type(preview.getByLabelText(/Surname/), "B");
    await user.type(preview.getByLabelText(/^Email/), "a@b.co");
    await user.click(preview.getByRole("button", { name: /Send application/ }));
    expect(
      await preview.findByRole("heading", {
        name: "This is what they see after sending",
      }),
    ).toBeInTheDocument();
  });

  it("shows the company's privacy notice when it is on", () => {
    render(
      <Harness
        withPreview
        initial={{
          ...defaultDefinition(),
          consent: {
            enabled: true,
            text: "We keep it for a year.",
            url: null,
            ref: "custom-1",
          },
        }}
      />,
    );
    expect(
      within(screen.getByTestId("form-preview")).getByTestId("consent-text"),
    ).toHaveTextContent("We keep it for a year.");
  });
});

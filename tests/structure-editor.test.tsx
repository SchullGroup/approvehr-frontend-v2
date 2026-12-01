import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import type {
  ApiConversionNote,
  ApiScoringStructure,
  ApiStructureBody,
  ApiStructureCheck,
  ApiStructureProblem,
} from "@/lib/api/performance";
import { StructureEditor } from "@/components/performance/structure-editor";
import { EMPTY_DRAFT, fromWire, toBody } from "@/lib/performance/structure";
import { SECTION_IDS, SUB_IDS, wireStructure } from "./structure-fixtures";

/**
 * The structure editor: three weights, the sections under them, one Save.
 *
 * What is asserted is what a person can see and do: which boxes exist, what is said beside which
 * row, and above all **when Save is open**. It opens only on the server's answer to the draft as it
 * now stands, and a warning does not shut it where a blocker does. Every sentence the server sends
 * is shown as it came, and nothing here repeats a rule.
 */

const check =
  vi.fn<
    (body: ApiStructureBody, signal: AbortSignal) => Promise<ApiStructureCheck>
  >();
const save = vi.fn<(body: ApiStructureBody) => Promise<ApiScoringStructure>>();

const ok: ApiStructureCheck = { ok: true, problems: [] };

type Opts = Parameters<typeof wireStructure>[0] & {
  editable?: boolean;
  /** What the person may do, apart from what the server says. */
  allowed?: boolean;
  /** What the server sends for subsections the moment they are first weighted: every weight 0. */
  zeroSubsections?: boolean;
  /** A card below says the saved warnings, so the editor leaves them to it. */
  quiet?: boolean;
};

const mount = (opts: Opts = {}) => {
  const wire = wireStructure(opts);
  if (opts.zeroSubsections)
    for (const appraisal of wire.appraisals)
      for (const section of appraisal.sections)
        for (const sub of section.subsections) sub.weightBp = 0;
  const structure = fromWire(wire);
  const view = render(
    <ToastProvider>
      <StructureEditor
        structure={structure}
        editable={opts.allowed ?? true}
        readOnlyReason="Only people who manage settings can change these."
        checkBody={check}
        saveBody={save}
        {...(opts.quiet ? { quietWhenSaved: true } : {})}
      />
    </ToastProvider>,
  );
  return { ...view, structure, wire };
};

const weight = (name: string) =>
  screen.getByRole("spinbutton", { name }) as HTMLInputElement;
const saveButton = () => screen.getByRole("button", { name: "Save" });
const settle = { timeout: 4000 };

beforeEach(() => {
  vi.resetAllMocks();
  check.mockResolvedValue(ok);
  save.mockResolvedValue(wireStructure());
});

describe("what is on the page", () => {
  it("has the three appraisals as headings, in order, named as the server names them", () => {
    mount();
    expect(
      screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent),
    ).toEqual(
      expect.arrayContaining([
        "Results",
        "Manager appraisal",
        "Self appraisal",
      ]),
    );
    const order = screen
      .getAllByRole("heading", { level: 3 })
      .map((h) => h.textContent)
      .filter((text) =>
        ["Results", "Manager appraisal", "Self appraisal"].includes(text ?? ""),
      );
    expect(order).toEqual(["Results", "Manager appraisal", "Self appraisal"]);
  });

  it("gives each appraisal a weight box showing what is saved", () => {
    mount();
    expect(weight("Results, weight").value).toBe("40");
    expect(weight("Manager appraisal, weight").value).toBe("40");
    expect(weight("Self appraisal, weight").value).toBe("20");
  });

  it("offers Worked out from for Manager and Self appraisal and none for Results", () => {
    mount();
    expect(
      screen.getByRole("combobox", {
        name: "Manager appraisal, worked out from",
      }),
    ).toHaveValue("QUESTIONS");
    expect(
      screen.getByRole("combobox", { name: "Self appraisal, worked out from" }),
    ).toHaveValue("QUESTIONS");
    expect(
      screen.queryByRole("combobox", { name: "Results, worked out from" }),
    ).toBeNull();
    const options = within(
      screen.getByRole("combobox", {
        name: "Manager appraisal, worked out from",
      }),
    )
      .getAllByRole("option")
      .map((o) => o.textContent);
    expect(options).toEqual(["Its questions", "Its overall rating"]);
  });

  it("splits Results between Objectives and Tasks done, and says nothing about Tasks done's absence while it is available", () => {
    mount();
    expect(weight("Objectives, weight under Results").value).toBe("70");
    expect(weight("Tasks done, weight under Results").value).toBe("30");
    expect(screen.queryByText(/Tasks done is not counted/)).toBeNull();
  });

  it("drops the Tasks done box, and says why, while Projects is off", () => {
    mount({ tasksAvailable: false });
    expect(screen.queryByRole("spinbutton", { name: /Tasks done/ })).toBeNull();
    expect(
      screen.getByText(
        /Tasks done is not counted while Projects is switched off/,
      ),
    ).toBeInTheDocument();
  });

  it("lists each section under the appraisal it is asked under, with its own weight there", () => {
    mount();
    expect(
      weight("Core competencies, weight under Manager appraisal").value,
    ).toBe("50");
    expect(weight("Core competencies, weight under Self appraisal").value).toBe(
      "60",
    );
    expect(weight("Leadership, weight under Manager appraisal").value).toBe(
      "20",
    );
    expect(
      screen.queryByRole("spinbutton", {
        name: "Leadership, weight under Self appraisal",
      }),
    ).toBeNull();
  });

  it("marks a managers-only section", () => {
    mount();
    expect(screen.getByText("Managers only")).toBeInTheDocument();
  });

  it("shows the running total of the three appraisals", () => {
    mount();
    expect(screen.getByText("Total").nextElementSibling).toHaveTextContent(
      "100%",
    );
  });

  it("has Save shut, saying nothing has changed, until something does", () => {
    mount();
    expect(saveButton()).toBeDisabled();
    expect(screen.getByText("Nothing has changed yet.")).toBeInTheDocument();
    expect(check).not.toHaveBeenCalled();
  });
});

describe("subsections", () => {
  it("nests them under their section, closed to the weights until they are weighted", () => {
    mount({ weightSubsections: false });
    expect(
      screen.getAllByRole("button", { name: /Inside Core competencies/ })
        .length,
    ).toBeGreaterThan(0);
    /* No weight boxes while they count equally. The reveal is closed, so its panel is kept but
       hidden: look at it as well, or a box drawn there would pass unseen. */
    expect(
      screen.queryByRole("spinbutton", {
        name: /Problem solving/,
        hidden: true,
      }),
    ).toBeNull();
    expect(
      screen.getByText(/Subsections count equally inside their section/),
    ).toBeInTheDocument();
  });

  it("gives each its own weight box while they are weighted, opened, with the plain sum as typed", () => {
    mount({ weightSubsections: true });
    expect(
      weight("Problem solving, weight under Manager appraisal").value,
    ).toBe("50");
    expect(weight("Technical craft, weight under Self appraisal").value).toBe(
      "50",
    );
    expect(screen.getAllByText(/100% as typed/).length).toBeGreaterThan(0);
    expect(
      screen.queryByText(/Subsections count equally inside their section/),
    ).toBeNull();
  });

  it("is hidden entirely while Use subsections is off", () => {
    mount({ useSubsections: false, weightSubsections: false });
    expect(screen.queryByRole("button", { name: /Inside / })).toBeNull();
    expect(screen.queryByText("Problem solving")).toBeNull();
  });

  it("says a subsection answered in words is never scored, and gives it no controls", () => {
    mount({ weightSubsections: true });
    expect(
      screen.getAllByText("Answered in words, so it is never scored.").length,
    ).toBeGreaterThan(0);
    expect(
      screen.queryByRole("combobox", { name: /Comments, worked out from/ }),
    ).toBeNull();
    expect(screen.queryByRole("spinbutton", { name: /Comments/ })).toBeNull();
  });

  it("has one Worked out from for a subsection, so a choice under one appraisal shows under the other", async () => {
    const user = userEvent.setup();
    mount({ weightSubsections: true });
    const names = screen.getAllByRole("combobox", {
      name: "Problem solving, worked out from",
    });
    expect(names).toHaveLength(2);
    await user.selectOptions(names[0]!, "QUESTIONS");
    expect(names[0]).toHaveValue("QUESTIONS");
    expect(names[1]).toHaveValue("QUESTIONS");
    await waitFor(() => expect(check).toHaveBeenCalled(), settle);
    const body = check.mock.calls.at(-1)![0];
    expect(body.sections[0]!.subsections[0]!.workedOutFrom).toBe("QUESTIONS");
  });

  it("says nothing about questions not counting yet: they count now", async () => {
    const user = userEvent.setup();
    const later =
      "Questions do not count towards a score until a later release.";
    mount({ weightSubsections: true });
    await user.selectOptions(
      screen.getAllByRole("combobox", {
        name: "Problem solving, worked out from",
      })[0]!,
      "QUESTIONS",
    );
    expect(screen.queryAllByText(later)).toHaveLength(0);
  });

  it("gives Other questions a weight box inside every section with subsections, while they are weighted", () => {
    mount({ weightSubsections: true });
    expect(screen.getAllByText("Other questions").length).toBeGreaterThan(0);
    expect(
      screen.getAllByRole("spinbutton", {
        name: /^Other questions in .*, weight under /,
      }).length,
    ).toBeGreaterThan(0);
    expect(
      weight(
        "Other questions in Core competencies, weight under Manager appraisal",
      ).value,
    ).toBe("0");
  });

  it("gives Other questions no figure while subsections are not weighted: the server ignores it then", () => {
    mount({ weightSubsections: false });
    expect(
      screen.queryByRole("spinbutton", {
        name: /Other questions/,
        hidden: true,
      }),
    ).toBeNull();
  });

  it("says what Other questions is behind an icon, and nothing about a later release", async () => {
    const user = userEvent.setup();
    mount({ weightSubsections: true });
    await user.click(
      screen.getAllByRole("button", { name: "About other questions" })[0]!,
    );
    expect(
      (
        await screen.findAllByText(
          "The scored questions that sit in this section but in no subsection. They count as one more group beside the subsections.",
        )
      ).length,
    ).toBeGreaterThan(0);
  });

  it("sends what is typed in Other questions as otherQuestionsBp for that section under that appraisal", async () => {
    const user = userEvent.setup();
    mount({ weightSubsections: true, zeroSubsections: true });
    const box = weight(
      "Other questions in Core competencies, weight under Manager appraisal",
    );
    await user.clear(box);
    await user.type(box, "25");
    await waitFor(() => expect(check).toHaveBeenCalled(), settle);
    const body = check.mock.calls.at(-1)![0];
    const section = body.sections.find(
      (one) => one.sectionId === SECTION_IDS.core,
    )!;
    expect(section.weights.MANAGER?.otherQuestionsBp).toBe(2500);
    /* The other appraisal it is listed under keeps its own. */
    expect(section.weights.SELF?.otherQuestionsBp).toBe(0);
  });

  it("adds Other questions to the sum inside a section", async () => {
    const user = userEvent.setup();
    mount({ weightSubsections: true, zeroSubsections: true });
    const box = weight(
      "Other questions in Core competencies, weight under Manager appraisal",
    );
    await user.clear(box);
    await user.type(box, "30");
    expect(screen.getAllByText(/30% as typed/).length).toBeGreaterThan(0);
  });

  it("refuses a box that is not a number for Other questions too, and does not ask the server", async () => {
    const user = userEvent.setup();
    mount({ weightSubsections: true });
    const box = weight(
      "Other questions in Core competencies, weight under Manager appraisal",
    );
    await user.clear(box);
    expect(saveButton()).toBeDisabled();
    expect(check).not.toHaveBeenCalled();
  });

  it("shows Other questions as plain text for somebody who may not change it", () => {
    mount({ weightSubsections: true, allowed: false });
    expect(screen.queryAllByRole("spinbutton")).toHaveLength(0);
    expect(screen.getAllByText("Other questions").length).toBeGreaterThan(0);
  });
});

describe("Split evenly", () => {
  const split = (section: string, under: string) =>
    screen.getByRole("button", {
      name: `Split evenly, inside ${section} under ${under}`,
    });

  it("shares 100 over a section's scored subsections in whole percents, as one change", async () => {
    const user = userEvent.setup();
    mount({ weightSubsections: true, zeroSubsections: true });
    await user.click(split("Core competencies", "Manager appraisal"));
    expect(
      weight("Problem solving, weight under Manager appraisal").value,
    ).toBe("50");
    expect(
      weight("Technical craft, weight under Manager appraisal").value,
    ).toBe("50");
    /* Under the other appraisal nothing moved (the server sent 0 there). */
    expect(weight("Problem solving, weight under Self appraisal").value).toBe(
      "0",
    );
    await waitFor(() => expect(check).toHaveBeenCalled(), settle);
    const body = check.mock.calls.at(-1)![0];
    expect(
      body.sections[0]!.subsections.map((one) => one.weights.MANAGER),
    ).toEqual([5000, 5000]);
  });

  it("gives all of a section to its one scored subsection, and none to one answered in words", async () => {
    const user = userEvent.setup();
    mount({ weightSubsections: true, zeroSubsections: true });
    await user.click(split("Behavioural competencies", "Manager appraisal"));
    expect(weight("Collaboration, weight under Manager appraisal").value).toBe(
      "100",
    );
    expect(
      screen.queryByRole("spinbutton", { name: /Comments/, hidden: true }),
    ).toBeNull();
  });

  it("is not offered while subsections count equally, or to somebody who may not change them", () => {
    mount({ weightSubsections: false });
    expect(
      screen.queryByRole("button", { name: /Split evenly/, hidden: true }),
    ).toBeNull();
  });

  it("is not offered to a reader who may not change it", () => {
    mount({ weightSubsections: true, allowed: false });
    expect(screen.queryByRole("button", { name: /Split evenly/ })).toBeNull();
  });

  it("starts clean again when discarded", async () => {
    const user = userEvent.setup();
    mount({ weightSubsections: true });
    await user.click(split("Core competencies", "Self appraisal"));
    await user.click(screen.getByRole("button", { name: "Discard changes" }));
    expect(saveButton()).toBeDisabled();
  });
});

describe("the Inside reveals follow the Weight subsections switch", () => {
  const reveal = () =>
    screen.getAllByRole("button", { name: /Inside Core competencies/ })[0]!;

  it("opens when weighting is switched on, which is when the boxes are the point", () => {
    const view = mount({ weightSubsections: false });
    expect(reveal()).toHaveAttribute("aria-expanded", "false");
    view.rerender(
      <ToastProvider>
        <StructureEditor
          structure={fromWire(wireStructure({ weightSubsections: true }))}
          editable
          readOnlyReason="x"
          checkBody={check}
          saveBody={save}
        />
      </ToastProvider>,
    );
    expect(reveal()).toHaveAttribute("aria-expanded", "true");
  });

  it("leaves what the person chose alone when the switch changes", async () => {
    const user = userEvent.setup();
    const view = mount({ weightSubsections: true });
    await user.click(reveal());
    expect(reveal()).toHaveAttribute("aria-expanded", "false");
    view.rerender(
      <ToastProvider>
        <StructureEditor
          structure={fromWire(wireStructure({ weightSubsections: false }))}
          editable
          readOnlyReason="x"
          checkBody={check}
          saveBody={save}
        />
      </ToastProvider>,
    );
    expect(reveal()).toHaveAttribute("aria-expanded", "false");
  });
});

describe("a sentence about a row does not accuse a box", () => {
  it("marks a box that is not a weight and no other", async () => {
    const user = userEvent.setup();
    check.mockResolvedValue({
      ok: false,
      problems: [
        {
          code: "SECTIONS_TOTAL",
          severity: "BLOCKER",
          message: "The sections under Manager appraisal add up to 120%.",
          appraisal: "MANAGER",
        },
      ],
    });
    mount();
    await user.clear(
      weight("Core competencies, weight under Manager appraisal"),
    );
    await user.type(
      weight("Core competencies, weight under Manager appraisal"),
      "70",
    );
    await screen.findByText(
      "The sections under Manager appraisal add up to 120%.",
      undefined,
      settle,
    );
    /* The sentence is about the sum of the sections, which is no one box. */
    expect(weight("Manager appraisal, weight")).not.toHaveAttribute(
      "aria-invalid",
    );
    expect(
      weight("Core competencies, weight under Manager appraisal"),
    ).not.toHaveAttribute("aria-invalid");
    await user.clear(weight("Self appraisal, weight"));
    expect(weight("Self appraisal, weight")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
  });
});

describe("a closed list never hides what is wrong", () => {
  const aboutProblemSolving: ApiStructureProblem = {
    code: "SUBSECTION_NOT_ASKED",
    severity: "BLOCKER",
    message:
      "Problem solving is not asked of the manager, so it cannot have a weight here.",
    appraisal: "MANAGER",
    competencyId: SUB_IDS.problem,
  };
  const reveal = (section: string, under: number) =>
    screen.getAllByRole("button", { name: new RegExp(`Inside ${section}`) })[
      under
    ]!;

  it("holds the reveal open over a sentence about one of its subsections, under that subsection only", () => {
    mount({ weightSubsections: false, problems: [aboutProblemSolving] });
    expect(reveal("Core competencies", 0)).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    /* The same subsection under Self appraisal has nothing said about it. */
    expect(reveal("Core competencies", 1)).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    const sentence = screen.getByText(aboutProblemSolving.message);
    expect(sentence.closest("li")).toHaveTextContent("Problem solving");
    expect(screen.getAllByText(aboutProblemSolving.message)).toHaveLength(1);
  });

  it("says it under the section instead while the subsections are not shown at all", () => {
    mount({
      useSubsections: false,
      weightSubsections: false,
      problems: [aboutProblemSolving],
    });
    expect(screen.queryByRole("button", { name: /Inside / })).toBeNull();
    const sentence = screen.getByText(aboutProblemSolving.message);
    expect(sentence.closest("li")).toHaveTextContent("Core competencies");
  });

  it("lets the person close a reveal that has nothing wrong in it, and open it again", async () => {
    const user = userEvent.setup();
    mount({ weightSubsections: true });
    const first = reveal("Core competencies", 0);
    expect(first).toHaveAttribute("aria-expanded", "true");
    await user.click(first);
    expect(first).toHaveAttribute("aria-expanded", "false");
    await user.click(first);
    expect(first).toHaveAttribute("aria-expanded", "true");
  });

  it("will not close over a sentence, and the sentence is still there", async () => {
    const user = userEvent.setup();
    mount({ weightSubsections: true, problems: [aboutProblemSolving] });
    await user.click(reveal("Core competencies", 0));
    expect(reveal("Core competencies", 0)).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(screen.getByText(aboutProblemSolving.message)).toBeVisible();
  });
});

describe("Save opens only on an answer to the draft as it now stands", () => {
  it("says it is checking while the answer is on its way, and opens on an ok", async () => {
    const user = userEvent.setup();
    mount();
    await user.clear(weight("Self appraisal, weight"));
    await user.type(weight("Self appraisal, weight"), "30");
    expect(saveButton()).toBeDisabled();
    expect(screen.getByText("Checking the weights…")).toBeInTheDocument();
    await waitFor(() => expect(saveButton()).toBeEnabled(), settle);
    expect(screen.queryByText("Checking the weights…")).toBeNull();
  });

  it("asks once typing settles, not once per keystroke, with the whole set", async () => {
    const user = userEvent.setup();
    mount();
    await user.clear(weight("Self appraisal, weight"));
    await user.type(weight("Self appraisal, weight"), "25");
    await waitFor(() => expect(saveButton()).toBeEnabled(), settle);
    expect(check).toHaveBeenCalledTimes(1);
    const body = check.mock.calls[0]![0];
    expect(body.appraisals.SELF.weightBp).toBe(2500);
    expect(body.sections).toHaveLength(3);
  });

  it("shuts again the moment the draft moves on, until that draft has an answer", async () => {
    const user = userEvent.setup();
    mount();
    await user.clear(weight("Self appraisal, weight"));
    await user.type(weight("Self appraisal, weight"), "30");
    await waitFor(() => expect(saveButton()).toBeEnabled(), settle);
    await user.type(weight("Self appraisal, weight"), "{Backspace}5");
    /* The earlier answer is still in hand and is not an answer to this draft. */
    expect(saveButton()).toBeDisabled();
    await waitFor(() => expect(saveButton()).toBeEnabled(), settle);
    expect(check).toHaveBeenCalledTimes(2);
  });

  it("stays shut on a blocker, and shows the server's sentence under the row it is about", async () => {
    const user = userEvent.setup();
    const blocker: ApiStructureProblem = {
      code: "SECTIONS_TOTAL",
      severity: "BLOCKER",
      message:
        "The sections under Manager appraisal add up to 110%. Take off 10%.",
      appraisal: "MANAGER",
    };
    check.mockResolvedValue({ ok: false, problems: [blocker] });
    mount();
    await user.clear(
      weight("Core competencies, weight under Manager appraisal"),
    );
    await user.type(
      weight("Core competencies, weight under Manager appraisal"),
      "60",
    );
    const sentence = await screen.findByText(
      blocker.message,
      undefined,
      settle,
    );
    expect(saveButton()).toBeDisabled();
    expect(sentence.className).toMatch(/danger/);
    /* Under the Manager appraisal heading, not beside Save. */
    const section = screen.getByRole("region", { name: "Manager appraisal" });
    expect(section).toContainElement(sentence);
  });

  it("shows a sentence that names no row beside Save, as it came", async () => {
    const user = userEvent.setup();
    const total: ApiStructureProblem = {
      code: "APPRAISALS_TOTAL",
      severity: "BLOCKER",
      message:
        "The three appraisals add up to 110%. They have to make 100% exactly. Take off 10%.",
    };
    check.mockResolvedValue({ ok: false, problems: [total] });
    mount();
    await user.clear(weight("Self appraisal, weight"));
    await user.type(weight("Self appraisal, weight"), "30");
    const sentence = await screen.findByText(total.message, undefined, settle);
    expect(saveButton()).toBeDisabled();
    expect(saveButton().parentElement).toContainElement(sentence);
  });

  it("says a warning and leaves Save open, because only a blocker refuses", async () => {
    const user = userEvent.setup();
    const warning: ApiStructureProblem = {
      code: "NOTHING_COUNTS",
      severity: "WARNING",
      message:
        "Self appraisal is 20% of the score and nothing counts towards it.",
      appraisal: "SELF",
    };
    check.mockResolvedValue({ ok: true, problems: [warning] });
    mount();
    await user.clear(weight("Results, weight"));
    await user.type(weight("Results, weight"), "41");
    await user.clear(weight("Self appraisal, weight"));
    await user.type(weight("Self appraisal, weight"), "19");
    const sentence = await screen.findByText(
      warning.message,
      undefined,
      settle,
    );
    expect(sentence.className).toMatch(/warning/);
    expect(saveButton()).toBeEnabled();
  });

  it("does not ask while a box is not a weight, and says which", async () => {
    const user = userEvent.setup();
    mount();
    await user.clear(weight("Self appraisal, weight"));
    expect(screen.getByText("Enter a weight.")).toBeInTheDocument();
    expect(
      screen.getByText("Fix the boxes marked above first."),
    ).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
    await new Promise((resolve) => setTimeout(resolve, 700));
    expect(check).not.toHaveBeenCalled();
  });

  it("stays shut, and says nothing is known, when the check itself did not run", async () => {
    const user = userEvent.setup();
    check.mockRejectedValue(new ApiError(500, "server", "Something broke."));
    mount();
    await user.clear(weight("Self appraisal, weight"));
    await user.type(weight("Self appraisal, weight"), "30");
    expect(
      await screen.findByText(
        "The check did not run, so these weights cannot be saved yet.",
        undefined,
        settle,
      ),
    ).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
  });

  it("goes back to the server's check of what is saved once the draft is discarded", async () => {
    const user = userEvent.setup();
    const saved: ApiStructureProblem = {
      code: "NOTHING_COUNTS",
      severity: "WARNING",
      message: "SAVED WARNING",
      appraisal: "SELF",
    };
    mount({ problems: [saved] });
    expect(screen.getByText("SAVED WARNING")).toBeInTheDocument();
    await user.clear(weight("Self appraisal, weight"));
    await user.type(weight("Self appraisal, weight"), "30");
    /* A draft is judged on its own answer, not on what was saved. */
    await waitFor(() => expect(saveButton()).toBeEnabled(), settle);
    expect(screen.queryByText("SAVED WARNING")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Discard changes" }));
    expect(screen.getByText("SAVED WARNING")).toBeInTheDocument();
  });
});

describe("saving", () => {
  it("sends the whole set the check was asked about, tells the person, and starts clean", async () => {
    const user = userEvent.setup();
    const { structure } = mount();
    await user.clear(weight("Self appraisal, weight"));
    await user.type(weight("Self appraisal, weight"), "30");
    await waitFor(() => expect(saveButton()).toBeEnabled(), settle);
    await user.click(saveButton());
    expect(save).toHaveBeenCalledTimes(1);
    const sent = save.mock.calls[0]![0];
    expect(sent).toEqual(check.mock.calls.at(-1)![0]);
    expect(sent).toEqual(
      toBody(structure, { text: { "appraisal:SELF": "30" }, worked: {} }),
    );
    expect(await screen.findByText("Scoring saved")).toBeInTheDocument();
    expect(
      screen.getByText("Applies to the next period you start."),
    ).toBeInTheDocument();
    await waitFor(() => expect(saveButton()).toBeDisabled());
    expect(screen.getByText("Nothing has changed yet.")).toBeInTheDocument();
  });

  it("shows the server's refusal beside Save and keeps what was typed", async () => {
    const user = userEvent.setup();
    save.mockRejectedValue(
      new ApiError(
        422,
        "unprocessable",
        "The three appraisals add up to 110%. Take off 10%.",
      ),
    );
    mount();
    await user.clear(weight("Self appraisal, weight"));
    await user.type(weight("Self appraisal, weight"), "30");
    await waitFor(() => expect(saveButton()).toBeEnabled(), settle);
    await user.click(saveButton());
    expect(
      await screen.findByText(
        "The three appraisals add up to 110%. Take off 10%.",
      ),
    ).toBeInTheDocument();
    expect(weight("Self appraisal, weight").value).toBe("30");
    expect(screen.queryByText("Scoring saved")).toBeNull();
  });

  it("sends once, however many times Save is pressed while it is going", async () => {
    const user = userEvent.setup();
    let release!: (value: ApiScoringStructure) => void;
    save.mockImplementation(
      () => new Promise<ApiScoringStructure>((resolve) => (release = resolve)),
    );
    mount();
    await user.clear(weight("Self appraisal, weight"));
    await user.type(weight("Self appraisal, weight"), "30");
    await waitFor(() => expect(saveButton()).toBeEnabled(), settle);
    await user.click(saveButton());
    await user.click(saveButton());
    expect(save).toHaveBeenCalledTimes(1);
    release(wireStructure());
  });

  it("discards what was typed and what was chosen", async () => {
    const user = userEvent.setup();
    mount();
    await user.clear(weight("Self appraisal, weight"));
    await user.type(weight("Self appraisal, weight"), "30");
    await user.selectOptions(
      screen.getByRole("combobox", {
        name: "Manager appraisal, worked out from",
      }),
      "OVERALL_RATING",
    );
    await user.click(screen.getByRole("button", { name: "Discard changes" }));
    expect(weight("Self appraisal, weight").value).toBe("20");
    expect(
      screen.getByRole("combobox", {
        name: "Manager appraisal, worked out from",
      }),
    ).toHaveValue("QUESTIONS");
    expect(saveButton()).toBeDisabled();
  });

  it("clears the Save-time refusal as soon as the person changes something", async () => {
    const user = userEvent.setup();
    save.mockRejectedValue(new ApiError(422, "unprocessable", "A REFUSAL"));
    mount();
    await user.clear(weight("Self appraisal, weight"));
    await user.type(weight("Self appraisal, weight"), "30");
    await waitFor(() => expect(saveButton()).toBeEnabled(), settle);
    await user.click(saveButton());
    await screen.findByText("A REFUSAL");
    await user.type(weight("Self appraisal, weight"), "1");
    expect(screen.queryByText("A REFUSAL")).toBeNull();
  });
});

describe("a draft survives a re-read", () => {
  it("keeps what was typed when the same structure is handed over again", async () => {
    const user = userEvent.setup();
    const wire = wireStructure();
    const view = render(
      <ToastProvider>
        <StructureEditor
          structure={fromWire(wire)}
          editable
          readOnlyReason="x"
          checkBody={check}
          saveBody={save}
        />
      </ToastProvider>,
    );
    await user.clear(weight("Self appraisal, weight"));
    await user.type(weight("Self appraisal, weight"), "30");
    view.rerender(
      <ToastProvider>
        <StructureEditor
          structure={fromWire(wireStructure())}
          editable
          readOnlyReason="x"
          checkBody={check}
          saveBody={save}
        />
      </ToastProvider>,
    );
    expect(weight("Self appraisal, weight").value).toBe("30");
  });
});

describe("a reader who may not change it", () => {
  it("sees the values as text, with the reason, and no box, picker or Save", () => {
    mount({ allowed: false });
    expect(screen.queryAllByRole("spinbutton")).toHaveLength(0);
    expect(screen.queryAllByRole("combobox")).toHaveLength(0);
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    expect(
      screen.getByText("Only people who manage settings can change these."),
    ).toBeInTheDocument();
    expect(screen.getAllByText("40%").length).toBeGreaterThan(0);
  });

  it("still sees what the server said about what is saved", () => {
    mount({
      allowed: false,
      problems: [
        {
          code: "APPRAISALS_TOTAL",
          severity: "BLOCKER",
          message: "A SAVED SENTENCE",
        },
      ],
    });
    expect(screen.getByText("A SAVED SENTENCE")).toBeInTheDocument();
  });
});

describe("the conversion, until the first save", () => {
  const note: ApiConversionNote = {
    code: "LEADERSHIP_INSIDE_MANAGER",
    appraisal: "MANAGER",
    sectionIds: [SECTION_IDS.leadership],
    message: "LEADERSHIP NOTE",
  };

  it("puts the server's sentence behind a mark beside the row it is about", () => {
    mount({ notes: [note], origin: "converted" });
    const mark = screen.getByRole("button", { name: "LEADERSHIP NOTE" });
    const row = screen.getByText("Leadership").closest("li");
    expect(row).toContainElement(mark);
  });

  it("puts a note that names no row beside the total", () => {
    mount({
      notes: [{ code: "WEIGHT_NOT_CARRIED", message: "NOT CARRIED" }],
      origin: "converted",
    });
    const mark = screen.getByRole("button", { name: "NOT CARRIED" });
    expect(screen.getByText("Total").parentElement).toContainElement(mark);
  });

  it("draws no mark once the company has saved, because the server sends no notes", () => {
    mount({ origin: "edited", notes: [note] });
    expect(
      screen.queryByRole("button", { name: "LEADERSHIP NOTE" }),
    ).toBeNull();
  });
});

describe("names", () => {
  it("starts every control's name with the words beside it", () => {
    mount({ weightSubsections: true });
    for (const box of screen.getAllByRole("spinbutton")) {
      expect(box.getAttribute("aria-label")).toMatch(/, weight( under .+)?$/);
    }
    for (const pick of screen.getAllByRole("combobox")) {
      expect(pick.getAttribute("aria-label")).toMatch(/, worked out from$/);
    }
  });

  it("builds the body from the structure it was given, with nothing typed", () => {
    const wire = wireStructure();
    expect(
      toBody(fromWire(wire), EMPTY_DRAFT).sections.map((s) => s.sectionId),
    ).toEqual([
      SECTION_IDS.core,
      SECTION_IDS.behavioural,
      SECTION_IDS.leadership,
    ]);
    expect(SUB_IDS.problem).toBeTruthy();
  });
});

describe("Split evenly and Other questions", () => {
  it("shares the whole of a section over its subsections and takes Other questions down to nothing, as one change", async () => {
    const user = userEvent.setup();
    mount({ weightSubsections: true, zeroSubsections: true });
    const other = weight(
      "Other questions in Core competencies, weight under Manager appraisal",
    );
    await user.clear(other);
    await user.type(other, "40");
    await user.click(
      screen.getByRole("button", {
        name: "Split evenly, inside Core competencies under Manager appraisal",
      }),
    );
    expect(other.value).toBe("0");
    expect(
      weight("Problem solving, weight under Manager appraisal").value,
    ).toBe("50");
  });
});

describe("leaving a saved warning to the card below", () => {
  const WARNING =
    "Manager appraisal is 40% of the score and nothing counts towards it.";
  const BLOCKER = "The three appraisals add up to 110%. Take off 10%.";
  const problems: ApiStructureProblem[] = [
    {
      code: "NOTHING_COUNTS",
      severity: "WARNING",
      message: WARNING,
      appraisal: "MANAGER",
    },
    { code: "TOTAL", severity: "BLOCKER", message: BLOCKER },
  ];

  it("says a saved warning and a blocker where nothing is left to the card", () => {
    mount({ problems });
    expect(screen.getByText(WARNING)).toBeInTheDocument();
    expect(screen.getByText(BLOCKER)).toBeInTheDocument();
  });

  it("leaves the saved warning to the card, and still says a blocker", () => {
    mount({ problems, quiet: true });
    expect(screen.queryByText(WARNING)).toBeNull();
    expect(screen.getByText(BLOCKER)).toBeInTheDocument();
  });

  it("still says a warning about what has been typed, because the card cannot", async () => {
    const user = userEvent.setup();
    check.mockResolvedValue({
      ok: true,
      problems: [
        {
          code: "NOTHING_COUNTS",
          severity: "WARNING",
          message: WARNING,
          appraisal: "MANAGER",
        },
      ],
    });
    mount({ quiet: true });
    const box = weight("Self appraisal, weight");
    await user.clear(box);
    await user.type(box, "21");
    expect(
      await screen.findByText(WARNING, undefined, settle),
    ).toBeInTheDocument();
  });
});

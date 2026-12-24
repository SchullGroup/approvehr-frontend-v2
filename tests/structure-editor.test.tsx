import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/client";
import type {
  ApiConversionNote,
  ApiScoringStructure,
  ApiStructureBody,
  ApiStructureCheck,
  ApiStructureProblem,
} from "@/lib/api/performance";
import { StructureEditor } from "@/components/performance/structure-editor";
import { fromWire, toBody } from "@/lib/performance/structure";
import { SECTION_IDS, SUB_IDS, wireStructure } from "./structure-fixtures";

/**
 * The weights table: a line for each part, a line for what is inside it, one box a line, and a foot that
 * is there only when there is something to save.
 *
 * What is asserted is what a person can see and do, and above all **when a set is sent**. Nothing is sent
 * until every total is 100% and the server has said yes to the draft as it now stands; a warning does not
 * stop it and a blocker does. Every sentence the server sends is shown as it came.
 */

const check =
  vi.fn<
    (body: ApiStructureBody, signal: AbortSignal) => Promise<ApiStructureCheck>
  >();
const save = vi.fn<(body: ApiStructureBody) => Promise<ApiScoringStructure>>();
const ok: ApiStructureCheck = { ok: true, problems: [] };
const READ_ONLY = "Only people who manage settings can change these.";
const WHEN =
  "Applies to the next period you start. One that is running keeps the weights it started with.";

type Opts = Parameters<typeof wireStructure>[0] & {
  /** What the person may do, apart from what the server says. */
  allowed?: boolean;
  /** What the server sends for subsections the moment they are first weighted: every weight 0. */
  zeroSubsections?: boolean;
};

const wireOf = (opts: Opts) => {
  const wire = wireStructure(opts);
  if (opts.zeroSubsections)
    for (const appraisal of wire.appraisals)
      for (const section of appraisal.sections)
        for (const sub of section.subsections) sub.weightBp = 0;
  return wire;
};
const editor = (wire: ApiScoringStructure, allowed = true) => (
  <StructureEditor
    structure={fromWire(wire)}
    editable={allowed}
    readOnlyReason={READ_ONLY}
    checkBody={check}
    saveBody={save}
  />
);
const mount = (opts: Opts = {}) => {
  const wire = wireOf(opts);
  const view = render(editor(wire, opts.allowed ?? true));
  return { ...view, structure: fromWire(wire) };
};

const box = (name: string) =>
  screen.getByRole("spinbutton", { name }) as HTMLInputElement;
const noBox = (name: string | RegExp) =>
  expect(screen.queryByRole("spinbutton", { name })).toBeNull();
const type = async (name: string, value: string) => {
  await userEvent.clear(box(name));
  if (value !== "") await userEvent.type(box(name), value);
};
const line = (text: string) =>
  screen
    .getAllByRole("rowheader")
    .find((one) => one.textContent?.startsWith(text))!
    .closest("tr")!;
const button = (name: string) => screen.queryByRole("button", { name });
const press = (name: string) =>
  userEvent.click(screen.getByRole("button", { name }));
const settle = { timeout: 4000 };
const lastAsked = () => check.mock.calls.at(-1)![0];

beforeEach(() => {
  vi.resetAllMocks();
  check.mockResolvedValue(ok);
  save.mockResolvedValue(wireStructure());
});

describe("the table", () => {
  it("has each part, then what is inside it, in the server's order and names", () => {
    mount();
    expect(
      screen.getAllByRole("rowheader").map((one) => one.textContent),
    ).toEqual([
      "Results",
      "Objectives",
      "Tasks done",
      "Manager appraisal",
      "Core competencies",
      "Behavioural competencies",
      "LeadershipPeople who lead others only",
      "Self-appraisal",
      "Core competencies",
      "Behavioural competencies",
    ]);
  });

  it("gives every line one box, showing what is saved, and names each with the words beside it", () => {
    mount();
    expect(box("Results, weight").value).toBe("40");
    expect(box("Manager appraisal, weight").value).toBe("40");
    expect(box("Self-appraisal, weight").value).toBe("20");
    expect(box("Objectives, weight under Results").value).toBe("70");
    expect(box("Tasks done, weight under Results").value).toBe("30");
    /* The same section has its own weight under each part it is asked under. */
    expect(box("Core competencies, weight under Manager appraisal").value).toBe(
      "50",
    );
    expect(box("Core competencies, weight under Self-appraisal").value).toBe(
      "60",
    );
    noBox("Leadership, weight under Self-appraisal");
    expect(screen.queryAllByRole("combobox")).toHaveLength(0);
  });

  it("drops the Tasks done line, and says why, while Projects is off", () => {
    mount({ tasksAvailable: false });
    noBox(/Tasks done/);
    expect(
      screen.getByText(
        /Tasks done is not counted while Projects is switched off/,
      ),
    ).toBeInTheDocument();
  });

  it("lists nothing under a part weighted at nothing until a weight is typed for it", async () => {
    mount({ weights: { RESULTS: 6000, MANAGER: 4000, SELF: 0 } });
    noBox("Core competencies, weight under Self-appraisal");
    await type("Self-appraisal, weight", "20");
    expect(
      box("Core competencies, weight under Self-appraisal"),
    ).toBeInTheDocument();
  });

  it("keeps what is under a part that counts while its box is cleared to be retyped", async () => {
    mount();
    await userEvent.clear(box("Self-appraisal, weight"));
    expect(
      box("Core competencies, weight under Self-appraisal"),
    ).toBeInTheDocument();
  });
});

describe("what is inside a section", () => {
  it("has no line of its own while subsections count equally, or are not in use", () => {
    const first = mount({ weightSubsections: false });
    expect(screen.queryByText("Problem solving")).toBeNull();
    noBox(/Other questions/);
    first.unmount();
    mount({ useSubsections: false, weightSubsections: false });
    expect(screen.queryByText("Problem solving")).toBeNull();
  });

  it("has a line and a box each while they are weighted, and one for the other questions", () => {
    mount({ weightSubsections: true });
    expect(box("Problem solving, weight under Manager appraisal").value).toBe(
      "50",
    );
    expect(box("Technical craft, weight under Self-appraisal").value).toBe(
      "50",
    );
    expect(
      box("Other questions in Core competencies, weight under Self-appraisal")
        .value,
    ).toBe("0");
  });

  it("says one answered in words is never scored, and gives it no box", () => {
    mount({ weightSubsections: true });
    expect(
      screen.getAllByText("Answered in words, so it is never scored.").length,
    ).toBeGreaterThan(0);
    noBox(/Comments/);
  });

  it("sends what is typed for the other questions, for that section under that part only", async () => {
    mount({ weightSubsections: true });
    await type("Problem solving, weight under Manager appraisal", "25");
    await type(
      "Other questions in Core competencies, weight under Manager appraisal",
      "25",
    );
    await waitFor(() => expect(check).toHaveBeenCalled(), settle);
    const section = lastAsked().sections.find(
      (one) => one.sectionId === SECTION_IDS.core,
    )!;
    expect(section.weights.MANAGER?.otherQuestionsBp).toBe(2500);
    expect(section.weights.SELF?.otherQuestionsBp).toBe(0);
  });
});

describe("Split evenly", () => {
  const split = (section: string, under: string) =>
    press(`Split evenly, inside ${section} under ${under}`);

  it("shares a section over what is scored in it, takes the other questions to nothing, and leaves the other part alone", async () => {
    mount({ weightSubsections: true });
    const other =
      "Other questions in Core competencies, weight under Manager appraisal";
    await type(other, "40");
    await type("Problem solving, weight under Manager appraisal", "10");
    await type("Problem solving, weight under Self-appraisal", "70");
    await type("Technical craft, weight under Self-appraisal", "30");
    await split("Core competencies", "Manager appraisal");
    expect(box(other).value).toBe("0");
    expect(box("Problem solving, weight under Self-appraisal").value).toBe(
      "70",
    );
    await waitFor(() => expect(check).toHaveBeenCalled(), settle);
    expect(
      lastAsked().sections[0]!.subsections.map((one) => one.weights.MANAGER),
    ).toEqual([5000, 5000]);
  });

  it("gives all of a section to its one scored subsection, and none to one answered in words", async () => {
    mount({ weightSubsections: true, zeroSubsections: true });
    await split("Behavioural competencies", "Manager appraisal");
    expect(box("Collaboration, weight under Manager appraisal").value).toBe(
      "100",
    );
    noBox(/Comments/);
  });

  it("is not offered while they count equally, or to a reader", () => {
    const first = mount({ weightSubsections: false });
    expect(screen.queryByRole("button", { name: /Split evenly/ })).toBeNull();
    first.unmount();
    mount({ weightSubsections: true, allowed: false });
    expect(screen.queryByRole("button", { name: /Split evenly/ })).toBeNull();
  });
});

describe("the foot", () => {
  it("is not there while there is nothing to save", async () => {
    mount();
    expect(button("Save")).toBeNull();
    expect(button("Discard")).toBeNull();
    expect(check).not.toHaveBeenCalled();
    await type("Results, weight", "45");
    expect(button("Save")).not.toBeNull();
    expect(button("Discard")).not.toBeNull();
    /* Which periods it reaches, before the press. */
    expect(screen.getByText(WHEN)).toBeInTheDocument();
    /* Typed back to what is saved is nothing to save. */
    await type("Results, weight", "40");
    expect(button("Save")).toBeNull();
  });

  it("says what is left to give out, or how much is too much, and nothing at 100%", async () => {
    mount();
    await type("Results, weight", "35");
    expect(screen.getByText("5% left to give out")).toBeInTheDocument();
    await type("Results, weight", "50");
    expect(screen.getByText("10% too much")).toBeInTheDocument();
    await type("Self-appraisal, weight", "10");
    expect(screen.queryByText(/too much|left to give out/)).toBeNull();
  });

  it("says where, for a total that is inside something", async () => {
    mount({ weightSubsections: true });
    await type("Leadership, weight under Manager appraisal", "15");
    expect(
      screen.getByText("Manager appraisal: 5% left to give out"),
    ).toBeInTheDocument();
    await type("Leadership, weight under Manager appraisal", "20");
    await type("Problem solving, weight under Self-appraisal", "60");
    expect(
      screen.getByText("Core competencies under Self-appraisal: 10% too much"),
    ).toBeInTheDocument();
  });

  it("discards what was typed", async () => {
    mount();
    await type("Self-appraisal, weight", "30");
    await press("Discard");
    expect(box("Self-appraisal, weight").value).toBe("20");
    expect(button("Save")).toBeNull();
  });
});

describe("a set that is not 100% is never sent", () => {
  it("goes to the first box of the total that is off when Save is pressed, and asks nobody", async () => {
    mount();
    await type("Leadership, weight under Manager appraisal", "10");
    await press("Save");
    expect(
      box("Core competencies, weight under Manager appraisal"),
    ).toHaveFocus();
    await new Promise((resolve) => setTimeout(resolve, 700));
    expect(check).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
    /* The total is what is wrong, and that is no one box. */
    for (const one of screen.getAllByRole("spinbutton"))
      expect(one).not.toHaveAttribute("aria-invalid");
  });

  it("marks an empty box only once Save is pressed, and then goes to it", async () => {
    mount();
    await type("Self-appraisal, weight", "");
    expect(screen.queryByText("Enter a weight.")).toBeNull();
    expect(screen.getByText("20% left to give out")).toBeInTheDocument();
    await press("Save");
    expect(screen.getByText("Enter a weight.")).toBeInTheDocument();
    expect(box("Self-appraisal, weight")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(box("Self-appraisal, weight")).toHaveFocus();
    expect(check).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  });

  it("marks a figure that is not a weight at once", async () => {
    mount();
    await type("Self-appraisal, weight", "150");
    expect(box("Self-appraisal, weight")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(box("Results, weight")).not.toHaveAttribute("aria-invalid");
  });
});

describe("the server has the last word", () => {
  const rebalance = async () => {
    await type("Results, weight", "30");
    await type("Self-appraisal, weight", "30");
  };

  it("is asked once typing settles, not at every key, with the whole set", async () => {
    mount();
    await rebalance();
    await waitFor(() => expect(check).toHaveBeenCalled(), settle);
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(check).toHaveBeenCalledTimes(1);
    expect(lastAsked().appraisals.SELF.weightBp).toBe(3000);
    expect(lastAsked().sections).toHaveLength(3);
  });

  it("asks at the press when there is no answer yet, and saves the very set it asked about, once", async () => {
    const { structure } = mount();
    await rebalance();
    await press("Save");
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1), settle);
    const sent = save.mock.calls[0]![0];
    expect(sent).toEqual(lastAsked());
    expect(sent).toEqual(
      toBody(structure, {
        text: { "appraisal:RESULTS": "30", "appraisal:SELF": "30" },
        worked: {},
      }),
    );
    /* Quietly: the weights on the page are the answer. */
    expect(await screen.findByText("Saved")).toBeInTheDocument();
    expect(button("Save")).toBeNull();
  });

  it("sends once, however many times Save is pressed while it is going", async () => {
    let release!: (value: ApiScoringStructure) => void;
    save.mockImplementation(
      () => new Promise<ApiScoringStructure>((resolve) => (release = resolve)),
    );
    mount();
    await rebalance();
    await press("Save");
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1), settle);
    await userEvent.click(screen.getByRole("button", { name: /Save/ }));
    expect(save).toHaveBeenCalledTimes(1);
    release(wireStructure());
  });

  it("does not take an answer about an earlier draft as an answer to this one", async () => {
    const blocker: ApiStructureProblem = {
      code: "SUBSECTION_NOT_ASKED",
      severity: "BLOCKER",
      message: "NOT THIS SET",
      appraisal: "SELF",
    };
    mount();
    await rebalance();
    await waitFor(() => expect(check).toHaveBeenCalledTimes(1), settle);
    /* An ok is in hand. The next draft is one the server refuses. */
    check.mockResolvedValue({ ok: false, problems: [blocker] });
    await type("Results, weight", "20");
    await type("Self-appraisal, weight", "40");
    await press("Save");
    expect(
      (await screen.findAllByText("NOT THIS SET", undefined, settle)).length,
    ).toBe(1);
    expect(save).not.toHaveBeenCalled();
    expect(lastAsked().appraisals.SELF.weightBp).toBe(4000);
  });

  it("does not save over a blocker, and says it under the line it is about, as it came", async () => {
    const blocker: ApiStructureProblem = {
      code: "SECTION_NOT_ASKED",
      severity: "BLOCKER",
      message: "The self-appraisal cannot have a weight here.",
      appraisal: "SELF",
    };
    check.mockResolvedValue({ ok: false, problems: [blocker] });
    mount();
    await rebalance();
    await press("Save");
    const said = await screen.findByText(blocker.message, undefined, settle);
    expect(line("Self-appraisal")).toContainElement(said);
    expect(save).not.toHaveBeenCalled();
    expect(box("Self-appraisal, weight").value).toBe("30");
  });

  it("says a sentence that names no line beside Save", async () => {
    check.mockResolvedValue({
      ok: false,
      problems: [
        { code: "OTHER", severity: "BLOCKER", message: "A LOOSE SENTENCE" },
      ],
    });
    mount();
    await rebalance();
    const said = await screen.findByText("A LOOSE SENTENCE", undefined, settle);
    expect(said.closest("tr")).toBeNull();
  });

  it("says a warning and saves all the same, because only a blocker refuses", async () => {
    const warning: ApiStructureProblem = {
      code: "NOTHING_COUNTS",
      severity: "WARNING",
      message:
        "The self-appraisal is 30% of the score and nothing counts towards it.",
      appraisal: "SELF",
    };
    check.mockResolvedValue({ ok: true, problems: [warning] });
    mount();
    await rebalance();
    expect(
      await screen.findByText(warning.message, undefined, settle),
    ).toBeInTheDocument();
    await press("Save");
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1), settle);
  });

  it("saves nothing, and says so, when the check itself did not run", async () => {
    check.mockRejectedValue(new ApiError(500, "server", "Something broke."));
    mount();
    await rebalance();
    expect(
      await screen.findByText(
        "The check did not run, so these weights cannot be saved yet.",
        undefined,
        settle,
      ),
    ).toBeInTheDocument();
    await press("Save");
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(save).not.toHaveBeenCalled();
  });

  it("shows the refusal of a save beside Save, keeps what was typed, and clears it at the next change", async () => {
    save.mockRejectedValue(new ApiError(422, "unprocessable", "A REFUSAL"));
    mount();
    await rebalance();
    await press("Save");
    expect(await screen.findByRole("alert")).toHaveTextContent("A REFUSAL");
    expect(box("Self-appraisal, weight").value).toBe("30");
    expect(screen.queryByText("Saved")).toBeNull();
    await userEvent.type(box("Self-appraisal, weight"), "1");
    expect(screen.queryByText("A REFUSAL")).toBeNull();
  });

  it("judges a draft on its own answer, and goes back to what is saved once it is discarded", async () => {
    mount({
      problems: [
        {
          code: "NOTHING_COUNTS",
          severity: "WARNING",
          message: "SAVED WARNING",
          appraisal: "SELF",
        },
      ],
    });
    expect(screen.getByText("SAVED WARNING")).toBeInTheDocument();
    await rebalance();
    expect(screen.queryByText("SAVED WARNING")).toBeNull();
    await press("Discard");
    expect(screen.getByText("SAVED WARNING")).toBeInTheDocument();
  });

  it("keeps what was typed when the weights are read again", async () => {
    const view = mount();
    await type("Self-appraisal, weight", "30");
    view.rerender(editor(wireStructure()));
    expect(box("Self-appraisal, weight").value).toBe("30");
  });
});

describe("what is wrong is never hidden", () => {
  const about: ApiStructureProblem = {
    code: "SUBSECTION_NOT_ASKED",
    severity: "BLOCKER",
    message:
      "Problem solving is not asked of the employee, so it cannot have a weight here.",
    appraisal: "SELF",
    competencyId: SUB_IDS.problem,
  };

  it("lists what is under a part weighted at nothing when something in it is wrong", () => {
    mount({
      weights: { RESULTS: 6000, MANAGER: 4000, SELF: 0 },
      weightSubsections: true,
      problems: [about],
    });
    const said = screen.getByText(about.message);
    expect(said.closest("tr")).toHaveTextContent("Problem solving");
    expect(
      box("Problem solving, weight under Self-appraisal"),
    ).toBeInTheDocument();
  });

  it("says it under the section, once, where the subsection has no line of its own", () => {
    mount({ weightSubsections: false, problems: [about] });
    const said = screen.getAllByText(about.message);
    expect(said).toHaveLength(1);
    expect(said[0]!.closest("tr")).toHaveTextContent("Core competencies");
  });
});

describe("a reader who may not change it", () => {
  it("sees the values as text, with the reason, and no box or Save", () => {
    mount({ allowed: false, weightSubsections: true });
    expect(screen.queryAllByRole("spinbutton")).toHaveLength(0);
    expect(button("Save")).toBeNull();
    expect(screen.getByText(READ_ONLY)).toBeInTheDocument();
    expect(line("Results")).toHaveTextContent("40%");
    expect(screen.getAllByText("Other questions").length).toBeGreaterThan(0);
  });

  it("reads a part with no weight as not counted, never 0%", () => {
    mount({
      allowed: false,
      weights: { RESULTS: 6000, MANAGER: 4000, SELF: 0 },
    });
    expect(line("Self-appraisal")).toHaveTextContent("Not counted");
    expect(screen.queryByText("0%")).toBeNull();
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

  it("puts the server's sentence behind a mark beside the line it is about", () => {
    mount({ notes: [note], origin: "converted" });
    expect(
      within(line("Leadership")).getByRole("button", {
        name: "LEADERSHIP NOTE",
      }),
    ).toBeInTheDocument();
  });

  it("says one that names no line above the table", () => {
    mount({
      notes: [{ code: "WEIGHT_NOT_CARRIED", message: "NOT CARRIED" }],
      origin: "converted",
    });
    expect(screen.getByText("NOT CARRIED")).toBeInTheDocument();
  });

  it("draws no mark once the company has saved, because the server sends no notes", () => {
    mount({ origin: "edited", notes: [note] });
    expect(button("LEADERSHIP NOTE")).toBeNull();
  });
});

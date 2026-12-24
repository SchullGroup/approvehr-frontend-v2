import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  ApiScoringStructure,
  ApiStructureBody,
  ApiStructureCheck,
} from "@/lib/api/performance";
import { StructureEditor } from "@/components/performance/structure-editor";
import { fromWire } from "@/lib/performance/structure";
import {
  UNDER_OVERALL_RATING,
  appraisalDecides,
} from "@/lib/performance/structure-wording";
import { SECTION_IDS, wireStructure } from "./structure-fixtures";

/**
 * What a part, a section or a competency is worked out from: its questions, or its overall rating.
 *
 * It is not a weight, so it is not in the table. Pressing a name opens it, and the choice is saved with
 * the weights. What is asserted: one value for a section and for a competency whichever part it was opened
 * from; what is under a line worked out from its overall rating is not weighed, and the table says why; a
 * section's own choice is shut while its part decides; and a server that sends no options draws no picker,
 * because absent is not "its questions".
 */

const check =
  vi.fn<
    (body: ApiStructureBody, signal: AbortSignal) => Promise<ApiStructureCheck>
  >();
const save = vi.fn<(body: ApiStructureBody) => Promise<ApiScoringStructure>>();

type Opts = Parameters<typeof wireStructure>[0] & {
  /** What the server sends for each section's options: both, or none (an older server). */
  offered?: boolean;
  /** Sections already worked out from their overall rating when the page opens. */
  overall?: string[];
  /** A part already worked out from its overall rating. */
  partOverall?: "MANAGER" | "SELF";
  allowed?: boolean;
  /** A department's: shown, not chosen. */
  locked?: boolean;
};

const mount = (opts: Opts = {}) => {
  const wire = wireStructure(opts);
  for (const appraisal of wire.appraisals) {
    if (appraisal.appraisal === opts.partOverall)
      appraisal.workedOutFrom = "OVERALL_RATING";
    for (const section of appraisal.sections) {
      if (opts.offered !== false)
        section.workedOutFromOptions = ["QUESTIONS", "OVERALL_RATING"];
      if (opts.overall?.includes(section.sectionId))
        section.workedOutFrom = "OVERALL_RATING";
    }
  }
  return render(
    <StructureEditor
      structure={fromWire(wire)}
      editable={opts.allowed ?? true}
      readOnlyReason="Only people who manage settings can change these."
      checkBody={check}
      saveBody={save}
      {...(opts.locked ? { workedLocked: true } : {})}
    />,
  );
};

const settle = { timeout: 4000 };
/** The pop-up behind a name. `under` 1 is the second place a section is listed. */
const look = async (name: string, under = 0) => {
  await userEvent.click(screen.getAllByRole("button", { name })[under]!);
  return screen.findByRole("dialog");
};
const done = async () => {
  await userEvent.click(screen.getByRole("button", { name: "Done" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
};
const picker = (name: string) =>
  within(screen.getByRole("dialog")).getByRole("combobox", {
    name: `${name}, worked out from`,
  });
const box = (name: string | RegExp) =>
  screen.queryByRole("spinbutton", { name });
const sent = (id: string) =>
  check.mock.calls.at(-1)![0].sections.find((one) => one.sectionId === id)!;

beforeEach(() => {
  vi.resetAllMocks();
  check.mockResolvedValue({ ok: true, problems: [] });
  save.mockResolvedValue(wireStructure());
});

describe("the choice", () => {
  it("is behind the name of a part and of a section, and not behind Results, which has none", async () => {
    mount();
    expect(screen.queryByRole("button", { name: "Results" })).toBeNull();
    await look("Manager appraisal");
    expect(picker("Manager appraisal")).toHaveValue("QUESTIONS");
    expect(
      within(picker("Manager appraisal"))
        .getAllByRole("option")
        .map((one) => one.textContent),
    ).toEqual(["Its questions", "Its overall rating"]);
    await done();
    await look("Leadership");
    expect(picker("Leadership")).toHaveValue("QUESTIONS");
  });

  it("has one value for a section, so a choice under one part shows under the other", async () => {
    mount();
    await look("Core competencies", 0);
    await userEvent.selectOptions(
      picker("Core competencies"),
      "OVERALL_RATING",
    );
    await done();
    expect(
      screen.getAllByText("Worked out from its overall rating"),
    ).toHaveLength(2);
    await look("Core competencies", 1);
    expect(picker("Core competencies")).toHaveValue("OVERALL_RATING");
  });

  it("has one for each competency too, and none for one answered in words", async () => {
    mount();
    const dialog = await look("Behavioural competencies");
    expect(picker("Collaboration")).toHaveValue("OVERALL_RATING");
    expect(
      within(dialog).queryByRole("combobox", { name: /Comments/ }),
    ).toBeNull();
    expect(dialog).toHaveTextContent(
      "Answered in words, so it is never scored.",
    );
    await userEvent.selectOptions(picker("Collaboration"), "QUESTIONS");
    await done();
    await waitFor(() => expect(check).toHaveBeenCalled(), settle);
    expect(sent(SECTION_IDS.behavioural).subsections[0]!.workedOutFrom).toBe(
      "QUESTIONS",
    );
  });

  it("draws no picker where the server sends no options: absent is not its questions", async () => {
    mount({ offered: false });
    const dialog = await look("Core competencies");
    expect(dialog).not.toHaveTextContent("Worked out from");
    expect(
      within(dialog).queryByRole("combobox", { name: /^Core competencies/ }),
    ).toBeNull();
    await done();
    /* With nothing in it either, there is nothing to open. */
    expect(screen.queryByRole("button", { name: "Leadership" })).toBeNull();
    await look("Manager appraisal");
    expect(picker("Manager appraisal")).toBeInTheDocument();
  });

  it("is words for somebody who may not change it, and for a department", async () => {
    const first = mount({ allowed: false, overall: [SECTION_IDS.core] });
    const dialog = await look("Core competencies");
    expect(within(dialog).queryAllByRole("combobox")).toHaveLength(0);
    expect(dialog).toHaveTextContent("Its overall rating");
    first.unmount();
    mount({ locked: true });
    expect(
      within(await look("Manager appraisal")).queryAllByRole("combobox"),
    ).toHaveLength(0);
  });
});

describe("what is sent", () => {
  it("saves the choice with the weights, and leaves every weight as it was", async () => {
    mount();
    await look("Core competencies");
    await userEvent.selectOptions(
      picker("Core competencies"),
      "OVERALL_RATING",
    );
    await done();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1), settle);
    const core = save.mock.calls[0]![0].sections.find(
      (one) => one.sectionId === SECTION_IDS.core,
    )!;
    expect(core.workedOutFrom).toBe("OVERALL_RATING");
    expect(core.weights.MANAGER?.weightBp).toBe(5000);
    expect(core.weights.SELF?.weightBp).toBe(6000);
    expect(
      save.mock.calls[0]![0].sections.find(
        (one) => one.sectionId === SECTION_IDS.behavioural,
      )!.workedOutFrom,
    ).toBe("QUESTIONS");
  });

  it("is nothing to save once it is chosen back", async () => {
    mount();
    await look("Core competencies");
    const pick = picker("Core competencies");
    await userEvent.selectOptions(pick, "OVERALL_RATING");
    await userEvent.selectOptions(pick, "QUESTIONS");
    await done();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  });
});

describe("under a line worked out from its overall rating", () => {
  it("weighs nothing, says why, and keeps the section's own weight open", async () => {
    mount({ overall: [SECTION_IDS.core], weightSubsections: true });
    expect(box(/Problem solving/)).toBeNull();
    expect(box(/Other questions in Core/)).toBeNull();
    expect(
      screen.queryByRole("button", { name: /Split evenly, inside Core/ }),
    ).toBeNull();
    expect(
      box("Core competencies, weight under Manager appraisal"),
    ).toBeEnabled();
    /* The section beside it is as it was. */
    expect(
      box("Collaboration, weight under Manager appraisal"),
    ).toBeInTheDocument();
    const dialog = await look("Core competencies");
    expect(dialog).toHaveTextContent(UNDER_OVERALL_RATING);
    expect(
      within(dialog).queryByRole("combobox", { name: /Problem solving/ }),
    ).toBeNull();
  });

  it("does not hold a save to a total that no longer decides anything", async () => {
    mount({ weightSubsections: true });
    await userEvent.clear(
      box("Problem solving, weight under Manager appraisal")!,
    );
    await userEvent.type(
      box("Problem solving, weight under Manager appraisal")!,
      "10",
    );
    expect(screen.getByText(/left to give out/)).toBeInTheDocument();
    await look("Core competencies");
    await userEvent.selectOptions(
      picker("Core competencies"),
      "OVERALL_RATING",
    );
    await done();
    expect(screen.queryByText(/left to give out/)).toBeNull();
  });
});

describe("a part worked out from its overall rating", () => {
  it("decides for everything in it: nothing is listed under it, and the reason is said once", () => {
    mount({ partOverall: "MANAGER" });
    expect(box("Core competencies, weight under Manager appraisal")).toBeNull();
    expect(
      screen.getAllByText(appraisalDecides("Manager appraisal")),
    ).toHaveLength(1);
    expect(
      box("Core competencies, weight under Self-appraisal"),
    ).toBeInTheDocument();
  });

  it("leaves a section's own choice open from the other part", async () => {
    mount({ partOverall: "MANAGER" });
    await look("Core competencies");
    expect(picker("Core competencies")).toBeEnabled();
  });
});

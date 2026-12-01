import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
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
 * A section can be worked out from its overall rating (Phase 4c), as an appraisal and a subsection
 * already could.
 *
 * What is asserted is what a person can see and do: a two-way picker on every section, one value for
 * a section whichever appraisal it is listed under, everything under a section that is worked out from
 * its overall rating greyed with the reason beside it, a section's own picker greyed while its
 * appraisal decides, and what is sent. A server that sends no options for a section draws no picker at
 * all: absent is not "its questions".
 */

const check =
  vi.fn<
    (body: ApiStructureBody, signal: AbortSignal) => Promise<ApiStructureCheck>
  >();
const save = vi.fn<(body: ApiStructureBody) => Promise<ApiScoringStructure>>();
const ok: ApiStructureCheck = { ok: true, problems: [] };

type Opts = Parameters<typeof wireStructure>[0] & {
  /** What the server sends for each section's options: both, or none (an older server). */
  offered?: boolean;
  /** Sections already worked out from their overall rating when the page opens. */
  overall?: string[];
  /** An appraisal already worked out from its overall rating. */
  appraisalOverall?: "MANAGER" | "SELF";
  allowed?: boolean;
};

const mount = (opts: Opts = {}) => {
  const wire = wireStructure(opts);
  for (const appraisal of wire.appraisals) {
    if (appraisal.appraisal === opts.appraisalOverall)
      appraisal.workedOutFrom = "OVERALL_RATING";
    for (const section of appraisal.sections) {
      if (opts.offered !== false)
        section.workedOutFromOptions = ["QUESTIONS", "OVERALL_RATING"];
      if (opts.overall?.includes(section.sectionId))
        section.workedOutFrom = "OVERALL_RATING";
    }
  }
  const view = render(
    <ToastProvider>
      <StructureEditor
        structure={fromWire(wire)}
        editable={opts.allowed ?? true}
        readOnlyReason="Only people who manage settings can change these."
        checkBody={check}
        saveBody={save}
      />
    </ToastProvider>,
  );
  return { ...view, wire };
};

const picker = (section: string, under?: boolean) => {
  const all = screen.queryAllByRole("combobox", {
    name: `${section}, worked out from`,
  });
  return under === undefined ? all : [all[under ? 1 : 0]];
};
const weight = (name: string) =>
  screen.getByRole("spinbutton", { name }) as HTMLInputElement;
const settle = { timeout: 4000 };

beforeEach(() => {
  vi.resetAllMocks();
  check.mockResolvedValue(ok);
  save.mockResolvedValue(wireStructure());
});

describe("the picker on a section", () => {
  it("is a two-way picker, Its questions or Its overall rating, on what the server says is saved", () => {
    mount();
    const boxes = picker("Core competencies");
    expect(boxes).toHaveLength(2);
    for (const box of boxes) {
      expect(box).toHaveValue("QUESTIONS");
      expect(
        within(box)
          .getAllByRole("option")
          .map((one) => one.textContent),
      ).toEqual(["Its questions", "Its overall rating"]);
    }
  });

  it("is under every appraisal the section is listed under, and Leadership has one under Manager appraisal only", () => {
    mount();
    expect(picker("Core competencies")).toHaveLength(2);
    expect(picker("Behavioural competencies")).toHaveLength(2);
    expect(picker("Leadership")).toHaveLength(1);
  });

  it("opens on Its overall rating for a section that is saved that way", () => {
    mount({ overall: [SECTION_IDS.behavioural] });
    for (const box of picker("Behavioural competencies")) {
      expect(box).toHaveValue("OVERALL_RATING");
    }
    for (const box of picker("Core competencies")) {
      expect(box).toHaveValue("QUESTIONS");
    }
  });

  it("draws none where the server sends no options for a section: absent is not its questions", () => {
    mount({ offered: false });
    expect(picker("Core competencies")).toHaveLength(0);
    expect(picker("Behavioural competencies")).toHaveLength(0);
    /* The appraisals still have theirs. */
    expect(
      screen.getByRole("combobox", {
        name: "Manager appraisal, worked out from",
      }),
    ).toBeInTheDocument();
  });

  it("is plain words for somebody who may not change it", () => {
    mount({ allowed: false, overall: [SECTION_IDS.core] });
    expect(picker("Core competencies")).toHaveLength(0);
    expect(screen.getAllByText("Its overall rating").length).toBeGreaterThan(0);
  });

  it("has one value for a section, so a choice under one appraisal shows under the other", async () => {
    const user = userEvent.setup();
    mount();
    const boxes = picker("Core competencies");
    await user.selectOptions(boxes[0]!, "OVERALL_RATING");
    expect(boxes[0]).toHaveValue("OVERALL_RATING");
    expect(boxes[1]).toHaveValue("OVERALL_RATING");
  });
});

describe("what is sent", () => {
  it("asks the server about the draft with the section's choice, once, under its id", async () => {
    const user = userEvent.setup();
    mount();
    await user.selectOptions(picker("Core competencies")[0]!, "OVERALL_RATING");
    await waitFor(() => expect(check).toHaveBeenCalled(), settle);
    const body = check.mock.calls.at(-1)![0];
    const core = body.sections.find(
      (section) => section.sectionId === SECTION_IDS.core,
    )!;
    expect(core.workedOutFrom).toBe("OVERALL_RATING");
    const behavioural = body.sections.find(
      (section) => section.sectionId === SECTION_IDS.behavioural,
    )!;
    expect(behavioural.workedOutFrom).toBe("QUESTIONS");
  });

  it("saves it, and leaves every weight as it was", async () => {
    const user = userEvent.setup();
    mount();
    await user.selectOptions(picker("Core competencies")[0]!, "OVERALL_RATING");
    await waitFor(
      () => expect(screen.getByRole("button", { name: "Save" })).toBeEnabled(),
      settle,
    );
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    const body = save.mock.calls[0]![0];
    const core = body.sections.find(
      (section) => section.sectionId === SECTION_IDS.core,
    )!;
    expect(core.workedOutFrom).toBe("OVERALL_RATING");
    expect(core.weights.MANAGER?.weightBp).toBe(5000);
    expect(core.weights.SELF?.weightBp).toBe(6000);
  });

  it("is nothing to save once it is chosen back", async () => {
    const user = userEvent.setup();
    mount();
    const box = picker("Core competencies")[0]!;
    await user.selectOptions(box, "OVERALL_RATING");
    await user.selectOptions(box, "QUESTIONS");
    expect(screen.getByText("Nothing has changed yet.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("sends a section's saved choice back unchanged when nothing was touched", async () => {
    const user = userEvent.setup();
    mount({ overall: [SECTION_IDS.behavioural], weightSubsections: true });
    await user.clear(weight("Problem solving, weight under Manager appraisal"));
    await user.type(
      weight("Problem solving, weight under Manager appraisal"),
      "60",
    );
    await waitFor(() => expect(check).toHaveBeenCalled(), settle);
    const body = check.mock.calls.at(-1)![0];
    expect(
      body.sections.find((s) => s.sectionId === SECTION_IDS.behavioural)!
        .workedOutFrom,
    ).toBe("OVERALL_RATING");
  });
});

describe("everything under a section worked out from its overall rating", () => {
  it("greys its subsections' pickers and weights, and says why once, beside the section", () => {
    mount({
      overall: [SECTION_IDS.core],
      weightSubsections: true,
    });
    for (const box of screen.getAllByRole("combobox", {
      name: "Problem solving, worked out from",
    })) {
      expect(box).toBeDisabled();
    }
    expect(
      weight("Problem solving, weight under Manager appraisal"),
    ).toBeDisabled();
    expect(
      weight("Technical craft, weight under Self appraisal"),
    ).toBeDisabled();
    /* The reason, once for each place the section is listed: under Manager and under Self appraisal. */
    expect(screen.getAllByText(UNDER_OVERALL_RATING)).toHaveLength(2);
  });

  it("leaves a section that is worked out from its questions as it was", () => {
    mount({ overall: [SECTION_IDS.core], weightSubsections: true });
    expect(
      screen.getAllByRole("combobox", {
        name: "Collaboration, worked out from",
      })[0],
    ).toBeEnabled();
    expect(
      weight("Collaboration, weight under Manager appraisal"),
    ).toBeEnabled();
  });

  it("greys them the moment it is chosen, and frees them when it is chosen back", async () => {
    const user = userEvent.setup();
    mount({ weightSubsections: true });
    expect(
      weight("Problem solving, weight under Manager appraisal"),
    ).toBeEnabled();
    const box = picker("Core competencies")[0]!;
    await user.selectOptions(box, "OVERALL_RATING");
    expect(
      weight("Problem solving, weight under Manager appraisal"),
    ).toBeDisabled();
    expect(screen.getAllByText(UNDER_OVERALL_RATING).length).toBeGreaterThan(0);
    await user.selectOptions(box, "QUESTIONS");
    expect(
      weight("Problem solving, weight under Manager appraisal"),
    ).toBeEnabled();
    expect(screen.queryByText(UNDER_OVERALL_RATING)).toBeNull();
  });

  it("greys the Other questions weight too", () => {
    mount({ overall: [SECTION_IDS.core], weightSubsections: true });
    expect(
      weight(
        "Other questions in Core competencies, weight under Manager appraisal",
      ),
    ).toBeDisabled();
  });

  it("removes Split evenly from it, so a weight cannot be moved under a section that does not use them", () => {
    mount({ overall: [SECTION_IDS.core], weightSubsections: true });
    expect(
      screen.queryByRole("button", {
        name: "Split evenly, inside Core competencies under Manager appraisal",
      }),
    ).toBeNull();
    expect(
      screen.getByRole("button", {
        name: "Split evenly, inside Behavioural competencies under Manager appraisal",
      }),
    ).toBeInTheDocument();
  });

  it("keeps the section's own weight open, because it still counts inside its appraisal", () => {
    mount({ overall: [SECTION_IDS.core] });
    expect(
      weight("Core competencies, weight under Manager appraisal"),
    ).toBeEnabled();
  });

  it("does not grey a thing when no subsection is shown, but still says why", () => {
    mount({ overall: [SECTION_IDS.leadership] });
    expect(screen.getAllByText(UNDER_OVERALL_RATING)).toHaveLength(1);
  });
});

describe("an appraisal worked out from its overall rating decides for its sections", () => {
  it("greys the section's own picker, with the appraisal's reason beside it", () => {
    mount({ appraisalOverall: "MANAGER" });
    for (const name of [
      "Core competencies",
      "Behavioural competencies",
      "Leadership",
    ]) {
      expect(picker(name)[0]).toBeDisabled();
    }
    expect(
      screen.getAllByText(appraisalDecides("Manager appraisal")),
    ).toHaveLength(3);
  });

  it("leaves the sections under the other appraisal alone", () => {
    mount({ appraisalOverall: "MANAGER" });
    expect(picker("Core competencies", true)[0]).toBeEnabled();
  });

  it("says the appraisal's reason, and not the section's, where both hold", () => {
    mount({ appraisalOverall: "MANAGER", overall: [SECTION_IDS.core] });
    expect(screen.queryAllByText(UNDER_OVERALL_RATING)).toHaveLength(1);
    /* Once, under Self appraisal, where the appraisal does not decide. */
  });
});

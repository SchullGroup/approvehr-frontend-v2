import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import type {
  AdvancedChange,
  ApiAdvancedCheck,
  ApiAdvancedSettings,
} from "@/lib/api/advanced-settings";
import type { ApiScoringPreview } from "@/lib/api/performance";
import {
  COMPANY_ONLY,
  changeOf,
  ids,
  wireHow,
  wireRead,
} from "./advanced-settings-fixtures";

/**
 * A period's Advanced settings, as a person meets them.
 *
 * What is asserted is what a person can see and do: one row for every setting the server lists, whose
 * value each reads and the way back to the company's, that a set is held and sent whole, and above all
 * **when Save is open**: only on the server's answer to the draft as it now stands. Every sentence about
 * a rule is the server's and is drawn as it came; nothing here repeats one. After Start, and for a reader
 * who may not manage settings, nothing can be changed and the reason is beside it.
 */

type Advanced = Parameters<
  typeof import("@/app/(app)/performance/periods/[id]/advanced-settings-dialog").AdvancedSettingsDialog
>[0]["advanced"];

const check =
  vi.fn<
    (
      changes: AdvancedChange[],
      signal: AbortSignal,
    ) => Promise<ApiAdvancedCheck>
  >();
const save = vi.fn<(changes: AdvancedChange[]) => Promise<void>>();
const reset = vi.fn<(key: string) => Promise<void>>();
const reload = vi.fn();
const how = { state: {} as Record<string, unknown> };

vi.mock("@/lib/store/advanced-settings", () => ({
  useHowItWorks: () => how.state,
}));

const { AdvancedSettingsDialog } =
  await import("@/app/(app)/performance/periods/[id]/advanced-settings-dialog");

const ok: ApiAdvancedCheck = { ok: true, problems: [], startRefusal: null };
const settle = { timeout: 4000 };

const hook = (
  read: ApiAdvancedSettings | null,
  over: Partial<Advanced> = {},
): Advanced => ({
  read,
  loading: false,
  predates: false,
  oldMaths: null,
  error: null,
  reload,
  check,
  save,
  reset,
  ...over,
});

const mount = (
  read: ApiAdvancedSettings | null,
  over: Partial<Advanced> = {},
  open = true,
) => {
  const tree = (isOpen: boolean, current: ApiAdvancedSettings | null) => (
    <ToastProvider>
      <AdvancedSettingsDialog
        open={isOpen}
        onClose={vi.fn()}
        cycleId="cycle-1"
        periodName="H1 2027"
        advanced={hook(current, over)}
      />
    </ToastProvider>
  );
  const view = render(tree(open, read));
  return {
    ...view,
    again: (isOpen: boolean, current: ApiAdvancedSettings | null = read) =>
      view.rerender(tree(isOpen, current)),
  };
};

const box = (name: string) =>
  screen.getByRole("spinbutton", { name }) as HTMLInputElement;
const saveButton = () => screen.getByRole("button", { name: "Save" });
const nothingChanged = () => {
  expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Discard changes" })).toBeNull();
};
const heading = (name: string) => screen.getByRole("heading", { name });

const RESULTS_BOX = "Results, weight";
const MANAGER_KEY =
  "The weights of Results, Manager appraisal and Self-appraisal";

beforeEach(() => {
  vi.resetAllMocks();
  check.mockResolvedValue(ok);
  save.mockResolvedValue(undefined);
  reset.mockResolvedValue(undefined);
  how.state = {
    data: null,
    loading: false,
    error: null,
    absent: true,
    reload: vi.fn(),
  };
});

describe("one row for every setting the server lists", () => {
  it("has a heading, in the server's words, for each key", () => {
    const read = wireRead();
    mount(read);
    expect(heading("Weight subsections")).toBeInTheDocument();
    expect(heading(MANAGER_KEY)).toBeInTheDocument();
    expect(heading("The split inside Results")).toBeInTheDocument();
    expect(
      heading("What Manager appraisal is worked out from"),
    ).toBeInTheDocument();
    expect(
      heading("What Self-appraisal is worked out from"),
    ).toBeInTheDocument();
    expect(
      heading("The weights of the sections under Manager appraisal"),
    ).toBeInTheDocument();
    expect(
      heading("The weights of the sections under Self-appraisal"),
    ).toBeInTheDocument();
  });

  it("keeps the keys inside a section in one closed group, opened by the person", async () => {
    mount(wireRead());
    expect(
      screen.queryByRole("heading", {
        name: "What Core competencies is worked out from",
      }),
    ).toBeNull();
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: /Inside each section/ }));
    expect(
      heading("What Core competencies is worked out from"),
    ).toBeInTheDocument();
    expect(
      heading(
        "Core competencies under Manager appraisal: weights of its subsections",
      ),
    ).toBeInTheDocument();
  });

  it("draws no row for a key the server did not list", () => {
    mount(wireRead({ dropKeys: ["resultsSplit", "weightSubsections"] }));
    expect(
      screen.queryByRole("heading", { name: "The split inside Results" }),
    ).toBeNull();
    expect(
      screen.queryByRole("heading", { name: "Weight subsections" }),
    ).toBeNull();
    expect(heading(MANAGER_KEY)).toBeInTheDocument();
  });

  it("lists a key this version does not know by its name and source, with nothing to change", () => {
    mount(
      wireRead({
        extraKeys: [
          {
            key: "somethingNew",
            label: "A setting from a newer server",
            source: "PERIOD",
            value: 7,
          },
        ],
      }),
    );
    const row = heading("A setting from a newer server").closest(
      "li",
    ) as HTMLElement;
    expect(
      within(row).getByText("Changed for this period"),
    ).toBeInTheDocument();
    expect(within(row).queryByRole("spinbutton")).toBeNull();
    expect(within(row).queryByRole("combobox")).toBeNull();
    expect(within(row).queryByRole("switch")).toBeNull();
  });

  it("shows the weights of the three appraisals as boxes, as the company's editor does", () => {
    mount(wireRead());
    expect(box("Results, weight").value).toBe("40");
    expect(box("Manager appraisal, weight").value).toBe("40");
    expect(box("Self-appraisal, weight").value).toBe("20");
    expect(box("Core competencies, weight under Manager appraisal").value).toBe(
      "50",
    );
    expect(box("Core competencies, weight under Self-appraisal").value).toBe(
      "60",
    );
    expect(box("Objectives, weight under Results").value).toBe("70");
    expect(box("Tasks done, weight under Results").value).toBe("30");
  });

  it("leaves Tasks done out while Projects is off, and says so", () => {
    mount(wireRead({ tasksAvailable: false }));
    expect(
      screen.queryByRole("spinbutton", {
        name: "Tasks done, weight under Results",
      }),
    ).toBeNull();
    expect(
      screen.getByText(
        /Tasks done is not counted while Projects is switched off/,
      ),
    ).toBeInTheDocument();
  });
});

describe("where each setting's value comes from", () => {
  it("reads Company setting until it is changed, and then Changed for this period with the way back", () => {
    mount(
      wireRead({
        changed: {
          appraisalWeights: { RESULTS: 4000, MANAGER: 4000, SELF: 2000 },
        },
      }),
    );
    const changed = heading(MANAGER_KEY).closest("li") as HTMLElement;
    expect(
      within(changed).getByText("Changed for this period"),
    ).toBeInTheDocument();
    expect(within(changed).queryByText("Company setting")).toBeNull();
    expect(
      within(changed).getByRole("button", {
        name: `Use the company setting, ${MANAGER_KEY}`,
      }),
    ).toBeInTheDocument();

    const following = heading("The split inside Results").closest(
      "li",
    ) as HTMLElement;
    expect(within(following).getByText("Company setting")).toBeInTheDocument();
    expect(
      within(following).queryByRole("button", {
        name: /Use the company setting/,
      }),
    ).toBeNull();
  });

  it("says neither where the server does not know (a source of null)", () => {
    mount(wireRead({ sources: { appraisalWeights: null } }));
    const row = heading(MANAGER_KEY).closest("li") as HTMLElement;
    expect(within(row).queryByText("Company setting")).toBeNull();
    expect(within(row).queryByText("Changed for this period")).toBeNull();
    expect(
      within(row).queryByRole("button", { name: /Use the company setting/ }),
    ).toBeNull();
  });

  it("puts a changed setting back by asking the server to reset exactly that key", async () => {
    mount(
      wireRead({
        changed: { resultsSplit: { objectivesBp: 7000, tasksBp: 3000 } },
      }),
    );
    await userEvent.setup().click(
      screen.getByRole("button", {
        name: "Use the company setting, The split inside Results",
      }),
    );
    expect(reset).toHaveBeenCalledTimes(1);
    expect(reset).toHaveBeenCalledWith("resultsSplit");
  });

  it("shows the refusal of a reset in the server's own words, and keeps the row", async () => {
    reset.mockRejectedValue(
      new ApiError(
        409,
        "conflict",
        "H1 2027 has started, so the settings are fixed.",
      ),
    );
    mount(
      wireRead({
        changed: { resultsSplit: { objectivesBp: 7000, tasksBp: 3000 } },
      }),
    );
    await userEvent.setup().click(
      screen.getByRole("button", {
        name: "Use the company setting, The split inside Results",
      }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "H1 2027 has started, so the settings are fixed.",
    );
  });

  it("drops what was typed over a key when it is reset, once the period is read again", async () => {
    const user = userEvent.setup();
    const read = wireRead({
      changed: { resultsSplit: { objectivesBp: 7000, tasksBp: 3000 } },
    });
    const view = mount(read);
    await user.clear(box("Objectives, weight under Results"));
    await user.type(box("Objectives, weight under Results"), "55");
    await user.click(
      screen.getByRole("button", {
        name: "Use the company setting, The split inside Results",
      }),
    );
    await waitFor(() => expect(reset).toHaveBeenCalled());
    /* Until the period is read again, what was typed is still on screen. */
    expect(box("Objectives, weight under Results").value).toBe("55");
    view.again(true, wireRead());
    await waitFor(() =>
      expect(box("Objectives, weight under Results").value).toBe("70"),
    );
  });

  it("says once, above the rows, that the company's setting reaches every row not changed here", () => {
    mount(wireRead());
    expect(
      screen.getAllByText(
        "Until this period starts, a change to the company setting reaches every row that has not been changed here.",
      ),
    ).toHaveLength(1);
  });
});

describe("a set is held and sent whole, with one Save", () => {
  it("sends the whole set of the three weights for one typed weight, and only that key", async () => {
    const user = userEvent.setup();
    mount(wireRead());
    await user.clear(box(RESULTS_BOX));
    await user.type(box(RESULTS_BOX), "30");
    await waitFor(() => expect(check).toHaveBeenCalled(), settle);
    const sent = check.mock.calls.at(-1)![0];
    expect(sent).toEqual([
      {
        key: "appraisalWeights",
        value: { RESULTS: 3000, MANAGER: 4000, SELF: 2000 },
      },
    ]);
    await waitFor(() => expect(saveButton()).toBeEnabled(), settle);
    await user.click(saveButton());
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0]![0]).toEqual(sent);
    expect(
      changeOf(save.mock.calls[0]![0], "sections.MANAGER"),
    ).toBeUndefined();
  });

  it("marks the key it changed as not saved yet", async () => {
    const user = userEvent.setup();
    mount(wireRead());
    await user.clear(box(RESULTS_BOX));
    await user.type(box(RESULTS_BOX), "30");
    const row = heading(MANAGER_KEY).closest("li") as HTMLElement;
    expect(within(row).getByText("Not saved yet")).toBeInTheDocument();
    const other = heading("The split inside Results").closest(
      "li",
    ) as HTMLElement;
    expect(within(other).queryByText("Not saved yet")).toBeNull();
  });

  it("sends a worked out from choice on its own key", async () => {
    const user = userEvent.setup();
    mount(wireRead());
    await user.selectOptions(
      screen.getByRole("combobox", {
        name: "Manager appraisal, worked out from",
      }),
      "OVERALL_RATING",
    );
    await waitFor(() => expect(check).toHaveBeenCalled(), settle);
    expect(check.mock.calls.at(-1)![0]).toEqual([
      { key: "appraisal.MANAGER.workedOutFrom", value: "OVERALL_RATING" },
    ]);
  });

  it("sends the Weight subsections switch as a boolean, and shows the boxes it makes meaningful", async () => {
    const user = userEvent.setup();
    mount(wireRead({ weightSubsections: false }));
    await user.click(
      screen.getByRole("button", { name: /Inside each section/ }),
    );
    expect(
      screen.queryByRole("spinbutton", {
        name: "Problem solving, weight under Manager appraisal",
      }),
    ).toBeNull();
    await user.click(
      screen.getByRole("switch", {
        name: "Each subsection has its own weight",
      }),
    );
    await waitFor(() => expect(check).toHaveBeenCalled(), settle);
    expect(
      changeOf(check.mock.calls.at(-1)![0], "weightSubsections")?.value,
    ).toBe(true);
    expect(
      screen.getByRole("spinbutton", {
        name: "Problem solving, weight under Manager appraisal",
      }),
    ).toBeInTheDocument();
  });

  it("sends a worked out from choice for a subsection", async () => {
    const user = userEvent.setup();
    mount(wireRead());
    await user.click(
      screen.getByRole("button", { name: /Inside each section/ }),
    );
    await user.selectOptions(
      screen.getByRole("combobox", {
        name: "Problem solving, worked out from",
      }),
      "QUESTIONS",
    );
    await waitFor(() => expect(check).toHaveBeenCalled(), settle);
    expect(check.mock.calls.at(-1)![0]).toEqual([
      { key: `subsection.${ids.problem}.workedOutFrom`, value: "QUESTIONS" },
    ]);
  });

  it("shows a section's own worked out from as text, because the server refuses the other choice for now", async () => {
    mount(wireRead());
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: /Inside each section/ }));
    const row = heading("What Core competencies is worked out from").closest(
      "li",
    ) as HTMLElement;
    expect(within(row).queryByRole("combobox")).toBeNull();
    expect(within(row).getByText("Its questions")).toBeInTheDocument();
  });

  it("splits a section's subsections evenly, with the other questions taking none", async () => {
    const user = userEvent.setup();
    mount(wireRead());
    await user.click(
      screen.getByRole("button", { name: /Inside each section/ }),
    );
    await user.click(
      screen.getAllByRole("button", {
        name: "Split evenly, inside Core competencies",
      })[0]!,
    );
    expect(box("Problem solving, weight under Manager appraisal").value).toBe(
      "50",
    );
    expect(box("Technical craft, weight under Manager appraisal").value).toBe(
      "50",
    );
    expect(
      box(
        "Other questions in Core competencies, weight under Manager appraisal",
      ).value,
    ).toBe("0");
  });

  it("does not offer Save while a box holds something that is not a weight, and asks nothing", async () => {
    const user = userEvent.setup();
    mount(wireRead());
    await user.clear(box(RESULTS_BOX));
    expect(saveButton()).toBeDisabled();
    expect(
      screen.getByText("Fix the boxes marked above first."),
    ).toBeInTheDocument();
    expect(check).not.toHaveBeenCalled();
  });

  it("has nothing to save or discard until something has changed", () => {
    mount(wireRead());
    nothingChanged();
    expect(screen.getByRole("button", { name: "Close" })).toBeInTheDocument();
  });

  it("keeps what was typed on screen after a Save until the period is read again", async () => {
    const user = userEvent.setup();
    const read = wireRead();
    const view = mount(read);
    await user.clear(box(RESULTS_BOX));
    await user.type(box(RESULTS_BOX), "30");
    await waitFor(() => expect(saveButton()).toBeEnabled(), settle);
    await user.click(saveButton());
    await waitFor(() => expect(save).toHaveBeenCalled());
    /* The old values are not shown for a moment under the person who just saved. */
    expect(box(RESULTS_BOX).value).toBe("30");
    expect(saveButton()).toBeDisabled();
    view.again(
      true,
      wireRead({ weights: { RESULTS: 3000, MANAGER: 5000, SELF: 2000 } }),
    );
    await waitFor(() => expect(box(RESULTS_BOX).value).toBe("30"));
    nothingChanged();
  });

  it("disables every control while a write is out, and keeps what was typed on screen", async () => {
    const user = userEvent.setup();
    let finish!: () => void;
    save.mockImplementation(
      () => new Promise<void>((resolve) => (finish = resolve)),
    );
    mount(wireRead());
    await user.clear(box(RESULTS_BOX));
    await user.type(box(RESULTS_BOX), "30");
    await waitFor(() => expect(saveButton()).toBeEnabled(), settle);
    await user.click(saveButton());
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(box(RESULTS_BOX)).toBeDisabled();
    expect(box(RESULTS_BOX).value).toBe("30");
    expect(
      screen.getByRole("combobox", {
        name: "Manager appraisal, worked out from",
      }),
    ).toBeDisabled();
    await act(async () => {
      finish();
    });
  });

  it("shows the server's refusal of a save as it came, and keeps what was typed", async () => {
    const SAID =
      "The three appraisals add up to 110%. They have to make 100% exactly, so a score can be explained. Take off 10%.";
    save.mockRejectedValue(new ApiError(422, "unprocessable", SAID));
    const user = userEvent.setup();
    mount(wireRead());
    await user.clear(box(RESULTS_BOX));
    await user.type(box(RESULTS_BOX), "50");
    await waitFor(() => expect(saveButton()).toBeEnabled(), settle);
    await user.click(saveButton());
    expect(await screen.findByRole("alert")).toHaveTextContent(SAID);
    expect(box(RESULTS_BOX).value).toBe("50");
  });
});

describe("Save opens only on an answer to the draft as it now stands", () => {
  it("stays shut between a keystroke and the next check, with the old answer still in hand", async () => {
    const user = userEvent.setup();
    mount(wireRead());
    await user.clear(box(RESULTS_BOX));
    await user.type(box(RESULTS_BOX), "30");
    await waitFor(() => expect(saveButton()).toBeEnabled(), settle);
    /* The answer in hand is for 30. The box moves on to 3, and the next check has not been asked
       yet, because the box is only asked about once typing settles. */
    check.mockImplementation(
      () => new Promise<ApiAdvancedCheck>(() => undefined),
    );
    await user.keyboard("{Backspace}");
    expect(box(RESULTS_BOX).value).toBe("3");
    expect(saveButton()).toBeDisabled();
    expect(screen.getByText("Checking the settings…")).toBeInTheDocument();
  });

  it("opens on an answer that is ok, and a warning does not shut it", async () => {
    check.mockResolvedValue({
      ok: true,
      problems: [
        {
          code: "NOTHING_COUNTS",
          severity: "WARNING",
          message:
            "Manager appraisal is 40% of the score and nothing counts towards it.",
          appraisal: "MANAGER",
        },
      ],
      startRefusal:
        "Manager appraisal is 40% of the score and nothing counts towards it.",
    });
    const user = userEvent.setup();
    mount(wireRead());
    await user.clear(box(RESULTS_BOX));
    await user.type(box(RESULTS_BOX), "30");
    await waitFor(() => expect(saveButton()).toBeEnabled(), settle);
    expect(
      screen.getAllByText(
        "Manager appraisal is 40% of the score and nothing counts towards it.",
      ).length,
    ).toBeGreaterThan(0);
  });

  it("stays shut for a blocker and draws its sentence under the row it names, never as a banner", async () => {
    const SAID =
      "The sections under Manager appraisal add up to 110%. They have to make 100% exactly. Take off 10%.";
    check.mockResolvedValue({
      ok: false,
      problems: [
        {
          code: "SECTIONS_SUM",
          severity: "BLOCKER",
          message: SAID,
          appraisal: "MANAGER",
          sectionId: ids.core,
        },
      ],
      startRefusal: null,
    });
    const user = userEvent.setup();
    mount(wireRead());
    await user.clear(box("Core competencies, weight under Manager appraisal"));
    await user.type(
      box("Core competencies, weight under Manager appraisal"),
      "60",
    );
    await waitFor(
      () => expect(screen.getByText(SAID)).toBeInTheDocument(),
      settle,
    );
    expect(saveButton()).toBeDisabled();
    const row = screen.getByText(SAID).closest("li") as HTMLElement;
    expect(within(row).getByText("Core competencies")).toBeInTheDocument();
    /* One quiet line: red is for a box's own mistake. */
    expect(screen.getByText(SAID).className).toMatch(/text-ink/);
    expect(
      screen
        .getByText(SAID)
        .closest('[role="alert"], [class*="border"][class*="bg-"]'),
    ).toBeNull();
  });

  it("says a sentence about no row beside Save, once", async () => {
    const SAID = "The three appraisals add up to 110%.";
    check.mockResolvedValue({
      ok: false,
      problems: [{ code: "TOTAL", severity: "BLOCKER", message: SAID }],
      startRefusal: null,
    });
    const user = userEvent.setup();
    mount(wireRead());
    await user.clear(box(RESULTS_BOX));
    await user.type(box(RESULTS_BOX), "50");
    await waitFor(
      () => expect(screen.getAllByText(SAID)).toHaveLength(1),
      settle,
    );
    expect(saveButton()).toBeDisabled();
  });

  it("says that the check did not run, and keeps Save shut", async () => {
    check.mockRejectedValue(new ApiError(500, "server_error", "Boom"));
    const user = userEvent.setup();
    mount(wireRead());
    await user.clear(box(RESULTS_BOX));
    await user.type(box(RESULTS_BOX), "30");
    expect(
      await screen.findByText(
        "The check did not run, so these weights cannot be saved yet.",
        {},
        settle,
      ),
    ).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
  });
});

describe("what the server says about the period as it stands", () => {
  it("draws the problems of what the period holds beside their rows", () => {
    const SAID =
      "Manager appraisal is 40% of the score and nothing counts towards it.";
    mount(
      wireRead({
        problems: [
          {
            code: "NOTHING_COUNTS",
            severity: "WARNING",
            message: SAID,
            appraisal: "MANAGER",
          },
        ],
      }),
    );
    const row = screen.getByText(SAID).closest("li") as HTMLElement;
    expect(within(row).getByText("Manager appraisal")).toBeInTheDocument();
  });

  it("draws what pressing Start would say, as the server wrote it, beside Save", () => {
    const SAID =
      "Manager appraisal is 40% of the score and nothing counts towards it. Add a question that counts, or set its weight to 0%.";
    mount(wireRead({ startRefusal: SAID }));
    expect(screen.getByText(SAID)).toBeInTheDocument();
  });

  it("draws the preview the server sent, with its own warning, closed until opened", async () => {
    const WARNING =
      "Manager appraisal is 40% of the score and nothing counts towards it.";
    const preview: ApiScoringPreview = {
      basis: { cycleId: "cycle-1", cycleName: "H1 2027", stage: "DRAFT" },
      from: "period",
      problems: [],
      appraisals: [
        {
          appraisal: "MANAGER",
          label: "Manager appraisal",
          weightBp: 4000,
          workedOutFrom: "QUESTIONS",
          counts: false,
          warning: WARNING,
          parts: [],
          sections: [],
          overallRating: false,
        },
      ],
    };
    mount(wireRead({ preview }));
    expect(screen.queryByText(WARNING)).toBeNull();
    await userEvent
      .setup()
      .click(
        screen.getByRole("button", { name: /What counts towards the score/ }),
      );
    expect(screen.getByText(WARNING)).toBeInTheDocument();
  });

  it("does not say what Start would say a second time where the problem it comes from is already drawn", () => {
    const SAID =
      "Manager appraisal is 40% of the score and nothing counts towards it.";
    const TAIL = " Add a question that counts, or set its weight to 0%.";
    mount(
      wireRead({
        problems: [
          {
            code: "NOTHING_COUNTS",
            severity: "WARNING",
            message: SAID,
            appraisal: "MANAGER",
          },
        ],
        startRefusal: SAID + TAIL,
      }),
    );
    expect(screen.getAllByText(SAID)).toHaveLength(1);
    expect(screen.queryByText(SAID + TAIL)).toBeNull();
  });

  it("reads Total without 'as typed' until something in the set has been typed over", async () => {
    const user = userEvent.setup();
    mount(wireRead());
    const row = heading(MANAGER_KEY).closest("li") as HTMLElement;
    expect(within(row).getByText("Total 100%")).toBeInTheDocument();
    await user.clear(box(RESULTS_BOX));
    await user.type(box(RESULTS_BOX), "30");
    expect(within(row).getByText("Total 90% as typed")).toBeInTheDocument();
  });

  it("draws no preview where the server sent none", () => {
    mount(wireRead({ preview: null }));
    expect(
      screen.queryByRole("button", { name: /What counts towards the score/ }),
    ).toBeNull();
  });
});

describe("what a period follows and cannot change", () => {
  it("shows the server's sentence read only, and each section's audience as text, never a control", async () => {
    mount(wireRead());
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: /Set for the whole company/ }));
    expect(screen.getByText(COMPANY_ONLY)).toBeInTheDocument();
    const list = screen
      .getByText("Core competencies", { selector: "span" })
      .closest("li") as HTMLElement;
    expect(within(list).getByText(/Employee and manager/)).toBeInTheDocument();
    const leadership = screen
      .getByText("Leadership", { selector: "span" })
      .closest("li") as HTMLElement;
    expect(within(leadership).getByText(/managers only/)).toBeInTheDocument();
    expect(
      screen.queryByRole("switch", { name: /managers only|who is asked/i }),
    ).toBeNull();
  });
});

describe("after Start, and for a reader who may not change it", () => {
  const SAID = `"H1 2027" has started, so the settings it scores on are fixed. They were copied onto the period when it started.`;

  it("opens read only with the server's reason and the frozen structure", () => {
    mount(wireRead({ stage: "SELF", lockedWords: SAID }));
    expect(screen.getByText(SAID)).toBeInTheDocument();
    expect(screen.queryByRole("spinbutton")).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    expect(
      screen.queryByRole("button", { name: STRUCTURE_DISCARD }),
    ).toBeNull();
    /* The frozen weights are still there, as text. */
    expect(screen.getAllByText("40%").length).toBeGreaterThan(0);
    expect(
      screen.queryByText(
        "Until this period starts, a change to the company setting reaches every row that has not been changed here.",
      ),
    ).toBeNull();
  });

  it("says what the Weight subsections setting comes to as a sentence, not a greyed switch", () => {
    const on = mount(wireRead({ stage: "SELF" }));
    expect(
      screen.getByText("Each subsection has its own weight."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("switch")).toBeNull();
    on.unmount();
    mount(wireRead({ stage: "SELF", weightSubsections: false }));
    expect(screen.getByText("Subsections count equally.")).toBeInTheDocument();
  });

  it("says there is nothing to weight where the company does not use subsections, and offers no switch to turn it on", () => {
    mount(wireRead({ useSubsections: false, weightSubsections: false }));
    expect(
      screen.getAllByText(
        "Use subsections is off for the company, so there is nothing to weight.",
      ).length,
    ).toBeGreaterThan(0);
    expect(
      screen.getByRole("switch", {
        name: "Each subsection has its own weight",
      }),
    ).toBeDisabled();
  });

  it("says Changed for this period for a key the snapshot recorded, with no way back", () => {
    mount(wireRead({ stage: "SELF", changed: { appraisalWeights: {} } }));
    const row = heading(MANAGER_KEY).closest("li") as HTMLElement;
    expect(
      within(row).getByText("Changed for this period"),
    ).toBeInTheDocument();
    expect(
      within(row).queryByRole("button", { name: /Use the company setting/ }),
    ).toBeNull();
  });

  it("says nothing about company or period for a period that began before it was recorded", () => {
    const read = wireRead({ stage: "SELF" });
    for (const key of read.keys) key.source = null;
    mount(read);
    expect(screen.queryByText("Company setting")).toBeNull();
    expect(screen.queryByText("Changed for this period")).toBeNull();
  });

  it("shows the reason beside the rows for a reader who may not manage settings", () => {
    mount(wireRead({ editable: false }));
    expect(
      screen.getByText(
        "Only people who manage settings can change a period's settings.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("spinbutton")).toBeNull();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    expect(
      screen.queryByRole("button", { name: /Use the company setting/ }),
    ).toBeNull();
  });

  it("shows a started period on the old maths as the server's sentence, with no controls", () => {
    const OLD =
      "This period was scored before the new structure existed, so there is nothing to show for it.";
    mount(null, { oldMaths: OLD });
    expect(screen.getByText(OLD)).toBeInTheDocument();
    expect(
      screen.getByText("Nothing to show for this period"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("spinbutton")).toBeNull();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  });
});

const STRUCTURE_DISCARD = "Discard changes";

describe("a read that has not answered", () => {
  it("says that it did not load, with a retry, and draws no rows", async () => {
    mount(null, { error: new ApiError(500, "server_error", "Boom") });
    expect(
      screen.getByRole("button", { name: /try again/i }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("spinbutton")).toBeNull();
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: /try again/i }));
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

describe("a new form on every open", () => {
  it("starts blank each time it is opened, and does not carry a draft from the last opening", async () => {
    const user = userEvent.setup();
    const view = mount(wireRead());
    await user.clear(box(RESULTS_BOX));
    await user.type(box(RESULTS_BOX), "30");
    expect(box(RESULTS_BOX).value).toBe("30");
    view.again(false);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    view.again(true);
    await waitFor(() => expect(box(RESULTS_BOX).value).toBe("40"));
    nothingChanged();
  });

  it("keeps what is typed when the same period is handed over again as a new object", async () => {
    const user = userEvent.setup();
    const view = mount(wireRead());
    await user.clear(box(RESULTS_BOX));
    await user.type(box(RESULTS_BOX), "30");
    view.again(true, wireRead());
    expect(box(RESULTS_BOX).value).toBe("30");
  });

  it("asks before closing with changes that were not saved", async () => {
    const user = userEvent.setup();
    const view = mount(wireRead());
    await user.clear(box(RESULTS_BOX));
    await user.type(box(RESULTS_BOX), "30");
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(
      await screen.findByText("Close without saving?"),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Keep editing" }));
    expect(box(RESULTS_BOX).value).toBe("30");
    view.unmount();
  });

  it("closes at once when nothing was changed", async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <AdvancedSettingsDialog
          open
          onClose={onClose}
          cycleId="cycle-1"
          periodName="H1 2027"
          advanced={hook(wireRead())}
        />
      </ToastProvider>,
    );
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Close without saving?")).toBeNull();
  });
});

describe("the How it works tab", () => {
  it("draws what counts, and the server's sentences behind one press", async () => {
    const data = wireHow();
    how.state = {
      data,
      loading: false,
      error: null,
      absent: false,
      reload: vi.fn(),
    };
    mount(wireRead());
    await userEvent
      .setup()
      .click(screen.getByRole("tab", { name: "How it works" }));
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "Every rule, in full" }));
    expect(
      screen.getByText(
        data.summary.replace("Self appraisal", "Self-appraisal"),
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(data.appraisals[0]!.sentences[0]!),
    ).toBeInTheDocument();
    expect(
      screen.getByText(data.appraisals[1]!.sections[0]!.sentences[0]!),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        data.appraisals[1]!.sections[0]!.subsections[0]!.sentences[0]!,
      ),
    ).toBeInTheDocument();
    for (const rule of data.rules)
      expect(screen.getByText(rule)).toBeInTheDocument();
    for (const said of data.changed ?? [])
      expect(screen.getByText(said)).toBeInTheDocument();
    /* The rows and Save are the Settings tab's. */
    expect(screen.queryByRole("spinbutton")).toBeNull();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  });

  it("draws the parts a period on the old maths was scored on, each with its share", async () => {
    how.state = {
      data: wireHow({
        basis: "oldMaths",
        appraisals: [],
        parts: [
          { label: "Delivery against objectives", weightBp: 6000 },
          { label: "Core competencies", weightBp: 4000 },
        ],
        changed: null,
      }),
      loading: false,
      error: null,
      absent: false,
      reload: vi.fn(),
    };
    mount(wireRead());
    await userEvent
      .setup()
      .click(screen.getByRole("tab", { name: "How it works" }));
    expect(screen.getByText("Delivery against objectives")).toBeInTheDocument();
    expect(screen.getByText("60%")).toBeInTheDocument();
    expect(screen.getByText("40%")).toBeInTheDocument();
  });

  it("draws nothing for what a period changed where the server does not say, which is not none", async () => {
    how.state = {
      data: wireHow({ changed: null }),
      loading: false,
      error: null,
      absent: false,
      reload: vi.fn(),
    };
    mount(wireRead());
    await userEvent
      .setup()
      .click(screen.getByRole("tab", { name: "How it works" }));
    expect(screen.getAllByText("40% of the score")).toHaveLength(2);
    expect(screen.queryByText(/Changed for this period/)).toBeNull();
  });

  it("writes no sentence of its own about which settings it is about: the server's rules say it", async () => {
    how.state = {
      data: wireHow(),
      loading: false,
      error: null,
      absent: false,
      reload: vi.fn(),
    };
    mount(wireRead());
    await userEvent
      .setup()
      .click(screen.getByRole("tab", { name: "How it works" }));
    expect(screen.queryByText(/^From the /)).toBeNull();
  });

  it("says so, with a retry, when the explanation did not load", async () => {
    const retry = vi.fn();
    how.state = {
      data: null,
      loading: false,
      error: new ApiError(500, "server_error", "Boom"),
      absent: false,
      reload: retry,
    };
    mount(wireRead());
    await userEvent
      .setup()
      .click(screen.getByRole("tab", { name: "How it works" }));
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: /try again/i }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("says that this server has none, rather than leaving the tab blank", async () => {
    mount(wireRead());
    await userEvent
      .setup()
      .click(screen.getByRole("tab", { name: "How it works" }));
    expect(
      screen.getByText("This server has no explanation to show yet."),
    ).toBeInTheDocument();
  });
});

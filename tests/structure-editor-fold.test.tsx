import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import type {
  ApiScoringStructure,
  ApiStructureBody,
  ApiStructureCheck,
  ApiStructureProblem,
} from "@/lib/api/performance";
import { StructureEditor } from "@/components/performance/structure-editor";
import { fromWire } from "@/lib/performance/structure";
import { SUB_IDS, wireStructure } from "./structure-fixtures";

/**
 * Each appraisal is a card that folds. What a person sees:
 *
 *   - a part that counts is open and one weighted at nothing is closed, until they say otherwise;
 *   - one button folds or unfolds every card, and says which it will do;
 *   - a closed card never hides what is wrong, and never shuts under somebody typing in its weight.
 *
 * The fixture has three appraisals, each with something inside it, so every card can fold.
 */

const check =
  vi.fn<
    (body: ApiStructureBody, signal: AbortSignal) => Promise<ApiStructureCheck>
  >();
const save = vi.fn<(body: ApiStructureBody) => Promise<ApiScoringStructure>>();

const ok: ApiStructureCheck = { ok: true, problems: [] };

const mount = (opts: Parameters<typeof wireStructure>[0] = {}) =>
  render(
    <ToastProvider>
      <StructureEditor
        structure={fromWire(wireStructure(opts))}
        editable
        readOnlyReason="Only people who manage settings can change these."
        checkBody={check}
        saveBody={save}
      />
    </ToastProvider>,
  );

const card = (name: string) => screen.getByRole("button", { name });
const isOpen = (name: string) =>
  card(name).getAttribute("aria-expanded") === "true";
/** What the card controls, which stays in the page and is hidden while closed. */
const panelOf = (name: string) =>
  document.getElementById(card(name).getAttribute("aria-controls") ?? "")!;
const weight = (name: string) =>
  screen.getByRole("spinbutton", { name }) as HTMLInputElement;

beforeEach(() => {
  vi.resetAllMocks();
  check.mockResolvedValue(ok);
  save.mockResolvedValue(wireStructure());
});

describe("which cards start open", () => {
  it("opens a part that counts and closes one weighted at nothing", () => {
    mount({ weights: { RESULTS: 50, MANAGER: 50, SELF: 0 } });
    expect(isOpen("Results")).toBe(true);
    expect(isOpen("Manager appraisal")).toBe(true);
    expect(isOpen("Self appraisal")).toBe(false);
    expect(panelOf("Self appraisal").hidden).toBe(true);
    expect(panelOf("Results").hidden).toBe(false);
  });

  it("opens every card when every part counts", () => {
    mount();
    expect(isOpen("Results")).toBe(true);
    expect(isOpen("Manager appraisal")).toBe(true);
    expect(isOpen("Self appraisal")).toBe(true);
  });
});

describe("opening and closing one card", () => {
  it("opens a closed card on a press and closes it on the next, leaving the others", async () => {
    const user = userEvent.setup();
    mount({ weights: { RESULTS: 50, MANAGER: 50, SELF: 0 } });
    await user.click(card("Self appraisal"));
    expect(isOpen("Self appraisal")).toBe(true);
    expect(panelOf("Self appraisal").hidden).toBe(false);
    await user.click(card("Self appraisal"));
    expect(isOpen("Self appraisal")).toBe(false);
    expect(isOpen("Results")).toBe(true);
  });

  it("keeps a card's weight box in reach while it is closed", () => {
    mount({ weights: { RESULTS: 50, MANAGER: 50, SELF: 0 } });
    expect(isOpen("Self appraisal")).toBe(false);
    expect(weight("Self appraisal, weight").value).toBe("0");
  });
});

describe("Expand all and Collapse all", () => {
  it("says Expand all while any card is closed, and opens every one", async () => {
    const user = userEvent.setup();
    mount({ weights: { RESULTS: 50, MANAGER: 50, SELF: 0 } });
    await user.click(screen.getByRole("button", { name: "Expand all" }));
    for (const name of ["Results", "Manager appraisal", "Self appraisal"])
      expect(isOpen(name)).toBe(true);
    expect(screen.queryByRole("button", { name: "Expand all" })).toBeNull();
  });

  it("says Collapse all when every card is open, closes every one, then offers Expand all", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("button", { name: "Collapse all" }));
    for (const name of ["Results", "Manager appraisal", "Self appraisal"])
      expect(isOpen(name)).toBe(false);
    expect(screen.getByRole("button", { name: "Expand all" })).toBeTruthy();
  });

  it("follows a card closed by hand: one closed makes the button Expand all", async () => {
    const user = userEvent.setup();
    mount();
    expect(screen.getByRole("button", { name: "Collapse all" })).toBeTruthy();
    await user.click(card("Manager appraisal"));
    expect(screen.getByRole("button", { name: "Expand all" })).toBeTruthy();
  });
});

describe("a closed card never hides what is wrong", () => {
  const aboutSelf: ApiStructureProblem = {
    code: "SUBSECTION_NOT_ASKED",
    severity: "BLOCKER",
    message:
      "Problem solving is not asked of the employee, so it cannot have a weight here.",
    appraisal: "SELF",
    competencyId: SUB_IDS.problem,
  };

  it("holds a card open over a server sentence about something inside it, though it weighs nothing", () => {
    mount({
      weights: { RESULTS: 50, MANAGER: 50, SELF: 0 },
      problems: [aboutSelf],
    });
    expect(isOpen("Self appraisal")).toBe(true);
    expect(screen.getByText(aboutSelf.message).closest("[hidden]")).toBeNull();
  });

  it("does not let a press close a card that has something wrong in it", async () => {
    const user = userEvent.setup();
    mount({ problems: [aboutSelf] });
    await user.click(card("Self appraisal"));
    expect(isOpen("Self appraisal")).toBe(true);
    expect(screen.getByText(aboutSelf.message).closest("[hidden]")).toBeNull();
  });

  it("leaves a card with nothing wrong in it closeable beside one that is held open", async () => {
    const user = userEvent.setup();
    mount({ problems: [aboutSelf] });
    await user.click(card("Manager appraisal"));
    expect(isOpen("Manager appraisal")).toBe(false);
    expect(isOpen("Self appraisal")).toBe(true);
  });
});

describe("typing in a card's weight", () => {
  it("does not shut a counted card when its box is cleared to be retyped", async () => {
    const user = userEvent.setup();
    mount();
    await user.clear(weight("Self appraisal, weight"));
    expect(isOpen("Self appraisal")).toBe(true);
  });

  it("opens a card that was closed at nothing when a weight is typed into it", async () => {
    const user = userEvent.setup();
    mount({ weights: { RESULTS: 50, MANAGER: 50, SELF: 0 } });
    expect(isOpen("Self appraisal")).toBe(false);
    await user.type(weight("Self appraisal, weight"), "20");
    expect(isOpen("Self appraisal")).toBe(true);
  });
});

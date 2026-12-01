import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";

/**
 * The Use subsections switch, and the Sections tab it sits on.
 *
 * Three states that are not "off": loading, failed, and a server that has not said (an API one deploy
 * behind, or no server). None of them offers a switch, because a switch over a setting that does not
 * exist there would look saved and change nothing, and the screens read the unknown as on. A change is
 * one write that says only that, and the toast says nothing was deleted when it is turned off.
 */

const features = vi.hoisted(() => ({
  state: {
    useSubsections: null as boolean | null,
    loading: false,
    error: null as unknown,
    editable: true,
    saving: null as string | null,
  },
  setUseSubsections: vi.fn(),
}));
const editor = vi.hoisted(() => ({ shown: vi.fn() }));

vi.mock("@/lib/store/features", () => ({
  useFeatureSettings: () => ({
    ...features.state,
    setUseSubsections: features.setUseSubsections,
  }),
}));
vi.mock("@/app/(app)/performance/framework-editor", () => ({
  FrameworkEditor: (props: { showSubsections: boolean }) => {
    editor.shown(props.showSubsections);
    return <p>THE EDITOR {String(props.showSubsections)}</p>;
  },
}));

const { UseSubsectionsCard } =
  await import("@/app/(app)/settings/performance/use-subsections-card");
const { SectionsPanel } =
  await import("@/app/(app)/settings/performance/sections-panel");

const card = (connected = true, readOnlyNote = true) =>
  render(
    <ToastProvider>
      <UseSubsectionsCard connected={connected} readOnlyNote={readOnlyNote} />
    </ToastProvider>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  features.state = {
    useSubsections: true,
    loading: false,
    error: null,
    editable: true,
    saving: null,
  };
  features.setUseSubsections.mockResolvedValue(undefined);
});

describe("the switch", () => {
  it("is on or off as the server says, and named Use subsections", () => {
    card();
    expect(
      screen.getByRole("switch", { name: "Use subsections" }),
    ).toBeChecked();
    features.state.useSubsections = false;
    card();
    expect(
      screen.getAllByRole("switch", { name: "Use subsections" })[1],
    ).not.toBeChecked();
  });

  it("asks before it is turned off, and writes nothing until the person says yes", async () => {
    const user = userEvent.setup();
    card();
    await user.click(screen.getByRole("switch", { name: "Use subsections" }));
    expect(
      await screen.findByText("Turn off subsections?"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Competencies stop being asked and stop counting/),
    ).toBeInTheDocument();
    expect(features.setUseSubsections).not.toHaveBeenCalled();
    /* The switch still shows what the server holds until it is confirmed. */
    expect(
      screen.getByRole("switch", { name: "Use subsections" }),
    ).toBeChecked();
  });

  it("writes nothing when the person goes back", async () => {
    const user = userEvent.setup();
    card();
    await user.click(screen.getByRole("switch", { name: "Use subsections" }));
    await user.click(await screen.findByRole("button", { name: "Cancel" }));
    expect(features.setUseSubsections).not.toHaveBeenCalled();
  });

  it("writes only that when confirmed, and tells the person nothing was deleted", async () => {
    const user = userEvent.setup();
    card();
    await user.click(screen.getByRole("switch", { name: "Use subsections" }));
    await user.click(await screen.findByRole("button", { name: "Turn off" }));
    expect(features.setUseSubsections).toHaveBeenCalledWith(false);
    expect(await screen.findByText("Subsections are off")).toBeInTheDocument();
    expect(screen.getByText(/Nothing was deleted\./)).toBeInTheDocument();
  });

  it("turns it on straight away, with no question, because on adds nothing anybody has to answer", async () => {
    const user = userEvent.setup();
    features.state.useSubsections = false;
    card();
    await user.click(screen.getByRole("switch", { name: "Use subsections" }));
    expect(features.setUseSubsections).toHaveBeenCalledWith(true);
    expect(screen.queryByText("Turn off subsections?")).toBeNull();
    expect(await screen.findByText("Subsections are on")).toBeInTheDocument();
  });

  it("says the server's refusal in the toast and does not claim it was saved", async () => {
    const user = userEvent.setup();
    features.setUseSubsections.mockRejectedValue(new Error("Not allowed."));
    card();
    await user.click(screen.getByRole("switch", { name: "Use subsections" }));
    await user.click(await screen.findByRole("button", { name: "Turn off" }));
    expect(await screen.findByText("That was refused")).toBeInTheDocument();
    expect(screen.getByText("Not allowed.")).toBeInTheDocument();
    expect(screen.queryByText("Subsections are off")).toBeNull();
  });

  it("is greyed for somebody who may not change it, and says why", () => {
    features.state.editable = false;
    card();
    expect(
      screen.getByRole("switch", { name: "Use subsections" }),
    ).toBeDisabled();
    expect(
      screen.getByText("Only people who manage settings can change this."),
    ).toBeInTheDocument();
  });

  it("leaves the reason to the editor under it when told to", () => {
    features.state.editable = false;
    card(true, false);
    expect(
      screen.queryByText("Only people who manage settings can change this."),
    ).toBeNull();
  });

  it("offers no switch while the setting is on its way, when it failed, or when the server did not say", () => {
    features.state = { ...features.state, useSubsections: null, loading: true };
    card();
    expect(screen.queryByRole("switch")).toBeNull();
    features.state = {
      ...features.state,
      loading: false,
      error: new Error("x"),
    };
    card();
    expect(screen.queryByRole("switch")).toBeNull();
    features.state = { ...features.state, error: null };
    card();
    expect(screen.queryByRole("switch")).toBeNull();
    card(false);
    expect(screen.queryByRole("switch")).toBeNull();
  });
});

describe("the Sections tab's panel", () => {
  const panel = () =>
    render(
      <ToastProvider>
        <SectionsPanel connected />
      </ToastProvider>,
    );

  it("lists the subsections under each section while the company uses them", () => {
    panel();
    expect(editor.shown).toHaveBeenCalledWith(true);
    expect(screen.getByText("THE EDITOR true")).toBeInTheDocument();
  });
  it("lists sections alone once the company turns subsections off", () => {
    features.state.useSubsections = false;
    panel();
    expect(screen.getByText("THE EDITOR false")).toBeInTheDocument();
  });
  it("reads a server that has not said as on, never off", () => {
    features.state.useSubsections = null;
    panel();
    expect(screen.getByText("THE EDITOR true")).toBeInTheDocument();
  });
  it("puts the switch above the editor it decides", () => {
    panel();
    const order = screen.getAllByText(/Use subsections|THE EDITOR/);
    expect(order[0]!.textContent).toMatch(/Use subsections/);
  });
});

describe("the line under the switch", () => {
  it("says what the switch means right now: sections can hold subsections while it is on", () => {
    card();
    expect(
      screen.getByText(
        "Sections can hold subsections, such as Communication under Behavioural competency.",
      ),
    ).toBeInTheDocument();
  });

  it("says each section is scored from its questions while it is off, and no longer says it can hold subsections", () => {
    features.state.useSubsections = false;
    card();
    expect(
      screen.getByText(
        "Off. Each section is scored from the questions under it that count.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/such as Communication/)).not.toBeInTheDocument();
  });
});

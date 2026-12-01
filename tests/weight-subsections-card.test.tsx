import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import {
  WEIGHT_NEEDS_SUBSECTIONS,
  weighsSubsections,
  weightSavedDetail,
  weightSavedTitle,
} from "@/lib/performance/subsections-wording";

/**
 * The Weight subsections switch, beside Use subsections on the Sections tab.
 *
 * It is offered only where the server has the setting (`null` is "the server did not say" and draws
 * nothing, not a switch and not a line), and only while subsections are in use: with Use subsections
 * off it is greyed, with the reason beside it. A change is one write that says only that, and turning
 * it off says the typed weights are kept.
 */

const features = vi.hoisted(() => ({
  state: {
    useSubsections: true as boolean | null,
    weightSubsections: false as boolean | null,
    loading: false,
    error: null as unknown,
    editable: true,
    saving: null as string | null,
  },
  setWeightSubsections: vi.fn(),
  setUseSubsections: vi.fn(),
}));

vi.mock("@/lib/store/features", () => ({
  useFeatureSettings: () => ({
    ...features.state,
    setWeightSubsections: features.setWeightSubsections,
    setUseSubsections: features.setUseSubsections,
  }),
}));
vi.mock("@/app/(app)/performance/framework-editor", () => ({
  FrameworkEditor: () => <p>THE EDITOR</p>,
}));

const { WeightSubsectionsCard } =
  await import("@/app/(app)/settings/performance/weight-subsections-card");
const { SectionsPanel } =
  await import("@/app/(app)/settings/performance/sections-panel");

const card = (connected = true) =>
  render(
    <ToastProvider>
      <WeightSubsectionsCard connected={connected} />
    </ToastProvider>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  features.state = {
    useSubsections: true,
    weightSubsections: false,
    loading: false,
    error: null,
    editable: true,
    saving: null,
  };
  features.setWeightSubsections.mockResolvedValue(undefined);
});

describe("the switch", () => {
  it("is on or off as the server says, and named Weight subsections", () => {
    features.state.weightSubsections = true;
    card();
    expect(
      screen.getByRole("switch", { name: "Weight subsections" }),
    ).toBeChecked();
  });

  it("starts off, because the server starts it off", () => {
    card();
    expect(
      screen.getByRole("switch", { name: "Weight subsections" }),
    ).not.toBeChecked();
  });

  it("writes only that, and says the typed weights are kept when it is turned off", async () => {
    const user = userEvent.setup();
    features.state.weightSubsections = true;
    card();
    await user.click(
      screen.getByRole("switch", { name: "Weight subsections" }),
    );
    expect(features.setWeightSubsections).toHaveBeenCalledWith(false);
    expect(
      await screen.findByText("Subsections count equally"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("The weights you typed are kept."),
    ).toBeInTheDocument();
  });

  it("says where to give the weights when it is turned on", async () => {
    const user = userEvent.setup();
    card();
    await user.click(
      screen.getByRole("switch", { name: "Weight subsections" }),
    );
    expect(features.setWeightSubsections).toHaveBeenCalledWith(true);
    expect(
      await screen.findByText("Subsections are weighted"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Give each subsection its weight under Parts of the score.",
      ),
    ).toBeInTheDocument();
  });

  it("says the server's refusal and does not claim it was saved", async () => {
    const user = userEvent.setup();
    features.setWeightSubsections.mockRejectedValue(new Error("Not allowed."));
    card();
    await user.click(
      screen.getByRole("switch", { name: "Weight subsections" }),
    );
    expect(await screen.findByText("That was refused")).toBeInTheDocument();
    expect(screen.getByText("Not allowed.")).toBeInTheDocument();
    expect(screen.queryByText("Subsections are weighted")).toBeNull();
  });

  it("is greyed while Use subsections is off, with the reason beside it", () => {
    features.state.useSubsections = false;
    features.state.weightSubsections = true;
    card();
    const toggle = screen.getByRole("switch", { name: "Weight subsections" });
    expect(toggle).toBeDisabled();
    /* A weight that is kept but not in use must not read as on. */
    expect(toggle).not.toBeChecked();
    expect(screen.getByText(WEIGHT_NEEDS_SUBSECTIONS)).toBeInTheDocument();
  });

  it("is greyed for somebody who may not change it", () => {
    features.state.editable = false;
    card();
    expect(
      screen.getByRole("switch", { name: "Weight subsections" }),
    ).toBeDisabled();
  });

  it("draws nothing where the server did not say, while loading, or offline", () => {
    features.state.weightSubsections = null;
    const { container, unmount } = card();
    expect(container).toBeEmptyDOMElement();
    unmount();
    features.state.weightSubsections = false;
    const offline = card(false);
    expect(offline.container).toBeEmptyDOMElement();
  });

  it("treats a hook that does not carry the field as the server not saying", () => {
    (features.state as Record<string, unknown>).weightSubsections = undefined;
    const { container } = card();
    expect(container).toBeEmptyDOMElement();
  });
});

describe("telling the screen it changed", () => {
  it("says so after a save, so the weights it decides are read again", async () => {
    const user = userEvent.setup();
    const onChanged = vi.fn();
    render(
      <ToastProvider>
        <WeightSubsectionsCard connected onChanged={onChanged} />
      </ToastProvider>,
    );
    await user.click(
      screen.getByRole("switch", { name: "Weight subsections" }),
    );
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it("does not say so when the server refused it", async () => {
    const user = userEvent.setup();
    const onChanged = vi.fn();
    features.setWeightSubsections.mockRejectedValue(new Error("No."));
    render(
      <ToastProvider>
        <WeightSubsectionsCard connected onChanged={onChanged} />
      </ToastProvider>,
    );
    await user.click(
      screen.getByRole("switch", { name: "Weight subsections" }),
    );
    await screen.findByText("That was refused");
    expect(onChanged).not.toHaveBeenCalled();
  });

  it("is forwarded from the Sections tab to both switches", async () => {
    const user = userEvent.setup();
    const onChanged = vi.fn();
    features.setUseSubsections.mockResolvedValue(undefined);
    render(
      <ToastProvider>
        <SectionsPanel connected onChanged={onChanged} />
      </ToastProvider>,
    );
    /* Turning Use subsections off asks first, so the change is forwarded once it is confirmed. */
    await user.click(screen.getByRole("switch", { name: "Use subsections" }));
    expect(onChanged).not.toHaveBeenCalled();
    await user.click(await screen.findByRole("button", { name: "Turn off" }));
    await screen.findByText("Subsections are off");
    expect(onChanged).toHaveBeenCalledTimes(1);
    await user.click(
      screen.getByRole("switch", { name: "Weight subsections" }),
    );
    expect(onChanged).toHaveBeenCalledTimes(2);
  });
});

describe("the Sections tab", () => {
  const panel = () =>
    render(
      <ToastProvider>
        <SectionsPanel connected />
      </ToastProvider>,
    );

  it("puts the switch under Use subsections and above the editor", () => {
    features.state.useSubsections = true;
    panel();
    const order = screen
      .getAllByText(/Use subsections|Weight subsections|THE EDITOR/)
      .map((node) => node.textContent);
    const weight = order.findIndex((text) => /Weight subsections/.test(text!));
    const editor = order.findIndex((text) => /THE EDITOR/.test(text!));
    expect(weight).toBeGreaterThanOrEqual(0);
    expect(weight).toBeLessThan(editor);
  });

  it("shows an older server exactly what it showed before", () => {
    features.state.weightSubsections = null;
    panel();
    expect(
      screen.queryByRole("switch", { name: "Weight subsections" }),
    ).toBeNull();
  });
});

describe("the words and the rule", () => {
  it("names each state of the switch", () => {
    expect(weightSavedTitle(true)).toBe("Subsections are weighted");
    expect(weightSavedTitle(false)).toBe("Subsections count equally");
    expect(weightSavedDetail(false)).toMatch(/kept/);
  });

  it("weighs subsections only for a server that said yes, while they are in use", () => {
    expect(weighsSubsections(true, true)).toBe(true);
    expect(weighsSubsections(true, false)).toBe(false);
    /* The server did not say: not weighted, never weighted. */
    expect(weighsSubsections(true, null)).toBe(false);
    /* Subsections off: nothing to weigh, whatever was typed. */
    expect(weighsSubsections(false, true)).toBe(false);
    /* Use subsections unknown reads as on, so only the weight setting decides. */
    expect(weighsSubsections(null, true)).toBe(true);
  });
});

describe("the line under the switch", () => {
  it("says each subsection has its own weight while it is on", () => {
    features.state.weightSubsections = true;
    card();
    expect(
      screen.getByText(
        "Each subsection has its own weight inside its section.",
      ),
    ).toBeInTheDocument();
  });

  it("says a section counts its subsections equally while it is off", () => {
    card();
    expect(
      screen.getByText("Off. A section counts its subsections equally."),
    ).toBeInTheDocument();
  });

  it("says why it is greyed, and not what it would mean, while subsections are not in use", () => {
    features.state.useSubsections = false;
    card();
    expect(screen.getByText(WEIGHT_NEEDS_SUBSECTIONS)).toBeInTheDocument();
    expect(
      screen.queryByText(/Each subsection has its own weight/),
    ).not.toBeInTheDocument();
  });
});

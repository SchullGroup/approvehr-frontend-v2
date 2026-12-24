import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import {
  WEIGHT_NEEDS_SUBSECTIONS,
  weighsSubsections,
} from "@/lib/performance/subsections-wording";

/**
 * The Weight subsections switch, beside Use subsections on the Sections page.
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
}));

vi.mock("@/lib/store/features", () => ({
  useFeatureSettings: () => ({
    ...features.state,
    setWeightSubsections: features.setWeightSubsections,
  }),
}));

const { WeightSubsectionsRow } =
  await import("@/app/(app)/settings/performance/weight-subsections-row");

const card = () =>
  render(
    <ToastProvider>
      <WeightSubsectionsRow />
    </ToastProvider>,
  );
/** What is behind the info icon beside its name. */
const info = () =>
  screen
    .getByRole("button", { name: /^More about this/ })
    .getAttribute("aria-label")!;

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

  it("writes only that, and says behind the icon that the typed weights are kept", async () => {
    const user = userEvent.setup();
    features.state.weightSubsections = true;
    card();
    await user.click(
      screen.getByRole("switch", { name: "Weight subsections" }),
    );
    expect(features.setWeightSubsections).toHaveBeenCalledTimes(1);
    expect(features.setWeightSubsections).toHaveBeenCalledWith(false);
    expect(info()).toMatch(/Turning it off keeps the weights you typed/);
  });

  it("is one press to turn on", async () => {
    const user = userEvent.setup();
    card();
    await user.click(
      screen.getByRole("switch", { name: "Weight subsections" }),
    );
    expect(features.setWeightSubsections).toHaveBeenCalledWith(true);
  });

  it("says the server's refusal and does not claim it was saved", async () => {
    const user = userEvent.setup();
    features.setWeightSubsections.mockRejectedValue(
      new ApiError(403, "forbidden", "Not allowed."),
    );
    card();
    await user.click(
      screen.getByRole("switch", { name: "Weight subsections" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent("Not allowed.");
    expect(
      screen.getByRole("switch", { name: "Weight subsections" }),
    ).not.toBeChecked();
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

  it("draws nothing where the server did not say", () => {
    features.state.weightSubsections = null;
    const { container } = card();
    expect(container).toBeEmptyDOMElement();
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
        <WeightSubsectionsRow onChanged={onChanged} />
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
        <WeightSubsectionsRow onChanged={onChanged} />
      </ToastProvider>,
    );
    await user.click(
      screen.getByRole("switch", { name: "Weight subsections" }),
    );
    await screen.findByRole("alert");
    expect(onChanged).not.toHaveBeenCalled();
  });
});

describe("the rule", () => {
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

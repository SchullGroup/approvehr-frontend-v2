import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import { ApiError } from "@/lib/api/client";

/**
 * The Use subsections switch, on the Sections page (what it does to the list is in sections-page.test).
 *
 * Three states that are not "off": loading, failed, and a server that has not said (an API one deploy
 * behind, or no server). None of them offers a switch, because a switch over a setting that does not
 * exist there would look saved and change nothing, and the screens read the unknown as on. A change is
 * one write that says only that, and turning it off asks first and says nothing is deleted.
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
vi.mock("@/lib/store/features", () => ({
  useFeatureSettings: () => ({
    ...features.state,
    setUseSubsections: features.setUseSubsections,
  }),
}));
const { UseSubsectionsRow } =
  await import("@/app/(app)/settings/performance/use-subsections-row");

const card = () =>
  render(
    <ToastProvider>
      <UseSubsectionsRow />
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

  it("writes only that when confirmed, having said nothing is deleted", async () => {
    const user = userEvent.setup();
    card();
    await user.click(screen.getByRole("switch", { name: "Use subsections" }));
    expect(await screen.findByRole("dialog")).toHaveTextContent(
      /Nothing is deleted/,
    );
    await user.click(await screen.findByRole("button", { name: "Turn off" }));
    expect(features.setUseSubsections).toHaveBeenCalledTimes(1);
    expect(features.setUseSubsections).toHaveBeenCalledWith(false);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("turns it on straight away, with no question, because on adds nothing anybody has to answer", async () => {
    const user = userEvent.setup();
    features.state.useSubsections = false;
    card();
    await user.click(screen.getByRole("switch", { name: "Use subsections" }));
    expect(features.setUseSubsections).toHaveBeenCalledWith(true);
    expect(screen.queryByText("Turn off subsections?")).toBeNull();
  });

  it("says the server's refusal in the question and does not claim it was saved", async () => {
    const user = userEvent.setup();
    features.setUseSubsections.mockRejectedValue(
      new ApiError(403, "forbidden", "Not allowed."),
    );
    card();
    await user.click(screen.getByRole("switch", { name: "Use subsections" }));
    await user.click(await screen.findByRole("button", { name: "Turn off" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Not allowed.");
    expect(
      screen.getByRole("switch", { name: "Use subsections", hidden: true }),
    ).toBeChecked();
  });

  it("is greyed for somebody who may not change it: the page says why, once", () => {
    features.state.editable = false;
    card();
    expect(
      screen.getByRole("switch", { name: "Use subsections" }),
    ).toBeDisabled();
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
  });
});

describe("telling the screen it changed", () => {
  /* The sections on the page depend on this switch, so the page reads them again after a save.
     Only after a save: a question that was not answered, and a refusal, changed nothing. */
  const listening = (onChanged: () => void) =>
    render(
      <ToastProvider>
        <UseSubsectionsRow onChanged={onChanged} />
      </ToastProvider>,
    );
  const theSwitch = () =>
    screen.getByRole("switch", { name: "Use subsections" });

  it("says so once it is turned on", async () => {
    const user = userEvent.setup();
    const onChanged = vi.fn();
    features.state.useSubsections = false;
    listening(onChanged);
    await user.click(theSwitch());
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
  });

  it("says so once turning it off is confirmed, and not while it is only being asked", async () => {
    const user = userEvent.setup();
    const onChanged = vi.fn();
    listening(onChanged);
    await user.click(theSwitch());
    await screen.findByText("Turn off subsections?");
    expect(onChanged).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Turn off" }));
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
  });

  it("does not say so when the person goes back", async () => {
    const user = userEvent.setup();
    const onChanged = vi.fn();
    listening(onChanged);
    await user.click(theSwitch());
    await user.click(await screen.findByRole("button", { name: "Cancel" }));
    expect(onChanged).not.toHaveBeenCalled();
  });

  it("does not say so when the server refused it", async () => {
    const user = userEvent.setup();
    const onChanged = vi.fn();
    features.setUseSubsections.mockRejectedValue(
      new ApiError(403, "forbidden", "Not allowed."),
    );
    listening(onChanged);
    await user.click(theSwitch());
    await user.click(await screen.findByRole("button", { name: "Turn off" }));
    await screen.findByRole("alert");
    expect(onChanged).not.toHaveBeenCalled();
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

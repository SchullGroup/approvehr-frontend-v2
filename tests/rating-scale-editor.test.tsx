import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import type { ApiRatingScale } from "@/lib/api/performance";

/**
 * Settings, Appraisal scoring, Rating names: where HR says what a mark is called (backend #117).
 *
 * What is proved: five rows, best first; a pencil on each only for somebody who manages settings and
 * only against the API; a save sends the whole set of five with the one word changed (the API takes
 * nothing else); a word shared with another level, or a lone letter, cannot be saved; a refusal is the
 * server's sentence; and the demo says it cannot change them.
 */

const state = vi.hoisted(() => ({
  canManage: true,
  editable: true,
  save: vi.fn(),
  scale: null as unknown as ApiRatingScale,
}));

vi.mock("@/lib/permissions", () => ({ useCan: () => state.canManage }));
vi.mock("@/lib/store/performance", () => ({
  useRatingScale: () => ({
    scale: state.scale,
    loading: false,
    error: null,
    source: state.editable ? "api" : "demo",
    editable: state.editable,
    refusal: "Rating names are kept on the server.",
    save: state.save,
    reload: vi.fn(),
  }),
}));

const { RatingScaleForm } =
  await import("@/app/(app)/settings/performance/scale-form");

const scale = (source: "saved" | "default" = "saved"): ApiRatingScale => ({
  source,
  max: 5,
  levels: [
    { level: 1, label: "Needs Development", meaning: "" },
    { level: 2, label: "Developing", meaning: "" },
    { level: 3, label: "Meets Expectations", meaning: "On the mark." },
    { level: 4, label: "Strong Performance", meaning: "" },
    { level: 5, label: "Exceptional", meaning: "" },
  ],
});

const drawn = () =>
  render(
    <ToastProvider>
      <RatingScaleForm />
    </ToastProvider>,
  );

beforeEach(() => {
  state.canManage = true;
  state.editable = true;
  state.scale = scale();
  state.save = vi.fn().mockResolvedValue(scale());
});

describe("the editor for what a mark is called", () => {
  it("lists the five names, best first, each with a pencil", () => {
    drawn();
    const rows = screen.getAllByRole("listitem");
    /* Best first: the order the company's own guide is written in. */
    expect(rows.map((row) => row.textContent)).toEqual([
      "5Exceptional",
      "4Strong Performance",
      "3Meets Expectations",
      "2Developing",
      "1Needs Development",
    ]);
    expect(
      screen.getAllByRole("button", { name: /^Edit rating/ }),
    ).toHaveLength(5);
  });

  it("saves the whole set of five with the one name changed", async () => {
    const user = userEvent.setup();
    drawn();
    await user.click(screen.getByRole("button", { name: "Edit rating 4" }));
    const dialog = screen.getByRole("dialog");
    const name = within(dialog).getByLabelText("Name");
    await user.clear(name);
    await user.type(name, "Ahead of plan");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(state.save).toHaveBeenCalledTimes(1));
    expect(state.save).toHaveBeenCalledWith([
      { level: 1, label: "Needs Development", meaning: "" },
      { level: 2, label: "Developing", meaning: "" },
      { level: 3, label: "Meets Expectations", meaning: "On the mark." },
      { level: 4, label: "Ahead of plan", meaning: "" },
      { level: 5, label: "Exceptional", meaning: "" },
    ]);
  });

  it("will not save a name another level already has, or one letter", async () => {
    const user = userEvent.setup();
    drawn();
    await user.click(screen.getByRole("button", { name: "Edit rating 4" }));
    const dialog = screen.getByRole("dialog");
    const name = within(dialog).getByLabelText("Name");
    const save = within(dialog).getByRole("button", { name: "Save" });
    await user.clear(name);
    await user.type(name, "exceptional");
    expect(save).toBeDisabled();
    await user.clear(name);
    await user.type(name, "A");
    expect(save).toBeDisabled();
    await user.clear(name);
    await user.type(name, "Ahead");
    expect(save).toBeEnabled();
    expect(state.save).not.toHaveBeenCalled();
  });

  it("shows the server's own sentence when it refuses", async () => {
    const { ApiError } = await import("@/lib/api/client");
    state.save = vi
      .fn()
      .mockRejectedValue(
        new ApiError(422, "unprocessable", "Two levels cannot share a word."),
      );
    const user = userEvent.setup();
    drawn();
    await user.click(screen.getByRole("button", { name: "Edit rating 2" }));
    const dialog = screen.getByRole("dialog");
    const name = within(dialog).getByLabelText("Name");
    await user.clear(name);
    await user.type(name, "Coming along");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(
      await screen.findByText("Two levels cannot share a word."),
    ).toBeVisible();
  });

  it("is read only for somebody who does not manage settings", () => {
    state.canManage = false;
    drawn();
    expect(screen.queryByRole("button", { name: /^Edit rating/ })).toBeNull();
    expect(
      screen.getByText("Only people who manage settings can change these."),
    ).toBeVisible();
    expect(screen.getByText("Exceptional")).toBeVisible();
  });

  it("says in the demo that the names cannot be changed", () => {
    state.editable = false;
    state.scale = scale("default");
    drawn();
    expect(screen.queryByRole("button", { name: /^Edit rating/ })).toBeNull();
    expect(screen.getByText("You can't change these here")).toBeVisible();
    expect(
      screen.getByText("Rating names are kept on the server."),
    ).toBeVisible();
  });
});

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import {
  RATING_LABELS,
  RATING_MEANING,
  type ApiRatingLevel,
  type ApiRatingScale,
} from "@/lib/api/performance";

/**
 * Settings, Appraisal scoring, Rating names: where HR says what a rating is called (backend #117).
 *
 * What is proved: one form holds all five, best first; a save sends the whole set (the API takes nothing
 * else, and two names could not be swapped one at a time); a name and what it means are two boxes and
 * changing one never touches the other; a name shared with another rating, a lone letter or a blank is
 * marked on its own box and never sent; a refusal is the server's sentence; the built-in names fill the
 * boxes and save nothing by themselves; and nothing opens for somebody who may not change settings, in
 * the demo, or over a read that failed.
 */

const levels: ApiRatingLevel[] = [
  { level: 1, label: "Below", meaning: "Missed most of what was agreed." },
  { level: 2, label: "Partly", meaning: "Met some of what was agreed." },
  { level: 3, label: "Meets", meaning: "Delivered what was agreed." },
  { level: 4, label: "Exceeds", meaning: "Delivered more than agreed." },
  { level: 5, label: "Outstanding", meaning: "Set the standard." },
];

const state = vi.hoisted(() => ({
  canManage: true,
  editable: true,
  loading: false,
  error: null as unknown,
  save: vi.fn(),
  scale: null as unknown as ApiRatingScale,
}));

vi.mock("@/lib/permissions", () => ({ useCan: () => state.canManage }));
vi.mock("@/lib/store/performance", () => ({
  useRatingScale: () => ({
    scale: state.scale,
    loading: state.loading,
    error: state.error,
    source: state.editable ? "api" : "demo",
    editable: state.editable,
    refusal: "Rating names are kept on the server.",
    save: state.save,
    reload: vi.fn(),
  }),
}));

import { RatingNames } from "@/app/(app)/settings/performance/rating-names";

const drawn = () =>
  render(
    <ToastProvider>
      <RatingNames />
    </ToastProvider>,
  );
const row = () => screen.getByRole("button", { name: "Change the names" });
const name = (level: number) => screen.getByLabelText(`Name for ${level}`);
const meaning = (level: number) =>
  screen.getByLabelText(new RegExp(`^What ${level} means`));
const press = (label: string) =>
  userEvent.click(screen.getByRole("button", { name: label }));
const type = async (box: HTMLElement, text: string) => {
  await userEvent.clear(box);
  await userEvent.type(box, text);
};
const sent = () => state.save.mock.calls[0]?.[0] as ApiRatingLevel[];

beforeEach(() => {
  state.canManage = true;
  state.editable = true;
  state.loading = false;
  state.error = null;
  state.scale = { source: "saved", max: 5, levels };
  state.save = vi.fn().mockResolvedValue(state.scale);
});

describe("the form", () => {
  it("is behind one button, under the names as they are, lowest first", () => {
    drawn();
    expect(row()).toBeVisible();
    const names = screen.getAllByRole("listitem");
    expect(names).toHaveLength(5);
    expect(names[0]).toHaveTextContent("Below");
    expect(names[4]).toHaveTextContent("Outstanding");
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("holds all five, best first, and says a running period keeps the names it started with", async () => {
    drawn();
    await userEvent.click(row());
    expect(
      screen
        .getAllByRole("textbox")
        .map((one) => (one as HTMLInputElement).value),
    ).toEqual(["Outstanding", "Exceeds", "Meets", "Partly", "Below"]);
    expect(
      screen.getByText(/One that is running keeps the names it started with\./),
    ).toBeInTheDocument();
  });

  it("saves the whole set with the one name changed, and the meanings as they were", async () => {
    drawn();
    await userEvent.click(row());
    await type(name(4), "Ahead of plan");
    await press("Save");
    await waitFor(() => expect(state.save).toHaveBeenCalledTimes(1));
    expect(sent()).toEqual(
      levels.map((one) =>
        one.level === 4 ? { ...one, label: "Ahead of plan" } : one,
      ),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("can swap two names, which one at a time could not", async () => {
    drawn();
    await userEvent.click(row());
    await type(name(4), "Meets");
    await type(name(3), "Exceeds");
    await press("Save");
    expect(sent().map((one) => one.label)).toEqual([
      "Below",
      "Partly",
      "Exceeds",
      "Meets",
      "Outstanding",
    ]);
  });

  it("writes nothing when nothing was changed, or it is left", async () => {
    drawn();
    await userEvent.click(row());
    await press("Save");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await userEvent.click(row());
    await type(name(4), "Ahead");
    await press("Cancel");
    expect(state.save).not.toHaveBeenCalled();
  });
});

describe("a name and what it means", () => {
  it("are changed separately: neither ever blanks the other", async () => {
    drawn();
    await userEvent.click(row());
    await press("Say what each one means");
    expect(meaning(3)).toHaveValue("Delivered what was agreed.");
    await userEvent.type(name(3), " well");
    expect(meaning(3)).toHaveValue("Delivered what was agreed.");
    await userEvent.type(meaning(3), " On time.");
    expect(name(3)).toHaveValue("Meets well");
    await press("Save");
    expect(sent()[2]).toEqual({
      level: 3,
      label: "Meets well",
      meaning: "Delivered what was agreed. On time.",
    });
  });
});

describe("a name that cannot be saved", () => {
  it.each([
    ["one another rating has, whatever its capitals", "exceeds"],
    ["one letter", "A"],
    ["a blank", "  "],
  ])("is marked on its box and not sent: %s", async (_name, typed) => {
    drawn();
    await userEvent.click(row());
    await type(name(3), typed);
    expect(name(3)).not.toHaveAttribute("aria-invalid", "true");
    await press("Save");
    expect(name(3)).toHaveAttribute("aria-invalid", "true");
    expect(name(1)).not.toHaveAttribute("aria-invalid", "true");
    expect(state.save).not.toHaveBeenCalled();
    /* And it goes through once it is put right. */
    await type(name(3), "On track");
    await press("Save");
    expect(sent()[2]?.label).toBe("On track");
  });

  it("shows the server's own sentence when it refuses, and keeps what was typed", async () => {
    state.save.mockRejectedValue(
      new ApiError(422, "unprocessable", "Two levels cannot share a word."),
    );
    drawn();
    await userEvent.click(row());
    await type(name(2), "Coming along");
    await press("Save");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Two levels cannot share a word.",
    );
    expect(name(2)).toHaveValue("Coming along");
  });
});

describe("the built-in names", () => {
  it("fill the boxes and save nothing until Save, then send the whole built-in set", async () => {
    drawn();
    await userEvent.click(row());
    await press("Use the built-in names");
    expect(name(3)).toHaveValue(RATING_LABELS[3]);
    expect(state.save).not.toHaveBeenCalled();
    await press("Save");
    expect(sent()).toEqual(
      [1, 2, 3, 4, 5].map((level) => ({
        level,
        label: RATING_LABELS[level],
        meaning: RATING_MEANING[level],
      })),
    );
  });

  it("are not offered to a company that already follows them", async () => {
    state.scale = { source: "default", max: 5, levels };
    drawn();
    await userEvent.click(row());
    expect(
      screen.queryByRole("button", { name: "Use the built-in names" }),
    ).toBeNull();
  });
});

describe("who and when it does not open", () => {
  it.each([
    ["somebody who does not manage settings", { canManage: false }],
    ["the demo, which keeps none", { editable: false }],
  ])("reads the answer with nothing to press: %s", (_name, over) => {
    Object.assign(state, over);
    drawn();
    expect(screen.getAllByRole("listitem")).toHaveLength(5);
    expect(screen.queryByRole("button")).toBeNull();
  });

  /* The boxes would hold the built-in names, and saving them would write over
     the company's own. */
  it("does not open over a read that failed", () => {
    state.error = new Error("down");
    drawn();
    expect(screen.getByText(/didn't load/)).toBeInTheDocument();
    expect(screen.queryByRole("listitem")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });
});

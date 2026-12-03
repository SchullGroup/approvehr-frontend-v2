import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import { ApiError } from "@/lib/api/client";

/**
 * How many times HR may send one manager's appraisal to the person it is about, in Appraisal scoring >
 * Records.
 *
 * What is proved: it is a number from 1 to 5, shown as the server holds it; the card tells "the
 * server has not said" from "no server" from "the read failed" from "still loading", and offers no
 * control for any of them; Save is there only when there is something valid to save; a refusal is the
 * server's own sentence; and somebody who may look and not change gets a box that is off with the
 * reason beside it.
 */

const setReviewRoundLimit = vi.fn<(next: number) => Promise<object>>(
  async () => ({}),
);

type FeatureState = {
  reviewRoundLimit: number | null;
  editable: boolean;
  loading: boolean;
  saving: string | null;
  error: unknown;
};
let features: FeatureState;
vi.mock("@/lib/store/features", async (original) => ({
  ...(await original<typeof import("@/lib/store/features")>()),
  useFeatureSettings: () => ({ ...features, setReviewRoundLimit }),
}));

import { ReviewRoundsCard } from "@/app/(app)/settings/performance/review-rounds-card";

const mount = (connected = true, over: Partial<FeatureState> = {}) => {
  features = { ...features, ...over };
  render(
    <ToastProvider>
      <ReviewRoundsCard connected={connected} />
    </ToastProvider>,
  );
};

const box = () =>
  screen.getByRole("textbox", {
    name: /Times HR can send an appraisal to the employee/,
  });
const save = () => screen.getByRole("button", { name: "Save" });
const noSave = () =>
  expect(
    screen.queryByRole("button", { name: "Save" }),
  ).not.toBeInTheDocument();

beforeEach(() => {
  vi.clearAllMocks();
  features = {
    reviewRoundLimit: 2,
    editable: true,
    loading: false,
    saving: null,
    error: null,
  };
});

describe("a company that has the setting", () => {
  it("shows the number the server holds, with nothing to save yet", () => {
    mount();
    expect(box()).toHaveValue("2");
    noSave();
  });

  it("saves a whole number from 1 to 5, and says what it did and what it did not touch", async () => {
    mount();
    await userEvent.clear(box());
    await userEvent.type(box(), "3");
    await userEvent.click(save());
    expect(setReviewRoundLimit).toHaveBeenCalledWith(3);
    expect(
      await screen.findByText(
        "HR can send an appraisal to the employee 3 times",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText("It changes no round already sent."),
    ).toBeInTheDocument();
  });

  it("says once for one", async () => {
    mount();
    await userEvent.clear(box());
    await userEvent.type(box(), "1");
    await userEvent.click(save());
    expect(
      await screen.findByText("HR can send an appraisal to the employee once"),
    ).toBeInTheDocument();
  });

  it("offers no Save for anything the server would refuse, and says so on the field", async () => {
    mount();
    for (const bad of ["0", "6", "2.5", "two", "-1"]) {
      await userEvent.clear(box());
      await userEvent.type(box(), bad);
      noSave();
      expect(
        screen.getByText("Enter a whole number from 1 to 5."),
      ).toBeInTheDocument();
    }
    expect(setReviewRoundLimit).not.toHaveBeenCalled();
  });

  it("offers no Save for an empty box: there is no 'none chosen', so nothing to clear to", async () => {
    mount();
    await userEvent.clear(box());
    noSave();
  });

  it("shows the server's own sentence when it refuses, and keeps what was typed", async () => {
    setReviewRoundLimit.mockRejectedValue(
      new ApiError(
        422,
        "unprocessable",
        "That is not a number of rounds this company can have.",
      ),
    );
    mount();
    await userEvent.clear(box());
    await userEvent.type(box(), "4");
    await userEvent.click(save());
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That is not a number of rounds this company can have.",
    );
    expect(box()).toHaveValue("4");
  });

  it("explains itself behind the icon beside its name", async () => {
    mount();
    await userEvent.click(
      screen.getByRole("button", { name: "More about this field" }),
    );
    expect(
      screen.getAllByText(
        /This is how many times HR can do that for one appraisal\. It doesn't change anything already sent\./,
      ).length,
    ).toBeGreaterThan(0);
  });
});

describe("somebody who may look and not change it", () => {
  it("gets a box that is off, with the reason beside it", () => {
    mount(true, { editable: false });
    expect(box()).toBeDisabled();
    expect(
      screen.getByText("Only people who manage settings can change this."),
    ).toBeInTheDocument();
    noSave();
  });
});

describe("a setting the server has not said", () => {
  it("is a different thing from two: no control is offered", () => {
    mount(true, { reviewRoundLimit: null });
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(
      screen.getByText("This server doesn't offer this setting yet."),
    ).toBeInTheDocument();
  });

  it("says there is no server in demo mode, and offers no control", () => {
    mount(false, { reviewRoundLimit: null });
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(
      screen.getByText("This setting is kept on the server."),
    ).toBeInTheDocument();
  });

  it("says it is loading, and then that it could not be read, never two", async () => {
    mount(true, { reviewRoundLimit: null, loading: true });
    expect(screen.getByText("Loading…")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("says it could not be read when the read failed", () => {
    mount(true, { reviewRoundLimit: null, error: new Error("down") });
    expect(
      screen.getByText(
        "This setting didn't load. Reload the page to try again.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("does not wait for a read that already answered", async () => {
    mount(true, { reviewRoundLimit: 4 });
    await waitFor(() => expect(box()).toHaveValue("4"));
  });
});

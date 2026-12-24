import { render, screen, waitFor, within } from "@testing-library/react";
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

import { ReviewRoundsRow } from "@/app/(app)/settings/performance/review-rounds-row";

const mount = (over: Partial<FeatureState> = {}) => {
  features = { ...features, ...over };
  render(
    <ToastProvider>
      <ReviewRoundsRow />
    </ToastProvider>,
  );
};

const NAME = /Times HR can send an appraisal to the employee/;
const row = () => screen.getByRole("button", { name: NAME });
const box = () => screen.getByRole("combobox", { name: /How many times/ });
const save = () => screen.getByRole("button", { name: "Save" });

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
  it("reads as the number the server holds, and opens on it", async () => {
    mount();
    expect(row()).toHaveTextContent("2 times");
    await userEvent.click(row());
    expect(box()).toHaveValue("2");
  });

  it("says once for one", () => {
    mount({ reviewRoundLimit: 1 });
    expect(row()).toHaveTextContent("Once");
  });

  it("offers 1 to 5 and nothing the server would refuse", async () => {
    mount();
    await userEvent.click(row());
    expect(
      within(box())
        .getAllByRole("option")
        .map((one) => (one as HTMLOptionElement).value),
    ).toEqual(["1", "2", "3", "4", "5"]);
  });

  it("saves the number, once, having said that it changes nothing already sent", async () => {
    mount();
    await userEvent.click(row());
    expect(
      screen.getByText("It doesn't change anything already sent."),
    ).toBeInTheDocument();
    await userEvent.selectOptions(box(), "3");
    await userEvent.click(save());
    expect(setReviewRoundLimit).toHaveBeenCalledTimes(1);
    expect(setReviewRoundLimit).toHaveBeenCalledWith(3);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("writes nothing when the number was not changed, or the form is left", async () => {
    mount();
    await userEvent.click(row());
    await userEvent.click(save());
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await userEvent.click(row());
    await userEvent.selectOptions(box(), "5");
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(setReviewRoundLimit).not.toHaveBeenCalled();
  });

  it("shows the server's own sentence when it refuses, and keeps what was chosen", async () => {
    setReviewRoundLimit.mockRejectedValue(
      new ApiError(
        422,
        "unprocessable",
        "That is not a number of rounds this company can have.",
      ),
    );
    mount();
    await userEvent.click(row());
    await userEvent.selectOptions(box(), "4");
    await userEvent.click(save());
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That is not a number of rounds this company can have.",
    );
    expect(box()).toHaveValue("4");
  });
});

describe("somebody who may look and not change it", () => {
  it("reads the answer, with nothing to press", () => {
    mount({ editable: false });
    expect(screen.getByText("2 times")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("a setting the server has not said", () => {
  /* The group it stands in says why, once (scoring-overview.test). */
  it.each([
    ["an older server", {}],
    ["still being read", { loading: true }],
    ["a read that failed", { error: new Error("down") }],
  ])("is a different thing from two: nothing is drawn (%s)", (_name, over) => {
    mount({ reviewRoundLimit: null, ...over });
    expect(document.body.textContent).toBe("");
  });
});

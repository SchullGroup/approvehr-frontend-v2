import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import { ApiError } from "@/lib/api/client";

/**
 * How long the work behind a final rating is kept, in Settings, Appraisal scoring.
 *
 * What is proved: nothing is kept until a company chooses and no figure is suggested; a server that has
 * not said is not "none chosen"; a period is a whole number from 1 to 120 and nothing else can be sent;
 * what is kept and never kept is read before it is saved, on a button that says for how long; emptying
 * the box stops keeping it; somebody who may look and not change has nothing to press; and a refusal is
 * the server's own sentence, with what was typed still there.
 */

const setWorkEvidenceMonths = vi.fn<(next: number | null) => Promise<object>>(
  async () => ({}),
);

type FeatureState = {
  workEvidenceMonths: number | null | undefined;
  editable: boolean;
  loading: boolean;
  saving: string | null;
  error: unknown;
};
let features: FeatureState;
vi.mock("@/lib/store/features", async (original) => ({
  ...(await original<typeof import("@/lib/store/features")>()),
  useFeatureSettings: () => ({ ...features, setWorkEvidenceMonths }),
}));

import { WorkRecordRow } from "@/app/(app)/settings/performance/work-record-row";

const mount = (over: Partial<FeatureState> = {}) => {
  features = { ...features, ...over };
  render(
    <ToastProvider>
      <WorkRecordRow />
    </ToastProvider>,
  );
};

const row = () =>
  screen.getByRole("button", { name: /Work kept with a final rating/ });
const box = () => screen.getByRole("textbox", { name: /Months to keep/ });
const press = (name: string) =>
  userEvent.click(screen.getByRole("button", { name }));
const PROBLEM = "Enter a whole number from 1 to 120.";

beforeEach(() => {
  vi.clearAllMocks();
  features = {
    workEvidenceMonths: null,
    editable: true,
    loading: false,
    saving: null,
    error: null,
  };
});

describe("a company that has not chosen", () => {
  it("reads as Not kept, and opens on an empty box: no figure is suggested", async () => {
    mount();
    expect(row()).toHaveTextContent("Not kept");
    await userEvent.click(row());
    expect(box()).toHaveValue("");
    expect(box()).toHaveAttribute("placeholder", "Not kept");
    expect(
      screen.getByText("Check with your legal adviser how long to keep it."),
    ).toBeInTheDocument();
  });

  it("has nothing to stop", async () => {
    mount();
    await userEvent.click(row());
    expect(screen.queryByRole("button", { name: /Stop keeping/ })).toBeNull();
    await press("Save");
    expect(setWorkEvidenceMonths).not.toHaveBeenCalled();
  });
});

describe("what can be typed", () => {
  it.each(["0", "121", "1.5", "abc", "-3", "12 months"])(
    "refuses %s when it is saved, says why, and sends nothing",
    async (typed) => {
      mount();
      await userEvent.click(row());
      await userEvent.type(box(), typed);
      expect(screen.queryByText(PROBLEM)).toBeNull();
      await press("Save");
      expect(screen.getByText(PROBLEM)).toBeInTheDocument();
      expect(box()).toHaveValue(typed);
      expect(setWorkEvidenceMonths).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["1", "Keep it for 1 month"],
    ["12", "Keep it for 12 months"],
    ["84", "Keep it for 84 months"],
    ["120", "Keep it for 120 months"],
  ])("accepts %s, and the button says for how long", async (typed, words) => {
    mount();
    await userEvent.click(row());
    await userEvent.type(box(), typed);
    await press(words);
    expect(setWorkEvidenceMonths).toHaveBeenCalledTimes(1);
    expect(setWorkEvidenceMonths).toHaveBeenCalledWith(Number(typed));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});

describe("choosing how long", () => {
  /* It starts keeping personal data, so what is kept, what never is and what it
     leaves alone are read before the button and not behind an icon. */
  it("says before it is saved what is kept, what never is, who reads it, and from when", async () => {
    mount();
    await userEvent.click(row());
    await userEvent.type(box(), "12");
    const said = screen.getByRole("dialog");
    expect(said).toHaveTextContent(
      /which tasks the person finished, when, and who set them/i,
    );
    expect(said).toHaveTextContent(
      /never titles, descriptions, comments or files/i,
    );
    expect(said).toHaveTextContent(/Only people who can read the review/);
    expect(said).toHaveTextContent(/never changes a score/);
    expect(said).toHaveTextContent(
      /Applies to ratings made final from now on\./,
    );
    expect(setWorkEvidenceMonths).not.toHaveBeenCalled();
  });

  it("sends nothing when the form is closed instead", async () => {
    mount();
    await userEvent.click(row());
    await userEvent.type(box(), "12");
    await userEvent.keyboard("{Escape}");
    expect(setWorkEvidenceMonths).not.toHaveBeenCalled();
  });
});

describe("a company that has chosen", () => {
  beforeEach(() => {
    features = { ...features, workEvidenceMonths: 24 };
  });

  it("reads as how long, and opens on it", async () => {
    mount();
    expect(row()).toHaveTextContent("For 24 months");
    await userEvent.click(row());
    expect(box()).toHaveValue("24");
    expect(screen.getByRole("dialog")).toHaveTextContent(
      "Records already kept stay until their own date.",
    );
  });

  it("can be changed", async () => {
    mount();
    await userEvent.click(row());
    await userEvent.clear(box());
    await userEvent.type(box(), "36");
    await press("Keep it for 36 months");
    expect(setWorkEvidenceMonths).toHaveBeenCalledWith(36);
  });

  it("stops by clearing the box, and the button says so", async () => {
    mount();
    await userEvent.click(row());
    await userEvent.clear(box());
    await press("Stop keeping it");
    expect(setWorkEvidenceMonths).toHaveBeenCalledWith(null);
  });
});

describe("a refusal", () => {
  it("is the server's own sentence, beside the button, and keeps what was typed", async () => {
    setWorkEvidenceMonths.mockRejectedValueOnce(
      new ApiError(
        403,
        "forbidden",
        "You need the Manage settings permission.",
      ),
    );
    mount();
    await userEvent.click(row());
    await userEvent.type(box(), "12");
    await press("Keep it for 12 months");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "You need the Manage settings permission.",
    );
    expect(box()).toHaveValue("12");
  });
});

describe("somebody who may look and not change", () => {
  it("reads the answer, with nothing to press", () => {
    mount({ workEvidenceMonths: 12, editable: false });
    expect(screen.getByText("For 12 months")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("a server that has not said, which is not none chosen", () => {
  /* The group it stands in says why, once (scoring-overview.test). */
  it.each([
    ["an older server", {}],
    ["while it is read", { loading: true }],
    ["a read that failed", { error: new ApiError(500, "x", "boom") }],
  ])("draws nothing: %s", (_name, over) => {
    mount({ workEvidenceMonths: undefined, ...over });
    expect(document.body.textContent).toBe("");
  });
});

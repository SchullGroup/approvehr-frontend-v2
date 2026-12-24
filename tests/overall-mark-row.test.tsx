import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import { ApiError } from "@/lib/api/client";

/**
 * The switch for the overall mark, in Settings, Appraisal scoring.
 *
 * The cases are the states that are not simply "on" and "off": a server that
 * does not know the setting, no server at all, a read that failed, somebody who
 * may look and not change, and that the card says nothing about Self-assessment:
 * the part is read from the answers when there is no overall mark, so a warning
 * that it "has nothing to count" would describe something that no longer happens.
 */

const setOverallMark = vi.fn<(next: boolean) => Promise<object>>(
  async () => ({}),
);

type FeatureState = {
  overallMark: boolean | null;
  editable: boolean;
  loading: boolean;
  saving: string | null;
  error: unknown;
};
let features: FeatureState = {
  overallMark: false,
  editable: true,
  loading: false,
  saving: null,
  error: null,
};
vi.mock("@/lib/store/features", async (original) => ({
  ...(await original<typeof import("@/lib/store/features")>()),
  useFeatureSettings: () => ({ ...features, setOverallMark }),
}));

import { OverallMarkRow } from "@/app/(app)/settings/performance/overall-mark-row";

/** The rules are behind the info icon beside the switch's name. */
const tip = () =>
  screen
    .getByRole("button", { name: /^More about this/ })
    .getAttribute("aria-label")!;

const mount = (
  props: Partial<Parameters<typeof OverallMarkRow>[0]> = {},
  over: Partial<FeatureState> = {},
) => {
  features = { ...features, ...over };
  const onChanged = vi.fn();
  render(
    <ToastProvider>
      <OverallMarkRow onChanged={onChanged} {...props} />
    </ToastProvider>,
  );
  return { onChanged };
};

beforeEach(() => {
  vi.clearAllMocks();
  features = {
    overallMark: false,
    editable: true,
    loading: false,
    saving: null,
    error: null,
  };
});

describe("the switch", () => {
  it("reads off, with no line under it: what the person does with it is behind the icon", () => {
    mount();
    expect(screen.getByRole("switch")).not.toBeChecked();
    expect(
      screen.queryByText(/People pick one of the rating names/),
    ).toBeNull();
    expect(tip()).toMatch(/People pick one of the rating names\./);
  });

  it("is named by what it asks, not by the icon beside it", () => {
    mount();
    expect(
      screen.getByRole("switch", {
        name: "Ask for an overall rating at the end of each appraisal",
      }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("heading")).toBeNull();
  });

  it("reads on", () => {
    mount({}, { overallMark: true });
    expect(screen.getByRole("switch")).toBeChecked();
  });

  it("says behind the info icon when it applies, and that a given rating never changes", () => {
    mount();
    expect(tip()).toMatch(
      /It applies to forms opened from now on, and a rating already given never changes\./,
    );
  });

  it("turns on with one press, and tells the page to read the weights again", async () => {
    const { onChanged } = mount();
    await userEvent.click(screen.getByRole("switch"));
    expect(setOverallMark).toHaveBeenCalledTimes(1);
    expect(setOverallMark).toHaveBeenCalledWith(true);
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    /* The switch moving is the answer: nothing is announced over it. */
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("turns off the same way", async () => {
    const { onChanged } = mount({}, { overallMark: true });
    await userEvent.click(screen.getByRole("switch"));
    expect(setOverallMark).toHaveBeenCalledWith(false);
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
  });

  it("shows the server's refusal and does not claim a change", async () => {
    setOverallMark.mockRejectedValueOnce(
      new ApiError(403, "forbidden", "You cannot change that."),
    );
    const { onChanged } = mount();
    await userEvent.click(screen.getByRole("switch"));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "You cannot change that.",
    );
    expect(screen.getByRole("switch")).not.toBeChecked();
    expect(onChanged).not.toHaveBeenCalled();
  });

  it("is read-only for somebody who may not change company settings", () => {
    mount({}, { editable: false });
    expect(screen.getByRole("switch")).toBeDisabled();
  });

  it("is held while it is saving", () => {
    mount({}, { saving: "overallMark" });
    expect(screen.getByRole("switch")).toBeDisabled();
  });
});

/**
 * The switch where a manager's form can ask for a mark whatever the switch says.
 *
 * On a server that has the Manager appraisal part, a manager's form in a period
 * that weights the part asks for a mark and needs one regardless of the switch.
 * So what is behind the icon names the exception. Where the
 * weights are not in, or could not be read, nothing is known, so nothing is
 * claimed about managers; and nothing anywhere says the mark is or is not
 * counted, which is the weights tab's to say.
 */
describe("where the server has the Manager appraisal part", () => {
  const has = { state: "has", label: "Line view" } as const;

  it("names the exception behind the icon, in the company's own word", () => {
    mount({ managerAppraisal: has });
    expect(tip()).toMatch(
      /Managers must give one in a period that weights Line view\./,
    );
    expect(screen.queryByText(/is not counted/)).toBeNull();
    expect(screen.queryByText(/shown beside the score/)).toBeNull();
  });
});

describe("where nothing is known about the part, or the server predates it", () => {
  it.each([
    ["not known", { state: "unknown" } as const],
    ["a server that predates it", { state: "none" } as const],
  ])(
    "%s: says nothing about managers, or about the mark counting",
    (_name, part) => {
      mount({ managerAppraisal: part });
      expect(tip()).toMatch(/People pick one of the rating names\./);
      expect(tip()).not.toMatch(/Managers must|counted|optional/i);
    },
  );
});

describe("where there is no answer to show", () => {
  /* The group it stands in says why, once (scoring-overview.test). */
  it.each([
    ["a server that does not have the setting", {}],
    ["still being asked", { loading: true }],
    ["a read that failed", { error: new Error("boom") }],
  ])("draws nothing, and does not call it off: %s", (_name, over) => {
    mount({}, { overallMark: null, ...over });
    expect(document.body.textContent).toBe("");
  });
});

describe("what it says about Self-assessment", () => {
  /* Nothing, whatever is set. Self-assessment counts from the answers when there
     is no overall mark, so there is no state in which the card has a warning true
     enough to give. It used to give one, and was wrong the day the part began to
     read the answers. */
  it.each([
    ["off", false],
    ["on", true],
    ["not said", null],
  ] as const)("says nothing about it when the score is %s", (_name, value) => {
    mount({}, { overallMark: value });
    expect(document.body.innerHTML).not.toMatch(/Self-assessment/);
    expect(screen.queryByText(/nothing to count/i)).toBeNull();
  });
});

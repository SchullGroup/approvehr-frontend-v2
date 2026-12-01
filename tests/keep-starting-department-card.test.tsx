import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import { ApiError } from "@/lib/api/client";

/**
 * The switch for which department's weights a person who changes department is scored on.
 *
 * The cases are the states that are not simply "on" and "off": a server that does not say, no server at
 * all, settings still on their way, somebody who may look and not change, and that turning it **off**
 * asks first where turning it on does not. The sentence under it is the server's and is drawn as it came.
 */

const setKeep = vi.fn<(next: boolean) => Promise<object>>(async () => ({}));

type FeatureState = {
  keepStartingDepartmentWeights: boolean | null;
  editable: boolean;
  loading: boolean;
  saving: string | null;
  error: unknown;
};
let features: FeatureState = {
  keepStartingDepartmentWeights: true,
  editable: true,
  loading: false,
  saving: null,
  error: null,
};
vi.mock("@/lib/store/features", async (original) => ({
  ...(await original<typeof import("@/lib/store/features")>()),
  useFeatureSettings: () => ({
    ...features,
    setKeepStartingDepartmentWeights: setKeep,
  }),
}));

import { KeepStartingDepartmentCard } from "@/app/(app)/settings/performance/keep-starting-department-card";

const SENTENCE =
  "A person who changes department during a period is scored with the weights of the department they were in when the period started. It is fixed for each period when the period starts.";

const mount = (
  props: Partial<Parameters<typeof KeepStartingDepartmentCard>[0]> = {},
  over: Partial<FeatureState> = {},
) => {
  features = { ...features, ...over };
  const onChanged = vi.fn();
  const view = render(
    <ToastProvider>
      <KeepStartingDepartmentCard
        connected
        sentence={SENTENCE}
        onChanged={onChanged}
        {...props}
      />
    </ToastProvider>,
  );
  return { onChanged, ...view };
};

const the = () => screen.getByRole("switch");

beforeEach(() => {
  vi.clearAllMocks();
  features = {
    keepStartingDepartmentWeights: true,
    editable: true,
    loading: false,
    saving: null,
    error: null,
  };
});

describe("the switch", () => {
  it("reads on, which is the owner's decision for every company", () => {
    mount();
    expect(the()).toBeChecked();
  });

  it("reads off where the company has chosen off", () => {
    mount({}, { keepStartingDepartmentWeights: false });
    expect(the()).not.toBeChecked();
  });

  it("is named by what it decides, not by the icon beside it", () => {
    mount();
    expect(
      screen.getByRole("switch", {
        name: "Keep people on the weights of the department they started the period in",
      }),
    ).toBeInTheDocument();
  });

  it("says what the rule is and what it decides, behind the info icon", async () => {
    mount();
    await userEvent.click(
      screen.getByRole("button", { name: "About changing department" }),
    );
    expect(
      screen.getByText(
        /It is fixed for each period when the period starts, and it decides nothing for a company whose departments all follow its weights\./,
      ),
    ).toBeInTheDocument();
  });
});

describe("the server's sentence", () => {
  it("is drawn verbatim under the switch", () => {
    mount();
    expect(screen.getByText(SENTENCE)).toBeInTheDocument();
  });

  it("is the one the server sent for the rule in force, not one of ours, so it follows what the server says", () => {
    const off =
      "A person who changes department during a period is scored with the weights of the department they are in now. It is fixed for each period when the period starts.";
    mount({ sentence: off }, { keepStartingDepartmentWeights: false });
    expect(screen.getByText(off)).toBeInTheDocument();
    expect(screen.queryByText(SENTENCE)).toBeNull();
  });

  it("is not made up where the server sent none", () => {
    mount({ sentence: null });
    expect(screen.queryByText(/A person who changes department/)).toBeNull();
  });
});

describe("turning it on", () => {
  it("is one press, and tells the page to read the sentence again", async () => {
    const { onChanged } = mount({}, { keepStartingDepartmentWeights: false });
    await userEvent.click(the());
    expect(setKeep).toHaveBeenCalledWith(true);
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(
      screen.queryByRole("dialog", { name: /department they are in now/ }),
    ).toBeNull();
  });
});

describe("turning it off", () => {
  it("asks first, and says what it does and that a started period keeps its rule", async () => {
    mount();
    await userEvent.click(the());
    const dialog = screen.getByRole("dialog", {
      name: "Score people on the department they are in now?",
    });
    expect(
      within(dialog).getByText(
        /A period that has already started keeps the rule it started with\./,
      ),
    ).toBeInTheDocument();
    expect(setKeep).not.toHaveBeenCalled();
  });

  it("saves only once it is confirmed", async () => {
    const { onChanged } = mount();
    await userEvent.click(the());
    await userEvent.click(
      screen.getByRole("button", { name: "Switch it off" }),
    );
    expect(setKeep).toHaveBeenCalledWith(false);
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it("changes nothing when it is not confirmed", async () => {
    const { onChanged } = mount();
    await userEvent.click(the());
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(setKeep).not.toHaveBeenCalled();
    expect(onChanged).not.toHaveBeenCalled();
  });

  it("shows the server's refusal in its own words and keeps the switch where it was", async () => {
    setKeep.mockRejectedValueOnce(
      new ApiError(422, "unprocessable", "That cannot be changed right now."),
    );
    mount();
    await userEvent.click(the());
    await userEvent.click(
      screen.getByRole("button", { name: "Switch it off" }),
    );
    expect(
      await screen.findByText("That cannot be changed right now."),
    ).toBeInTheDocument();
    expect(the()).toBeChecked();
  });
});

describe("three states that are not off", () => {
  it("offers no switch where the server has not said, and no claim that it is off", () => {
    mount({ sentence: null }, { keepStartingDepartmentWeights: null });
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.queryByText(/not on/i)).toBeNull();
  });

  it("still draws the server's sentence where it has one and the settings do not say", () => {
    mount({}, { keepStartingDepartmentWeights: null });
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.getByText(SENTENCE)).toBeInTheDocument();
  });

  it("offers no switch with no server", () => {
    mount({ connected: false, sentence: null });
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("draws nothing while the company's settings are on their way", () => {
    const { container } = mount(
      { sentence: null },
      { keepStartingDepartmentWeights: null, loading: true },
    );
    expect(container).toBeEmptyDOMElement();
  });
});

describe("a reader who may not change it", () => {
  it("sees the switch greyed, with the reason beside it", () => {
    mount({}, { editable: false });
    expect(the()).toBeDisabled();
    expect(
      screen.getByText("Only people who manage settings can change this."),
    ).toBeInTheDocument();
  });
});

import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import { ApiError } from "@/lib/api/client";

/**
 * The switch for whether a sub-department with no weights of its own follows the department above it.
 *
 * The cases are the states that are not simply "on" and "off": a server that does not say, no server at
 * all, settings still on their way, somebody who may look and not change, and that turning it **on**
 * asks first where turning it off does not (the other way round from the mover switch). The sentence
 * under it is the server's and is drawn as it came.
 */

const setFollow = vi.fn<(next: boolean) => Promise<object>>(async () => ({}));

type FeatureState = {
  subDepartmentsFollowParent: boolean | null;
  editable: boolean;
  loading: boolean;
  saving: string | null;
  error: unknown;
};
let features: FeatureState = {
  subDepartmentsFollowParent: false,
  editable: true,
  loading: false,
  saving: null,
  error: null,
};
vi.mock("@/lib/store/features", async (original) => ({
  ...(await original<typeof import("@/lib/store/features")>()),
  useFeatureSettings: () => ({
    ...features,
    setSubDepartmentsFollowParent: setFollow,
  }),
}));

import { FollowParentCard } from "@/app/(app)/settings/performance/follow-parent-card";

const OFF_SENTENCE =
  "A sub-department that has no weights of its own is scored on the company's weights, whether or not the department it belongs to has some. It is fixed for each period when the period starts.";
const ON_SENTENCE =
  "A sub-department that has no weights of its own is scored on the weights of the nearest department above it that has some, and on the company's if none does. It is fixed for each period when the period starts.";

const mount = (
  props: Partial<Parameters<typeof FollowParentCard>[0]> = {},
  over: Partial<FeatureState> = {},
) => {
  features = { ...features, ...over };
  const onChanged = vi.fn();
  const view = render(
    <ToastProvider>
      <FollowParentCard
        connected
        sentence={OFF_SENTENCE}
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
    subDepartmentsFollowParent: false,
    editable: true,
    loading: false,
    saving: null,
    error: null,
  };
});

describe("the switch", () => {
  it("reads off, which is what every company has until it chooses", () => {
    mount();
    expect(the()).not.toBeChecked();
  });

  it("reads on where the company has chosen on", () => {
    mount({ sentence: ON_SENTENCE }, { subDepartmentsFollowParent: true });
    expect(the()).toBeChecked();
  });

  it("is named by what it decides, not by the icon beside it", () => {
    mount();
    expect(
      screen.getByRole("switch", {
        name: "Sub-departments follow the weights of the department above them",
      }),
    ).toBeInTheDocument();
  });

  it("says what on and off each decide, and what neither touches, behind the info icon", async () => {
    mount();
    await userEvent.click(
      screen.getByRole("button", {
        name: "About sub-departments following the department above",
      }),
    );
    expect(
      screen.getByText(
        /A sub-department with weights of its own keeps them either way\./,
      ),
    ).toBeInTheDocument();
  });
});

describe("the server's sentence", () => {
  it("is drawn verbatim under the switch", () => {
    mount();
    expect(screen.getByText(OFF_SENTENCE)).toBeInTheDocument();
  });

  it("is the one the server sent for the rule in force, so it follows what the server says", () => {
    mount({ sentence: ON_SENTENCE }, { subDepartmentsFollowParent: true });
    expect(screen.getByText(ON_SENTENCE)).toBeInTheDocument();
    expect(screen.queryByText(OFF_SENTENCE)).toBeNull();
  });

  it("is not made up where the server sent none", () => {
    mount({ sentence: null });
    expect(
      screen.queryByText(/A sub-department that has no weights/),
    ).toBeNull();
  });
});

describe("turning it on", () => {
  it("asks first, and says what it does and that a started period keeps its rule", async () => {
    mount();
    await userEvent.click(the());
    const dialog = screen.getByRole("dialog", {
      name: "Let sub-departments follow the department above?",
    });
    expect(
      within(dialog).getByText(
        /A period that has already started keeps the rule it started with\./,
      ),
    ).toBeInTheDocument();
    expect(setFollow).not.toHaveBeenCalled();
  });

  it("saves only once it is confirmed, and tells the page to read the sentence again", async () => {
    const { onChanged } = mount();
    await userEvent.click(the());
    await userEvent.click(screen.getByRole("button", { name: "Switch it on" }));
    expect(setFollow).toHaveBeenCalledWith(true);
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    /* The toast says what is now so, and that it applies to the next period. */
    expect(
      await screen.findByText("Sub-departments follow the department above"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Applies to the next period you start."),
    ).toBeInTheDocument();
  });

  it("changes nothing when it is not confirmed", async () => {
    const { onChanged } = mount();
    await userEvent.click(the());
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(setFollow).not.toHaveBeenCalled();
    expect(onChanged).not.toHaveBeenCalled();
  });

  it("shows the server's refusal in its own words and keeps the switch where it was", async () => {
    setFollow.mockRejectedValueOnce(
      new ApiError(422, "unprocessable", "That cannot be changed right now."),
    );
    mount();
    await userEvent.click(the());
    await userEvent.click(screen.getByRole("button", { name: "Switch it on" }));
    expect(
      await screen.findByText("That cannot be changed right now."),
    ).toBeInTheDocument();
    expect(the()).not.toBeChecked();
  });
});

describe("turning it off", () => {
  it("is one press with no question, because off is what every company had", async () => {
    const { onChanged } = mount(
      { sentence: ON_SENTENCE },
      { subDepartmentsFollowParent: true },
    );
    await userEvent.click(the());
    expect(setFollow).toHaveBeenCalledWith(false);
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(
      await screen.findByText("Sub-departments follow the company"),
    ).toBeInTheDocument();
  });
});

describe("three states that are not off", () => {
  it("offers no switch where the server has not said, and no claim that it is off", () => {
    const { container } = mount(
      { sentence: null },
      { subDepartmentsFollowParent: null },
    );
    expect(screen.queryByRole("switch")).toBeNull();
    expect(container).toBeEmptyDOMElement();
  });

  it("draws nothing even with a sentence where the settings do not say: a sentence about a switch there is not", () => {
    const { container } = mount({}, { subDepartmentsFollowParent: null });
    expect(container).toBeEmptyDOMElement();
  });

  it("offers no switch with no server", () => {
    mount({ connected: false, sentence: null });
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("draws nothing while the company's settings are on their way", () => {
    const { container } = mount(
      { sentence: null },
      { subDepartmentsFollowParent: null, loading: true },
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

import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import type { ApiAppraiserRuleOptions } from "@/lib/api/appraiser-rule-options";

/**
 * The Appraisers tab.
 *
 * What is asserted: the server's sentences are drawn as they came, under the control each belongs to;
 * turning reach **on** asks first and off does not; letting a level win asks first and going back to "use
 * neither" does not; a refusal is the server's own sentence under the control that asked and the control
 * goes back to what the server holds; and the four states that are not "both at their defaults" (loading,
 * failed, a server that predates the settings, no server) each draw no control.
 */

const save = vi.fn<(body: object) => Promise<ApiAppraiserRuleOptions | null>>(
  async () => null,
);

type State = {
  view: ApiAppraiserRuleOptions | null;
  loading: boolean;
  error: ApiError | null;
  predates: boolean;
  connected: boolean;
  editable: boolean;
};

const options = (
  over: Partial<ApiAppraiserRuleOptions> = {},
): ApiAppraiserRuleOptions => ({
  departmentRulesReachSubDepartments: false,
  appraiserRulePrecedence: "CONFLICT",
  reach: {
    sentence:
      "Turned on, 3 people in the departments below one that has a rule would be appraised by it.",
    people: 3,
  },
  precedence: {
    sentence:
      "When a team rule and a job role rule name different appraisers for somebody, neither is used. 1 person is in that position now.",
    people: 1,
  },
  when: "A period reads this when it starts. One that is running keeps the appraisers it was given.",
  ...over,
});

let state: State;
const reload = vi.fn();
vi.mock("@/lib/store/appraiser-rule-options", () => ({
  useAppraiserRuleOptions: () => ({ ...state, reload, save }),
}));

import { AppraisersPanel } from "@/app/(app)/settings/performance/appraisers-panel";

const mount = (over: Partial<State> = {}, connected = true) => {
  state = { ...state, ...over };
  return render(
    <ToastProvider>
      <AppraisersPanel connected={connected} />
    </ToastProvider>,
  );
};

const reachSwitch = () => screen.getByRole("switch");
const select = () => screen.getByRole("combobox");

beforeEach(() => {
  vi.clearAllMocks();
  save.mockImplementation(async () => options());
  state = {
    view: options(),
    loading: false,
    error: null,
    predates: false,
    connected: true,
    editable: true,
  };
});

describe("what it says", () => {
  it("draws the server's two sentences and its line about when, as they came", () => {
    mount();
    expect(
      screen.getByText(options().reach.sentence as string),
    ).toBeInTheDocument();
    expect(
      screen.getByText(options().precedence.sentence as string),
    ).toBeInTheDocument();
    expect(screen.getByText(options().when as string)).toBeInTheDocument();
  });

  it("makes up no sentence where the server sent none", () => {
    mount({
      view: options({
        reach: { sentence: null, people: null },
        precedence: { sentence: null, people: null },
        when: null,
      }),
    });
    expect(screen.queryByText(/people in the departments below/)).toBeNull();
    expect(screen.queryByText(/A period reads this/)).toBeNull();
  });

  it("starts off, with neither rule winning, which is what every company has until it chooses", () => {
    mount();
    expect(reachSwitch()).not.toBeChecked();
    expect(select()).toHaveValue("CONFLICT");
  });

  it("reads each setting the server holds", () => {
    mount({
      view: options({
        departmentRulesReachSubDepartments: true,
        appraiserRulePrecedence: "JOB_ROLE",
      }),
    });
    expect(reachSwitch()).toBeChecked();
    expect(select()).toHaveValue("JOB_ROLE");
  });

  it("names each control by what it decides and offers the three ways a rule can win", () => {
    mount();
    expect(
      screen.getByRole("switch", {
        name: "A department's rule also covers the departments below it",
      }),
    ).toBeInTheDocument();
    expect(
      within(select())
        .getAllByRole("option")
        .map((one) => one.textContent),
    ).toEqual([
      "Use neither, and list the person",
      "The team's rule wins",
      "The job role's rule wins",
    ]);
  });
});

describe("reach", () => {
  it("asks first when it is turned on, and says a running period keeps its appraisers", async () => {
    mount();
    await userEvent.click(reachSwitch());
    const dialog = screen.getByRole("dialog", {
      name: "Let department rules reach sub-departments?",
    });
    expect(dialog).toHaveTextContent(/One that is running keeps/);
    expect(save).not.toHaveBeenCalled();
    expect(reachSwitch()).not.toBeChecked();
  });

  it("changes nothing when it is not confirmed", async () => {
    mount();
    await userEvent.click(reachSwitch());
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(save).not.toHaveBeenCalled();
  });

  it("sends the one setting when it is confirmed, and says it applies to the next period", async () => {
    mount();
    await userEvent.click(reachSwitch());
    await userEvent.click(screen.getByRole("button", { name: "Turn on" }));
    await waitFor(() =>
      expect(save).toHaveBeenCalledWith({
        departmentRulesReachSubDepartments: true,
      }),
    );
    expect(
      await screen.findByText("Department rules now reach sub-departments"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Applies to the next period you start."),
    ).toBeInTheDocument();
  });

  it("turns off in one press, because off is what every company had", async () => {
    mount({
      view: options({ departmentRulesReachSubDepartments: true }),
    });
    await userEvent.click(reachSwitch());
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() =>
      expect(save).toHaveBeenCalledWith({
        departmentRulesReachSubDepartments: false,
      }),
    );
  });

  it("says the server's refusal in its own words under the switch, and keeps it where it was", async () => {
    save.mockRejectedValueOnce(
      new ApiError(
        403,
        "forbidden",
        "You are one of the people this applies to, so you cannot choose your own appraiser.",
      ),
    );
    mount();
    await userEvent.click(reachSwitch());
    await userEvent.click(screen.getByRole("button", { name: "Turn on" }));
    const refusal = await screen.findByText(
      /you cannot choose your own appraiser/,
    );
    expect(refusal).toBeInTheDocument();
    expect(reachSwitch()).not.toBeChecked();
    /* It sits under the switch that asked, above the list. */
    expect(
      select().compareDocumentPosition(refusal) &
        Node.DOCUMENT_POSITION_PRECEDING,
    ).toBeTruthy();
  });
});

describe("which rule wins", () => {
  it("asks first when the team's rule is chosen, in the team's words", async () => {
    mount();
    await userEvent.selectOptions(select(), "TEAM");
    const dialog = screen.getByRole("dialog", {
      name: "Let the team's rule win?",
    });
    expect(dialog).toHaveTextContent(
      /the team's rule will be used and the job role's set aside/,
    );
    expect(save).not.toHaveBeenCalled();
    /* It goes on showing what the server holds until it is confirmed. */
    expect(select()).toHaveValue("CONFLICT");
  });

  it("asks first when the job role's rule is chosen, in the job role's words", async () => {
    mount();
    await userEvent.selectOptions(select(), "JOB_ROLE");
    const dialog = screen.getByRole("dialog", {
      name: "Let the job role's rule win?",
    });
    expect(dialog).toHaveTextContent(
      /the job role's rule will be used and the team's set aside/,
    );
  });

  it("sends the one setting when it is confirmed", async () => {
    mount();
    await userEvent.selectOptions(select(), "TEAM");
    await userEvent.click(screen.getByRole("button", { name: "Choose" }));
    await waitFor(() =>
      expect(save).toHaveBeenCalledWith({ appraiserRulePrecedence: "TEAM" }),
    );
    expect(
      await screen.findByText("The team's rule wins when they disagree"),
    ).toBeInTheDocument();
  });

  it("goes back to using neither in one press", async () => {
    mount({ view: options({ appraiserRulePrecedence: "TEAM" }) });
    await userEvent.selectOptions(select(), "CONFLICT");
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() =>
      expect(save).toHaveBeenCalledWith({
        appraiserRulePrecedence: "CONFLICT",
      }),
    );
  });

  it("changes nothing when it is not confirmed", async () => {
    mount();
    await userEvent.selectOptions(select(), "TEAM");
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(save).not.toHaveBeenCalled();
    expect(select()).toHaveValue("CONFLICT");
  });

  it("says the server's refusal under the control that asked, not under the other one", async () => {
    save.mockRejectedValueOnce(
      new ApiError(403, "forbidden", "Only the Owner can change it."),
    );
    mount();
    await userEvent.selectOptions(select(), "TEAM");
    await userEvent.click(screen.getByRole("button", { name: "Choose" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Only the Owner can change it.");
    expect(select()).toHaveValue("CONFLICT");
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    /* It sits under the list that asked, not under the switch above it. */
    expect(
      select().compareDocumentPosition(alert) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
});

describe("somebody who may not change settings", () => {
  it("is told why and shown no control: the server refuses them the read", () => {
    mount({ editable: false, view: null });
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(
      screen.getByText(
        "Only people who manage settings can see and change these choices.",
      ),
    ).toBeInTheDocument();
  });
});

describe("the states that are not both at their defaults", () => {
  it("draws no control with no server, and says the setting is kept on the server", () => {
    mount({}, false);
    expect(screen.queryByRole("switch")).toBeNull();
    expect(
      screen.getByText("This setting is kept on the server."),
    ).toBeInTheDocument();
  });

  it("draws no control on a server that predates the settings, and says so", () => {
    mount({ predates: true, view: null });
    expect(screen.queryByRole("switch")).toBeNull();
    expect(
      screen.getByText("This server doesn't offer this setting yet."),
    ).toBeInTheDocument();
  });

  it("draws no control while the settings are on their way", () => {
    mount({ loading: true, view: null });
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("draws no control, and no default, when the read failed", () => {
    mount({
      view: null,
      error: new ApiError(500, "internal", "Something broke."),
    });
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.queryByText(/Use neither/)).toBeNull();
  });
});

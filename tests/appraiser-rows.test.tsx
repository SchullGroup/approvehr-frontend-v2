import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import type { ApiAppraiserRuleOptions } from "@/lib/api/appraiser-rule-options";

/**
 * The Appraisers rows of Appraisal scoring.
 *
 * What is asserted: the server's sentences are drawn as they came, under the row each belongs to;
 * turning reach **on** asks first and off does not; what letting a level win does is read before it is
 * saved; a refusal is the server's own sentence where it was asked and the row goes on showing what the
 * server holds. The states that are not "both at their defaults" (loading, failed, a server that
 * predates the settings, no server, somebody who may not change them) are in scoring-overview.test.
 */

const save = vi.fn<(body: object) => Promise<ApiAppraiserRuleOptions | null>>(
  async () => null,
);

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

import { AppraiserRows } from "@/app/(app)/settings/performance/appraiser-rows";

const mount = (over: Partial<ApiAppraiserRuleOptions> = {}) =>
  render(
    <ToastProvider>
      <AppraiserRows view={options(over)} save={save} />
    </ToastProvider>,
  );

const reachSwitch = () => screen.getByRole("switch", { hidden: true });
/** Which rule wins, as the answer it reads as. */
const wins = () =>
  screen.getByRole("button", {
    name: /When a team rule and a job role rule name different appraisers/,
    hidden: true,
  });
const pick = async (name: string) => {
  await userEvent.click(wins());
  await userEvent.click(screen.getByRole("radio", { name }));
};
const keep = () =>
  userEvent.click(screen.getByRole("button", { name: "Save" }));

beforeEach(() => {
  vi.clearAllMocks();
  save.mockImplementation(async () => options());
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
      reach: { sentence: null, people: null },
      precedence: { sentence: null, people: null },
      when: null,
    });
    expect(screen.queryByText(/people in the departments below/)).toBeNull();
    expect(screen.queryByText(/A period reads this/)).toBeNull();
  });

  it("starts off, with neither rule winning, which is what every company has until it chooses", () => {
    mount();
    expect(reachSwitch()).not.toBeChecked();
    expect(wins()).toHaveTextContent("Use neither, and list the person");
  });

  it("reads each setting the server holds", () => {
    mount({
      departmentRulesReachSubDepartments: true,
      appraiserRulePrecedence: "JOB_ROLE",
    });
    expect(reachSwitch()).toBeChecked();
    expect(wins()).toHaveTextContent("The job role's rule wins");
  });

  it("names each control by what it decides and offers the three ways a rule can win", async () => {
    mount();
    expect(
      screen.getByRole("switch", {
        name: "A department's rule also covers the departments below it",
      }),
    ).toBeInTheDocument();
    await userEvent.click(wins());
    for (const name of [
      "Use neither, and list the person",
      "The team's rule wins",
      "The job role's rule wins",
    ])
      expect(screen.getByRole("radio", { name })).toBeInTheDocument();
    expect(screen.getAllByRole("radio")).toHaveLength(3);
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

  it("sends the one setting when it is confirmed", async () => {
    mount();
    await userEvent.click(reachSwitch());
    await userEvent.click(screen.getByRole("button", { name: "Turn on" }));
    await waitFor(() =>
      expect(save).toHaveBeenCalledWith({
        departmentRulesReachSubDepartments: true,
      }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("turns off in one press, because off is what every company had", async () => {
    mount({ departmentRulesReachSubDepartments: true });
    await userEvent.click(reachSwitch());
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() =>
      expect(save).toHaveBeenCalledWith({
        departmentRulesReachSubDepartments: false,
      }),
    );
  });

  it("says the server's refusal in its own words in the question, and keeps the switch where it was", async () => {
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
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /you cannot choose your own appraiser/,
    );
    expect(reachSwitch()).not.toBeChecked();
  });
});

describe("which rule wins", () => {
  it("says what the team's rule winning does, and that a running period keeps its appraisers, before it is saved", async () => {
    mount();
    await pick("The team's rule wins");
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent(
      /the team's rule will be used and the job role's set aside/,
    );
    expect(dialog).toHaveTextContent(/One that is running keeps/);
    expect(save).not.toHaveBeenCalled();
    /* The row goes on showing what the server holds until it is saved. */
    expect(wins()).toHaveTextContent("Use neither, and list the person");
  });

  it("says it in the job role's words when that is picked", async () => {
    mount();
    await pick("The job role's rule wins");
    expect(screen.getByRole("dialog")).toHaveTextContent(
      /the job role's rule will be used and the team's set aside/,
    );
  });

  it("says a running period keeps its appraisers whichever is picked", async () => {
    mount({ appraiserRulePrecedence: "TEAM" });
    await pick("Use neither, and list the person");
    expect(screen.getByRole("dialog")).toHaveTextContent(
      /One that is running keeps/,
    );
  });

  it("sends the one setting", async () => {
    mount();
    await pick("The team's rule wins");
    await keep();
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith({ appraiserRulePrecedence: "TEAM" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("goes back to using neither the same way", async () => {
    mount({ appraiserRulePrecedence: "TEAM" });
    await pick("Use neither, and list the person");
    await keep();
    expect(save).toHaveBeenCalledWith({ appraiserRulePrecedence: "CONFLICT" });
  });

  it("changes nothing when it is left, or saved as it was", async () => {
    mount();
    await pick("The team's rule wins");
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await userEvent.click(wins());
    /* What was picked and left is not what it opens on next time. */
    expect(
      screen.getByRole("radio", { name: "Use neither, and list the person" }),
    ).toBeChecked();
    await keep();
    expect(save).not.toHaveBeenCalled();
  });

  it("says the server's refusal once, in the form that asked, and keeps what was picked", async () => {
    save.mockRejectedValueOnce(
      new ApiError(403, "forbidden", "Only the Owner can change it."),
    );
    mount();
    await pick("The team's rule wins");
    await keep();
    const alert = await within(screen.getByRole("dialog")).findByRole("alert");
    expect(alert).toHaveTextContent("Only the Owner can change it.");
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(
      screen.getByRole("radio", { name: /The team's rule wins/ }),
    ).toBeChecked();
    expect(wins()).toHaveTextContent("Use neither, and list the person");
  });
});

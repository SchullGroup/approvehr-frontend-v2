import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/client";
import type { PermissionKey } from "@/lib/permission-keys";
import { reminders, settings } from "./wellness-fixtures";

/**
 * Reminders: your own policy replaces the company's, as a whole.
 *
 * What is pinned is the shape of that promise: saving writes a whole policy
 * (never a patch), going back to the company default is its own act and only
 * offered to somebody who has their own. The company default is a setting, on the
 * Settings tab, for the person who runs the programme.
 */

const api = vi.hoisted(() => ({
  myReminders: vi.fn(),
  setMyReminders: vi.fn(),
  clearMyReminders: vi.fn(),
  setOrganisationReminders: vi.fn(),
  settings: vi.fn(),
}));

vi.mock("@/lib/api/wellness", async (original) => ({
  ...(await original<typeof import("@/lib/api/wellness")>()),
  wellnessApi: api,
}));

vi.mock("@/lib/store/session", async (original) => ({
  ...(await original<typeof import("@/lib/store/session")>()),
  useSession: () => ({ isConnected: true, employeeId: "e-me" }),
}));

let held = new Set<PermissionKey>();
vi.mock("@/lib/permissions", async (original) => ({
  ...(await original<typeof import("@/lib/permissions")>()),
  useCan: (permission: PermissionKey) => held.has(permission),
}));

import { RemindersScreen } from "@/app/(app)/wellness/reminders-screen";
import { SettingsScreen } from "@/app/(app)/wellness/settings-screen";

beforeEach(() => {
  vi.resetAllMocks();
  held = new Set();
  api.myReminders.mockResolvedValue(reminders());
  api.settings.mockResolvedValue(settings());
});

/* The screen's one button: "Edit" once something is saved, "Set up" before. */
const EDIT = /^(Edit|Set up) reminders$/;

const edit = async () => {
  render(<RemindersScreen />);
  await userEvent.click(await screen.findByRole("button", { name: EDIT }));
  return screen.findByRole("dialog");
};

describe("what applies to you", () => {
  it("says whose it is, how often, and which breaks are named", async () => {
    api.myReminders.mockResolvedValue(
      reminders({
        source: "PERSONAL",
        intervals: [20, 45],
        breaks: [{ name: "Lunch", startsAt: "13:00", durationMinutes: 60 }],
      }),
    );
    render(<RemindersScreen />);

    expect(await screen.findByText("Your own settings")).toBeInTheDocument();
    expect(screen.getByText("Every 20 and 45 minutes")).toBeInTheDocument();
    expect(screen.getByText("Lunch, 13:00, 60 min")).toBeInTheDocument();
  });

  it("says it is the company's when you have not set your own", async () => {
    api.myReminders.mockResolvedValue(reminders({ source: "ORGANISATION" }));
    render(<RemindersScreen />);
    expect(await screen.findByText("The company default")).toBeInTheDocument();
    expect(screen.getByText("Every 15 and 30 minutes")).toBeInTheDocument();
    expect(screen.queryByText("Named breaks")).not.toBeInTheDocument();
  });

  it("shows no company default here, whoever is looking", async () => {
    held = new Set<PermissionKey>(["MANAGE_SETTINGS"]);
    render(<RemindersScreen />);
    await screen.findByText("Not set up");
    expect(screen.getAllByRole("button", { name: EDIT })).toHaveLength(1);
    expect(api.settings).not.toHaveBeenCalled();
  });

  it("does not list breaks that nothing is sent for", async () => {
    api.myReminders.mockResolvedValue(
      reminders({
        source: "PERSONAL",
        enabled: false,
        breaks: [{ name: "Lunch", startsAt: "13:00", durationMinutes: 60 }],
      }),
    );
    render(<RemindersScreen />);
    expect(await screen.findByText("Off")).toBeInTheDocument();
    expect(screen.queryByText(/Lunch/)).not.toBeInTheDocument();
  });

  it("says it did not load, and does not show a policy it does not have", async () => {
    api.myReminders.mockRejectedValue(new ApiError(500, "internal", "Broke."));
    render(<RemindersScreen />);
    expect(
      await screen.findByText("Your reminders did not load"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/15 and 30 minutes/)).not.toBeInTheDocument();
  });
});

describe("changing your own", () => {
  it("writes a whole policy, with the new interval and the new break", async () => {
    api.setMyReminders.mockResolvedValue(reminders({ source: "PERSONAL" }));
    const dialog = await edit();

    const every = within(dialog).getByLabelText(/Remind every/);
    await userEvent.clear(every);
    await userEvent.type(every, "20, 45");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Add a break" }),
    );
    await userEvent.type(within(dialog).getByLabelText("Name"), "Lunch");
    const length = within(dialog).getByLabelText("Length");
    await userEvent.clear(length);
    await userEvent.type(length, "60");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));

    expect(api.setMyReminders).toHaveBeenCalledWith({
      enabled: true,
      intervals: [20, 45],
      breaks: [{ name: "Lunch", startsAt: "13:00", durationMinutes: 60 }],
    });
    expect(api.setOrganisationReminders).not.toHaveBeenCalled();
  });

  it("can switch reminders off", async () => {
    api.setMyReminders.mockResolvedValue(
      reminders({ source: "PERSONAL", enabled: false }),
    );
    const dialog = await edit();

    await userEvent.click(
      within(dialog).getByRole("switch", { name: "Reminders" }),
    );
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));

    expect(api.setMyReminders).toHaveBeenCalledWith({
      enabled: false,
      intervals: [15, 30],
      breaks: [],
    });
  });

  it("says what is wrong and sends nothing when an interval is not a number", async () => {
    const dialog = await edit();

    const every = within(dialog).getByLabelText(/Remind every/);
    await userEvent.clear(every);
    await userEvent.type(every, "often");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));

    expect(every).toHaveAttribute("aria-invalid", "true");
    expect(within(dialog).getByText(/whole numbers/)).toBeInTheDocument();
    expect(api.setMyReminders).not.toHaveBeenCalled();
  });

  it("needs a name on every break before it sends", async () => {
    const dialog = await edit();

    await userEvent.click(
      within(dialog).getByRole("button", { name: "Add a break" }),
    );
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));

    expect(within(dialog).getByLabelText("Name")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(
      within(dialog).getByText("Give the break a name."),
    ).toBeInTheDocument();
    expect(api.setMyReminders).not.toHaveBeenCalled();
  });

  it("shows the API's sentence when two breaks overlap", async () => {
    api.setMyReminders.mockRejectedValue(
      new ApiError(
        422,
        "unprocessable",
        '"Lunch" and "Walk" overlap. Move one of them.',
      ),
    );
    const dialog = await edit();

    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      /overlap/,
    );
  });

  it("offers the way back to the company default only when you have your own", async () => {
    const without = await edit();
    expect(
      within(without).queryByRole("button", { name: "Use company default" }),
    ).not.toBeInTheDocument();
  });

  it("goes back to the company default as its own act", async () => {
    api.myReminders.mockResolvedValue(reminders({ source: "PERSONAL" }));
    api.clearMyReminders.mockResolvedValue(
      reminders({ source: "ORGANISATION" }),
    );
    const dialog = await edit();

    await userEvent.click(
      within(dialog).getByRole("button", { name: "Use company default" }),
    );

    expect(api.clearMyReminders).toHaveBeenCalledTimes(1);
    expect(api.setMyReminders).not.toHaveBeenCalled();
  });
});

describe("the company default", () => {
  beforeEach(() => {
    held = new Set<PermissionKey>(["MANAGE_SETTINGS"]);
  });

  it("is a setting for an administrator, and saves to the company, not the person", async () => {
    api.setOrganisationReminders.mockResolvedValue(
      reminders({ source: "ORGANISATION" }),
    );
    render(<SettingsScreen />);
    await userEvent.click(
      await screen.findByRole("button", {
        name: /Break reminders for the company/,
      }),
    );
    const dialog = await screen.findByRole("dialog");

    expect(
      within(dialog).getByText(
        /Applies to everybody who has not set their own\./,
      ),
    ).toBeInTheDocument();
    /* Nothing goes out for the built-in times, and it says so. */
    expect(
      within(dialog).getByText(/Nothing is sent until you press Save\./),
    ).toBeInTheDocument();
    expect(
      within(dialog).queryByRole("button", { name: "Use company default" }),
    ).not.toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));

    expect(api.setOrganisationReminders).toHaveBeenCalledWith({
      enabled: true,
      intervals: [15, 30],
      breaks: [],
    });
    expect(api.setMyReminders).not.toHaveBeenCalled();
  });

  it("says it is not set up while nothing is saved, not that it is on", async () => {
    render(<SettingsScreen />);
    const setting = await screen.findByRole("button", {
      name: /Break reminders for the company/,
    });
    expect(setting).toHaveTextContent("Not set up");
    expect(setting).not.toHaveTextContent(/15 and 30/);
  });

  it("is not there for somebody who may not save one, and the API is not asked", async () => {
    held = new Set();
    render(<SettingsScreen />);
    await screen.findByText("You cannot change these");
    expect(screen.queryByText(/Break reminders/)).not.toBeInTheDocument();
    expect(api.settings).not.toHaveBeenCalled();
  });
});

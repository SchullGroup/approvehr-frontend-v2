import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/client";
import {
  CONSENT_VERSION,
  TODAY,
  consents,
  paged,
  settings,
} from "./wellness-fixtures";

/**
 * Overview: the consent comes first, and what follows is the person's own.
 *
 * The API client is replaced, so what is asserted is what the screen asks for
 * and what it says with the answers. The rules worth pinning are the ones that
 * hold the privacy argument up on this side of the wire: nothing about a log is
 * requested before the person agrees, withdrawing makes them choose whether the
 * log goes, and a day with nothing logged is never drawn or written as zero.
 */

const api = vi.hoisted(() => ({
  settings: vi.fn(),
  consents: vi.fn(),
  grantConsent: vi.fn(),
  withdrawConsent: vi.fn(),
  summary: vi.fn(),
  logs: vi.fn(),
  addLog: vi.fn(),
  deleteLog: vi.fn(),
  eraseLogs: vi.fn(),
}));

vi.mock("@/lib/api/wellness", async (original) => ({
  ...(await original<typeof import("@/lib/api/wellness")>()),
  wellnessApi: api,
}));

vi.mock("@/lib/store/session", async (original) => ({
  ...(await original<typeof import("@/lib/store/session")>()),
  useSession: () => ({ isConnected: true, employeeId: "e-me" }),
  useOrgTimezone: () => "Africa/Lagos",
}));

vi.mock("@/lib/use-today", () => ({ useToday: () => "2026-10-21" }));

import { OverviewScreen } from "@/app/(app)/wellness/overview-screen";

const summary = (days: { day: string; metric: string; total: number }[]) => ({
  from: "2026-10-15",
  to: TODAY,
  days,
});

const entry = (over: Record<string, unknown> = {}) => ({
  id: "log-1",
  metric: "WATER_ML",
  value: 250,
  day: TODAY,
  source: "MANUAL",
  createdAt: "2026-10-21T09:00:00.000Z",
  ...over,
});

beforeEach(() => {
  vi.resetAllMocks();
  api.settings.mockResolvedValue(settings());
  api.consents.mockResolvedValue(consents(true));
  api.summary.mockResolvedValue(summary([]));
  api.logs.mockResolvedValue(paged([]));
});

describe("before the person has agreed", () => {
  beforeEach(() => {
    api.consents.mockResolvedValue(consents(false));
  });

  it("shows the API's wording and the floor, and nothing to log into", async () => {
    render(<OverviewScreen />);

    expect(
      await screen.findByText("Keep a private record of your water and steps"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Nobody at your company can see these entries/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/totals only once at least 3 people take part/),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Add an entry" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^\+/ }),
    ).not.toBeInTheDocument();
  });

  it("does not ask for a single entry or total until they agree", async () => {
    render(<OverviewScreen />);
    await screen.findByRole("button", { name: "Turn on tracking" });

    expect(api.summary).not.toHaveBeenCalled();
    expect(api.logs).not.toHaveBeenCalled();
  });

  it("agrees to the wording version it showed, then shows the log", async () => {
    api.grantConsent.mockResolvedValue(consents(true));
    api.consents
      .mockResolvedValueOnce(consents(false))
      .mockResolvedValue(consents(true));
    render(<OverviewScreen />);

    await userEvent.click(
      await screen.findByRole("button", { name: "Turn on tracking" }),
    );

    expect(api.grantConsent).toHaveBeenCalledWith(
      "SELF_TRACKING",
      CONSENT_VERSION,
    );
    expect(
      await screen.findByRole("heading", { name: "Water" }),
    ).toBeInTheDocument();
  });

  it("shows the new wording again when the API says it has moved on", async () => {
    api.grantConsent.mockRejectedValue(
      new ApiError(409, "conflict", "The wording has changed.", {
        reason: "consent_stale",
        currentVersion: "2026-10-21.1",
      }),
    );
    render(<OverviewScreen />);

    await userEvent.click(
      await screen.findByRole("button", { name: "Turn on tracking" }),
    );

    /* It asked again, and it did not retry the grant with the old version. */
    await waitFor(() => expect(api.consents).toHaveBeenCalledTimes(2));
    expect(api.grantConsent).toHaveBeenCalledTimes(1);
  });

  it("does not offer the agreement while it cannot say what the floor is", async () => {
    api.settings.mockRejectedValue(new ApiError(500, "internal", "Broke."));
    render(<OverviewScreen />);

    expect(
      await screen.findByText("The privacy floor did not load"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Turn on tracking" }),
    ).not.toBeInTheDocument();
  });

  it("says when they last turned it off", async () => {
    api.consents.mockResolvedValue(
      consents(false, { withdrawnAt: "2026-10-10T08:00:00.000Z" }),
    );
    render(<OverviewScreen />);
    expect(
      await screen.findByText(/You turned this off on 10 Oct 2026/),
    ).toBeInTheDocument();
  });
});

describe("while tracking", () => {
  it("does not need the floor setting to show somebody their own week", async () => {
    api.settings.mockRejectedValue(new ApiError(500, "internal", "Broke."));
    render(<OverviewScreen />);

    expect(
      await screen.findByRole("heading", { name: "Water" }),
    ).toBeInTheDocument();
    expect(api.settings).not.toHaveBeenCalled();
  });

  it("never writes a day with nothing logged as zero", async () => {
    api.summary.mockResolvedValue(
      summary([
        { day: "2026-10-19", metric: "STEPS", total: 8000 },
        { day: TODAY, metric: "STEPS", total: 4000 },
      ]),
    );
    render(<OverviewScreen />);

    expect(await screen.findByText("4,000 steps")).toBeInTheDocument();
    expect(screen.getByText("No water logged today")).toBeInTheDocument();
    expect(screen.getByText("12,000 steps over 2 days")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: "Water" }));
    expect(screen.getByText("No water logged")).toBeInTheDocument();
    expect(screen.queryByText(/\b0 ml/)).not.toBeInTheDocument();
  });

  const openEntry = async (metric: "Steps" | "Water") => {
    render(<OverviewScreen />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Add an entry" }),
    );
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("radio", { name: metric }));
    return dialog;
  };

  it("adds an entry for today and asks again", async () => {
    api.addLog.mockResolvedValue(entry());
    const dialog = await openEntry("Water");

    await userEvent.type(
      within(dialog).getByLabelText("How much water"),
      "250{Enter}",
    );

    /* No day is sent for today: the server says which day it is. */
    expect(api.addLog).toHaveBeenCalledWith({ metric: "WATER_ML", value: 250 });
    await waitFor(() => expect(api.summary).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
  });

  it("adds one for an earlier day, and none for a day it cannot take", async () => {
    api.addLog.mockResolvedValue(entry());
    const dialog = await openEntry("Steps");
    await userEvent.type(
      within(dialog).getByLabelText("How many steps"),
      "6200",
    );
    const day = within(dialog).getByLabelText("Day");
    fireEvent.change(day, { target: { value: "2026-10-01" } });
    await userEvent.click(within(dialog).getByRole("button", { name: "Add" }));
    expect(day).toHaveAttribute("aria-invalid", "true");
    expect(api.addLog).not.toHaveBeenCalled();

    fireEvent.change(day, { target: { value: "2026-10-19" } });
    await userEvent.click(within(dialog).getByRole("button", { name: "Add" }));
    expect(api.addLog).toHaveBeenCalledWith({
      metric: "STEPS",
      value: 6200,
      day: "2026-10-19",
    });
  });

  it("adds the quick amount without typing", async () => {
    api.addLog.mockResolvedValue(entry({ value: 500 }));
    render(<OverviewScreen />);

    await userEvent.click(
      await screen.findByRole("button", { name: "+500 ml" }),
    );

    expect(api.addLog).toHaveBeenCalledWith({ metric: "WATER_ML", value: 500 });
  });

  it("says what is wrong with an entry and sends nothing", async () => {
    const dialog = await openEntry("Steps");

    await userEvent.click(within(dialog).getByRole("button", { name: "Add" }));
    const steps = within(dialog).getByLabelText("How many steps");
    expect(steps).toHaveAttribute("aria-invalid", "true");
    await userEvent.type(steps, "lots{Enter}");

    expect(await screen.findByText("Use a whole number.")).toBeInTheDocument();
    expect(api.addLog).not.toHaveBeenCalled();
  });

  it("shows the API's own refusal in the form", async () => {
    api.addLog.mockRejectedValue(
      new ApiError(
        422,
        "unprocessable",
        "That would take the day's water past 10,000 ml, the most one day can hold.",
      ),
    );
    const dialog = await openEntry("Water");
    await userEvent.type(
      within(dialog).getByLabelText("How much water"),
      "3000{Enter}",
    );

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      /the most one day can hold/,
    );
  });

  it("says a refused quick amount beside the button that asked", async () => {
    api.addLog.mockRejectedValue(
      new ApiError(422, "unprocessable", "That is the most one day can hold."),
    );
    render(<OverviewScreen />);
    await userEvent.click(
      await screen.findByRole("button", { name: "+500 ml" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /the most one day can hold/,
    );
  });

  it("goes back to asking for consent if it was taken away elsewhere", async () => {
    api.addLog.mockRejectedValue(
      new ApiError(422, "consent_required", "Turn on tracking first.", {
        reason: "consent_required",
        purpose: "SELF_TRACKING",
        state: "withdrawn",
      }),
    );
    render(<OverviewScreen />);

    await userEvent.click(
      await screen.findByRole("button", { name: "+250 ml" }),
    );

    await waitFor(() => expect(api.consents).toHaveBeenCalledTimes(2));
  });

  it("lists the entries and deletes one", async () => {
    api.logs.mockResolvedValue(paged([entry()]));
    api.deleteLog.mockResolvedValue({ id: "log-1", deleted: true });
    render(<OverviewScreen />);

    await userEvent.click(
      await screen.findByRole("button", { name: /Your entries/ }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Delete 250 ml, Today" }),
    );

    expect(api.deleteLog).toHaveBeenCalledWith("log-1");
  });

  it("marks a total from the phone, and says it counts instead of typed steps", async () => {
    api.logs.mockResolvedValue(
      paged([
        entry({ id: "d1", metric: "STEPS", value: 9000, source: "DEVICE" }),
      ]),
    );
    render(<OverviewScreen />);

    await userEvent.click(
      await screen.findByRole("button", { name: /Your entries/ }),
    );
    expect(screen.getByText("Today, from your phone")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "About steps from your phone" }),
    ).toBeInTheDocument();
  });
});

describe("stopping", () => {
  const openStop = async () => {
    render(<OverviewScreen />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Stop tracking" }),
    );
    const dialog = await screen.findByRole("dialog");
    return {
      dialog,
      stop: () =>
        userEvent.click(
          within(dialog).getByRole("button", { name: "Stop tracking" }),
        ),
    };
  };

  it("makes them choose whether the log goes, and chooses nothing for them", async () => {
    const { dialog, stop } = await openStop();

    expect(within(dialog).getByLabelText(/Keep it/)).not.toBeChecked();
    expect(within(dialog).getByLabelText(/Delete it/)).not.toBeChecked();
    /* It takes them out of their challenges too, and says so first. */
    expect(
      within(dialog).getByText(/out of every challenge you joined/),
    ).toBeInTheDocument();
    await stop();
    expect(within(dialog).getByText("Choose one.")).toBeInTheDocument();
    expect(api.withdrawConsent).not.toHaveBeenCalled();
  });

  it("keeps the log when they say keep it", async () => {
    api.withdrawConsent.mockResolvedValue(consents(false));
    const { dialog, stop } = await openStop();

    await userEvent.click(within(dialog).getByLabelText(/Keep it/));
    await stop();

    expect(api.withdrawConsent).toHaveBeenCalledWith("SELF_TRACKING", false);
  });

  it("deletes the log when they say delete it", async () => {
    api.withdrawConsent.mockResolvedValue(consents(false));
    const { dialog, stop } = await openStop();

    await userEvent.click(within(dialog).getByLabelText(/Delete it/));
    await stop();

    expect(api.withdrawConsent).toHaveBeenCalledWith("SELF_TRACKING", true);
  });

  it("still lets somebody who stopped and kept their log delete it", async () => {
    api.consents.mockResolvedValue(
      consents(false, { withdrawnAt: "2026-10-10T08:00:00.000Z" }),
    );
    api.eraseLogs.mockResolvedValue({ deleted: 4 });
    render(<OverviewScreen />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Delete everything I logged" }),
    );
    await userEvent.click(
      await screen.findByRole("button", { name: "Delete everything" }),
    );
    expect(api.eraseLogs).toHaveBeenCalledTimes(1);
    /* There is nothing left to stop. */
    expect(
      screen.queryByRole("button", { name: "Stop tracking" }),
    ).not.toBeInTheDocument();
  });

  it("asks before deleting everything, and then deletes it", async () => {
    api.eraseLogs.mockResolvedValue({ deleted: 4 });
    render(<OverviewScreen />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Delete everything I logged" }),
    );

    expect(api.eraseLogs).not.toHaveBeenCalled();
    await userEvent.click(
      await screen.findByRole("button", { name: "Delete everything" }),
    );
    expect(api.eraseLogs).toHaveBeenCalledTimes(1);
  });

  it("offers to stop syncing from the phone only when that is on", async () => {
    api.consents.mockResolvedValue(consents(true, { deviceSync: true }));
    const { unmount } = render(<OverviewScreen />);
    expect(
      await screen.findByRole("button", { name: "Stop syncing from my phone" }),
    ).toBeInTheDocument();
    unmount();

    api.consents.mockResolvedValue(consents(true));
    render(<OverviewScreen />);
    await screen.findByRole("button", { name: "Stop tracking" });
    expect(
      screen.queryByRole("button", { name: "Stop syncing from my phone" }),
    ).not.toBeInTheDocument();
  });
});

describe("when it cannot load", () => {
  it("says so, and does not say there is nothing logged", async () => {
    api.summary.mockRejectedValue(
      new ApiError(500, "internal", "Something broke."),
    );
    render(<OverviewScreen />);

    expect(
      await screen.findByText("Your week did not load"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/logged today/)).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Try again/ }),
    ).toBeInTheDocument();
  });

  it("shows the API's sentence when a staff record is missing", async () => {
    api.consents.mockRejectedValue(
      new ApiError(
        422,
        "unprocessable",
        "This sign-in is not linked to a staff record, so it cannot keep a wellness record.",
      ),
    );
    render(<OverviewScreen />);
    expect(
      await screen.findByText(/not linked to a staff record/),
    ).toBeInTheDocument();
  });
});

describe("your own shape", () => {
  const steps = (day: string, total: number) => ({
    day,
    metric: "STEPS",
    total,
  });

  it("draws today against the person's own best day, and says it is not a target", async () => {
    api.summary.mockResolvedValue(
      summary([
        steps("2026-10-21", 6200),
        steps("2026-10-14", 14200),
        steps("2026-10-02", 9000),
      ]),
    );
    render(<OverviewScreen />);

    expect(
      await screen.findByRole("img", {
        name: /Steps today: 6,200 steps\. Your best day in the last four weeks was 14,200 steps\./,
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Your best day in the last 4 weeks: 14,200 steps/),
    ).toBeInTheDocument();
    /* No target is claimed, and none is stored in the browser. */
    expect(document.body).not.toHaveTextContent(
      /\b(goal|target|recommended|ahead of pace|on track)\b/i,
    );
  });

  it("says a new best is a new best for you, and nothing about health", async () => {
    api.summary.mockResolvedValue(
      summary([steps("2026-10-21", 15000), steps("2026-10-14", 9000)]),
    );
    render(<OverviewScreen />);

    expect(await screen.findByText("A new best for you")).toBeInTheDocument();
    expect(screen.getByText("15,000 steps")).toBeInTheDocument();
  });

  it("draws no bar when there is no earlier day to draw it against", async () => {
    api.summary.mockResolvedValue(summary([steps("2026-10-21", 3000)]));
    render(<OverviewScreen />);

    expect(await screen.findByText("3,000 steps")).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /today/ })).toBeNull();
    expect(screen.queryByText(/best/)).toBeNull();
  });

  it("asks the API for thirteen weeks and a few days, once, and keeps nothing in the browser", async () => {
    const before = window.localStorage.length;
    api.summary.mockResolvedValue(summary([steps("2026-10-21", 3000)]));
    render(<OverviewScreen />);
    await screen.findByText("3,000 steps");

    expect(api.summary).toHaveBeenCalledTimes(1);
    expect(api.summary).toHaveBeenCalledWith(
      { from: "2026-07-23", to: "2026-10-21" },
      expect.anything(),
    );
    expect(window.localStorage.length).toBe(before);
    expect(window.sessionStorage.length).toBe(0);
  });

  it("counts a run of days in a row, and is not broken by a today with nothing in it", async () => {
    api.summary.mockResolvedValue(
      summary([
        steps("2026-10-20", 1000),
        steps("2026-10-19", 1000),
        steps("2026-10-18", 1000),
      ]),
    );
    render(<OverviewScreen />);

    const card = await screen.findByRole("region", { name: "Your streak" });
    expect(within(card).getByText("3")).toBeInTheDocument();
    expect(
      within(card).getByText(/Log something today and the run grows by a day/),
    ).toBeInTheDocument();
  });

  it("says a new run can start today after a gap, and does not scold", async () => {
    api.summary.mockResolvedValue(
      summary([steps("2026-10-14", 1000), steps("2026-10-13", 1000)]),
    );
    render(<OverviewScreen />);

    const card = await screen.findByRole("region", { name: "Your streak" });
    expect(
      within(card).getByText("A new run can start today"),
    ).toBeInTheDocument();
    expect(
      within(card).getByText(/Your last run was 2 days/),
    ).toBeInTheDocument();
    expect(card).not.toHaveTextContent(/lost|broke|miss|fail/i);
  });

  it("draws the weeks as a heat map for one metric, and switches to the other on a choice", async () => {
    api.summary.mockResolvedValue(
      summary([
        steps("2026-10-21", 3000),
        { day: "2026-10-20", metric: "WATER_ML", total: 500 },
      ]),
    );
    render(<OverviewScreen />);

    expect(
      await screen.findByRole("img", {
        name: /Steps, last 13 weeks: logged on 1 of/,
      }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: "Water" }));
    expect(
      screen.getByRole("img", { name: /Water, last 13 weeks: logged on 1 of/ }),
    ).toBeInTheDocument();
  });

  it("is not shown anybody else's streak: there is nothing here that takes a person", async () => {
    render(<OverviewScreen />);
    await screen.findByRole("region", { name: "Your streak" });
    expect(screen.getByText(/Only you can see this/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /share/i })).toBeNull();
  });
});

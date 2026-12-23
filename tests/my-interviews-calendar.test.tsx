import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { demoInterviews } from "@/lib/hiring/interviews/demo-store";
import { demoPipeline } from "@/lib/hiring/pipeline/demo-store";
import { renderInToasts } from "./pipeline-workspace-helpers";

/**
 * "My interviews", in a practice workspace: the link to join and the calendar.
 *
 * A panelist can add an interview they were invited to into their own calendar, or copy
 * the link. What goes into the entry is only what a panelist is given: the candidate's
 * name, the role, the time, the place and the link, and the note about the scorecard.
 */

vi.mock("@/lib/store/session", () => ({
  useSession: () => ({
    isConnected: false,
    isLoading: false,
    user: null,
    organization: undefined,
    employeeId: null,
  }),
  useOrgTimezone: () => "Africa/Lagos",
}));
vi.mock("@/lib/permissions", () => ({
  useCan: () => false,
  usePermissions: () => ({ can: () => false, loading: false }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/hiring/my-interviews",
  useSearchParams: () => new URLSearchParams(),
}));
const download = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/download", () => ({
  downloadBlob: (...args: unknown[]) => download(...args),
}));

const { MyInterviewsScreen } =
  await import("@/app/(app)/hiring/my-interviews/my-interviews-screen");
const { MyApplicationScreen } =
  await import("@/app/(app)/hiring/my-interviews/[id]/my-application-screen");

beforeEach(() => {
  window.localStorage?.clear?.();
  demoPipeline.reset();
  demoInterviews.reset();
  download.mockReset();
});

/** Open one of the page's lists, once it has been read. */
async function tab(user: ReturnType<typeof userEvent.setup>, name: RegExp) {
  await screen.findByRole("table");
  await user.click(screen.getByRole("tab", { name }));
}

describe("my interviews: join and calendar", () => {
  it("shows the link to join and the calendars for an interview still to come", async () => {
    const user = userEvent.setup();
    const opened = vi.spyOn(window, "open").mockReturnValue(null);
    renderInToasts(<MyInterviewsScreen />);
    await tab(user, /Coming up/);
    expect(
      screen.getByRole("link", { name: /^Join the call/ }),
    ).toHaveAttribute("href", "https://meet.google.com/abc-defg-hij");
    await user.click(screen.getByRole("button", { name: /^More for/ }));
    await user.click(
      await screen.findByRole("menuitem", { name: "Add to Google Calendar" }),
    );
    const query = new URL(String(opened.mock.calls[0]?.[0])).searchParams;
    expect(query.get("text")).toContain("Technical interview:");
    expect(query.get("details")).toContain("My interviews");
    expect(query.get("details")).not.toMatch(/@|\+234|salary/i);
    opened.mockRestore();
  });

  it("offers no calendar for an interview that already took place", async () => {
    const user = userEvent.setup();
    renderInToasts(<MyInterviewsScreen />);
    await tab(user, /Needs your scorecard/);
    expect(
      await screen.findByRole("button", { name: "Add scorecard" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^More for/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /^Join/ })).toBeNull();
  });

  it("downloads a calendar file made for a panelist, labelled as a practice copy", async () => {
    const user = userEvent.setup();
    renderInToasts(<MyInterviewsScreen />);
    await tab(user, /Coming up/);
    await user.click(screen.getByRole("button", { name: /^More for/ }));
    await user.click(
      await screen.findByRole("menuitem", { name: "Download calendar file" }),
    );
    await waitFor(() => expect(download).toHaveBeenCalled());
    const [filename, blob] = download.mock.calls[0] as [string, Blob];
    expect(filename).toMatch(/^interview-.*\.ics$/);
    const text = (await blob.text()).replace(/\r\n /g, "");
    expect(text).toContain("BEGIN:VCALENDAR");
    expect(text).toContain("My interviews");
    expect(text).toContain("X-APPROVEHR-DEMO:TRUE");
    expect(text).not.toMatch(/@mail\.com|\+234/);
  });

  it("is the same on a candidate's own page: the link and the calendar, above the scorecard", async () => {
    const user = userEvent.setup();
    renderInToasts(<MyApplicationScreen id="app-01" />);
    expect(
      await screen.findByRole("link", { name: /Join the call/ }),
    ).toHaveAttribute("href", "https://meet.google.com/abc-defg-hij");
    await user.click(screen.getByRole("button", { name: /Add to calendar/ }));
    expect(
      await screen.findByRole("menuitem", { name: "Google Calendar" }),
    ).toBeInTheDocument();
  });
});

describe("my interviews: a scorecard that is due", () => {
  it("says Scorecard due for an interview that took place, and nothing about reminders it cannot know", async () => {
    renderInToasts(<MyInterviewsScreen />);
    const row = (await screen.findAllByText("Scorecard due"))[0]?.closest(
      "tr",
    ) as HTMLElement;
    /* The API tells a panelist nothing of what has been sent to them, so nothing here says. */
    expect(row).not.toHaveTextContent(/reminder|nudge/i);
  });

  it("does not list an interview still to come as due: nothing is due before it happens", async () => {
    const user = userEvent.setup();
    renderInToasts(<MyInterviewsScreen />);
    await tab(user, /Coming up/);
    expect(screen.queryByText("Scorecard due")).toBeNull();
    expect(screen.queryByRole("button", { name: "Add scorecard" })).toBeNull();
  });

  it("says Scorecard due on the candidate's own page too, in the same words", async () => {
    renderInToasts(<MyApplicationScreen id="app-11" />);
    const row = (await screen.findByText("Scorecard due")).closest(
      "li",
    ) as HTMLElement;
    expect(row).not.toHaveTextContent(/reminder|nudge/i);
  });

  it("says nothing about a scorecard being due for an interview whose scorecard is in", async () => {
    const user = userEvent.setup();
    renderInToasts(<MyInterviewsScreen />);
    await tab(user, /Past/);
    const row = (await screen.findByText("Scorecard in")).closest(
      "tr",
    ) as HTMLElement;
    expect(row).not.toHaveTextContent("Reminder");
    expect(row).not.toHaveTextContent("Scorecard due");
  });
});

describe("my interviews: an interview whose time has passed", () => {
  const passed = () => {
    const book = demoInterviews.current();
    demoInterviews.commit({
      ...book,
      interviews: book.interviews.map((i) =>
        i.id === "int-02"
          ? {
              ...i,
              scheduledFor: "2026-08-17T09:00:00.000Z",
              status: "SCHEDULED" as const,
            }
          : i,
      ),
    });
  };

  it("is not called 'Coming up', says its scorecard is due, and offers no link or calendar for it", async () => {
    passed();
    const user = userEvent.setup();
    renderInToasts(<MyInterviewsScreen />);
    /* It joins the one that took place, on the list of scorecards to add. */
    expect(
      await screen.findAllByRole("button", { name: "Add scorecard" }),
    ).toHaveLength(2);
    expect(screen.queryByRole("link", { name: /^Join/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /^More for/ })).toBeNull();
    await user.click(screen.getByRole("tab", { name: "Coming up" }));
    expect(
      await screen.findByText("Nothing is booked with you"),
    ).toBeInTheDocument();
  });

  it("is the same on the candidate's own page", async () => {
    passed();
    renderInToasts(<MyApplicationScreen id="app-01" />);
    expect(await screen.findByText("Scorecard due")).toBeInTheDocument();
    expect(screen.queryByText("Coming up")).toBeNull();
    expect(screen.queryByRole("link", { name: /Join the call/ })).toBeNull();
    expect(
      screen.queryByRole("button", { name: /Add to calendar/ }),
    ).toBeNull();
  });
});

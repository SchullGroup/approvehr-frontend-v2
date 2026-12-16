import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The help desk queue, as somebody who triages tickets sees it.
 *
 * The five views ("Everything open", "Not answered in time", "On my desk",
 * "I raised", "Sorted") used to sit as a strip of tabs above the list. They now
 * sit behind the filter icon beside the search box, like every other list, and
 * a view other than the default shows as a chip so a narrowed queue never looks
 * like the whole queue.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/help",
}));

vi.mock("@/lib/permissions", () => ({
  usePermissions: () => ({ can: () => true, loading: false }),
  useCan: () => true,
}));

vi.mock("@/lib/store/session", () => ({
  useOrgTimezone: () => "Africa/Lagos",
  useSession: () => ({ isConnected: true, isLoading: false }),
}));

const useTickets = vi.fn();

vi.mock("@/lib/store/helpdesk", async (original) => {
  const real = await original<typeof import("@/lib/store/helpdesk")>();
  return {
    ...real,
    useTickets: (...args: unknown[]) => useTickets(...args),
    useHelpdeskPulse: () => ({ overdue: 0, byCategory: null }),
    useRaiseTicket: () => ({
      categories: [
        { id: "cat-pay", name: "Payroll" },
        { id: "cat-it", name: "Equipment" },
      ],
      workingDay: { minutesPerDay: 480 },
    }),
  };
});

vi.mock("@/app/(app)/help/ticket-thread", () => ({
  TicketThread: () => null,
}));

vi.mock("@/app/(app)/settings/helpdesk/helpdesk-screen", () => ({
  CategoriesAndSlaPanel: () => null,
}));

import { HelpScreen } from "@/app/(app)/help/help-screen";

const EMPTY = {
  tickets: [],
  loading: false,
  error: null,
  live: true,
  page: 1,
  pageSize: 25,
  total: 0,
  totalPages: 1,
};

function lastQuestion() {
  const calls = useTickets.mock.calls;
  return calls[calls.length - 1]![0] as {
    scope: string;
    view: string;
    q: string;
    categoryId: string;
  };
}

describe("the help desk queue filters", () => {
  beforeEach(() => {
    useTickets.mockReset();
    useTickets.mockReturnValue(EMPTY);
  });

  it("no longer draws the five views as a strip of tabs", () => {
    render(<HelpScreen />);

    expect(
      screen.queryByRole("radiogroup", { name: "Which requests" }),
    ).toBeNull();
    expect(screen.queryByRole("radio", { name: "On my desk" })).toBeNull();
    expect(screen.queryByRole("radio", { name: "Sorted" })).toBeNull();
  });

  it("puts a filter icon beside the search box, with nothing applied at first", () => {
    render(<HelpScreen />);

    expect(
      screen.getByRole("textbox", { name: "Search the queue" }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Filters" })).toBeTruthy();
    expect(lastQuestion()).toMatchObject({ scope: "queue", view: "open" });
  });

  it("offers the five views and the category inside the filter panel", async () => {
    const user = userEvent.setup();
    render(<HelpScreen />);

    await user.click(screen.getByRole("button", { name: "Filters" }));
    const panel = screen.getByRole("group", { name: "Filters" });
    const views = within(panel).getByLabelText("Which requests");
    const labels = within(views)
      .getAllByRole("option")
      .map((option) => option.textContent);

    expect(labels).toEqual([
      "Everything open",
      "Not answered in time",
      "On my desk",
      "I raised",
      "Sorted",
    ]);
    expect(within(panel).getByLabelText("Category")).toBeTruthy();
  });

  it("asks the server for the chosen view and shows it as a chip you can remove", async () => {
    const user = userEvent.setup();
    render(<HelpScreen />);

    await user.click(screen.getByRole("button", { name: "Filters" }));
    await user.selectOptions(
      screen.getByLabelText("Which requests"),
      "assigned:open",
    );

    expect(lastQuestion()).toMatchObject({ scope: "assigned", view: "open" });
    expect(
      screen.getByRole("button", { name: "Filters, 1 applied" }),
    ).toBeTruthy();

    await user.click(
      screen.getByRole("button", { name: /Show:\s*On my desk/ }),
    );

    expect(lastQuestion()).toMatchObject({ scope: "queue", view: "open" });
    expect(screen.getByRole("button", { name: "Filters" })).toBeTruthy();
  });

  it("counts a category and a view together, and sends both", async () => {
    const user = userEvent.setup();
    render(<HelpScreen />);

    await user.click(screen.getByRole("button", { name: "Filters" }));
    await user.selectOptions(
      screen.getByLabelText("Which requests"),
      "queue:overdue",
    );
    await user.selectOptions(screen.getByLabelText("Category"), "cat-pay");

    expect(lastQuestion()).toMatchObject({
      scope: "queue",
      view: "overdue",
      categoryId: "cat-pay",
    });
    expect(
      screen.getByRole("button", { name: "Filters, 2 applied" }),
    ).toBeTruthy();
  });

  it("still narrows by search", async () => {
    const user = userEvent.setup();
    render(<HelpScreen />);

    await user.type(
      screen.getByRole("textbox", { name: "Search the queue" }),
      "laptop",
    );

    expect(lastQuestion().q).toBe("laptop");
  });
});

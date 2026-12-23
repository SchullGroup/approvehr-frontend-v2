import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiBoard } from "@/lib/api/announcements";

/**
 * The dashboard's noticeboard, with a notice staff must read on it.
 *
 * Two rules worth pinning: only the must-read notice says so, in words and not
 * in red; and opening one records it, so it stops asking. For a month there was
 * no way at all to record it from the web, and every must-read stayed unread.
 */

const markRead = vi.fn((id: string) =>
  Promise.resolve({ id, readAt: "2026-12-23T09:00:00.000Z" }),
);
vi.mock("@/lib/api/announcements", () => ({
  announcementsApi: { markRead, image: vi.fn(() => Promise.reject()) },
}));
vi.mock("@/lib/store/session", () => ({
  useOrgTimezone: () => "Africa/Lagos",
}));

const { AnnouncementsPanel } =
  await import("@/app/(app)/dashboard/announcements-panel");

const notice = (id: string, mandatory: boolean, read = false) => ({
  id,
  title: `Notice ${id}`,
  body: `Body ${id}`,
  pinned: false,
  mandatory,
  publishedAt: "2026-10-19T09:00:00.000Z",
  departmentNames: [],
  postedByName: "Ada Obi",
  read,
});

const board: ApiBoard = {
  notices: [notice("a", true), notice("b", false), notice("c", true, true)],
  total: 3,
};

const row = (title: string) =>
  screen.getByText(title).closest("li") as HTMLElement;

beforeEach(() => markRead.mockClear());

describe("the dashboard noticeboard", () => {
  it("asks only for the must-read notice nobody has opened", () => {
    render(<AnnouncementsPanel board={board} />);
    expect(within(row("Notice a")).getByText("Must read")).toBeInTheDocument();
    expect(within(row("Notice b")).queryByText("Must read")).toBeNull();
    expect(within(row("Notice c")).queryByText("Must read")).toBeNull();
    expect(screen.getByText("Must read").className).not.toMatch(/danger|red/);
  });

  it("records the notice as read when it is opened, and stops asking", async () => {
    render(<AnnouncementsPanel board={board} />);
    await userEvent.click(screen.getByRole("button", { name: /Notice a/ }));

    expect(screen.getByText("Body a")).toBeInTheDocument();
    expect(markRead).toHaveBeenCalledExactlyOnceWith("a");
    await waitFor(() => expect(screen.queryByText("Must read")).toBeNull());
  });

  it("does not record one already read a second time", async () => {
    render(<AnnouncementsPanel board={board} />);
    await userEvent.click(screen.getByRole("button", { name: /Notice c/ }));
    expect(markRead).not.toHaveBeenCalled();
  });

  it("draws nothing for an empty board", () => {
    const { container } = render(
      <AnnouncementsPanel board={{ notices: [], total: 0 }} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiExitPolicy } from "@/lib/api/offboarding";

/**
 * The resignation form, where the company asks for notice.
 *
 * Two quiet lines under the last day: what is asked and the earliest day that
 * meets it, and, only for a day before that, that it is shorter. A flag and never
 * a block: the request goes in either way.
 */

let policy: ApiExitPolicy;
const start = vi.fn();

vi.mock("@/lib/store/offboarding", () => ({
  useMyExit: () => ({
    available: true,
    exit: null,
    start,
    reload: vi.fn(),
  }),
  useExitPolicy: () => ({ policy }),
}));

const { Resign } = await import("@/app/(app)/people/offboarding/resign");

const RULE: ApiExitPolicy = {
  resignationNoticeDays: 30,
  earliestLastDay: "2027-01-15",
};
const NONE: ApiExitPolicy = {
  resignationNoticeDays: 0,
  earliestLastDay: null,
};

const ASKED = /30 days' notice is asked for\. Earliest last day: 15 Jan 2027\./;
const SHORTER =
  /Shorter than the 30 days asked for\. Your manager and HR will see that\./;

async function openDialog() {
  const user = userEvent.setup();
  render(<Resign defaultOpen />);
  await user.click(screen.getByRole("button", { name: "Resignation request" }));
  return { user, dialog: await screen.findByRole("dialog") };
}

const pickDay = (day: string) =>
  fireEvent.change(screen.getByLabelText(/My last day/), {
    target: { value: day },
  });

beforeEach(() => {
  policy = RULE;
  start.mockReset();
});

describe("the resignation form with a notice rule", () => {
  it("says what is asked and the earliest last day, before a day is picked", async () => {
    await openDialog();
    expect(screen.getByText(ASKED)).toBeInTheDocument();
    expect(screen.queryByText(SHORTER)).not.toBeInTheDocument();
  });

  it("adds the second line for a day before the earliest, and only then", async () => {
    await openDialog();

    pickDay("2027-01-10");
    expect(screen.getByText(SHORTER)).toBeInTheDocument();

    pickDay("2027-01-15");
    expect(screen.queryByText(SHORTER)).not.toBeInTheDocument();

    pickDay("2027-03-01");
    expect(screen.queryByText(SHORTER)).not.toBeInTheDocument();
  });

  it("keeps both lines to grey text: no alert, no tinted box, no red", async () => {
    await openDialog();
    pickDay("2027-01-10");
    for (const line of [ASKED, SHORTER]) {
      const node = screen.getByText(line);
      expect(node.tagName).toBe("P");
      expect(node).toHaveClass("text-muted");
      expect(node.className).not.toMatch(/danger|warning|red|bg-/);
      expect(node).not.toHaveAttribute("role");
    }
  });

  it("never holds back the request for a short day", async () => {
    start.mockResolvedValue({
      id: "x1",
      status: "AWAITING_MANAGER",
      lastWorkingDay: "2027-01-10",
      manager: { id: "m1", name: "Adaeze Okonkwo" },
      progress: { done: 0, total: 5, percent: 0 },
    });
    const { user } = await openDialog();

    pickDay("2027-01-10");
    await user.type(screen.getByLabelText(/Why I am leaving/), "New role");
    expect(screen.getByText(SHORTER)).toBeInTheDocument();

    const send = screen.getByRole("button", {
      name: "Send resignation request",
    });
    expect(send).toBeEnabled();
    await user.click(send);

    await waitFor(() => expect(start).toHaveBeenCalledTimes(1));
    expect(start).toHaveBeenCalledWith({
      kind: "RESIGNATION",
      reason: "New role",
      lastWorkingDay: "2027-01-10",
    });
  });

  it("says days' notice in the singular for a rule of one day", async () => {
    policy = { resignationNoticeDays: 1, earliestLastDay: "2027-01-02" };
    await openDialog();
    pickDay("2027-01-01");
    expect(
      screen.getByText(
        /1 day's notice is asked for\. Earliest last day: 2 Jan 2027\./,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Shorter than the 1 day asked for\./),
    ).toBeInTheDocument();
  });
});

describe("the resignation form with no rule", () => {
  it("has neither line, whatever day is picked", async () => {
    policy = NONE;
    await openDialog();
    pickDay("2020-01-01");
    expect(screen.queryByText(/notice is asked for/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Shorter than/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Earliest last day/)).not.toBeInTheDocument();
  });

  it("ignores a stray date when the days are zero", async () => {
    policy = { resignationNoticeDays: 0, earliestLastDay: "2027-01-15" };
    await openDialog();
    pickDay("2027-01-01");
    expect(screen.queryByText(/Earliest last day/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Shorter than/)).not.toBeInTheDocument();
  });
});

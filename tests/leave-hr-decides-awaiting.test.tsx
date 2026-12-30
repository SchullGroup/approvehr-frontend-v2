import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/client";
import type { PermissionKey } from "@/lib/permission-keys";
import type { LeaveRow, LeaveRowStatus } from "@/lib/api/leave";

/**
 * HR can decide a request that is with HR, from the leave screen.
 *
 * A real-API run found that with two-step approval on, a request a department
 * head had approved showed HR "With HR" and a lone Undo — which reopens it and
 * wipes the head's approval — while the API would have taken Approve or Send
 * back from HR all along. The tile also counted only the fresh ones, 3 where 5
 * needed them. Both came from testing `status === "pending"` where the question
 * was "is this still open".
 *
 * Rendered against the real screen with the leave hooks stood in for, because
 * what is under test is which controls each row gets and what the moment says,
 * not the API (the pure rule is in `leave-actions.test.ts`). The list itself
 * decides nothing: Approve and Decline are in the request, Undo is in the row's
 * menu. jsdom does not apply the `sm:` breakpoint, so the table and the narrow
 * list are both in the document and every row's controls appear twice.
 */

let held = new Set<PermissionKey>();
let me: string | null = null;
let rows: LeaveRow[] = [];

const decide =
  vi.fn<
    (
      id: string,
      decision: "approved" | "declined",
      note?: string,
    ) => Promise<LeaveRow | null>
  >();
const reopen = vi.fn(() => Promise.resolve());

vi.mock("@/lib/permissions", async (original) => ({
  ...(await original<typeof import("@/lib/permissions")>()),
  useCan: (permission: PermissionKey) => held.has(permission),
}));

vi.mock("@/lib/store/session", async (original) => {
  const actual = await original<typeof import("@/lib/store/session")>();
  return {
    ...actual,
    useSession: () => ({ ...actual.useSession(), employeeId: me }),
  };
});

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/components/portal/shell", () => ({
  LedgerPage: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  PageHeader: () => null,
  PageBody: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));

vi.mock("@/lib/store/leave-api", async (original) => {
  const actual = await original<typeof import("@/lib/store/leave-api")>();
  return {
    ...actual,
    useLeaveRequests: () => ({
      requests: rows,
      total: rows.length,
      loading: false,
      error: null,
      connected: true,
      reload: () => {},
    }),
    /* Only the reader's own balance, which is what their page leads with. */
    useLeaveBalancesFor: () => ({
      of: (id: string) =>
        id === "emp-ada"
          ? {
              leaveTypeId: "type-annual",
              leaveType: "Annual",
              year: 2026,
              entitled: 20,
              carriedIn: 0,
              taken: 12,
              pending: 0,
              remaining: 8,
            }
          : undefined,
      loading: false,
      connected: true,
      error: null,
      reload: () => {},
    }),
    useLeaveRequestDetail: (id: string | null) => {
      const request = rows.find((r) => r.id === id);
      return {
        loading: false,
        detail: request
          ? { request, clashes: [], balance: null, reduced: false, history: [] }
          : null,
      };
    },
    useLeaveMutations: () => ({
      create: vi.fn(),
      decide,
      reopen,
      cancel: vi.fn(),
      connected: true,
    }),
  };
});

const { LeaveScreen } = await import("@/app/(app)/people/leave/leave-screen");

const row = (
  id: string,
  name: string,
  status: LeaveRowStatus,
  over: Partial<LeaveRow> = {},
): LeaveRow => ({
  id,
  employeeId: `emp-${id}`,
  employeeName: name,
  employeeJobTitle: null,
  leaveTypeId: "type-annual",
  leaveType: "Annual",
  from: "2026-10-12",
  to: "2026-10-16",
  days: 5,
  status,
  reason: null,
  approverId: null,
  approverName: "Adaeze Okonkwo",
  requestedAt: "2026-10-05",
  decidedAt: null,
  decidedById: null,
  decidedByName: null,
  decidedByJobTitle: null,
  firstApprovedAt: null,
  firstApprovedByName: null,
  firstApprovedByJobTitle: null,
  decisionNote: null,
  firstApprovalNote: null,
  attachmentCount: 0,
  ...over,
});

const withHr = row("a", "Chidi Nwosu", "awaitingHr", {
  firstApprovedAt: "2026-10-07",
  firstApprovedByName: "Adaeze Okonkwo",
  firstApprovedByJobTitle: "Head of Engineering",
});

/** The figure the page leads with. */
const lead = () => screen.getByText("Waiting for a decision").parentElement!;

/** Opens the request the way a person does, by pressing its row. */
const openRequest = async (name: string) => {
  fireEvent.click(
    screen.getAllByRole("button", {
      name: `Open ${name}'s Annual request`,
    })[0]!,
  );
  return within(await screen.findByRole("dialog"));
};

/** What the row's menu offers. */
const menuOf = (name: string) => {
  const trigger = screen.queryAllByRole("button", {
    name: new RegExp(`^Actions for ${name}'s`),
  })[0];
  if (!trigger) return [];
  fireEvent.click(trigger);
  const items = screen
    .queryAllByRole("menuitem")
    .map((item) => item.textContent ?? "");
  fireEvent.click(trigger);
  return items;
};

/** Nothing on the list itself takes a decision. */
const listDecides = () =>
  screen.queryByRole("button", { name: /^(Approve|Decline|Undo)/ });

/** The dialog on top of the panel. */
const onTop = () => within(screen.getAllByRole("dialog").at(-1)!);

beforeAll(() => {
  /* jsdom has no layout, and the moment scrolls itself into view. */
  Element.prototype.scrollIntoView = vi.fn();
});

beforeEach(() => {
  held = new Set();
  me = null;
  rows = [];
  decide.mockReset();
  reopen.mockReset();
  reopen.mockResolvedValue();
  window.localStorage?.clear?.();
});

describe("a request that is with HR", () => {
  beforeEach(() => {
    held = new Set<PermissionKey>(["APPROVE_LEAVE_ALL"]);
    me = "emp-hr";
    rows = [withHr];
  });

  it("offers Approve and Decline, and not Undo, which would wipe the department head's approval", async () => {
    render(<LeaveScreen />);

    expect(listDecides()).toBeNull();
    expect(menuOf("Chidi Nwosu")).not.toContain("Undo the decision");
    /* The status still says whose turn it is. */
    expect(screen.getAllByText("With HR").length).toBeGreaterThan(0);

    const panel = await openRequest("Chidi Nwosu");
    expect(panel.getByRole("button", { name: "Approve" })).toBeVisible();
    expect(panel.getByRole("button", { name: "Decline" })).toBeVisible();
    expect(
      panel.queryByRole("button", { name: "Undo the decision" }),
    ).toBeNull();
  });

  it("says the approval is final, because HR's approval is", async () => {
    /* What the API answers when somebody holding APPROVE_LEAVE_ALL approves
       from AWAITING_HR. */
    decide.mockResolvedValue({ ...withHr, status: "approved" });
    render(<LeaveScreen />);

    const panel = await openRequest("Chidi Nwosu");
    fireEvent.click(panel.getByRole("button", { name: "Approve" }));
    fireEvent.click(onTop().getByRole("button", { name: "Approve" }));

    expect(
      await screen.findByText("Chidi Nwosu's annual leave is approved"),
    ).toBeInTheDocument();
    expect(decide).toHaveBeenCalledWith("a", "approved");
    expect(screen.queryByText(/has your approval/)).toBeNull();
  });

  it("asks for a reason before sending it back, and sends it back as a decline", async () => {
    decide.mockResolvedValue({ ...withHr, status: "declined" });
    render(<LeaveScreen />);

    const panel = await openRequest("Chidi Nwosu");
    fireEvent.click(panel.getByRole("button", { name: "Decline" }));
    const dialog = onTop();

    /* No reason, no decision. */
    fireEvent.click(dialog.getByRole("button", { name: "Decline" }));
    expect(
      await dialog.findByText("Write a line so they know why."),
    ).toBeInTheDocument();
    expect(decide).not.toHaveBeenCalled();

    fireEvent.change(dialog.getByRole("textbox"), {
      target: { value: "Cover is thin that week" },
    });
    fireEvent.click(dialog.getByRole("button", { name: "Decline" }));

    await waitFor(() =>
      expect(decide).toHaveBeenCalledWith(
        "a",
        "declined",
        "Cover is thin that week",
      ),
    );
  });

  it("says who approved first", async () => {
    render(<LeaveScreen />);

    const panel = await openRequest("Chidi Nwosu");
    expect(panel.getByText("Approved first by")).toBeInTheDocument();
    expect(
      panel.getByText("Adaeze Okonkwo, Head of Engineering, 7 Oct"),
    ).toBeInTheDocument();
  });
});

describe("a request that is already decided", () => {
  it("keeps Undo in the row's menu, and offers no Approve", async () => {
    held = new Set<PermissionKey>(["APPROVE_LEAVE_ALL"]);
    me = "emp-hr";
    rows = [
      row("b", "Emeka Anyanwu", "approved", { decidedAt: "2026-10-08" }),
      row("c", "Ngozi Eze", "declined", { decidedAt: "2026-10-08" }),
    ];
    render(<LeaveScreen />);

    expect(listDecides()).toBeNull();
    expect(menuOf("Emeka Anyanwu")).toContain("Undo the decision");
    expect(menuOf("Ngozi Eze")).toContain("Undo the decision");

    const panel = await openRequest("Emeka Anyanwu");
    expect(
      panel.getByRole("button", { name: "Undo the decision" }),
    ).toBeVisible();
    expect(panel.queryByRole("button", { name: "Approve" })).toBeNull();
  });

  it("undoes from the menu, and says the server's reason on the row when it will not", async () => {
    held = new Set<PermissionKey>(["APPROVE_LEAVE_ALL"]);
    me = "emp-hr";
    rows = [row("b", "Emeka Anyanwu", "approved", { decidedAt: "2026-10-08" })];
    reopen.mockRejectedValue(
      new ApiError(409, "conflict", "That month's payroll is closed."),
    );
    render(<LeaveScreen />);

    fireEvent.click(
      screen.getAllByRole("button", { name: /^Actions for Emeka/ })[0]!,
    );
    fireEvent.click(
      screen.getByRole("menuitem", { name: "Undo the decision" }),
    );
    expect(
      (await screen.findAllByText("That month's payroll is closed.")).length,
    ).toBeGreaterThan(0);
    expect(reopen).toHaveBeenCalledWith("b");
  });
});

describe("the approver's own request", () => {
  beforeEach(() => {
    held = new Set<PermissionKey>(["APPROVE_LEAVE_ALL"]);
    me = "emp-hr";
  });

  it.each(["pending", "awaitingHr"] as const)(
    "offers no Approve or Decline on their own %s one, and says so",
    async (status) => {
      rows = [row("own", "Fatima Bello", status, { employeeId: "emp-hr" })];
      render(<LeaveScreen />);

      expect(listDecides()).toBeNull();
      expect(menuOf("Fatima Bello")).not.toContain("Undo the decision");

      const panel = await openRequest("Fatima Bello");
      expect(panel.queryByRole("button", { name: "Approve" })).toBeNull();
      expect(panel.queryByRole("button", { name: "Decline" })).toBeNull();
      expect(panel.getByText("Somebody else decides")).toBeVisible();
    },
  );

  it("offers no Undo on their own decided one either: reopening is the same refusal", async () => {
    rows = [
      row("own", "Fatima Bello", "approved", {
        employeeId: "emp-hr",
        decidedAt: "2026-10-08",
      }),
    ];
    render(<LeaveScreen />);

    expect(menuOf("Fatima Bello")).not.toContain("Undo the decision");
    const panel = await openRequest("Fatima Bello");
    expect(panel.queryByRole("button", { name: /^Undo/ })).toBeNull();
    expect(panel.queryByText("Somebody else decides")).toBeNull();
  });

  it("still lets them decide everybody else's alongside it", async () => {
    rows = [
      row("own", "Fatima Bello", "pending", { employeeId: "emp-hr" }),
      withHr,
    ];
    render(<LeaveScreen />);

    const panel = await openRequest("Chidi Nwosu");
    expect(panel.getByRole("button", { name: "Approve" })).toBeVisible();
  });

  it("says it in the request panel, with Withdraw still theirs", async () => {
    rows = [row("own", "Fatima Bello", "awaitingHr", { employeeId: "emp-hr" })];
    render(<LeaveScreen />);

    fireEvent.click(
      screen.getAllByRole("button", {
        name: "Open Fatima Bello's Annual request",
      })[0]!,
    );

    const panel = await screen.findByRole("dialog");
    expect(within(panel).getByText("Somebody else decides")).toBeVisible();
    expect(
      within(panel).getByRole("button", { name: "Withdraw request" }),
    ).toBeVisible();
    expect(within(panel).queryByRole("button", { name: "Approve" })).toBeNull();
  });
});

describe("the figure the page leads with", () => {
  const queue = () => [
    row("p1", "Ada One", "pending", { requestedAt: "2026-10-08" }),
    row("p2", "Ben Two", "pending", { requestedAt: "2026-10-07" }),
    row("p3", "Cy Three", "pending", { requestedAt: "2026-10-09" }),
    row("h1", "Di Four", "awaitingHr", { requestedAt: "2026-10-01" }),
    row("h2", "Ed Five", "awaitingHr", { requestedAt: "2026-10-05" }),
    row("d1", "Flo Six", "approved", { requestedAt: "2026-09-01" }),
  ];

  it("counts the requests with HR as well as the fresh ones for somebody who decides", () => {
    held = new Set<PermissionKey>(["APPROVE_LEAVE_ALL"]);
    me = "emp-hr";
    rows = queue();
    render(<LeaveScreen />);

    expect(lead()).toHaveTextContent("5 requests");
  });

  it("does not count the reader's own open request, which nobody can decide for them", () => {
    held = new Set<PermissionKey>(["APPROVE_LEAVE_ALL"]);
    me = "emp-hr";
    rows = [
      ...queue(),
      row("own1", "Fatima Bello", "pending", { employeeId: "emp-hr" }),
      row("own2", "Fatima Bello", "awaitingHr", { employeeId: "emp-hr" }),
    ];
    render(<LeaveScreen />);

    /* Five of everybody else's, not seven with theirs. */
    expect(lead()).toHaveTextContent("5 requests");
    expect(lead()).toHaveTextContent("Plus 2 of your own");
  });

  it("reads nothing waiting when the only open request is the reader's own", () => {
    held = new Set<PermissionKey>(["APPROVE_LEAVE_ALL"]);
    me = "emp-hr";
    rows = [row("own", "Fatima Bello", "pending", { employeeId: "emp-hr" })];
    render(<LeaveScreen />);

    expect(screen.queryByText("Waiting for a decision")).toBeNull();
    expect(screen.getByText("Nobody away")).toBeInTheDocument();
  });

  it("is not shown to somebody who cannot decide: their own figures are (UAT 23 Nov, U64)", () => {
    held = new Set();
    me = "emp-ada";
    rows = queue();
    render(<LeaveScreen />);

    expect(screen.queryByText("Waiting for a decision")).toBeNull();
    const own = screen.getByText("Annual leave left").parentElement!;
    expect(own).toHaveTextContent("8 days of 20");
    expect(own).toHaveTextContent("12 days booked this year");
    expect(listDecides()).toBeNull();
  });
});

describe("a first approval is still not an approval", () => {
  it("says it has your approval when the API leaves the request with HR", async () => {
    /* A decider approving a fresh request on a company where the API still
       sends it on, so the moment must follow the answer and not the click. */
    held = new Set<PermissionKey>(["APPROVE_LEAVE_ALL"]);
    me = "emp-hr";
    const fresh = row("f", "Chidi Nwosu", "pending");
    rows = [fresh];
    decide.mockResolvedValue({ ...fresh, status: "awaitingHr" });
    render(<LeaveScreen />);

    const panel = await openRequest("Chidi Nwosu");
    fireEvent.click(panel.getByRole("button", { name: "Approve" }));
    fireEvent.click(onTop().getByRole("button", { name: "Approve" }));

    expect(
      await screen.findByText(/Chidi Nwosu's annual leave has your approval/),
    ).toBeInTheDocument();
  });
});

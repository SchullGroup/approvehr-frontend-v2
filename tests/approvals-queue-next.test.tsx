import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { ToastProvider } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import { peopleFirst, type QueueItem } from "@/lib/workflows/queue";

/**
 * My approvals is one run of decisions: the list on the left, the request on the
 * right, and deciding opens the next one by itself. A and D press the same two
 * buttons, and only while the keyboard is on the request that is open.
 */

const row = (id: string, over: Partial<QueueItem> = {}): QueueItem => ({
  id,
  kind: "record_change",
  kindLabel: "Record change",
  title: `Bank details for ${id}`,
  summary: "Bank: nothing → GTBank · Account number: nothing → ••••6789",
  requestedAt: "13 Oct",
  waitingDays: 2,
  href: "/people",
  ref: { store: "approval", id },
  ...over,
});

const queue = vi.hoisted(() => ({
  items: [] as unknown[],
  decided: [] as unknown[],
}));
let decide: Mock<(...args: unknown[]) => Promise<unknown>>;
let reopen: Mock<(...args: unknown[]) => Promise<void>>;

vi.mock("@/lib/store/approvals-api", () => ({
  useRecordChanges: () => null,
  useApprovalQueue: () => ({
    items: queue.items,
    counts: { pending: 0, withDeadline: 0, ageing: 0, atStake: 0 },
    decided: queue.decided,
    loading: false,
    error: null,
    connected: true,
    decide: (...args: unknown[]) => decide(...args),
    reopen: (...args: unknown[]) => reopen(...args),
    noteDecision: vi.fn(),
    approveRoutine: vi.fn(),
    routine: [],
    routineCount: 0,
    reload: vi.fn(),
  }),
  useSentApprovals: () => ({
    rows: [],
    loading: false,
    error: null,
    connected: true,
    reload: vi.fn(),
  }),
  useDecidedApprovals: () => ({
    rows: [],
    loading: false,
    error: null,
    connected: true,
    reload: vi.fn(),
  }),
}));
vi.mock("@/lib/permissions", () => ({
  hasAnyPermission: () => true,
  useIsManager: () => true,
  usePermissions: () => ({ permissions: new Set(["APPROVE_LEAVE"]) }),
}));

const { ApprovalInbox } = await import("@/app/(app)/approvals/inbox");

const page = () => (
  <ToastProvider>
    <button type="button">Elsewhere</button>
    <ApprovalInbox />
  </ToastProvider>
);
const show = () => render(page());

/** The request on the right, by its heading. */
const open = (name: string) =>
  screen.getByRole("heading", { level: 2, name: new RegExp(`${name}$`) });
const approveButton = () => screen.getByRole("button", { name: "Approve" });

beforeEach(() => {
  queue.items = [row("Ada"), row("Bola"), row("Chidi")];
  queue.decided = [];
  decide = vi.fn().mockResolvedValue({ subjectMoved: true });
  reopen = vi.fn().mockResolvedValue(undefined);
});

describe("deciding", () => {
  it("opens the next request, takes the decided one off the list, and moves the keyboard there", async () => {
    show();
    expect(open("Ada")).toBeInTheDocument();

    await userEvent.click(approveButton());

    await waitFor(() => expect(open("Bola")).toHaveFocus());
    expect(decide).toHaveBeenCalledTimes(1);
    expect(decide).toHaveBeenCalledWith(queue.items[0], "approved");
    /* Before the server has sent a new list. */
    expect(screen.queryByText("Bank details for Ada")).toBeNull();
  });

  it("goes back one after the last in the list", async () => {
    show();
    await userEvent.click(
      screen.getByRole("button", { name: /Bank details for Chidi/ }),
    );
    await userEvent.click(approveButton());
    await waitFor(() => expect(open("Bola")).toBeInTheDocument());
  });

  it("opens the next one after a decline too, once the dialog has gone", async () => {
    show();
    await userEvent.click(screen.getByRole("button", { name: "Decline" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.type(within(dialog).getByRole("textbox"), "Wrong bank.");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Decline" }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(open("Bola")).toHaveFocus();
  });

  it("ends on nothing left to approve", async () => {
    queue.items = [row("Ada")];
    show();
    await userEvent.click(approveButton());
    expect(
      await screen.findByRole("heading", { name: "Nothing left to approve" }),
    ).toHaveFocus();
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
  });

  it("does not approve the next one with the second half of a double click", async () => {
    show();
    await userEvent.dblClick(approveButton());
    await waitFor(() => expect(open("Bola")).toBeInTheDocument());
    expect(decide).toHaveBeenCalledTimes(1);
  });

  it("stays where it is when the server says no, and says why beside the button", async () => {
    decide.mockRejectedValue(
      new ApiError(403, "forbidden", "You raised this one yourself."),
    );
    show();
    await userEvent.click(approveButton());
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "You raised this one yourself.",
    );
    expect(open("Ada")).toBeInTheDocument();
    expect(approveButton()).toBeEnabled();
  });

  it("leaves somebody alone who has opened another request while it was being saved", async () => {
    let answer: (value: unknown) => void = () => undefined;
    decide.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    show();
    await userEvent.click(approveButton());
    await userEvent.click(
      screen.getByRole("button", { name: /Bank details for Chidi/ }),
    );
    await act(async () => {
      answer({ subjectMoved: true });
      await Promise.resolve();
    });
    expect(open("Chidi")).toBeInTheDocument();
  });

  it("opens a request again when its decision is undone", async () => {
    queue.decided = [
      { item: row("Ada", { kind: "holiday" }), decision: "approved" },
    ];
    show();
    await userEvent.click(
      screen.getByRole("button", {
        name: /^Bank details for Chidi/,
      }),
    );
    await userEvent.click(
      screen.getByRole("button", {
        name: "Undo the decision on Bank details for Ada",
      }),
    );
    await waitFor(() => expect(open("Ada")).toHaveFocus());
    expect(reopen).toHaveBeenCalledWith(expect.objectContaining({ id: "Ada" }));
  });

  it("keeps the open request open until an undone one is back in the list", async () => {
    queue.items = [row("Bola"), row("Chidi")];
    queue.decided = [
      { item: row("Ada", { kind: "holiday" }), decision: "approved" },
    ];
    const { rerender } = show();
    await userEvent.click(
      screen.getByRole("button", { name: /^Bank details for Chidi/ }),
    );
    await userEvent.click(
      screen.getByRole("button", {
        name: "Undo the decision on Bank details for Ada",
      }),
    );
    expect(open("Chidi")).toBeInTheDocument();

    queue.items = [row("Ada"), row("Bola"), row("Chidi")];
    queue.decided = [];
    rerender(page());
    await waitFor(() => expect(open("Ada")).toHaveFocus());
  });

  it("offers Undo where the server says it can put the change back", () => {
    queue.items = [row("Bola")];
    queue.decided = [
      { item: row("Ada", { undoable: true }), decision: "approved" },
      { item: row("Chidi", { undoable: false }), decision: "approved" },
    ];
    show();
    expect(
      screen
        .getAllByRole("button", { name: /^Undo/ })
        .map((one) => one.ariaLabel),
    ).toEqual(["Undo the decision on Bank details for Ada"]);
  });

  it("offers no Undo on a changed record from a server too old to say", () => {
    queue.items = [row("Bola")];
    queue.decided = [{ item: row("Ada"), decision: "approved" }];
    show();
    expect(screen.getByText("Bank details for Ada")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Undo/ })).toBeNull();
  });
});

describe("the A and D keys", () => {
  it("press Approve and Decline on the request that is open", async () => {
    show();
    await userEvent.click(
      screen.getByRole("button", { name: /Bank details for Bola/ }),
    );
    expect(open("Bola")).toHaveFocus();
    await userEvent.keyboard("a");
    await waitFor(() =>
      expect(decide).toHaveBeenCalledWith(queue.items[1], "approved"),
    );

    await waitFor(() => expect(open("Chidi")).toHaveFocus());
    await userEvent.keyboard("d");
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(decide).toHaveBeenCalledTimes(1);
  });

  it("do nothing from the rest of the page, or from another row", async () => {
    show();
    await userEvent.keyboard("a");
    screen.getByRole("button", { name: "Elsewhere" }).focus();
    await userEvent.keyboard("a");
    screen.getByRole("radio", { name: "Sent" }).focus();
    await userEvent.keyboard("a");
    screen.getByRole("button", { name: /Bank details for Chidi/ }).focus();
    await userEvent.keyboard("a");
    expect(decide).not.toHaveBeenCalled();
  });

  it("are only letters inside the decline dialog", async () => {
    show();
    await userEvent.click(screen.getByRole("button", { name: "Decline" }));
    const dialog = await screen.findByRole("dialog");
    const why = within(dialog).getByRole("textbox");
    await userEvent.type(why, "a bad date");
    expect(why).toHaveValue("a bad date");
    within(dialog).getByRole("button", { name: "Cancel" }).focus();
    await userEvent.keyboard("a");
    expect(decide).not.toHaveBeenCalled();
  });

  it("ignore a shortcut that belongs to the browser", async () => {
    show();
    await userEvent.click(
      screen.getByRole("button", { name: /Bank details for Ada/ }),
    );
    await userEvent.keyboard("{Meta>}a{/Meta}{Control>}d{/Control}");
    expect(decide).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

/* Four holidays months away stood above leave that had waited a fortnight, Eid's
   two days read as one holiday twice, and two corrections for one person were the
   same row twice, cut off before the name. */
describe("what the list says", () => {
  const holiday = (id: string, aboutOn: string) =>
    row(id, {
      kind: "holiday",
      kindLabel: "Public holiday",
      title: `Add ${id} to the holiday calendar`,
      summary: "",
      aboutOn,
      deadline: "Due 9 Mar 2027",
    });
  const correction = (id: string, over: Partial<QueueItem>) =>
    row(id, {
      kind: "attendance_correction",
      kindLabel: "Attendance correction",
      title: "Attendance correction for Ada Obi",
      ...over,
    });

  it("keeps holidays in a group of their own, told apart by their dates", () => {
    queue.items = [
      row("Bola"),
      holiday("Eid al-Fitr", "2027-03-09"),
      holiday("Eid al-Fitr holiday", "2027-03-10"),
    ];
    show();
    const group = within(screen.getByRole("region", { name: "Holidays" }));
    expect(group.getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "Add Eid al-Fitr to the holiday calendar9 Mar 2027",
      "Add Eid al-Fitr holiday to the holiday calendar10 Mar 2027",
    ]);
    expect(group.queryByText("Bank details for Bola")).toBeNull();
  });

  it("says which day each correction is about, from an older server too", () => {
    queue.items = [
      correction("c1", { aboutOn: "2026-12-01", summary: "" }),
      correction("c2", {
        summary: "2026-12-04 · out nothing → 17:30 · The gate was locked",
      }),
    ];
    show();
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual(
      [
        "Attendance correction for Ada Obi1 Dec 2026",
        "Attendance correction for Ada Obi4 Dec 2026",
      ],
    );
  });

  it("wraps a long title rather than cutting it off", () => {
    queue.items = [correction("c1", { aboutOn: "2026-12-01" })];
    show();
    const title = within(screen.getByRole("listitem")).getByText(
      "Attendance correction for Ada Obi",
    );
    expect(title.className).not.toMatch(/truncate|line-clamp/);
  });

  it("puts people before holidays whatever order they arrive in", () => {
    const sent = [holiday("Eid", "2027-03-09"), row("Ada"), row("Bola")];
    expect(peopleFirst(sent).map((item) => item.id)).toEqual([
      "Ada",
      "Bola",
      "Eid",
    ]);
  });
});

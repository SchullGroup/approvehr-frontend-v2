import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { ToastProvider } from "@/components/ui";
import { approvalsApi } from "@/lib/api/approvals";
import {
  moduleOf,
  queueItemFromApproval,
  type QueueItem,
} from "@/lib/workflows/queue";

/**
 * An attendance correction in the approvals inbox.
 *
 * The API files these under `ATTENDANCE_CORRECTION`, which this app had never
 * heard of: a row fell back to the record-change icon (so it looked like a bank
 * change), the per-kind count dropped it, and the "Undo" beside a decided one
 * asked the server to put a changed attendance record back to pending, which the
 * server now refuses.
 */

let request: Mock<(...args: unknown[]) => Promise<unknown>>;
let requestPaged: Mock<(...args: unknown[]) => Promise<unknown>>;

vi.mock("@/lib/api/client", async (original) => {
  const real = await original<typeof import("@/lib/api/client")>();
  return {
    ...real,
    request: (...args: unknown[]) => request(...args),
    requestPaged: (...args: unknown[]) => requestPaged(...args),
  };
});

const current = vi.hoisted(() => ({
  waiting: [] as unknown[],
  decided: [] as unknown[],
}));

vi.mock("@/lib/store/approvals-api", () => ({
  useRecordChanges: () => null,
  useApprovalQueue: () => ({
    items: current.waiting,
    counts: { pending: 1, withDeadline: 0, ageing: 0, atStake: 0 },
    decided: current.decided,
    loading: false,
    error: null,
    connected: true,
    decide: vi.fn(),
    reopen: vi.fn(),
    approveRoutine: vi.fn(),
    setArchived: vi.fn(),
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
  usePermissions: () => ({ permissions: new Set(["EDIT_RECORDS"]) }),
}));

const wire = {
  id: "ap-1",
  kind: "ATTENDANCE_CORRECTION",
  subjectType: "attendance_correction_requests",
  subjectId: "c-1",
  title: "Attendance correction — Grace Tester",
  summary: "2026-06-10 · in 09:30 → 08:00",
  amountKobo: null,
  deadlineAt: null,
  status: "PENDING",
  requestedAt: "2026-06-11T08:00:00.000Z",
  waitingDays: 1,
  decidedAt: null,
  decisionNote: null,
};

beforeEach(() => {
  request = vi.fn();
  requestPaged = vi.fn();
});

describe("the wire kind", () => {
  it("is known: the row keeps its own kind and its own label", async () => {
    requestPaged.mockResolvedValue({ data: [wire], meta: { total: 1 } });
    const { rows } = await approvalsApi.list();
    expect(rows[0]).toMatchObject({
      kind: "attendance_correction",
      kindLabel: "Attendance correction",
    });
  });

  it("is counted: the summary keeps its per-kind figure", async () => {
    request.mockResolvedValue({
      pending: 3,
      withDeadline: 0,
      ageing: 0,
      atStakeKobo: 0,
      byKind: { ATTENDANCE_CORRECTION: 2, LEAVE: 1 },
    });
    const summary = await approvalsApi.summary();
    expect(summary.byKind).toEqual({ attendance_correction: 2, leave: 1 });
  });

  it("is asked for by its own name when the inbox filters to it", async () => {
    requestPaged.mockResolvedValue({ data: [], meta: { total: 0 } });
    await approvalsApi.list({ kind: "attendance_correction" });
    expect(requestPaged).toHaveBeenCalledWith(
      "/approvals",
      expect.objectContaining({
        query: expect.objectContaining({ kind: "ATTENDANCE_CORRECTION" }),
      }),
    );
  });

  it("sits under Leave, where the API's own module filter puts it, and links to the attendance calendar", async () => {
    requestPaged.mockResolvedValue({ data: [wire], meta: { total: 1 } });
    const { rows } = await approvalsApi.list();
    const item = queueItemFromApproval(rows[0]!, "Africa/Lagos");
    expect(moduleOf(item)).toBe("leave");
    expect(item.href).toBe("/people/attendance/history");
  });
});

describe("the card", () => {
  const item: QueueItem = {
    id: "ap-1",
    kind: "attendance_correction",
    kindLabel: "Attendance correction",
    title: "Attendance correction. Grace Tester",
    summary: "2026-06-10 · in 09:30 → 08:00",
    requestedAt: "11 Jun",
    waitingDays: 1,
    href: "/people/attendance/history",
    ref: { store: "approval", id: "ap-1" },
  };
  const leaveItem: QueueItem = {
    ...item,
    id: "ap-2",
    kind: "leave",
    kindLabel: "Leave",
    title: "Annual leave. Femi Balogun",
    ref: { store: "approval", id: "ap-2" },
  };

  let waiting: QueueItem[];
  let decided: { item: QueueItem; decision: "approved" | "declined" }[];

  beforeEach(() => {
    waiting = [item];
    decided = [];
  });

  const show = async () => {
    current.waiting = waiting;
    current.decided = decided;
    const { ApprovalInbox } = await import("@/app/(app)/approvals/inbox");
    return render(
      <ToastProvider>
        <ApprovalInbox />
      </ToastProvider>,
    );
  };

  it("is labelled, has its own icon and can be approved or declined from here", async () => {
    const { container } = await show();
    expect(screen.getByText("Attendance correction")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /^approve$/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /^decline$/i }),
    ).toBeInTheDocument();
    /* Not the document icon a record change wears. */
    expect(container.querySelector("svg.lucide-clock-alert")).not.toBeNull();
    expect(container.querySelector("svg.lucide-file-text")).toBeNull();
  });

  it("offers no Undo on a decided correction, and still does on anything else", async () => {
    waiting = [];
    decided = [
      { item, decision: "approved" },
      { item: leaveItem, decision: "approved" },
    ];
    await show();
    expect(
      screen.queryByRole("button", {
        name: `Undo the decision on ${item.title}`,
      }),
    ).toBeNull();
    expect(
      screen.getByRole("button", {
        name: `Undo the decision on ${leaveItem.title}`,
      }),
    ).toBeInTheDocument();
  });
});

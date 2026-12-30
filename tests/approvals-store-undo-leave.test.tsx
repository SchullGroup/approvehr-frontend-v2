import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import type { ApprovalRow } from "@/lib/api/approvals";
import type { QueueFilters } from "@/lib/store/approvals-api";

/**
 * Undo, on the approvals inbox's "Just decided" list, for a leave request.
 *
 * A department head's approval is the first of two: the request is with HR, and
 * its approval row stays **pending** so HR still finds it in the inbox. Undo sent
 * that row to `POST /approvals/:id/reopen`, whose first question is "is this row
 * pending?", so the answer was 409 "That is already pending." and the head could
 * not take back what the screen said they had just done.
 *
 * The request is the thing that is undone, and it has its own endpoint, which
 * knows which stage it is in and whose decision it is. So a leave row is
 * reopened there, whatever it was decided as; everything else still goes through
 * the generic one.
 */

const list: Mock<(...args: unknown[]) => Promise<unknown>> = vi.fn();
const summary: Mock<(...args: unknown[]) => Promise<unknown>> = vi.fn();
const decide: Mock<(...args: unknown[]) => Promise<unknown>> = vi.fn();
const reopenApproval: Mock<(...args: unknown[]) => Promise<unknown>> = vi.fn();
const reopenLeave: Mock<(...args: unknown[]) => Promise<unknown>> = vi.fn();

vi.mock("@/lib/api/approvals", async (original) => ({
  ...(await original<typeof import("@/lib/api/approvals")>()),
  approvalsApi: {
    list: (...args: unknown[]) => list(...args),
    summary: (...args: unknown[]) => summary(...args),
    decide: (...args: unknown[]) => decide(...args),
    reopen: (...args: unknown[]) => reopenApproval(...args),
  },
}));
vi.mock("@/lib/api/leave", async (original) => ({
  ...(await original<typeof import("@/lib/api/leave")>()),
  leaveApi: {
    reopen: (...args: unknown[]) => reopenLeave(...args),
  },
}));
vi.mock("@/lib/store/session", async (original) => ({
  ...(await original<typeof import("@/lib/store/session")>()),
  useSession: () => ({ isConnected: true }),
  useOrgTimezone: () => "Africa/Lagos",
}));

const { useApprovalQueue } = await import("@/lib/store/approvals-api");

const wire = (id: string, extra: Partial<ApprovalRow> = {}): ApprovalRow => ({
  id,
  kind: "leave",
  kindLabel: "Leave",
  subjectType: "leave_requests",
  /* Not the approval's id: the request has its own, and that is the one the
     leave endpoint takes. */
  subjectId: `request-of-${id}`,
  title: `Annual leave — Person ${id}`,
  summary: "12 Oct to 16 Oct · 5 days",
  amount: null,
  deadlineAt: null,
  status: "pending",
  requestedAt: "2026-10-05",
  waitingDays: 1,
  decidedAt: null,
  decisionNote: null,
  ...extra,
});

const NONE: QueueFilters = { module: "all", from: "", to: "", archived: false };

beforeEach(() => {
  for (const mock of [list, summary, decide, reopenApproval, reopenLeave]) {
    mock.mockReset();
  }
  summary.mockResolvedValue({
    pending: 1,
    withDeadline: 0,
    ageing: 0,
    atStake: 0,
    byKind: {},
  });
  reopenLeave.mockResolvedValue({});
  reopenApproval.mockResolvedValue(null);
});

async function loaded(rows: ApprovalRow[]) {
  list.mockResolvedValue({ rows, total: rows.length });
  const hook = renderHook(() => useApprovalQueue(NONE));
  await waitFor(() =>
    expect(hook.result.current.items).toHaveLength(rows.length),
  );
  return hook;
}

describe("undoing a decision on a leave request", () => {
  it("reopens the request, not the approval row, after a first approval that is with HR", async () => {
    const { result } = await loaded([wire("ap1")]);
    const item = result.current.items[0]!;
    decide.mockResolvedValue({
      row: null,
      subjectMoved: true,
      subjectStatus: "AWAITING_HR",
    });

    await act(async () => {
      await result.current.decide(item, "approved");
    });
    expect(result.current.decided).toEqual([
      expect.objectContaining({ halfway: true }),
    ]);

    await act(async () => {
      await result.current.reopen(item);
    });

    expect(reopenLeave).toHaveBeenCalledTimes(1);
    expect(reopenLeave).toHaveBeenCalledWith("request-of-ap1");
    expect(reopenApproval).not.toHaveBeenCalled();
    /* It leaves "Just decided". */
    expect(result.current.decided).toEqual([]);
  });

  it("does the same for a decision that was final", async () => {
    const { result } = await loaded([wire("ap2")]);
    const item = result.current.items[0]!;
    decide.mockResolvedValue({
      row: null,
      subjectMoved: true,
      subjectStatus: "APPROVED",
    });

    await act(async () => {
      await result.current.decide(item, "approved");
    });
    await act(async () => {
      await result.current.reopen(item);
    });

    expect(reopenLeave).toHaveBeenCalledWith("request-of-ap2");
    expect(reopenApproval).not.toHaveBeenCalled();
    expect(result.current.decided).toEqual([]);
  });

  it("keeps the row in Just decided, and says why, when the server refuses", async () => {
    const { result } = await loaded([wire("ap3")]);
    const item = result.current.items[0]!;
    decide.mockResolvedValue({
      row: null,
      subjectMoved: true,
      subjectStatus: "AWAITING_HR",
    });
    await act(async () => {
      await result.current.decide(item, "approved");
    });
    reopenLeave.mockRejectedValue(
      new Error("Somebody else made this decision."),
    );

    await act(async () => {
      await expect(result.current.reopen(item)).rejects.toThrow(
        "Somebody else made this decision.",
      );
    });

    expect(result.current.decided).toHaveLength(1);
  });

  it("still reopens everything else through the approvals endpoint", async () => {
    const other = wire("ap4", {
      kind: "record_change",
      kindLabel: "Record change",
      subjectType: "employees",
      subjectId: "emp-4",
    });
    const { result } = await loaded([other]);
    const item = result.current.items[0]!;
    decide.mockResolvedValue({ row: null, subjectMoved: false });

    await act(async () => {
      await result.current.decide(item, "approved");
    });
    await act(async () => {
      await result.current.reopen(item);
    });

    expect(reopenApproval).toHaveBeenCalledWith("ap4");
    expect(reopenLeave).not.toHaveBeenCalled();
  });
});

describe("a payroll or a loan, which its own module decides", () => {
  it("joins what was just decided and asks for the list again, without writing here", async () => {
    const { result } = await loaded([
      wire("ap9", {
        kind: "loan",
        subjectType: "loans",
        subjectId: "loan-9",
      } as Partial<ApprovalRow>),
    ]);
    const item = result.current.items[0]!;
    expect(item.subjectId).toBe("loan-9");
    const asked = list.mock.calls.length;

    act(() => result.current.noteDecision(item, "approved"));

    expect(result.current.decided).toEqual([{ item, decision: "approved" }]);
    await waitFor(() => expect(list.mock.calls.length).toBeGreaterThan(asked));
    expect(decide).not.toHaveBeenCalled();
  });
});

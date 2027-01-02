import { employeeById } from "@/lib/mock/people";
import { leaveLabel } from "@/lib/leave-label";
import {
  APPROVAL_LABEL,
  APPROVALS,
  type ApprovalItem,
  type ApprovalKind,
  type LeaveRequest,
} from "@/lib/mock/workflows";
import { fullName } from "@/lib/types";
import { TODAY, daysSince, shortDate } from "@/lib/today";
import {
  deadlineLabel,
  isPastDeadline,
  type ApprovalModule,
  type ApprovalRow,
} from "@/lib/api/approvals";
import { periodLabel } from "@/lib/api/payroll";
import type { DecisionRecord } from "@/lib/store/approvals";
import { clashesWith } from "./leave";

/**
 * The approval queue, assembled rather than authored.
 *
 * This module is the fix for the gap that used to sit between `/approvals` and
 * the records it claimed to be about. The inbox previously read a static array
 * containing a row that *described* a leave request — same person, same dates,
 * different id — so the two could never agree: approving the row left the
 * request pending, and approving the request left the row in the inbox.
 *
 * Now leave rows are **generated from the leave requests themselves**. There is
 * no second object to keep in step, so there is no drift to manage. Two pending
 * requests that the hand-written array had simply forgotten (`lv-02` and
 * `lv-07`) appear in the inbox as a direct consequence.
 *
 * Every other kind is still a seed row, and each one carries its decision in
 * `useApprovalStore` until its module grows a store of its own. When one does,
 * add a builder here beside `leaveApprovals` and delete its seed rows — the
 * inbox itself should not need changing.
 */

/** One leave request, as the approver's queue sees it. */
function leaveApproval(
  request: LeaveRequest,
  all: LeaveRequest[],
): ApprovalItem {
  const employee = employeeById(request.employeeId);
  const who = employee ? fullName(employee) : "Unknown";
  const clashes = clashesWith(request, all);

  /* The summary answers the approver's real question — who else is off — rather
     than restating the dates that are already in the row. */
  const cover =
    clashes.length === 0
      ? "nobody else off those days"
      : clashes.length === 1
        ? `overlaps ${
            employeeById(clashes[0].employeeId)
              ? fullName(employeeById(clashes[0].employeeId)!)
              : "one other person"
          }`
        : `overlaps ${clashes.length} others off those days`;

  const raised = request.requestedAt;

  return {
    id: `leave:${request.id}`,
    kind: "leave",
    title: `${leaveLabel(request.type)}, ${who}`,
    summary: `${shortDate(request.from)}–${shortDate(request.to)} · ${
      request.days
    } ${request.days === 1 ? "day" : "days"} · ${cover}`,
    requestedById: request.employeeId,
    requestedAt: raised ? shortDate(raised) : "—",
    ...(raised ? { raisedOn: raised.slice(0, 10) } : {}),
    waitingDays: raised ? Math.max(0, daysSince(raised)) : 0,
    /* Deep-linked to the request itself, so "decide this" and "look at it
       properly" are one click apart. The leave screen reads `?request=`. */
    href: `/people/leave?request=${request.id}`,
    ref: { store: "leave", id: request.id },
  };
}

/** Raised by the holiday calendar, not by anybody asking for something. */
export const isHoliday = (item: { kind: ApprovalKind }): boolean =>
  item.kind === "holiday";

/** People's requests, then holidays, each in the order they came: what the list draws. */
export const peopleFirst = <T extends { kind: ApprovalKind }>(
  items: readonly T[],
): T[] => [
  ...items.filter((item) => !isHoliday(item)),
  ...items.filter(isHoliday),
];

/**
 * Everything waiting on a decision: people's requests, the longest wait first,
 * then holidays, as the API orders them. A holiday has a date months away and
 * nobody waiting to be told.
 */
export function buildApprovalQueue({
  leaveRequests,
  decisions,
}: {
  leaveRequests: LeaveRequest[];
  decisions: Record<string, DecisionRecord>;
}): ApprovalItem[] {
  const derived = leaveRequests
    .filter((r) => r.status === "pending")
    .map((r) => leaveApproval(r, leaveRequests));

  /* Seed rows drop out of the queue once decided; derived rows drop out because
     the underlying request is no longer pending, which is the whole point. */
  const seeded = APPROVALS.filter((item) => !decisions[item.id]);

  return peopleFirst(
    [...derived, ...seeded].sort(
      (a, b) => b.waitingDays - a.waitingDays || a.title.localeCompare(b.title),
    ),
  );
}

/**
 * The decided items, for the "decided in this session" trail. Derived rows are
 * rebuilt from the request so the trail survives a reload — a decision recorded
 * only in component state disappeared the moment you navigated away, which made
 * the trail an in-page animation rather than a record.
 */
export function decidedItems({
  leaveRequests,
  decisions,
}: {
  leaveRequests: LeaveRequest[];
  decisions: Record<string, DecisionRecord>;
}): { item: ApprovalItem; decision: "approved" | "declined"; at?: string }[] {
  const fromLeave = leaveRequests
    .filter((r) => r.status === "approved" || r.status === "declined")
    /* Seed rows carry a decidedAt too, so restrict the trail to decisions made
       in this browser. Every seed decision predates TODAY, so a decision dated
       TODAY is one made here — the seed's own history is not activity. */
    .filter((r) => r.decidedAt === TODAY && r.decidedById !== undefined)
    .map((r) => ({
      item: leaveApproval(r, leaveRequests),
      decision: r.status as "approved" | "declined",
      at: r.decidedAt,
    }));

  const fromSeed = APPROVALS.filter((i) => decisions[i.id]).map((i) => ({
    item: i,
    decision: decisions[i.id].decision,
    at: decisions[i.id].at,
  }));

  return [...fromLeave, ...fromSeed];
}

/* ============================================================ one row shape */

/**
 * Where a decision has to be written.
 *
 * `leave` writes through to the leave request in the local store; `approval`
 * posts to `/approvals/:id/decide`, which routes into the owning module on the
 * server and writes the same subject. Two paths, one rule: the decision lands on
 * the record, never on a copy of it.
 */
export type QueueRef =
  { store: "leave"; id: string } | { store: "approval"; id: string };

/**
 * A row in the inbox, from either source.
 *
 * `ApprovalItem` is the seed's shape and could not grow the two fields the API
 * has and the seed does not — a real `deadlineAt`, and a requester it may not be
 * able to name. So this is the shape the screen renders, and both sources map
 * into it: `toQueueItem` for a seed or derived row, `queueItemFromApproval` for
 * an API row.
 */
export type QueueItem = {
  id: string;
  kind: ApprovalKind;
  /** The API's own word when we have no better one. Always safe to render. */
  kindLabel: string;
  title: string;
  summary: string;
  /** Set only when the requester is somebody this app can name. */
  requestedById?: string;
  /** Display, e.g. `12 Aug`. */
  requestedAt: string;
  /** `YYYY-MM-DD`, for the date filter. Absent where the row never had one. */
  raisedOn?: string;
  waitingDays: number;
  /** Naira, where the decision moves money. */
  amount?: number;
  href: string;
  /** Display label for a deadline: `Due 26 Aug`, `Due today`. */
  deadline?: string;
  /** True once that deadline has gone past. */
  pastDeadline?: boolean;
  ref?: QueueRef;
  /**
   * The leave request behind an API row, when that is what it is about. Undo
   * goes to the request, not to the row: see `reopen` in the approvals store.
   */
  leaveRequestId?: string;
  /** `YYYY-MM-DD`: the day it is about, where its title does not say. */
  aboutOn?: string;
  /** On a leave row the server described (U22): what the decider needs. */
  leave?: QueueLeave;
  /**
   * The payroll or the loan behind an API row. Those two are decided through
   * their own module, so the inbox has to be able to open the record itself.
   */
  subjectId?: string;
  /** A change to somebody's record: its full values are a read of their own. */
  changesRecord?: true;
  /** What the server says about taking a decision back. Absent on an older one. */
  undoable?: boolean;
};

export type QueueLeave = {
  reason: string | null;
  daysLeft: number | null;
  daysLeftAfter: number | null;
};

/**
 * The reason and the balance, as the card says them (U22, SELF-6).
 *
 * A balance is said only where the type keeps one: `null` is "this type keeps
 * no balance for them", never zero days left.
 */
export function leaveFacts(leave: QueueLeave): {
  reason: string | null;
  balance: string | null;
} {
  const days = (n: number) => `${String(n)} ${n === 1 ? "day" : "days"}`;
  const reason = leave.reason?.trim() ? leave.reason.trim() : null;
  if (leave.daysLeft === null || leave.daysLeftAfter === null) {
    return { reason, balance: null };
  }
  const after =
    leave.daysLeftAfter < 0
      ? `${String(-leave.daysLeftAfter)} over after this`
      : `${String(leave.daysLeftAfter)} after this`;
  return { reason, balance: `${days(leave.daysLeft)} left, ${after}` };
}

/**
 * Which module an approval belongs to, by who acts on it.
 *
 * Mirrors `moduleWhere` in the API, which is what answers it when connected;
 * this is the demo's copy. A bank-account change is a record change and sits
 * under payroll because payroll is who decides it.
 */
const MODULE_OF: Record<ApprovalKind, ApprovalModule> = {
  payroll_run: "payroll",
  loan: "payroll",
  loan_application: "payroll",
  expense: "payroll",
  record_change: "payroll",
  leave: "leave",
  holiday: "leave",
  offer: "hiring",
  requisition: "hiring",
  confirmation: "people",
  employment_change: "people",
  /* Filed under Leave, as the API's `moduleWhere` does: days away and days
     worked are the same place's business. */
  attendance_correction: "leave",
};

export const moduleOf = (
  item: Pick<QueueItem, "kind" | "href">,
): ApprovalModule =>
  item.href.startsWith("/people/offboarding") ? "people" : MODULE_OF[item.kind];

/**
 * Where the record behind a row lives.
 *
 * Every one of these routes exists. A queue that links at a 404 is worse than a
 * queue that does not link, and this list is the thing to check when a module
 * moves.
 */
const HREF: Record<ApprovalKind, string> = {
  leave: "/people/leave",
  payroll_run: "/payroll",
  offer: "/hiring/offers",
  requisition: "/hiring",
  expense: "/payroll/expenses",
  record_change: "/people",
  confirmation: "/people/probation",
  employment_change: "/people/changes",
  loan: "/payroll/loans",
  loan_application: "/borrow",
  holiday: "/settings/leave",
  /* The company's day-by-day calendar, where HR's own correction form is. The
     row has no date of its own to open on, only its summary. */
  attendance_correction: "/people/attendance/history",
};

/** A seed or derived row, in the shape the screen renders. */
export function toQueueItem(item: ApprovalItem): QueueItem {
  return {
    id: item.id,
    kind: item.kind,
    kindLabel: APPROVAL_LABEL[item.kind],
    title: plainTitle(item.title),
    summary: item.summary,
    requestedById: item.requestedById,
    requestedAt: item.requestedAt,
    waitingDays: item.waitingDays,
    ...(item.amount === undefined ? {} : { amount: item.amount }),
    href: item.href,
    ...(item.deadline ? { deadline: item.deadline } : {}),
    ...(item.ref ? { ref: item.ref } : {}),
  };
}

/**
 * An API approval row, in the same shape.
 *
 * Two differences from a seed row, both deliberate:
 *
 * - **No requester.** The API's approval row does not serialise who raised it,
 *   so the avatar line is left off rather than filled with a guess. The title
 *   already names the person the request is about, which is the thing an
 *   approver is looking for.
 * - **A leave row deep-links to its request.** `/people/leave?request=<id>`
 *   opens that request on the leave screen, so "decide this" and "look at this
 *   properly" are one click apart rather than a search. An exit row does the
 *   same, for a stronger reason: an exit carries *two* approvals and a checklist,
 *   and `HREF[record_change]` would drop somebody on the directory with no way
 *   to tell which leaver the row was about. A requisition row does the same
 *   again — `subjectId` *is* the requisition's own id, so `HREF[requisition]`'s
 *   hub is only the fallback for a row with no subject to point at.
 *
 * `offer` stays on `HREF[offer]`, the `/hiring/offers` hub, deliberately —
 * `subjectId` there is the *offer's* id, and the candidate page it would need
 * to deep-link into resolves an application or candidate id, neither of which
 * an offer id is. Same shape as `payroll_run`/`loan`: a hub rather than a row
 * this file cannot cheaply resolve.
 */
export function queueItemFromApproval(
  row: ApprovalRow,
  timeZone: string,
): QueueItem {
  const label = deadlineLabel(row.deadlineAt, timeZone);
  const href =
    row.subjectType === "leave_requests"
      ? `/people/leave?request=${row.subjectId}`
      : row.subjectType === "exit_processes"
        ? /* An exit's two approvals need the checklist in front of you, and
             `HREF[record_change]` would land on the directory. */
          `/people/offboarding/${row.subjectId}`
        : row.subjectType === "requisitions"
          ? `/hiring/requisitions/${row.subjectId}`
          : row.subjectType === "employment_changes"
            ? /* Opens that change's decide dialog (U17). */
              `/people/changes?change=${row.subjectId}`
            : row.subjectType === "reimbursements"
              ? /* That claim, not whichever has waited longest. */
                `/payroll/expenses?claim=${row.subjectId}`
              : HREF[row.kind];

  return {
    id: row.id,
    kind: row.kind,
    kindLabel: row.kindLabel,
    title: plainTitle(row.title),
    summary: row.summary ?? "",
    requestedAt: shortDate(row.requestedAt),
    raisedOn: row.requestedAt,
    waitingDays: row.waitingDays,
    ...(row.amount === null ? {} : { amount: row.amount }),
    href,
    ...(label ? { deadline: label } : {}),
    ...(isPastDeadline(row.deadlineAt) ? { pastDeadline: true } : {}),
    ref: { store: "approval", id: row.id },
    ...(row.undoable === undefined ? {} : { undoable: row.undoable }),
    ...(row.subjectType === "leave_requests"
      ? { leaveRequestId: row.subjectId }
      : {}),
    ...(row.subjectType === "employee_change_requests"
      ? { changesRecord: true as const }
      : {}),
    ...(row.aboutOn ? { aboutOn: row.aboutOn } : {}),
    ...(row.leave
      ? {
          leave: {
            reason: row.leave.reason,
            daysLeft: row.leave.daysLeft,
            daysLeftAfter: row.leave.daysLeftAfter,
          },
        }
      : {}),
    ...(row.kind === "payroll_run" || row.kind === "loan"
      ? { subjectId: row.subjectId }
      : {}),
  };
}

/**
 * The API writes "Kind — Person" and "2026-10 payroll"; the inbox reads
 * "Kind for Person" and "October 2026 payroll".
 */
export function plainTitle(title: string): string {
  return title
    .replace(/ — /g, " for ")
    .replace(/^(\d{4}-\d{2})(?= payroll\b)/, (period) => periodLabel(period));
}

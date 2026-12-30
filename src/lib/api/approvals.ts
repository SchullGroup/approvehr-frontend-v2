"use client";

import { ApiError, request, requestPaged } from "@/lib/api/client";
import { dayIn, daysBetweenIn } from "@/lib/time";
/* A type-only import: erased at build time, so this module carries no
   dependency on the seed data. The union is the app's own vocabulary for a
   kind, and duplicating it here is how the two drift apart. */
import type { ApprovalKind } from "@/lib/mock/workflows";

/**
 * The approval inbox — `/api/v1/approvals`.
 *
 * | Action | Endpoint |
 * |---|---|
 * | The queue, ranked | `GET /approvals` |
 * | Header counts | `GET /approvals/summary` |
 * | One, with what the list masks | `GET /approvals/:id` |
 * | Approve or send back | `POST /approvals/:id/decide` |
 * | Undo | `POST /approvals/:id/reopen`, except leave: `POST /leave/requests/:id/reopen` |
 * | Approve the routine ones you were shown | `POST /approvals/approve-routine/selected` |
 * | Backfill missing rows | `POST /approvals/reconcile` |
 *
 * ## An approval is an index entry, not a record
 *
 * `subjectType` and `subjectId` point at the thing being approved, and the
 * subject's own status is the truth. Deciding here calls into the owning module,
 * which writes the subject and mirrors the outcome back onto the approval row in
 * one transaction — so approving leave in the inbox **is** approving it on
 * `/people/leave`, not a second write that has to agree with the first.
 *
 * There is no permission gate on the queue itself. The decision is gated by the
 * owning module, which is why `POST /approvals/:id/decide` can approve leave for
 * an account that could not call `POST /leave/requests/:id/decide` directly.
 * Whether that asymmetry is intended is the API's business; the screen offers
 * what the endpoint accepts.
 *
 * ## Ranking is the design, so this module does not re-sort
 *
 * The API orders by `deadlineAt` ascending with nulls last, then oldest first.
 * An approver's question is "what breaks if I do nothing today", and anything
 * with a stated deadline answers it before anything without one. Re-sorting on
 * the client would fight that and produce two different queues for the same
 * data, so the rows are rendered in the order they arrive.
 *
 * `approve-routine/selected` excludes anything with a deadline for the same
 * reason: those are precisely the rows that need a person to look at them, and a
 * bulk action that swept them up would defeat the flag.
 *
 * ## The sweep takes ids, never "everything"
 *
 * The button says how many it will approve, so what it sends is exactly those
 * rows. `POST /approvals/approve-routine` (no body) still exists on the server
 * and decides the whole routine queue, which can be more than the screen showed;
 * nothing here calls it. A server that predates the ids route answers 404 for it,
 * and that is reported as "the server is a version behind", never retried as the
 * sweep.
 *
 * ## Money
 *
 * `amountKobo` is integer kobo on the wire and becomes naira `amount` here, at
 * the boundary, so no screen multiplies or divides by 100. It is null for most
 * kinds — leave moves no money.
 *
 * ## Two doors, not one — as of the payroll/loan/expense tracking rows
 *
 * `leave_requests` (and offboarding, and self-service record changes) are
 * genuinely decided *through* `POST /:id/decide` — that call writes the
 * subject and mirrors the row in one transaction. Payroll runs, loans and
 * expense claims are different: they are **tracked** here so they show up in
 * this inbox and in "sent by you", but they are still only ever *decided* on
 * their own screens (`/payroll`, `/payroll/loans`, `/payroll/expenses`),
 * because their permission checks — and, for payroll, a re-authentication
 * step — live only at their own routes. Calling `decide()` on one of these
 * now refuses outright (422) rather than silently recording a decision that
 * moved nothing. `isDecidableHere` / `realScreenFor` below are how a screen
 * tells the two apart — check before rendering an Approve/Decline pair.
 *
 * `lib/api/endpoints.ts` still carries a thinner `approvals` object from the
 * first cutover; nothing imports it now, and this module replaces it.
 */

/* ------------------------------------------------------------------ the wire */

type WireKind =
  | "LEAVE"
  | "PAYROLL_RUN"
  | "OFFER"
  | "REQUISITION"
  | "EXPENSE"
  | "RECORD_CHANGE"
  | "LOAN"
  | "LOAN_APPLICATION"
  | "CONFIRMATION"
  | "EMPLOYMENT_CHANGE"
  | "HOLIDAY"
  | "ATTENDANCE_CORRECTION";

/**
 * The facts a person deciding leave needs, on a leave row (U22, SELF-6).
 *
 * `daysLeft` is the balance before this request and `daysLeftAfter` once it is
 * taken; both `null` when the type keeps no balance for them. Absent on a row
 * from a server that predates it, which then reads exactly as it did.
 */
export type ApprovalLeaveFacts = {
  reason: string | null;
  leaveType: string;
  startDate: string;
  endDate: string;
  days: number;
  daysLeft: number | null;
  daysLeftAfter: number | null;
};

/**
 * One thing a record change asks for, in full. The queue's own summary masks an
 * account number, which is not enough to agree to one, so the whole value is read for
 * the request that is open and kept nowhere.
 */
export type ApprovalChange = {
  field: string;
  label: string;
  before: string | null;
  after: string | null;
  changed: boolean;
};

type WireStatus = "PENDING" | "APPROVED" | "DECLINED" | "WITHDRAWN";

type WireApproval = {
  id: string;
  kind: WireKind;
  subjectType: string;
  subjectId: string;
  title: string;
  summary: string | null;
  amountKobo: number | null;
  /** Full ISO timestamp, or null when nothing expires. */
  deadlineAt: string | null;
  status: WireStatus;
  requestedAt: string;
  waitingDays: number;
  decidedAt: string | null;
  decisionNote: string | null;
  /** Only present on `GET /approvals/sent` — who a row is currently waiting
   *  on, resolved server-side. A name when it was routed to somebody
   *  specific; a role sentence ("anyone who can approve payroll") when it
   *  was not, which today is every payroll run, loan and expense claim. */
  sentTo?: string;
  leave?: ApprovalLeaveFacts;
  /** `YYYY-MM-DD`: the day a correction or a holiday is about. */
  aboutOn?: string | null;
  /** Whether a decision on it can be taken back. Absent on an older server. */
  undoable?: boolean;
};

type WireSummary = {
  pending: number;
  withDeadline: number;
  ageing: number;
  atStakeKobo: number;
  byKind: Record<string, number>;
};

/**
 * What a 404 from the counted-ids route means. Said once, here, so the inbox and
 * its test read the same sentence: the route is new, and an older server has no
 * such path.
 */
export const SERVER_BEHIND =
  "The server is a version behind this page and cannot approve a list you were shown yet, so nothing was approved. Ask whoever looks after the server to update it.";

/* ---------------------------------------------------------------- the shapes */

export type ApprovalRowStatus =
  "pending" | "approved" | "declined" | "withdrawn";

export type ApprovalRow = {
  id: string;
  /**
   * The app's own kind, for an icon and a tone.
   *
   * A kind the frontend has not learned yet falls back to `record_change` — a
   * neutral document — while `kindLabel` keeps the API's own word, so the badge
   * still tells the truth about what the row is. Dropping the row instead would
   * hide an approval somebody is waiting on.
   */
  kind: ApprovalKind;
  kindLabel: string;
  subjectType: string;
  subjectId: string;
  title: string;
  summary: string | null;
  /** Naira. Converted from integer kobo here and nowhere else. */
  amount: number | null;
  /** ISO timestamp. Null when nothing expires. */
  deadlineAt: string | null;
  status: ApprovalRowStatus;
  /** `YYYY-MM-DD`. */
  requestedAt: string;
  waitingDays: number;
  decidedAt: string | null;
  decisionNote: string | null;
  /** Present only on rows from `approvalsApi.sentByMe` — see the note on
   *  the wire type this is copied from. */
  sentTo?: string;
  /** On a leave row from a server that sends it (U22). */
  leave?: ApprovalLeaveFacts;
  /** The day a correction or a holiday is about. Absent where nothing says. */
  aboutOn?: string;
  /** Whether a decision on it can be taken back. Absent on an older server. */
  undoable?: boolean;
};

export type ApprovalSummary = {
  pending: number;
  withDeadline: number;
  /** Waiting five days or more. */
  ageing: number;
  /** Naira across every pending decision. */
  atStake: number;
  byKind: Partial<Record<ApprovalKind, number>>;
};

export type ApprovalModule = "payroll" | "leave" | "hiring" | "people";

export type ApprovalListParams = {
  kind?: ApprovalKind;
  status?: ApprovalRowStatus;
  /** Only rows carrying an amount. */
  movesMoney?: boolean;
  /** Has a deadline, or has been waiting five days or more. */
  overdue?: boolean;
  /** Which module's approvals. Decided by who acts on them, not by the kind. */
  module?: ApprovalModule;
  /** When it was raised, inclusive, `YYYY-MM-DD`. */
  from?: string;
  to?: string;
  /** Only what the caller put away, in place of everything else. */
  archived?: boolean;
  page?: number;
  pageSize?: number;
};

/* --------------------------------------------------------------- the mapping */

const KIND: Record<WireKind, ApprovalKind> = {
  LEAVE: "leave",
  PAYROLL_RUN: "payroll_run",
  OFFER: "offer",
  REQUISITION: "requisition",
  EXPENSE: "expense",
  RECORD_CHANGE: "record_change",
  LOAN: "loan",
  LOAN_APPLICATION: "loan_application",
  CONFIRMATION: "confirmation",
  EMPLOYMENT_CHANGE: "employment_change",
  HOLIDAY: "holiday",
  ATTENDANCE_CORRECTION: "attendance_correction",
};

/** `PAYROLL_RUN` → `Payroll run`. Only used for a kind we have no word for. */
const spell = (wire: string): string =>
  wire.charAt(0) + wire.slice(1).toLowerCase().replace(/_/g, " ");

/** Kobo to naira. The only division by 100 on this side of the wire. */
export const naira = (kobo: number): number => Math.round(kobo) / 100;

function toRow(wire: WireApproval): ApprovalRow {
  const kind = KIND[wire.kind];
  return {
    id: wire.id,
    kind: kind ?? "record_change",
    kindLabel: kind ? LABEL[kind] : spell(wire.kind),
    subjectType: wire.subjectType,
    subjectId: wire.subjectId,
    title: wire.title,
    summary: wire.summary,
    amount: wire.amountKobo === null ? null : naira(wire.amountKobo),
    deadlineAt: wire.deadlineAt,
    status: wire.status.toLowerCase() as ApprovalRowStatus,
    requestedAt: wire.requestedAt.slice(0, 10),
    waitingDays: wire.waitingDays,
    decidedAt: wire.decidedAt,
    decisionNote: wire.decisionNote,
    ...(wire.sentTo ? { sentTo: wire.sentTo } : {}),
    ...(wire.leave ? { leave: wire.leave } : {}),
    ...(wire.aboutOn ? { aboutOn: wire.aboutOn } : {}),
    ...(wire.undoable === undefined ? {} : { undoable: wire.undoable }),
  };
}

/**
 * The words for each kind.
 *
 * A copy of `APPROVAL_LABEL` in the seed module rather than an import of it,
 * because that module is seed *data* and this one has no business pulling an
 * array of fake payroll runs into the bundle to read one dictionary.
 */
const LABEL: Record<ApprovalKind, string> = {
  leave: "Leave",
  payroll_run: "Payroll",
  offer: "Offer",
  requisition: "Requisition",
  expense: "Expense",
  record_change: "Record change",
  loan: "Loan",
  loan_application: "Loan application",
  confirmation: "Confirmation",
  employment_change: "Promotion or transfer",
  holiday: "Public holiday",
  attendance_correction: "Attendance correction",
};

function toSummary(wire: WireSummary): ApprovalSummary {
  const byKind: Partial<Record<ApprovalKind, number>> = {};
  for (const [key, count] of Object.entries(wire.byKind)) {
    const kind = KIND[key as WireKind];
    if (kind) byKind[kind] = count;
  }
  return {
    pending: wire.pending,
    withDeadline: wire.withDeadline,
    ageing: wire.ageing,
    atStake: naira(wire.atStakeKobo),
    byKind,
  };
}

/* ------------------------------------------------------------------- the api */

export const approvalsApi = {
  list: async (
    params: ApprovalListParams = {},
    signal?: AbortSignal,
  ): Promise<{ rows: ApprovalRow[]; total: number }> => {
    const page = await requestPaged<WireApproval>("/approvals", {
      query: {
        page: params.page ?? 1,
        pageSize: params.pageSize ?? 100,
        kind: params.kind?.toUpperCase(),
        status: params.status?.toUpperCase(),
        /* The API parses these as the strings "true"/"false", not booleans. */
        movesMoney: params.movesMoney ? "true" : undefined,
        overdue: params.overdue ? "true" : undefined,
        module: params.module,
        from: params.from || undefined,
        to: params.to || undefined,
        archived: params.archived ? "true" : undefined,
      },
      ...(signal ? { signal } : {}),
    });
    return { rows: page.data.map(toRow), total: page.meta.total };
  },

  /** What it changes, for whoever may decide it. Empty for everybody else. */
  changes: async (
    id: string,
    signal?: AbortSignal,
  ): Promise<ApprovalChange[]> =>
    (
      await request<{ changes?: ApprovalChange[] }>(`/approvals/${id}`, {
        ...(signal ? { signal } : {}),
      })
    ).changes ?? [],

  summary: async (signal?: AbortSignal): Promise<ApprovalSummary> =>
    toSummary(
      await request<WireSummary>("/approvals/summary", {
        ...(signal ? { signal } : {}),
      }),
    ),

  /**
   * Approve or send back.
   *
   * `note` is required when declining. `subjectMoved` is false when no module
   * owns the subject type — the decision is on the row and nothing downstream
   * changed, which the caller must say out loud.
   */
  decide: async (
    id: string,
    decision: "approve" | "decline",
    note?: string,
  ): Promise<{
    row: ApprovalRow | null;
    subjectMoved: boolean;
    /**
     * The status of the thing decided, as the module that owns it says — for a
     * leave request, `AWAITING_HR` after a department head's approval, which is
     * not an approval yet. Absent when the module sent nothing readable.
     */
    subjectStatus?: string;
    note?: string;
  }> => {
    const result = await request<{
      approval: WireApproval | null;
      subject: unknown;
      note?: string;
    }>(`/approvals/${id}/decide`, {
      method: "POST",
      body: { decision, ...(note ? { note } : {}) },
    });
    const subject = result.subject as { status?: unknown } | null | undefined;
    return {
      row: result.approval ? toRow(result.approval) : null,
      subjectMoved: result.subject !== null && result.subject !== undefined,
      ...(typeof subject?.status === "string"
        ? { subjectStatus: subject.status }
        : {}),
      ...(result.note ? { note: result.note } : {}),
    };
  },

  /**
   * Everything the caller themselves requested, newest first — the other
   * half of the inbox from `list`. Each row carries `sentTo`: a name where
   * one was chosen, a role sentence where it was not.
   */
  sentByMe: async (
    params: ApprovalListParams = {},
    signal?: AbortSignal,
  ): Promise<{ rows: ApprovalRow[]; total: number }> => {
    const page = await requestPaged<WireApproval>("/approvals/sent", {
      query: {
        page: params.page ?? 1,
        pageSize: params.pageSize ?? 100,
        kind: params.kind?.toUpperCase(),
        status: params.status?.toUpperCase(),
      },
      ...(signal ? { signal } : {}),
    });
    return { rows: page.data.map(toRow), total: page.meta.total };
  },

  /** Put one away for the caller only. It stays pending for everybody else. */
  archive: async (id: string): Promise<void> => {
    await request(`/approvals/${id}/archive`, { method: "POST" });
  },

  unarchive: async (id: string): Promise<void> => {
    await request(`/approvals/${id}/unarchive`, { method: "POST" });
  },

  /** Undo. Reopens the subject too, through the same registry. */
  reopen: async (id: string): Promise<ApprovalRow | null> => {
    const row = await request<WireApproval | null>(`/approvals/${id}/reopen`, {
      method: "POST",
    });
    return row ? toRow(row) : null;
  },

  /**
   * Approve exactly these, if each is still routine, visible to the caller and
   * not in their archive. The ids are the ones the button counted. What the
   * server leaves out comes back with its reason in `skipped`.
   *
   * A 404 here means the server has no such route yet (it predates it). That
   * must never fall back to the sweep, so it becomes a plain sentence and
   * nothing is approved.
   */
  approveSelected: async (
    ids: string[],
  ): Promise<{
    decided: number;
    decidedIds: string[];
    skipped: { id: string; reason: string }[];
  }> => {
    try {
      return await request<{
        decided: number;
        decidedIds: string[];
        skipped: { id: string; reason: string }[];
      }>("/approvals/approve-routine/selected", {
        method: "POST",
        body: { ids },
      });
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 404) {
        throw new ApiError(404, "server_behind", SERVER_BEHIND);
      }
      throw failure;
    }
  },

  /**
   * Backfills approval rows for pending subjects that have none.
   *
   * Idempotent. Needed when a subject was created by a path that predates its
   * approval row — a migration or a seed — which is exactly the case where the
   * inbox would otherwise be quietly missing a request somebody is waiting on.
   */
  reconcile: () =>
    request<{ created: number }>("/approvals/reconcile", { method: "POST" }),
};

/* ---------------------------------------------------------------- for screens */

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

/**
 * A deadline as a badge reads.
 *
 * Measured against the real clock, not `lib/today.ts` — a deadline that came
 * from the database is a real date, and comparing it against the demo's frozen
 * "now" would report the wrong number of days. Returns null for a row with no
 * deadline so a caller can leave the badge out entirely.
 *
 * `deadlineAt` is a full instant, not a date-only value (see its own
 * comment), so *which calendar day* it falls on is itself a question with a
 * zone in it — an evening deadline in UTC can already be tomorrow in
 * Africa/Lagos. `daysBetweenIn` resolves both today and the deadline to a
 * `YYYY-MM-DD` in the company's zone before comparing them, rather than
 * reducing either one through UTC getters.
 */
export function deadlineLabel(
  iso: string | null,
  timeZone: string,
): string | null {
  if (!iso) return null;
  const due = new Date(iso);
  if (Number.isNaN(due.getTime())) return null;

  const day = daysBetweenIn(new Date(), due, timeZone); // reads-the-clock: straight into daysBetweenIn with timeZone

  if (day < -1) return `${Math.abs(day)} days past the deadline`;
  if (day === -1) return "A day past the deadline";
  if (day === 0) return "Due today";
  if (day === 1) return "Due tomorrow";
  const dueDay = dayIn(due, timeZone) ?? "";
  const [, month, date] = dueDay.split("-").map(Number);
  return `Due ${date} ${MONTHS[(month ?? 1) - 1]}`;
}

/** True once a deadline has passed. Drives the danger treatment, not the copy. */
export function isPastDeadline(iso: string | null): boolean {
  if (!iso) return false;
  const due = new Date(iso);
  return (
    !Number.isNaN(due.getTime()) && due.getTime() < Date.now() // reads-the-clock: instant vs instant, never reduced to a day
  );
}

/**
 * Where a kind is actually decided, for the five that cannot be decided
 * from this inbox at all — see the module header. `/payroll` rather than a
 * specific run's URL for `payroll_run`: a row here has no period on it, and
 * the hub already opens on the current month with a picker for any other.
 *
 * `requisition` and `offer` joined this list for the same reason payroll did:
 * `APPROVE_HIRING` additionally requires `assertHiringSegregation` (the
 * maker/checker exception), which lives only on the requisition/offer routes
 * themselves — a generic decider calling through would skip it. The backend's
 * `mirrorApprovalDecision` keeps the tracking row honest once the real
 * decision lands on one of those routes; this inbox never decides it.
 */
const REAL_SCREEN: Partial<Record<ApprovalKind, string>> = {
  payroll_run: "/payroll",
  loan: "/payroll/loans",
  /* Decided on its own screen, which the API insists on: the reviewer sees the
     amount and the facts there, and a decision made from the queue would skip
     the check that they are not reviewing their own application. */
  loan_application: "/borrow",
  expense: "/payroll/expenses",
  requisition: "/hiring",
  offer: "/hiring/offers",
  /* The API refuses these from the queue ("employment_changes cannot be
     decided from the approvals queue"), so Approve here did nothing (U17).
     Decided on Promotions and transfers, which opens on the change. */
  employment_change: "/people/changes",
};

/** False for the three kinds that `decide()` now refuses outright (422). */
export function isDecidableHere(kind: ApprovalKind): boolean {
  return !(kind in REAL_SCREEN);
}

/**
 * The four verbs that let somebody decide a leave request at all. The API's
 * `assertMayDecide` refuses everybody who holds none of them, whoever the request was
 * routed to, so a reader with none of them can never use an Approve or Decline on a leave
 * row. `APPROVE_LEAVE_ALL`, `_DEPARTMENT` and `_BRANCH` each imply `APPROVE_LEAVE` on the
 * server, so a holder of any of them is let through to the relationship checks.
 *
 * The branch verb is not in the web's permission catalogue (the Roles screen does not
 * list it), so the set is read as strings.
 */
const LEAVE_DECIDING = [
  "APPROVE_LEAVE",
  "APPROVE_LEAVE_ALL",
  "APPROVE_LEAVE_DEPARTMENT",
  "APPROVE_LEAVE_BRANCH",
] as const;

/**
 * Could this reader's permissions ever let them decide a leave request?
 *
 * Only the **floor** is asked here. Whether this person is the line manager, or heads the
 * department or the office, of the one in the row is a relationship the browser cannot see,
 * and the API's own refusal says so when it is not. What this stops is the case where no
 * such relationship could ever help: a manager whose role has no leave-approval permission
 * is routed requests (the card is shown to whoever `managerId` names) and is then refused
 * every time.
 */
export function mayDecideLeave(permissions: ReadonlySet<string>): boolean {
  return LEAVE_DECIDING.some((permission) => permissions.has(permission));
}

/** The screen that can actually decide a row of this kind, or null when
 *  this inbox already is that screen. */
export function realScreenFor(kind: ApprovalKind): string | null {
  return REAL_SCREEN[kind] ?? null;
}

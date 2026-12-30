"use client";

import { request, requestPaged } from "@/lib/api/client";

/**
 * Leave — `/api/v1/leave`.
 *
 * | Action | Endpoint | Needs |
 * |---|---|---|
 * | Leave types and entitlements | `GET /leave/types` | nothing |
 * | The requests | `GET /leave/requests` | nothing |
 * | One request, in full | `GET /leave/requests/:id` | nothing |
 * | Raise one | `POST /leave/requests` | your own; somebody else's needs `APPROVE_LEAVE_ALL` or `EDIT_RECORDS` |
 * | Approve or send back | `POST /leave/requests/:id/decide` | `APPROVE_LEAVE_ALL` |
 * | Undo a decision | `POST /leave/requests/:id/reopen` | `APPROVE_LEAVE_ALL` |
 * | Withdraw | `POST /leave/requests/:id/cancel` | nothing |
 * | Change, before a first decision | `POST /leave/requests/:id/change` | nothing |
 * | Balances | `GET /leave/balances/:id` | `VIEW_SALARIES`, or your own |
 * | The holiday calendar | `GET /leave/holidays` | nothing |
 * | Add, edit or remove a holiday | `POST`/`PATCH`/`DELETE /leave/holidays` | `MANAGE_SETTINGS` |
 *
 * ## The request's own status is the truth
 *
 * There is no second copy of it. An `ApprovalRequest` row points at a request by
 * `subjectId` and carries no status worth trusting, so deciding in the inbox and
 * deciding on the leave screen are the **same write** — the approvals module
 * delegates to this one. That is why `lib/store/leave-api.ts` and
 * `lib/store/approvals-api.ts` are one piece of work: the interlock is real on
 * the server and has to stay real on the screen.
 *
 * ## Two things the list does not tell you
 *
 * `GET /leave/requests/:id` — and only that call — answers the two questions an
 * approver actually has:
 *
 * - **`clashes`**: who else in the company is off across the same dates. Leave
 *   gets declined because nobody would be left to cover, not because somebody
 *   ran out of days, so this belongs on the request rather than three clicks
 *   away. The list endpoint does not carry it; a screen showing a row needs the
 *   detail call before it can say anything about cover.
 * - **`balance`**: computed server-side from the requests themselves, never
 *   stored — approving moves it in the same breath. Nothing here caches it.
 *
 * ## Refusals to show verbatim
 *
 * - A clash on create is a **409** with the dates: "That overlaps an existing
 *   approved Annual request, 2026-09-14 to 2026-09-18." Show it as-is; it names
 *   the mistake and the fix.
 * - Going over an entitlement is **not** a refusal. `create` returns
 *   `warnings`, because a company may allow unpaid overdraw and maternity is
 *   statutory. Surface the warning, keep the request.
 * - Declining without a note is a 422: "Say why, so they know what to change."
 *   Ask for the note before sending, not after.
 * - Deciding a request that is already decided is a 409 telling you to reopen it
 *   first.
 *
 * ## The holiday calendar, and why it never filters
 *
 * `GET /leave/holidays` accepts `confirmedOnly`, and this wrapper never sends it.
 * That is deliberate and matches the API's own default. Nigerian holidays are
 * frequently not gazetted until days before — the Eid dates move with the lunar
 * calendar and Independence Day observance shifts when it falls at a weekend — so
 * an unconfirmed row means "expected, not announced", and it is precisely the
 * date somebody needs to plan around. A calendar that hides it hides the only
 * uncertain thing on it. Callers that genuinely need settled dates only (an SLA
 * clock) ask the API directly; no screen does.
 *
 * `awaitingProclamation` comes back beside the list so a screen can say how many
 * dates are unsettled without walking it. It is a count, not a filter.
 *
 * Writing needs `MANAGE_SETTINGS`, because five services read that table —
 * attendance status, overtime rates, payroll proration and the help desk's
 * working-hours SLA. Adding a date changes what people are paid.
 *
 * **`DELETE` is a hard delete and the API checks nothing.** No leave request,
 * payslip or timesheet references a holiday by id, so nothing refuses and nothing
 * cascades: the row goes and every one of those five readers silently recomputes
 * the day as ordinary. A screen offering the control has to say that, because
 * nothing else will. `HOLIDAY_DELETE_EFFECTS` at the bottom is that sentence,
 * written once so the dialog and the calendar cannot drift apart.
 *
 * ## Units and shapes
 *
 * No money anywhere in this module — leave is counted in days.
 *
 * Two mappings happen here and nowhere else. Statuses arrive as `PENDING` and
 * are lower-cased to the union the app has always used, so one screen renders
 * either source. `startDate`/`endDate` are date-only already; `requestedAt` and
 * `decidedAt` are timestamps and are cut to `YYYY-MM-DD`, because every date
 * helper in `lib/today.ts` is date-only and a timestamp through `shortDate`
 * reads as the wrong day in a westward timezone.
 *
 * `lib/api/endpoints.ts` still carries a thinner `leave` object from the first
 * cutover. Nothing imports it any more — this module replaces it, and that
 * section can go the next time somebody edits that file.
 */

/* ------------------------------------------------------------------ the wire */

/**
 * `AWAITING_HR` is the middle of the two-step workflow.
 *
 * A department head has said yes and HR has not yet. Only reachable on a
 * company running `leaveTwoStepApproval`, and a separate member rather than a
 * flag because every screen that lists leave switches on the status — a
 * half-approved request showing as PENDING would tell the head they still have
 * it to do.
 */
type WireStatus =
  "PENDING" | "AWAITING_HR" | "APPROVED" | "DECLINED" | "CANCELLED";

type WireRequest = {
  id: string;
  employeeId: string;
  employeeName: string;
  employeeJobTitle: string | null;
  leaveTypeId: string;
  leaveType: string;
  /** `YYYY-MM-DD`. */
  startDate: string;
  endDate: string;
  days: number;
  reason: string | null;
  status: WireStatus;
  approverId: string | null;
  approverName: string | null;
  /** Full ISO timestamps. */
  requestedAt: string;
  decidedAt: string | null;
  decidedById: string | null;
  /** Who actually decided it — never the same as `approverName`, which is only
   *  who it was routed to. Null until decided, and null on an account with no
   *  linked employee record. */
  decidedByName: string | null;
  decidedByJobTitle: string | null;
  /** The department head's yes in a two-step workflow, which is not a decision:
   *  `decidedAt`/`decidedByName` stay null until HR has decided. Optional
   *  because an API that predates two-step approval does not send them. */
  firstApprovedAt?: string | null;
  firstApprovedByName?: string | null;
  firstApprovedByJobTitle?: string | null;
  /** The current decision's note: the one of record, and only that. */
  decisionNote: string | null;
  /** What the first approver of a two-step request said. Optional because an
   *  API that predates files and reasons does not send it. */
  firstApprovalNote?: string | null;
  /** A number and nothing else: never a name or a type. Absent on an older API. */
  attachmentCount?: number;
};

type WireHistoryKind = LeaveHistoryKind;

type WireDetail = WireRequest & {
  /** Absent, not empty, on a reduced read. See `LeaveDetail`. */
  clashes?: {
    id: string;
    employeeId: string;
    employeeName: string;
    startDate: string;
    endDate: string;
    status: WireStatus;
  }[];
  balance?: WireBalance | null;
  reduced?: boolean;
  /** Whose leave `clashes` is drawn from (U22). Absent on an older API. */
  clashesAmong?: "company" | "team";
  history?: {
    kind: WireHistoryKind;
    at: string;
    byName: string | null;
    byJobTitle: string | null;
    note: string | null;
  }[];
};

type WireBalance = {
  leaveTypeId: string;
  leaveType: string;
  year: number;
  entitled: number;
  openingTaken: number;
  carriedIn: number;
  taken: number;
  pending: number;
  remaining: number;
};

type WireHoliday = {
  id: string;
  /** `YYYY-MM-DD`, or a timestamp. Cut to the day either way. */
  date: string;
  name: string;
  confirmed: boolean;
};

/** `GET /leave/holidays` answers an object, not an array. */
type WireHolidayList = {
  holidays: WireHoliday[];
  awaitingProclamation: number;
  suggestedAwaitingDecision?: number;
};

type WireType = {
  id: string;
  name: string;
  entitledDays: number;
  accrual: string;
  carryOverMax: number;
  carryOverExpiresMonths: number;
  requiresEvidence: boolean;
  minNoticeDays: number;
  isPaid: boolean;
  eligibleGender: EligibleGender;
  /** Optional because an API that predates files does not send them. */
  attachmentPolicy?: LeaveAttachmentPolicy;
  attachmentRequiredOverDays?: number | null;
  /** Absent on an API that predates the setting: it makes no claim. */
  reasonRequired?: boolean;
};

/**
 * Whether a leave type asks for a supporting file.
 *
 * `NONE` means none is asked for, not that none is allowed: a file may go on a
 * request of any type. `REQUIRED` can only be set on a server that can store
 * one, and the API refuses it otherwise.
 */
export type LeaveAttachmentPolicy = "NONE" | "OPTIONAL" | "REQUIRED";

/** Null is everyone — the ordinary case. One of `GENDER_OPTIONS` narrows it. */
export type EligibleGender = "female" | "male" | "other" | null;

/* ---------------------------------------------------------------- the shapes */

/** Matches the union in `lib/mock/workflows.ts`, so one screen renders both. */
/**
 * `awaitingHr` is the middle of the two-step workflow: a department head has
 * said yes and HR has not yet.
 *
 * Its own member rather than a flag on `pending`, because every screen switches
 * on this — showing it as pending would tell the head they still have it to do,
 * and showing it as approved would tell the employee to book a flight.
 */
export type LeaveRowStatus =
  "pending" | "awaitingHr" | "approved" | "declined" | "cancelled";

/**
 * One leave request, in the shape the screens use.
 *
 * `from`/`to` rather than `startDate`/`endDate` because that is what the app's
 * own leave rows have always been called, and the point of this type is that a
 * screen cannot tell which source it came from.
 */
export type LeaveRow = {
  id: string;
  employeeId: string;
  employeeName: string;
  employeeJobTitle: string | null;
  /** Null in demo mode, where a type is a name and not a record. */
  leaveTypeId: string | null;
  leaveType: string;
  from: string;
  to: string;
  days: number;
  status: LeaveRowStatus;
  reason: string | null;
  approverId: string | null;
  approverName: string | null;
  /** `YYYY-MM-DD`, not a timestamp. See the header. */
  requestedAt: string | null;
  decidedAt: string | null;
  decidedById: string | null;
  /** Who actually decided it, never `approverName` — see the wire type's own
   *  comment. Null until decided. */
  decidedByName: string | null;
  decidedByJobTitle: string | null;
  /** Who gave the first approval of a two-step request, and the day. Null when
   *  nobody has, which is every request in demo mode. Not a decision: those
   *  stay null until HR has decided. */
  firstApprovedAt: string | null;
  firstApprovedByName: string | null;
  firstApprovedByJobTitle: string | null;
  /** The decision of record's note, and only that. A reopen clears it; the
   *  history (`LeaveDetail.history`) is what keeps what was said. */
  decisionNote: string | null;
  /** What the first approver said, kept apart from `decisionNote` so HR's own
   *  words never replace it. Null when nobody has, or nothing was said. */
  firstApprovalNote: string | null;
  /** How many files are on it. A count, because that is all a list row may
   *  carry: whether a control to open one is offered is decided by this and by
   *  what `GET …/attachments` says the reader may do. Zero in demo mode. */
  attachmentCount: number;
};

/** Somebody else off across the same dates. The cover question. */
export type LeaveClash = {
  id: string;
  employeeId: string;
  employeeName: string;
  from: string;
  to: string;
  status: LeaveRowStatus;
};

export type LeaveBalanceRow = {
  leaveTypeId: string | null;
  leaveType: string;
  year: number;
  /** Entitlement plus anything carried in. */
  entitled: number;
  carriedIn: number;
  taken: number;
  pending: number;
  /** Entitled less taken less pending. Pending is held back on purpose. */
  remaining: number;
};

/** One line of a request's story, oldest first, and never rewritten. */
export type LeaveHistoryKind =
  | "REQUESTED"
  | "FIRST_APPROVED"
  | "APPROVED"
  | "DECLINED"
  | "REOPENED"
  | "CANCELLED";

export type LeaveHistoryEntry = {
  kind: LeaveHistoryKind;
  /** `YYYY-MM-DD`. */
  at: string;
  /** `REQUESTED` is attributed to the employee the leave is for. */
  byName: string | null;
  byJobTitle: string | null;
  /** `REQUESTED` carries the employee's reason; a decision carries what was said. */
  note: string | null;
};

export type LeaveDetail = {
  request: LeaveRow;
  /**
   * Who else is off across the same dates, or **null when the reader is not
   * shown it**.
   *
   * Null and an empty list are opposite claims. `[]` is "nobody else is off,
   * cover is fine"; null is "this read does not say". A manager who decides a
   * request gets the reduced read, which withholds both this and `balance`, and
   * rendering the absence as "Nobody else" would be a wrong statement about
   * cover made to the one person deciding on it.
   */
  clashes: LeaveClash[] | null;
  /** The balance this request draws down. Null when the type has none, and
   *  null on a reduced read; check `reduced` to tell the two apart. */
  balance: LeaveBalanceRow | null;
  /** The reader is somebody who decides it, not its owner and not HR: the
   *  cover and the balance were withheld from them on purpose. */
  reduced: boolean;
  /**
   * Whose leave `clashes` covers (U22): `"team"` for a manager, who is told
   * about their own team and nobody else; `"company"` for HR. `null` on an
   * older API, which says nothing about it.
   */
  clashesAmong: "company" | "team" | null;
  /** What happened to it, in order. Empty for an API that predates it, and in
   *  demo mode. */
  history: LeaveHistoryEntry[];
};

/** The wire's own casing for accrual, matching `LeaveAccrual` in the schema. */
export type LeaveAccrualWire = "ANNUAL_UPFRONT" | "MONTHLY" | "ON_COMPLETION";

export type LeaveTypeRow = {
  id: string | null;
  name: string;
  entitledDays: number;
  accrual: LeaveAccrualWire;
  carryOverMax: number;
  carryOverExpiresMonths: number;
  requiresEvidence: boolean;
  minNoticeDays: number;
  isPaid: boolean;
  eligibleGender: EligibleGender;
  attachmentPolicy: LeaveAttachmentPolicy;
  /** With `REQUIRED` only: "a supporting file after N days". Null is any
   *  length. "After" is strictly longer, so 2 means a three-day request. */
  attachmentRequiredOverDays: number | null;
  /**
   * Whether a request of this type has to say why.
   *
   * **Null is not false.** An API that predates the setting does not send it,
   * and the demo has no such setting: both make no claim. A screen offers a
   * switch only for a boolean (a switch over nothing would write into nothing),
   * and the booking form never blocks on anything but `true`.
   */
  reasonRequired: boolean | null;
};

/**
 * A leave type a company is adding for itself.
 *
 * Only the two fields a balance cannot be computed without are required, which
 * mirrors the API's schema — every other field has the same default as its
 * column, so "Study leave, 5 days" is two inputs rather than eight.
 */
export type NewLeaveType = {
  name: string;
  entitledDays: number;
  accrual?: LeaveAccrualWire;
  carryOverMax?: number;
  carryOverExpiresMonths?: number;
  requiresEvidence?: boolean;
  minNoticeDays?: number;
  isPaid?: boolean;
  eligibleGender?: EligibleGender;
  attachmentPolicy?: LeaveAttachmentPolicy;
  /** Only with `REQUIRED`: the API refuses a number under any other policy. */
  attachmentRequiredOverDays?: number | null;
  /** Whether a request of this type has to say why. The API defaults it on. */
  reasonRequired?: boolean;
};

/** Every field optional — `PATCH /leave/types/:id` accepts any subset. */
export type LeaveTypePatch = Partial<NewLeaveType>;

/**
 * One public holiday.
 *
 * `confirmed` is the load-bearing field. An unconfirmed holiday is shown as
 * awaiting proclamation, never assumed — a company that rosters against an Eid
 * date the government has not yet declared has rostered against a guess.
 *
 * The `id` is what edit, confirm and delete address, so it is not optional in
 * either mode: the demo store mints its own rather than keying on the date, which
 * would break the moment somebody corrected one.
 */
export type PublicHolidayRow = {
  id: string;
  /** `YYYY-MM-DD`. */
  date: string;
  name: string;
  confirmed: boolean;
};

/**
 * The calendar, with the count that is worth surfacing beside it.
 *
 * `awaitingProclamation` is the API's own figure, not `holidays.filter(...)`
 * length recomputed here. Same number today; a second implementation is still a
 * second thing to keep in step.
 */
export type HolidayCalendar = {
  holidays: PublicHolidayRow[];
  awaitingProclamation: number;
  /** Suggested holidays waiting in the approvals inbox; not in `holidays`. */
  suggestedAwaitingDecision: number;
};

export type NewHolidayInput = {
  /** `YYYY-MM-DD`. */
  date: string;
  name: string;
  /**
   * Absent means confirmed, matching the API and the column default. Somebody
   * adding a date they have seen proclaimed should not have to say so twice.
   */
  confirmed?: boolean;
};

export type HolidayPatch = {
  date?: string;
  name?: string;
  confirmed?: boolean;
};

export type LeaveListParams = {
  employeeId?: string;
  leaveTypeId?: string;
  status?: LeaveRowStatus;
  /** `YYYY-MM-DD`. `from` filters on the end date, `to` on the start date. */
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
  /**
   * A column the API's own allow-list accepts:
   * `startDate`, `endDate`, `days`, `requestedAt`, `status`.
   *
   * Not checked here — the API refuses anything it does not recognise and falls
   * back to its default, so a typo is a header that appears to do nothing.
   */
  sort?: string;
  order?: "asc" | "desc";
};

export type NewLeaveInput = {
  employeeId: string;
  leaveTypeId: string;
  from: string;
  to: string;
  reason?: string;
  approverId?: string;
  /**
   * Files already uploaded (`lib/api/leave-files.ts`), sent with the request so
   * the two are one write: if any file is refused, the request is not created.
   * Up to five.
   */
  attachments?: LeaveAttachmentRef[];
};

/**
 * A file that is already somewhere, as a request or the record route takes it:
 * **exactly one** of `storageKey` (stored through this API's own signed upload)
 * or `fileUrl` (a link to a file uploaded elsewhere, which the server accepts
 * only from a host it allows). Never both: the API refuses a ref that says two
 * things about where the file is.
 */
export type LeaveAttachmentRef =
  | { storageKey: string; filename: string; contentType: string }
  | { fileUrl: string; filename: string; contentType: string };

/* --------------------------------------------------------------- the mapping */

/**
 * The wire's status to the app's.
 *
 * A written-out map rather than `wire.toLowerCase() as LeaveRowStatus`, which
 * is what this was and which held only while every member happened to be one
 * word. `AWAITING_HR` lowercases to `awaiting_hr`, which is not a
 * `LeaveRowStatus` at all — and the cast would have let it through to every
 * screen as an unrecognised value, rendering a blank badge and sorting last,
 * with nothing in `tsc` able to see it.
 *
 * Exhaustive by type, so a member added to either side is a compile error
 * rather than a silent blank.
 */
const STATUS_OF: Record<WireStatus, LeaveRowStatus> = {
  PENDING: "pending",
  AWAITING_HR: "awaitingHr",
  APPROVED: "approved",
  DECLINED: "declined",
  CANCELLED: "cancelled",
};

const statusOf = (wire: WireStatus): LeaveRowStatus => STATUS_OF[wire];

/** A timestamp to the day it fell on. See the header on why. */
const dayOf = (iso: string | null): string | null => iso?.slice(0, 10) ?? null;

function toRow(wire: WireRequest): LeaveRow {
  return {
    id: wire.id,
    employeeId: wire.employeeId,
    employeeName: wire.employeeName,
    employeeJobTitle: wire.employeeJobTitle,
    leaveTypeId: wire.leaveTypeId,
    leaveType: wire.leaveType,
    from: wire.startDate.slice(0, 10),
    to: wire.endDate.slice(0, 10),
    days: wire.days,
    status: statusOf(wire.status),
    reason: wire.reason,
    approverId: wire.approverId,
    approverName: wire.approverName,
    requestedAt: dayOf(wire.requestedAt),
    decidedAt: dayOf(wire.decidedAt),
    decidedById: wire.decidedById,
    decidedByName: wire.decidedByName,
    decidedByJobTitle: wire.decidedByJobTitle,
    firstApprovedAt: dayOf(wire.firstApprovedAt ?? null),
    firstApprovedByName: wire.firstApprovedByName ?? null,
    firstApprovedByJobTitle: wire.firstApprovedByJobTitle ?? null,
    decisionNote: wire.decisionNote,
    firstApprovalNote: wire.firstApprovalNote ?? null,
    attachmentCount: wire.attachmentCount ?? 0,
  };
}

function toBalance(wire: WireBalance): LeaveBalanceRow {
  return {
    leaveTypeId: wire.leaveTypeId,
    leaveType: wire.leaveType,
    year: wire.year,
    entitled: wire.entitled,
    carriedIn: wire.carriedIn,
    taken: wire.taken,
    pending: wire.pending,
    remaining: wire.remaining,
  };
}

function toDetail(wire: WireDetail): LeaveDetail {
  const reduced = wire.reduced === true;
  const clashesAmong = wire.clashesAmong ?? null;
  /* A reduced read from a server that names whose leave it covers (U22) is
     an answer, not a withholding: the manager is told about their own team,
     and the balance. Without `clashesAmong` it is the old reduced read, and
     both stay withheld. */
  const answered = !reduced || clashesAmong !== null;
  return {
    request: toRow(wire),
    /* Withheld is withheld, however it arrives. The API's own words for a
       reduced read are "clashes and balance are withheld, not empty", and on the
       wire that is `clashes: []` beside `reduced: true`: the key is there and the
       list is empty because nobody was asked, not because nobody else is off.
       Reading the list as the answer would tell a manager deciding the request
       that cover is fine on the strength of a question the API never put. So
       `reduced` decides, and an absent list (an API that predates the field) is
       "not said" too. `?? []` would be the same claim made quietly. */
    clashes:
      answered && wire.clashes
        ? wire.clashes.map((clash) => ({
            id: clash.id,
            employeeId: clash.employeeId,
            employeeName: clash.employeeName,
            from: clash.startDate.slice(0, 10),
            to: clash.endDate.slice(0, 10),
            status: statusOf(clash.status),
          }))
        : null,
    balance: answered && wire.balance ? toBalance(wire.balance) : null,
    reduced,
    clashesAmong,
    history: (wire.history ?? []).map((entry) => ({
      kind: entry.kind,
      at: entry.at.slice(0, 10),
      byName: entry.byName,
      byJobTitle: entry.byJobTitle,
      note: entry.note,
    })),
  };
}

const toHoliday = (wire: WireHoliday): PublicHolidayRow => ({
  id: wire.id,
  date: wire.date.slice(0, 10),
  name: wire.name,
  confirmed: wire.confirmed,
});

const toType = (wire: WireType): LeaveTypeRow => ({
  id: wire.id,
  name: wire.name,
  entitledDays: wire.entitledDays,
  accrual: wire.accrual as LeaveAccrualWire,
  carryOverMax: wire.carryOverMax,
  carryOverExpiresMonths: wire.carryOverExpiresMonths,
  requiresEvidence: wire.requiresEvidence,
  minNoticeDays: wire.minNoticeDays,
  isPaid: wire.isPaid,
  eligibleGender: wire.eligibleGender,
  attachmentPolicy: wire.attachmentPolicy ?? "NONE",
  attachmentRequiredOverDays: wire.attachmentRequiredOverDays ?? null,
  /* A boolean or nothing. `?? true` or `?? false` would be a claim about a
     server that said none. */
  reasonRequired:
    typeof wire.reasonRequired === "boolean" ? wire.reasonRequired : null,
});

/**
 * Whether the carry-over job has done this leave year, as the API recorded it.
 *
 * `ranThisYear` is **null when nothing has been recorded**, which is "has not run
 * yet" and not "carried zero days": the job writes a marker even when nothing
 * could carry, so no row means no pass. A screen that reads null as zero would be
 * claiming a run that did not happen.
 */
export type RolloverStatus = {
  year: number;
  ranThisYear: {
    ranAt: string;
    employeesProcessed: number;
    daysCarried: number;
    /** The company's first run, which carries nothing by design. */
    baseline: boolean;
    note: string | null;
  } | null;
  /** Live leave types that allow any carry-over. */
  carryingTypes: number;
};

/* ------------------------------------------------------------------- the api */

/** What is asked for, as both booking and changing send it. */
const askedFor = (input: Omit<NewLeaveInput, "employeeId">) => ({
  leaveTypeId: input.leaveTypeId,
  startDate: input.from,
  endDate: input.to,
  ...(input.reason ? { reason: input.reason } : {}),
  ...(input.approverId ? { approverId: input.approverId } : {}),
  ...(input.attachments && input.attachments.length > 0
    ? { attachments: input.attachments }
    : {}),
});

export const leaveApi = {
  /** Whether this year's carry-over has been applied. Needs `MANAGE_SETTINGS`. */
  rollover: async (signal?: AbortSignal): Promise<RolloverStatus> =>
    request<RolloverStatus>("/leave/rollover", {
      ...(signal ? { signal } : {}),
    }),

  types: async (signal?: AbortSignal): Promise<LeaveTypeRow[]> =>
    (
      await request<WireType[]>("/leave/types", {
        ...(signal ? { signal } : {}),
      })
    ).map(toType),

  /**
   * Add a leave type of the company's own.
   *
   * The API's schema defaults every field except the two a balance cannot be
   * computed without, so this takes the same shape: name and days required,
   * everything else optional.
   */
  createType: async (input: NewLeaveType): Promise<LeaveTypeRow> =>
    toType(
      await request<WireType>("/leave/types", {
        method: "POST",
        body: input,
      }),
    ),

  /**
   * Edit one of the company's own leave types.
   *
   * `entitled` here is the divisor every balance in the product is measured
   * against, so a `PATCH` genuinely moves `/people/leave`, every employee
   * record and the booking form — the same figure, not a copy of it.
   */
  updateType: async (
    id: string,
    patch: LeaveTypePatch,
  ): Promise<LeaveTypeRow> =>
    toType(
      await request<WireType>(`/leave/types/${id}`, {
        method: "PATCH",
        body: patch,
      }),
    ),

  /**
   * Switch one off. Archive, not delete — see `archiveType` in the API service.
   *
   * Returns how many requests were raised against it, so the screen can say what
   * stays on the record rather than implying the history goes too.
   */
  archiveType: (id: string): Promise<{ name: string; total?: number }> =>
    request<{ name: string; total?: number }>(`/leave/types/${id}`, {
      method: "DELETE",
    }),

  /**
   * Delete one for good. The API refuses with a 409 once anybody has booked
   * it, and says to switch it off instead.
   */
  deleteType: (id: string): Promise<{ name: string }> =>
    request<{ name: string }>(`/leave/types/${id}/permanent`, {
      method: "DELETE",
    }),

  /**
   * The company's switched-off leave types (U46), so one can be turned back on
   * after the page has been left. Manage settings only. `null` from a server
   * that ignores `includeArchived` (it sends no `archivedAt` on any row), which
   * can say nothing about what is switched off.
   */
  archivedTypes: async (
    signal?: AbortSignal,
  ): Promise<{ id: string; name: string }[] | null> => {
    const rows = await request<(WireType & { archivedAt?: string | null })[]>(
      "/leave/types",
      { query: { includeArchived: true }, ...(signal ? { signal } : {}) },
    );
    if (rows.length > 0 && rows.every((row) => row.archivedAt === undefined))
      return null;
    return rows
      .filter((row) => typeof row.archivedAt === "string")
      .map((row) => ({ id: row.id, name: row.name }));
  },

  restoreType: (id: string): Promise<{ name: string }> =>
    request<{ name: string }>(`/leave/types/${id}/restore`, { method: "POST" }),

  list: async (
    params: LeaveListParams = {},
    signal?: AbortSignal,
  ): Promise<{ rows: LeaveRow[]; total: number }> => {
    const page = await requestPaged<WireRequest>("/leave/requests", {
      query: {
        page: params.page ?? 1,
        pageSize: params.pageSize ?? 100,
        employeeId: params.employeeId,
        leaveTypeId: params.leaveTypeId,
        status: params.status?.toUpperCase(),
        from: params.from,
        to: params.to,
        sort: params.sort,
        order: params.order,
      },
      ...(signal ? { signal } : {}),
    });
    return { rows: page.data.map(toRow), total: page.meta.total };
  },

  /** The only call that carries clashes and the balance. */
  get: async (id: string, signal?: AbortSignal): Promise<LeaveDetail> =>
    toDetail(
      await request<WireDetail>(`/leave/requests/${id}`, {
        ...(signal ? { signal } : {}),
      }),
    ),

  create: async (
    input: NewLeaveInput,
  ): Promise<{ request: LeaveRow; warnings: string[] }> => {
    const result = await request<{ request: WireRequest; warnings: string[] }>(
      "/leave/requests",
      {
        method: "POST",
        body: { employeeId: input.employeeId, ...askedFor(input) },
      },
    );
    return { request: toRow(result.request), warnings: result.warnings };
  },

  /**
   * Asks for something else instead: a new request takes the old one's place in one
   * write, and the files on it move across. Only while nobody has decided it.
   */
  change: async (
    id: string,
    input: Omit<NewLeaveInput, "employeeId">,
  ): Promise<{ request: LeaveRow; warnings: string[] }> => {
    const result = await request<{ request: WireRequest; warnings: string[] }>(
      `/leave/requests/${id}/change`,
      { method: "POST", body: askedFor(input) },
    );
    return { request: toRow(result.request), warnings: result.warnings };
  },

  /** A decline without a note is refused by the API. Ask first. */
  decide: async (
    id: string,
    decision: "approve" | "decline",
    note?: string,
  ): Promise<LeaveRow> =>
    toRow(
      await request<WireRequest>(`/leave/requests/${id}/decide`, {
        method: "POST",
        body: { decision, ...(note ? { note } : {}) },
      }),
    ),

  reopen: async (id: string): Promise<LeaveRow> =>
    toRow(
      await request<WireRequest>(`/leave/requests/${id}/reopen`, {
        method: "POST",
      }),
    ),

  cancel: async (id: string): Promise<LeaveRow> =>
    toRow(
      await request<WireRequest>(`/leave/requests/${id}/cancel`, {
        method: "POST",
      }),
    ),

  /**
   * The company's holiday calendar for a year, or every year on file.
   *
   * `confirmedOnly` is never sent. See the header: the unconfirmed dates are the
   * ones the calendar exists for.
   */
  holidays: async (
    year?: number,
    signal?: AbortSignal,
  ): Promise<HolidayCalendar> => {
    const wire = await request<WireHolidayList>("/leave/holidays", {
      ...(year ? { query: { year } } : {}),
      ...(signal ? { signal } : {}),
    });
    return {
      holidays: wire.holidays.map(toHoliday),
      awaitingProclamation: wire.awaitingProclamation,
      suggestedAwaitingDecision: wire.suggestedAwaitingDecision ?? 0,
    };
  },

  /**
   * Adds a date. Writes return the id and nothing else, which is the API's
   * convention throughout — a caller that wants the row reads the list again.
   *
   * A same-date, same-name duplicate is a 409 naming both. Show it verbatim.
   */
  createHoliday: async (input: NewHolidayInput): Promise<{ id: string }> =>
    request<{ id: string }>("/leave/holidays", {
      method: "POST",
      body: {
        date: input.date,
        name: input.name,
        ...(input.confirmed === undefined
          ? {}
          : { confirmed: input.confirmed }),
      },
    }),

  /** In practice: confirming one that has been proclaimed. */
  updateHoliday: async (
    id: string,
    patch: HolidayPatch,
  ): Promise<{ id: string }> =>
    request<{ id: string }>(`/leave/holidays/${id}`, {
      method: "PATCH",
      body: {
        ...(patch.date === undefined ? {} : { date: patch.date }),
        ...(patch.name === undefined ? {} : { name: patch.name }),
        ...(patch.confirmed === undefined
          ? {}
          : { confirmed: patch.confirmed }),
      },
    }),

  /** Hard. Nothing is checked, nothing cascades — see the header. */
  deleteHoliday: async (id: string): Promise<{ id: string }> =>
    request<{ id: string }>(`/leave/holidays/${id}`, { method: "DELETE" }),

  balances: async (
    employeeId: string,
    year?: number,
    signal?: AbortSignal,
  ): Promise<LeaveBalanceRow[]> =>
    (
      await request<WireBalance[]>(`/leave/balances/${employeeId}`, {
        ...(year ? { query: { year } } : {}),
        ...(signal ? { signal } : {}),
      })
    ).map(toBalance),

  /**
   * Several people's balances, in one request.
   *
   * `balances` above, called once per row, is what a leave screen showing
   * eleven people did — seven of the sixty requests a single load of
   * `/people/leave` made, and one per employee at any headcount. This asks
   * once. `GET /leave/balances?employeeIds=` needs `VIEW_SALARIES` outright,
   * with no "or your own" exemption; a caller reading only their own balance
   * still has the single-id route.
   *
   * An id the API answers nothing for comes back as an empty array rather than
   * a missing key, so a caller never has to tell "no balance" from "not asked".
   */
  balancesForMany: async (
    employeeIds: readonly string[],
    year?: number,
    signal?: AbortSignal,
  ): Promise<Record<string, LeaveBalanceRow[]>> => {
    const ids = [...new Set(employeeIds)];
    if (ids.length === 0) return {};
    const wire = await request<Record<string, WireBalance[]>>(
      "/leave/balances",
      {
        query: { employeeIds: ids.join(","), ...(year ? { year } : {}) },
        ...(signal ? { signal } : {}),
      },
    );
    const out: Record<string, LeaveBalanceRow[]> = {};
    for (const id of ids) out[id] = (wire[id] ?? []).map(toBalance);
    return out;
  },
};

/* ---------------------------------------------------------------- for screens */

/** `1` → `1 day`. Used in three places and got the plural wrong in one of them. */
export const daysLabel = (days: number): string =>
  `${days} ${days === 1 ? "day" : "days"}`;

/**
 * What removing a date actually does, in the order it bites.
 *
 * Every line was read out of the API rather than assumed, because the shape of
 * this hazard is not what it looks like. There is no foreign key from a leave
 * request, a payslip or a timesheet to a `PublicHoliday` — the readers all match
 * on the date — so `DELETE /leave/holidays/:id` has nothing to check and checks
 * nothing. It is a hard delete that succeeds quietly and moves numbers on four
 * other screens. A confirm dialog that only says "are you sure" is a lie by
 * omission here.
 *
 * Sources: `leave/service.ts#deleteHoliday` (the hard delete and why),
 * `payroll/assemble.ts#unpaidDaysFor`, `overtime/service.ts`,
 * `attendance/service.ts` and `helpdesk/working-hours.ts`.
 */
export const HOLIDAY_DELETE_EFFECTS =
  "It becomes an ordinary day for attendance, overtime, unpaid days and the help desk's reply times. Leave and payrolls already approved keep their figures. A payroll not run yet will come out different.";

/**
 * Which readers already act on an unconfirmed date, and which wait.
 *
 * The split is real and it is not tidy, which is why it is worth stating on
 * screen. Payroll's unpaid-day count and the overtime calculation read every row
 * and do not look at `confirmed`; attendance's day status and the help desk's SLA
 * clock filter to `confirmed: true`, on the reasoning that you cannot excuse a
 * breach with a holiday nobody declared. So an expected date is already costing
 * money before it is announced, and still shows as a working day on the
 * timesheet.
 */
export const UNCONFIRMED_HOLIDAY_EFFECT = {
  acts: "Payroll proration and overtime rates already treat these as holidays.",
  waits:
    "The attendance timesheet and the help desk's response clock keep treating them as working days until they are confirmed.",
} as const;

/** How a decided request reads. `pending` is deliberately absent — it has none. */
export const DECISION_LABEL: Record<LeaveRowStatus, string> = {
  pending: "Waiting on a decision",
  /* Says who has it, not merely that it is unfinished. "Waiting" twice over
     would leave a department head unable to tell what they had already done. */
  awaitingHr: "Approved by their department, with HR",
  approved: "Approved",
  declined: "Sent back",
  cancelled: "Withdrawn",
};

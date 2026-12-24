"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError } from "@/lib/api/client";
import {
  leaveApi,
  type LeaveAccrualWire,
  type LeaveAttachmentRef,
  type LeaveBalanceRow,
  type LeaveDetail,
  type LeaveListParams,
  type LeaveRow,
  type LeaveRowStatus,
  type LeaveTypeRow,
} from "@/lib/api/leave";
import { employeeById } from "@/lib/mock/people";
import { type LeaveRequest, type LeaveType } from "@/lib/mock/workflows";
import { TODAY } from "@/lib/today";
import { fullName } from "@/lib/types";
import { clashesWith, remainingDays } from "@/lib/workflows/leave";
import { useCompanySettings } from "./company";
import { useLeaveStore } from "./leave";
import { useLeaveBalances } from "./leave-balances";
import { useSession } from "./session";
import { useCan } from "@/lib/permissions";
import { useRevalidation } from "@/lib/revalidate";
import { announceApprovalChange, useApprovalGeneration } from "./approval-bus";

/**
 * Leave, from whichever source is available.
 *
 * ## The same decision, wherever it is made
 *
 * `useLeaveStore` is the localStorage store and still works — it is what the
 * demo runs on. This hook picks:
 *
 *   connected  → `/api/v1/leave`, where a balance is computed server-side
 *   demo       → the existing store, unchanged
 *
 * Screens call these hooks and do not care which they got, the same shape
 * `store/employees-api.ts` established.
 *
 * The reason leave and the approvals inbox were switched over together is that
 * they are one mechanism, not two screens. Connected, the interlock is enforced
 * by the API: an approval row points at the leave request by `subjectId` and
 * deciding either one runs the same service call. In demo mode it is enforced by
 * `lib/workflows/queue.ts` deriving the inbox's leave rows from the requests
 * themselves. Both modes have exactly one place a decision is written; neither
 * has a second copy to keep in step.
 *
 * ## What honestly differs between the two
 *
 * | | Connected | Demo |
 * |---|---|---|
 * | Balance | computed by the API across every request it holds | computed locally from the requests in this browser |
 * | Clashes | the whole company, from `GET /leave/requests/:id` | only the rows this screen is holding |
 * | Leave types | records with ids, from `/leave/types` | names, from `/settings/leave` |
 * | Overlap refusal | 409 from the API, with the dates | caught by `validateLeave` before submit |
 *
 * The clash difference is the one to keep in mind: the demo can only see what it
 * has loaded, so it can miss cover it does not know about. The API cannot. Where
 * both are available the API's answer is used, never merged with a local guess.
 */

/* ----------------------------------------------------------------- demo rows */

/** A seed request in the row shape both modes share. */
function fromSeed(request: LeaveRequest): LeaveRow {
  const employee = employeeById(request.employeeId);
  const approver = request.approverId
    ? employeeById(request.approverId)
    : undefined;
  const decider = request.decidedById
    ? employeeById(request.decidedById)
    : undefined;
  return {
    id: request.id,
    employeeId: request.employeeId,
    employeeName: employee ? fullName(employee) : "Unknown",
    employeeJobTitle: employee?.jobTitle ?? null,
    /* No id: in demo mode a leave type is a name on a settings page, not a
       record. Everything that needs to match a type matches on the name. */
    leaveTypeId: null,
    leaveType: request.type,
    from: request.from,
    to: request.to,
    days: request.days,
    status: request.status,
    reason: request.reason ?? null,
    approverId: request.approverId ?? null,
    approverName: approver ? fullName(approver) : null,
    requestedAt: request.requestedAt ?? null,
    decidedAt: request.decidedAt ?? null,
    decidedById: request.decidedById ?? null,
    decidedByName: decider ? fullName(decider) : null,
    decidedByJobTitle: decider?.jobTitle ?? null,
    /* The demo has one step, so nobody has given a first approval. */
    firstApprovedAt: null,
    firstApprovedByName: null,
    firstApprovedByJobTitle: null,
    decisionNote: request.decisionNote ?? null,
    /* The demo has one step and no files: files go to storage through the API. */
    firstApprovalNote: null,
    attachmentCount: 0,
  };
}

/**
 * The API's own ordering: waiting first, then earliest start date.
 *
 * Copied rather than left to chance. A queue that ranks differently depending on
 * which mode you are in teaches the wrong thing about the product, and "pending
 * first" is not a display preference — it is what makes the screen a queue.
 */
const RANK: Record<LeaveRowStatus, number> = {
  pending: 0,
  /* Second, not last. It is still open — somebody has to act on it — and
     sorting it below the decided ones would bury the half of the queue that
     has already had a person's attention. */
  awaitingHr: 1,
  approved: 2,
  declined: 3,
  cancelled: 4,
};

const inApiOrder = (rows: LeaveRow[]): LeaveRow[] =>
  [...rows].sort(
    (a, b) => RANK[a.status] - RANK[b.status] || a.from.localeCompare(b.from),
  );

/**
 * An explicit sort, offline.
 *
 * **Sorting in the browser is a lie when you hold a page of a larger set, and
 * the truth when you hold the whole thing.** Connected, the table holds at most
 * 200 rows out of however many the company has, so the order has to come from
 * the server — `SortableTH`'s own header says exactly that. Offline the store
 * *is* the whole set, so ordering it here produces the same answer the API
 * would, and the alternative is a column header that does nothing in demo mode.
 *
 * The column names are the API's allow-list, so a header cannot work in one
 * mode and silently fall through in the other. Anything else returns the
 * queue's own order, which is what the API does with an unrecognised sort.
 */
function inChosenOrder(
  rows: LeaveRow[],
  sort: string | undefined,
  order: "asc" | "desc" | undefined,
): LeaveRow[] {
  const direction = order === "desc" ? -1 : 1;
  const by: Record<string, (a: LeaveRow, b: LeaveRow) => number> = {
    startDate: (a, b) => a.from.localeCompare(b.from),
    endDate: (a, b) => a.to.localeCompare(b.to),
    days: (a, b) => a.days - b.days,
    /* `requestedAt` is nullable on a demo row. An absence sorts **last** in
       both directions rather than being coerced to an empty string, which
       would put "we do not know when this was asked for" above the earliest
       real request. */
    requestedAt: (a, b) =>
      a.requestedAt === null
        ? 1
        : b.requestedAt === null
          ? -1
          : a.requestedAt.localeCompare(b.requestedAt),
    status: (a, b) => RANK[a.status] - RANK[b.status],
  };
  const compare = sort === undefined ? undefined : by[sort];
  if (!compare) return inApiOrder(rows);
  /* A stable tiebreak, so two requests of the same length do not swap places
     between renders — the same reason `orderBy` on the API always ends on a
     unique column. */
  return [...rows].sort(
    (a, b) => compare(a, b) * direction || a.id.localeCompare(b.id),
  );
}

/* --------------------------------------------------------------- the requests */

export type LeaveListState = {
  requests: LeaveRow[];
  /** The real count when connected, not the length of the page you hold. */
  total: number;
  loading: boolean;
  error: ApiError | null;
  connected: boolean;
  reload: () => void;
};

export function useLeaveRequests(params: LeaveListParams = {}): LeaveListState {
  const { isConnected } = useSession();
  const local = useLeaveStore();

  const [state, setState] = useState<{
    requests: LeaveRow[];
    total: number;
    loading: boolean;
    error: ApiError | null;
  }>({ requests: [], total: 0, loading: isConnected, error: null });

  /* Serialised so the effect re-runs on a value change rather than on every
     render — an object literal passed inline is a new reference each time. */
  const key = JSON.stringify(params);

  /* A slow answer for an old query must not overwrite a fast one for the new. */
  const latest = useRef(0);

  const load = useCallback(async () => {
    if (!isConnected) return;
    const ticket = ++latest.current;
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const result = await leaveApi.list(JSON.parse(key) as LeaveListParams);
      if (ticket !== latest.current) return;
      setState({
        requests: result.rows,
        total: result.total,
        loading: false,
        error: null,
      });
    } catch (error) {
      if (ticket !== latest.current) return;
      setState((s) => ({
        ...s,
        loading: false,
        error: error instanceof ApiError ? error : null,
      }));
    }
  }, [isConnected, key]);

  /* Re-ask when somebody comes back to the window. Not in the key below,
     so the answer is replaced without the screen flashing a skeleton. */
  const revalidation = useRevalidation();
  /* And when a request is raised, decided or withdrawn anywhere in this
     browser. The sidebar's "pending leave" badge is one of these lists and is
     mounted by the shell, so the screen that wrote has never heard of it — the
     same reason the approvals count is on this bus. */
  const decided = useApprovalGeneration();
  useEffect(() => {
    void load();
  }, [load, revalidation, decided]);

  if (!isConnected) {
    /* Demo mode: the same filters, applied in memory. */
    const parsed = JSON.parse(key) as LeaveListParams;
    let rows = local.requests.map(fromSeed);
    if (parsed.employeeId) {
      rows = rows.filter((r) => r.employeeId === parsed.employeeId);
    }
    if (parsed.status) rows = rows.filter((r) => r.status === parsed.status);
    /* `from` filters on the end date and `to` on the start date, matching the
       API: the question is "overlaps this window", not "starts in it". */
    if (parsed.from) rows = rows.filter((r) => r.to >= parsed.from!);
    if (parsed.to) rows = rows.filter((r) => r.from <= parsed.to!);
    const ordered = inChosenOrder(rows, parsed.sort, parsed.order);
    return {
      requests: ordered,
      total: ordered.length,
      loading: false,
      error: null,
      connected: false,
      reload: () => {},
    };
  }

  return { ...state, connected: true, reload: load };
}

/* ------------------------------------------------------------------ one request */

export type LeaveDetailState = {
  detail: LeaveDetail | null;
  loading: boolean;
  connected: boolean;
  /** The API's own sentence when it refused this request to this reader (403):
   *  "not yours", not "withdrawn" (L30). */
  refused?: string | null;
};

/**
 * One request with the two things the list cannot tell you: who else is off, and
 * the balance it draws down.
 *
 * Connected, that is `GET /leave/requests/:id` and the API's answer is the whole
 * company's. In demo mode both are derived from the store — `clashesWith` is the
 * same function the inbox uses to write its cover line, so the drawer and the
 * queue row cannot disagree.
 *
 * State is kept as `{ id, detail }` rather than a bare detail, the shape
 * `useDepartment` uses: the result carries the id it belongs to, so `loading` is
 * derived, nothing needs clearing when `id` changes, and a slow answer for a
 * request you have navigated away from simply stops matching.
 */
export function useLeaveRequestDetail(id: string | null): LeaveDetailState {
  const { isConnected } = useSession();
  const local = useLeaveStore();
  const balances = useLeaveBalances();
  const active = Boolean(id) && isConnected;

  const [fetched, setFetched] = useState<{
    id: string;
    detail: LeaveDetail | null;
    refused?: string | null;
  } | null>(null);

  /* Re-ask when somebody comes back to the window. Not in the key below,
     so the answer is replaced without the screen flashing a skeleton. */
  const revalidation = useRevalidation();
  useEffect(() => {
    if (!active || !id) return;
    let cancelled = false;
    void (async () => {
      try {
        const detail = await leaveApi.get(id);
        if (!cancelled) setFetched({ id, detail });
      } catch (error) {
        if (!cancelled)
          setFetched({
            id,
            detail: null,
            refused:
              error instanceof ApiError && error.status === 403
                ? error.message
                : null,
          });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, active, revalidation]);

  const rows = useMemo(
    () => (isConnected ? [] : local.requests.map(fromSeed)),
    [isConnected, local.requests],
  );

  if (!isConnected) {
    const request = id ? rows.find((r) => r.id === id) : undefined;
    if (!request) return { detail: null, loading: false, connected: false };
    const balance = balances.forType(request.employeeId, request.leaveType);
    return {
      detail: {
        request,
        clashes: clashesWith(request, rows).map((r) => ({
          id: r.id,
          employeeId: r.employeeId,
          employeeName: r.employeeName,
          from: r.from,
          to: r.to,
          status: r.status,
        })),
        balance: balance
          ? {
              leaveTypeId: null,
              leaveType: balance.type,
              year: demoYear(),
              entitled: balance.entitled,
              carriedIn: 0,
              taken: balance.taken,
              pending: balance.pending,
              remaining: remainingDays(balance),
            }
          : null,
        reduced: false,
        clashesAmong: "company",
        history: [],
      },
      loading: false,
      connected: false,
    };
  }

  const matched = active && fetched !== null && fetched.id === id;
  return {
    detail: matched ? fetched.detail : null,
    loading: active && !matched,
    connected: true,
    refused: matched ? (fetched.refused ?? null) : null,
  };
}

/* --------------------------------------------------------------------- types */

export type LeaveTypesState = {
  types: LeaveTypeRow[];
  loading: boolean;
  connected: boolean;
};

/**
 * The leave types a request can be raised against.
 *
 * Connected these are records with ids, because that is what `POST
 * /leave/requests` takes. In demo mode they are the names on `/settings/leave`,
 * which is the page whose `entitled` figure every local balance measures
 * against — so the booking dialog and the settings page cannot offer different
 * lists.
 */
/** `LeavePolicy`'s lowercase accrual to the wire's own casing. */
const ACCRUAL_TO_WIRE: Record<
  "annual_upfront" | "monthly" | "on_completion",
  LeaveAccrualWire
> = {
  annual_upfront: "ANNUAL_UPFRONT",
  monthly: "MONTHLY",
  on_completion: "ON_COMPLETION",
};

export function useLeaveTypes(): LeaveTypesState {
  const { isConnected } = useSession();
  const { settings } = useCompanySettings();
  const [fetched, setFetched] = useState<LeaveTypeRow[] | null>(null);

  /* Re-ask when somebody comes back to the window. Not in the key below,
     so the answer is replaced without the screen flashing a skeleton. */
  const revalidation = useRevalidation();
  useEffect(() => {
    if (!isConnected) return;
    let cancelled = false;
    void (async () => {
      try {
        const types = await leaveApi.types();
        if (!cancelled) setFetched(types);
      } catch {
        if (!cancelled) setFetched([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isConnected, revalidation]);

  const local = useMemo<LeaveTypeRow[]>(
    () =>
      settings.leave.types.map((type) => ({
        id: null,
        name: type.name,
        entitledDays: type.entitled,
        accrual: ACCRUAL_TO_WIRE[type.accrual],
        carryOverMax: type.carryOverMax,
        carryOverExpiresMonths: type.carryOverExpiresMonths,
        requiresEvidence: type.requiresEvidence,
        minNoticeDays: type.minNoticeDays,
        isPaid: true,
        eligibleGender: type.eligibleGender ?? null,
        /* Files need the API. A demo type asks for none. */
        attachmentPolicy: "NONE",
        attachmentRequiredOverDays: null,
        /* Nor has a demo type any such setting: no claim, not "optional". */
        reasonRequired: null,
      })),
    [settings.leave.types],
  );

  if (!isConnected) return { types: local, loading: false, connected: false };
  return {
    types: fetched ?? [],
    loading: fetched === null,
    connected: true,
  };
}

/* ------------------------------------------------------------------ balances */

export type BalanceLookup = {
  /** Keyed by employee id. Undefined while loading, or if the type has none. */
  of: (employeeId: string) => LeaveBalanceRow | undefined;
  loading: boolean;
  connected: boolean;
  /**
   * Why there are no balances, when the read failed.
   *
   * `of` still answers `undefined` for everybody in that case, so a card is not
   * blanked by it — but "undefined" is also what it says for a person who has no
   * balance of this type, and a screen that cannot tell those apart renders the
   * failure as a row that silently is not there. This is the thing that tells
   * them apart.
   */
  error: unknown;
  /** Ask again. */
  reload: () => void;
};

const demoYear = (): number => new Date(TODAY).getUTCFullYear();

/**
 * One leave type's balance for several people at once.
 *
 * Connected, this is **one** request for everybody on screen —
 * `GET /leave/balances?employeeIds=a,b,c` — and a client-side sum from the
 * request list is not the alternative: that would be a second implementation of
 * the arithmetic that decides whether somebody may take a day off.
 *
 * **The route needs `VIEW_SALARIES` and a backend that has it.** `staging` and `main` defined only
 * `GET /leave/balances/:id` until `fix/leave-balances-many-20261106` added this one, so against an API
 * from before that this read 404s. It used to do so in silence, and every card that showed a balance
 * simply had none; the failure is carried out as `error` now so a screen can say so.
 *
 * Demo mode goes through `useLeaveBalances`, which is the only sanctioned local
 * source — it closes over the company policy as well as the requests, and the
 * bug that hook exists to prevent was a screen forgetting the policy and
 * reporting an entitlement nobody had configured.
 */
export function useLeaveBalancesFor(
  employeeIds: readonly string[],
  leaveType = "Annual",
): BalanceLookup {
  const { isConnected, employeeId: me } = useSession();
  const local = useLeaveBalances();
  /* The many-people read needs See salaries outright. Somebody without it may
     still read their own balance through the single-id route, which is what an
     employee's Leave page and booking form need (UAT 23 Nov, U19: SELF-3,
     NC-5, they were shown "You need See salaries" in red). */
  const seesSalaries = useCan("VIEW_SALARIES");

  /* Sorted and de-duplicated so the same set of people in a different order is
     the same key, and does not refetch. */
  const key = [...new Set(employeeIds)].sort().join(",");

  const [fetched, setFetched] = useState<{
    key: string;
    rows: Record<string, LeaveBalanceRow[]>;
    error: unknown;
  } | null>(null);
  /* Bumped by `reload`. Not part of the key, so the answer is replaced in place. */
  const [attempt, setAttempt] = useState(0);
  const reload = useCallback(() => setAttempt((n) => n + 1), []);

  /* Re-ask when somebody comes back to the window. Not in the key below,
     so the answer is replaced without the screen flashing a skeleton. */
  const revalidation = useRevalidation();
  useEffect(() => {
    if (!isConnected || key === "") return;
    let cancelled = false;
    void (async () => {
      const ids = key.split(",");
      const onlyOwn = !seesSalaries || (ids.length === 1 && ids[0] === me);
      try {
        if (onlyOwn) {
          /* Everybody else's balance is not this reader's to see: their rows
             stay empty, which reads as "no balance to show", not as zero. */
          const rows: Record<string, LeaveBalanceRow[]> = Object.fromEntries(
            ids.map((id) => [id, [] as LeaveBalanceRow[]]),
          );
          if (me && ids.includes(me)) rows[me] = await leaveApi.balances(me);
          if (!cancelled) setFetched({ key, rows, error: null });
          return;
        }
        /* One request for everybody on screen, not one per row. This used to
           be a `Promise.all` over `leaveApi.balances(id)`, which is the same
           answer at eleven people and a request per employee at eleven
           thousand — see the header of `balancesForMany`. */
        const rows = await leaveApi.balancesForMany(ids);
        if (!cancelled) setFetched({ key, rows, error: null });
      } catch (caught) {
        /* The read failing must not blank the whole card. Every id resolves to
           an empty list, which the `of` below already treats as "no balance to
           show" rather than as a balance of nothing — and the reason travels
           beside it, so the card can say so instead of rendering without them. */
        if (!cancelled) {
          setFetched({
            key,
            rows: Object.fromEntries(
              ids.map((id) => [id, [] as LeaveBalanceRow[]]),
            ),
            error: caught,
          });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isConnected, key, revalidation, attempt, seesSalaries, me]);

  const matched = fetched !== null && fetched.key === key;

  const of = useCallback(
    (employeeId: string): LeaveBalanceRow | undefined => {
      if (!isConnected) {
        const balance = local.forType(employeeId, leaveType);
        if (!balance) return undefined;
        return {
          leaveTypeId: null,
          leaveType: balance.type,
          year: demoYear(),
          entitled: balance.entitled,
          carriedIn: 0,
          taken: balance.taken,
          pending: balance.pending,
          remaining: remainingDays(balance),
        };
      }
      if (!matched) return undefined;
      return fetched?.rows[employeeId]?.find((b) => b.leaveType === leaveType);
    },
    [isConnected, local, leaveType, matched, fetched],
  );

  return {
    of,
    loading: isConnected && key !== "" && !matched,
    connected: isConnected,
    error: matched ? fetched.error : null,
    reload,
  };
}

/* ----------------------------------------------------------------- mutations */

export type NewLeave = {
  employeeId: string;
  /** The API's leave type id. Null in demo mode, where a type is a name. */
  leaveTypeId: string | null;
  leaveType: string;
  from: string;
  to: string;
  reason?: string;
  approverId?: string;
  /** Already uploaded: they go in the same request, so it is one write. Not in
   *  demo mode, which has nowhere to keep a file and never offers one. */
  attachments?: LeaveAttachmentRef[];
};

/**
 * The five names the seed store knows.
 *
 * Demo mode's type list comes from `/settings/leave`, which seeds exactly these
 * and offers no way to rename one — so the fallback is unreachable today. It
 * exists because a request that cannot be filed at all is a worse outcome than
 * one filed against Annual, and because the balance follows the name either way.
 */
const SEED_TYPES: LeaveType[] = DEMO_ENABLED
  ? ["Annual", "Sick", "Compassionate", "Maternity", "Paternity"]
  : [];

const asSeedType = (name: string): LeaveType =>
  SEED_TYPES.find((type) => type === name) ?? "Annual";

export type LeaveMutations = {
  create: (
    input: NewLeave,
  ) => Promise<{ request: LeaveRow; warnings: string[] }>;
  /** Ask for something else instead, before anybody has decided. The old one goes. */
  change: (
    id: string,
    input: NewLeave,
  ) => Promise<{ request: LeaveRow; warnings: string[] }>;
  /**
   * The request as it stands after the decision, or null in demo mode.
   *
   * Not always the status that was asked for: with two approval steps, a first
   * "approve" leaves the request `awaitingHr`. A screen that is about to say
   * "approved" needs to know which it got, and the API already returns it.
   */
  decide: (
    id: string,
    decision: "approved" | "declined",
    note?: string,
  ) => Promise<LeaveRow | null>;
  reopen: (id: string) => Promise<void>;
  cancel: (id: string) => Promise<void>;
  connected: boolean;
};

export function useLeaveMutations(): LeaveMutations {
  const { isConnected } = useSession();
  const local = useLeaveStore();

  const create = useCallback(
    async (input: NewLeave) => {
      if (!isConnected) {
        const created = local.create({
          employeeId: input.employeeId,
          type: asSeedType(input.leaveType),
          from: input.from,
          to: input.to,
          ...(input.reason ? { reason: input.reason } : {}),
          ...(input.approverId ? { approverId: input.approverId } : {}),
        });
        return { request: fromSeed(created), warnings: [] };
      }
      if (!input.leaveTypeId) {
        throw new ApiError(0, "no_leave_type", "Choose a leave type first.");
      }
      const created = await leaveApi.create({
        employeeId: input.employeeId,
        leaveTypeId: input.leaveTypeId,
        from: input.from,
        to: input.to,
        ...(input.reason ? { reason: input.reason } : {}),
        ...(input.approverId ? { approverId: input.approverId } : {}),
        ...(input.attachments && input.attachments.length > 0
          ? { attachments: input.attachments }
          : {}),
      });
      /* The API raises the matching `ApprovalRequest` in the same transaction,
         so this moves an inbox somewhere — usually somebody else's, and on the
         filer's own screen when they route it to themselves. Announced after
         the server confirmed it, never beside the attempt. */
      announceApprovalChange();
      return created;
    },
    [isConnected, local],
  );

  const change = useCallback(
    async (id: string, input: NewLeave) => {
      if (!isConnected) {
        local.cancel(id);
        return create(input);
      }
      if (!input.leaveTypeId) {
        throw new ApiError(0, "no_leave_type", "Choose a leave type first.");
      }
      const changed = await leaveApi.change(id, {
        leaveTypeId: input.leaveTypeId,
        from: input.from,
        to: input.to,
        ...(input.reason ? { reason: input.reason } : {}),
        ...(input.approverId ? { approverId: input.approverId } : {}),
        ...(input.attachments ? { attachments: input.attachments } : {}),
      });
      announceApprovalChange();
      return changed;
    },
    [isConnected, local, create],
  );

  const decide = useCallback(
    async (id: string, decision: "approved" | "declined", note?: string) => {
      if (!isConnected) {
        local.decide(id, decision, note);
        return null;
      }
      const decided = await leaveApi.decide(
        id,
        decision === "approved" ? "approve" : "decline",
        note,
      );
      announceApprovalChange();
      return decided;
    },
    [isConnected, local],
  );

  const reopen = useCallback(
    async (id: string) => {
      if (!isConnected) {
        local.reopen(id);
        return;
      }
      await leaveApi.reopen(id);
      announceApprovalChange();
    },
    [isConnected, local],
  );

  const cancel = useCallback(
    async (id: string) => {
      if (!isConnected) {
        local.cancel(id);
        return;
      }
      /* `cancel` sets the mirrored approval row to WITHDRAWN, so this takes
         the request out of an approver's queue as well as off this screen. */
      await leaveApi.cancel(id);
      announceApprovalChange();
    },
    [isConnected, local],
  );

  return { create, change, decide, reopen, cancel, connected: isConnected };
}

/* ------------------------------------------------- every balance, one person */

export type EmployeeBalancesState = {
  balances: LeaveBalanceRow[];
  loading: boolean;
  error: ApiError | null;
  connected: boolean;
};

/**
 * Every leave type's balance for one person, for a record page.
 *
 * `useLeaveBalancesFor` above answers the other question — one type across
 * several people, which is what a rota or an approval queue needs. This is the
 * transpose, and it is a different request: `GET /leave/balances/:id` returns
 * the whole set for one employee in a single call, so a record page does not
 * need to know which types exist before it can ask.
 *
 * Both go through the same endpoint and the same demo source, so a remaining
 * figure reads the same wherever it appears. That is the whole reason this lives
 * beside its sibling rather than in the record page: two hooks in two files
 * computing "days left" is how the number starts disagreeing with itself.
 *
 * The endpoint needs `VIEW_SALARIES` or for the record to be your own — the same
 * rule as the employee detail read — so a 403 here means the page above it
 * should not have opened either.
 */
export function useEmployeeLeaveBalances(
  employeeId: string | null,
  /**
   * The year to read, where it is not this one. A request for January is drawn
   * from next year's balance, and the API answers for the current year when it
   * is not asked.
   */
  year?: number,
): EmployeeBalancesState {
  const { isConnected } = useSession();
  const local = useLeaveBalances();

  /* Keyed by the employee it belongs to, the same shape as `useEmployee`: a
     slow answer for the record you have navigated away from cannot be rendered
     against this one, `loading` is derived rather than tracked, and nothing
     needs clearing when the id changes. */
  const [fetched, setFetched] = useState<{
    id: string;
    rows: LeaveBalanceRow[];
    error: ApiError | null;
  } | null>(null);

  const active = isConnected && employeeId !== null;
  /* The year is part of what an answer belongs to, as the employee is. */
  const key =
    employeeId === null ? null : `${employeeId}|${String(year ?? "")}`;

  /* Re-ask when somebody comes back to the window. Not in the key below,
     so the answer is replaced without the screen flashing a skeleton. */
  const revalidation = useRevalidation();
  useEffect(() => {
    if (!active || employeeId === null) return;
    const controller = new AbortController();
    let cancelled = false;

    void (async () => {
      try {
        const rows = await leaveApi.balances(
          employeeId,
          year,
          controller.signal,
        );
        if (!cancelled && key !== null) {
          setFetched({ id: key, rows, error: null });
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError")
          return;
        if (!cancelled) {
          if (key !== null) {
            setFetched({
              id: key,
              rows: [],
              error: error instanceof ApiError ? error : null,
            });
          }
        }
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [active, employeeId, year, key, revalidation]);

  if (!isConnected) {
    return {
      /* Through `useLeaveBalances`, which closes over the company leave policy
         as well as the requests. Calling `leaveBalancesFor` here instead is the
         bug that hook exists to prevent. */
      balances:
        employeeId === null
          ? []
          : local.forEmployee(employeeId).map((balance) => ({
              leaveTypeId: null,
              leaveType: balance.type,
              year: new Date(TODAY).getUTCFullYear(),
              entitled: balance.entitled,
              carriedIn: 0,
              taken: balance.taken,
              pending: balance.pending,
              remaining: remainingDays(balance),
            })),
      loading: false,
      error: null,
      connected: false,
    };
  }

  const matched = fetched !== null && fetched.id === key;
  return {
    balances: matched ? fetched.rows : [],
    loading: active && !matched,
    error: matched ? fetched.error : null,
    connected: true,
  };
}

/* --------------------------------------------------------- public holidays */

/* The calendar moved to `lib/store/holidays.ts` when it stopped being a list you
   look at and became one you edit. `usePublicHolidays` lives there, alongside
   `useHolidayMutations`. Leave requests and holidays share a router on the API;
   they do not share a screen, a cache or a refresh, and a hook that reloaded
   "leave" after a holiday was added would refetch two hundred requests to redraw
   twelve dates. */

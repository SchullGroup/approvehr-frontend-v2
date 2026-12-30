"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  directoryPersonOf,
  missingForPayroll,
  type DirectoryPerson,
  type Employee,
} from "@/lib/types";
import { isUuid } from "@/lib/api/audit";
import { ApiError } from "@/lib/api/client";
import {
  employees as api,
  isFullEmployeeRow,
  toDirectoryPerson,
  toEmployee,
  toKobo,
  type ApiEmployee,
  type EmployeeListParams,
  type EmployeeSummary,
} from "@/lib/api/endpoints";
import { demoDepartmentName } from "./demo-structure";
import { demoWorkLocationName } from "./work-locations";
import { useEmployeeStore } from "./employees";
import { useOrgTimezone, useSession } from "./session";
import { useRevalidation } from "@/lib/revalidate";
import { todayIn } from "@/lib/time";
import { useDebounced } from "@/lib/use-debounced";

/**
 * The employee directory, from whichever source is available.
 *
 * ## Why this wraps rather than replaces
 *
 * `useEmployeeStore` is the localStorage store, and it still works — it is what
 * the demo runs on when there is no API. Rather than deleting it and making the
 * whole product require a database, this hook picks:
 *
 *   connected  → the API, with server-side search, filtering and paging
 *   demo       → the existing store, unchanged
 *
 * Every screen calls this one hook and does not care which it got. That is what
 * makes the cutover reviewable a screen at a time instead of as one large
 * irreversible commit.
 *
 * ## What differs between the two, honestly
 *
 * In demo mode the whole directory is in memory, so search and paging are local
 * and instant. Connected, they are server-side: `total` is the real count rather
 * than the length of the array you happen to hold, and a search is a request.
 * Screens that assumed "I have all the employees" are the ones to check when
 * switching a screen over — the directory did, and now takes `total` from meta.
 */

export type DirectoryState = {
  /**
   * The **full** records — what a caller with `EDIT_RECORDS` is sent.
   *
   * Empty, not partial, when the API answered with lookup rows (see
   * `lookupOnly`): an `Employee` with no status or email in it would be one
   * made up to fit the type, and every screen reading those fields would be
   * trusting an invention. A screen that needs only names and where people
   * sit reads `people` instead and works for everybody.
   */
  employees: Employee[];
  /**
   * Everybody in the answer, as far as **any** signed-in person may see them:
   * name, title, department, manager. Full rows project down to it, so this is
   * the one list that is complete in every mode and for every caller.
   */
  people: DirectoryPerson[];
  /**
   * True when the API answered with lookup rows — the caller has no
   * `EDIT_RECORDS` — so `employees` is empty because the rows it would be
   * built from were never sent, not because nobody is there.
   */
  lookupOnly: boolean;
  total: number;
  loading: boolean;
  error: ApiError | null;
  /** True when reading from the API rather than local storage. */
  connected: boolean;
  /**
   * Ids that are archived.
   *
   * Exposed as a set because archived-ness lives in different places in the two
   * modes — a boolean on the API row, a separate array in the local store — and
   * a screen should not have to know which. `Employee` has no `archived` field
   * and deliberately still does not: it is a property of the *record's state*,
   * not of the person.
   */
  archivedIds: Set<string>;
  /**
   * The request these rows answer, as the params serialised. `null` until the
   * first answer.
   *
   * Rows stay on screen while the next query is on its way, so `loading` alone
   * cannot say whether they belong to the query now being asked: for the one
   * render between a changed query and the effect that starts its request,
   * `loading` is still false and the rows are the old ones. A type-ahead
   * compares this to its own key instead of trusting that render.
   */
  answeredKey: string | null;
};

export function useEmployeeDirectory(params: EmployeeListParams = {}) {
  const { isConnected } = useSession();
  const local = useEmployeeStore();

  const [state, setState] = useState<DirectoryState>({
    employees: [],
    people: [],
    lookupOnly: false,
    total: 0,
    loading: isConnected,
    error: null,
    connected: isConnected,
    archivedIds: new Set(),
    answeredKey: null,
  });

  /* Serialised so the effect re-runs on a *value* change rather than on every
     render — an object literal passed inline is a new reference each time. */
  const key = JSON.stringify(params);

  /* Guards against a slow response for an old query overwriting a fast one for
     the new query. A search box types faster than a network answers. */
  const latest = useRef(0);

  const load = useCallback(async () => {
    if (!isConnected) return;
    const ticket = ++latest.current;
    const controller = new AbortController();

    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const page = await api.list(
        JSON.parse(key) as EmployeeListParams,
        controller.signal,
      );
      if (ticket !== latest.current) return;
      /* A caller without `EDIT_RECORDS` is sent lookup rows, which have no
         status to lower-case — this used to throw here, be swallowed below,
         and leave every list this hook feeds empty for them. */
      const full = page.data.filter(isFullEmployeeRow);
      setState({
        employees: full.map(toEmployee),
        people: page.data.map(toDirectoryPerson),
        lookupOnly: full.length < page.data.length,
        total: page.meta.total,
        loading: false,
        error: null,
        connected: true,
        archivedIds: new Set(
          full.filter((row) => row.archived).map((row) => row.id),
        ),
        answeredKey: key,
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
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
  useEffect(() => {
    void load();
  }, [load, revalidation]);

  if (!isConnected) {
    /* Demo mode: filter, sort and page the in-memory directory so the screen
       behaves the same way, just without a server. `total` is the count *before*
       the page is cut, exactly as `meta.total` is connected — a demo that
       reported the page length would teach the screen a habit that breaks the
       moment a database arrives. */
    const parsed = JSON.parse(key) as EmployeeListParams;
    const rows = filterLocally(
      localRows(parsed, local),
      parsed,
      new Set(local.archived),
    );
    const sorted = sortLocally(rows, parsed);
    const size = parsed.pageSize ?? 25;
    const start = ((parsed.page ?? 1) - 1) * size;
    const pageRows = sorted.slice(start, start + size);
    return {
      employees: pageRows,
      people: pageRows.map(directoryPersonOf),
      lookupOnly: false,
      total: sorted.length,
      loading: false,
      error: null,
      connected: false,
      archivedIds: new Set(local.archived),
      answeredKey: key,
      reload: () => {},
    };
  }

  return { ...state, reload: load };
}

/* --------------------------------------------------------- finding a person */

/**
 * What the search box turned into: the one word the server is asked about, and
 * the words every row it sends back must still contain.
 *
 * ## Why a name cannot go to the API as it is typed
 *
 * `q` on `GET /employees` is matched field by field: first name, last name,
 * email, employee number, job title, each on its own (`whereFor`). "Ada Obi" is
 * none of those, so typing a full name returns nobody, in a company of three and
 * in a company of three thousand. The demo's `filterLocally` has the same shape.
 *
 * So a multi-word box sends its **longest** word, which is the most selective,
 * and keeps every word to check the answer against the name, title and
 * department the row carries. One word goes through untouched: it is what the
 * server is good at, and it also reaches an employee number or an email, which
 * a lookup row has no field to check afterwards.
 */
export function employeeSearchPlan(text: string): {
  q: string | undefined;
  /** Lower-cased. Empty for none or one word: nothing to check afterwards. */
  words: string[];
} {
  const words = text
    .trim()
    .split(/\s+/)
    .filter((word) => word !== "");
  if (words.length === 0) return { q: undefined, words: [] };
  if (words.length === 1) return { q: words[0], words: [] };
  const longest = words.reduce((best, word) =>
    word.length > best.length ? word : best,
  );
  return { q: longest, words: words.map((word) => word.toLowerCase()) };
}

/** Rows asked for when nothing needs checking afterwards, and when it does. */
const SEARCH_PAGE = 10;
const SEARCH_PAGE_CHECKED = 50;

/**
 * Colleagues found by typing, for a picker that must reach all of them.
 *
 * ## What it is for
 *
 * `useEmployeeDirectory({ pageSize: 200 })` fills a picker with the first two
 * hundred people, and the API's page ceiling is two hundred. Past that there is
 * no colleague 201 to pick. This asks the server for a handful at a time and
 * lets the person narrow it by typing, which has no ceiling.
 *
 * It is `useEmployeeDirectory` underneath, so everything that hook already gets
 * right comes with it: the stale-answer ticket (a slow reply for "ad" cannot
 * overwrite the reply for "ada"), lookup rows for callers without
 * `EDIT_RECORDS` (read through `people`, which is complete for everybody), and
 * the demo's local search when there is no API.
 *
 * ## What it adds
 *
 * - **A debounce of 250ms** on the box, so a request goes out when typing
 *   pauses and not on every letter.
 * - **`pending`, which is true until the list answers the box.** Not only while
 *   a request is in flight: also in the 250ms before it is sent, and for the
 *   render in which the query has changed and its request has not started.
 *   `answeredKey` closes the last of those.
 * - **A name that works** (`employeeSearchPlan`).
 * - **You are left out** (`excludeId`), and the list is cut to `limit`.
 *
 * Reads no storage and keeps nothing past the component that asked.
 */
export function useEmployeeSearch({
  excludeId = null,
  limit = 8,
  debounceMs = 250,
}: {
  /** Left out of the list: yourself, when the picker is for somebody else. */
  excludeId?: string | null;
  /** The most rows shown. */
  limit?: number;
  debounceMs?: number;
} = {}) {
  const [typed, setTyped] = useState("");
  const wanted = typed.trim();
  const sent = useDebounced(wanted, debounceMs);
  const plan = useMemo(() => employeeSearchPlan(sent), [sent]);
  const checking = plan.words.length > 0;

  const params: EmployeeListParams = {
    pageSize: checking ? SEARCH_PAGE_CHECKED : SEARCH_PAGE,
    ...(plan.q ? { q: plan.q } : {}),
  };
  const directory = useEmployeeDirectory(params);

  const typingAhead = wanted !== sent;
  const answered = directory.answeredKey === JSON.stringify(params);
  const failed =
    !typingAhead && !directory.loading && !answered && directory.error !== null;
  const pending = !failed && (typingAhead || directory.loading || !answered);

  /* Only a current answer is checked against the words: an old one belongs to
     a different query and would be cut by this one's. */
  const rows = directory.people
    .filter((person) => person.id !== excludeId)
    .filter(
      (person) =>
        !(answered && checking) ||
        plan.words.every((word) =>
          `${person.fullName} ${person.jobTitle} ${person.department ?? ""}`
            .toLowerCase()
            .includes(word),
        ),
    );
  const people = rows.slice(0, limit);

  return {
    /** Call with the text as typed, on every change. */
    search: setTyped,
    people,
    /** The same people as `{ value, label, hint }`, for a picker. */
    options: people.map((person) => ({
      value: person.id,
      label: person.fullName,
      ...(person.jobTitle || person.department
        ? {
            hint: [person.jobTitle, person.department]
              .filter((part): part is string => Boolean(part))
              .join(" · "),
          }
        : {}),
    })),
    pending,
    failed,
    /** More people match than are listed. */
    more:
      answered &&
      (directory.total > directory.people.length || rows.length > limit),
    retry: directory.reload,
  };
}

/** The demo records a query starts from, before any filter: the API's rule in `whereFor`. */
function localRows(
  params: EmployeeListParams,
  local: { all: Employee[]; directory: Employee[]; archived: string[] },
): Employee[] {
  if (params.notStaff)
    return local.all.filter(
      (e) => e.notStaff && !local.archived.includes(e.id),
    );
  if (params.archivedOnly) return local.all;
  if (params.includeArchived) return local.all.filter((e) => !e.notStaff);
  return local.directory;
}

/**
 * The demo's copy of the API's `where`.
 *
 * A second implementation, and the header above already says why the demo store
 * exists at all. The rule it has to keep is that the *shape* of the answer
 * matches: filter first, then count, then cut the page. Filtering after the cut
 * is the bug this whole change is about, and it would be just as wrong here.
 */
function filterLocally(
  input: Employee[],
  params: EmployeeListParams,
  archived: Set<string>,
): Employee[] {
  let rows = input;

  if (params.archivedOnly) rows = rows.filter((e) => archived.has(e.id));

  if (params.q) {
    const needle = params.q.toLowerCase();
    rows = rows.filter((e) =>
      [e.firstName, e.lastName, e.email, e.employeeNo, e.jobTitle]
        .filter(Boolean)
        .some((field) => String(field).toLowerCase().includes(needle)),
    );
  }

  /* Three states, matching the API: blocked only, ready only, or no filter. */
  if (params.payrollBlocked === true) {
    rows = rows.filter((e) => missingForPayroll(e).length > 0);
  } else if (params.payrollBlocked === false && params.payrollReady) {
    rows = rows.filter((e) => missingForPayroll(e).length === 0);
  }

  /* The API's statuses are `ONBOARDING`; the local ones are `onboarding`,
     because `toEmployee` lower-cases on the way in. Compared case-insensitively
     so a screen can pass one value and get the same answer from either source
     — the onboarding screen passes `status: "ONBOARDING"` and does not know
     which mode it is in. */
  if (params.status) {
    const wanted = params.status.toLowerCase();
    rows = rows.filter((e) => e.status.toLowerCase() === wanted);
  }
  if (params.employmentType) {
    const wanted = params.employmentType.toLowerCase();
    rows = rows.filter((e) => e.employmentType?.toLowerCase() === wanted);
  }

  /* Offline, a department is a **name** on the person and a location is a city
     string — there is no id to compare against. `demoDepartmentName` resolves
     the id the picker sent; a location id resolves to nothing, so that filter
     is honestly unavailable rather than silently matching everybody. */
  if (params.departmentId) {
    const name = demoDepartmentName(params.departmentId);
    rows = name ? rows.filter((e) => e.department === name) : [];
  }

  return rows;
}

/**
 * The demo's copy of the API's `orderBy` — **including the tiebreaker**.
 *
 * `id` last, for the same reason the API does it: `Array.prototype.sort` is
 * stable in every engine that matters, but the array it is stabilising is the
 * store's insertion order, which changes whenever somebody edits a record. So
 * paging a demo directory of two hundred could show the same person twice
 * across two pages. Cheaper to fix than to explain.
 */
function sortLocally(rows: Employee[], params: EmployeeListParams): Employee[] {
  const dir = params.order === "desc" ? -1 : 1;
  const key = params.sort ?? "firstName";

  const value = (employee: Employee): string | number => {
    switch (key) {
      case "lastName":
        return employee.lastName.toLowerCase();
      case "employeeNo":
        return employee.employeeNo.toLowerCase();
      case "jobTitle":
        return employee.jobTitle.toLowerCase();
      case "startDate":
        return employee.startDate;
      case "grossMonthly":
        /* -1 so somebody with no agreed figure sorts below every real salary
           rather than in among the lowest-paid. A sort key, never displayed. */
        return employee.grossMonthly ?? -1;
      default:
        return employee.firstName.toLowerCase();
    }
  };

  return [...rows].sort((a, b) => {
    const left = value(a);
    const right = value(b);
    if (left < right) return -dir;
    if (left > right) return dir;
    /* The tiebreaker. Without it the order between equal rows is the store's,
       which is not stable across edits. */
    return a.id < b.id ? -dir : a.id > b.id ? dir : 0;
  });
}

/**
 * The directory's header counts, from the server, under the same filter.
 *
 * Separate from `useEmployeeDirectory` because it is a separate request and its
 * numbers have to survive a page change without a flicker: paging from 1 to 2
 * does not change how many people are in a filter, so re-fetching the counts
 * with every page would make four stat cards blink for nothing. The page is
 * therefore stripped from the key before the request goes out.
 *
 * Offline every figure is derived from the same filtered array the table shows,
 * which is the one place a local total and a local count cannot disagree.
 */
export type DirectorySummary = {
  /** People matching the filter. Absent — not zero — until the server answers. */
  total: number | undefined;
  /**
   * Of those, how many are paid through payroll and how many are not (the company's administrator,
   * a director who draws nothing). `total` stays the number of rows in the table; a headline
   * "Employees" reads `onPayroll`. Absent until the server answers, and from an API that predates
   * the flag.
   */
  onPayroll: number | undefined;
  notOnPayroll: number | undefined;
  /** Records marked as not a member of staff. In no other figure here. */
  notStaff: number | undefined;
  departments: number | undefined;
  /** Integer kobo. Summed by the database, or over the demo's own array. */
  grossMonthlyKobo: number | undefined;
  /** Incomplete records **within the filter**. */
  incomplete: number | undefined;
  /** Every archived record, whatever the filter. For the view switcher. */
  archived: number | undefined;
  /** Every incomplete record, whatever the filter. For the view switcher. */
  blockedEverywhere: number | undefined;
  /**
   * Headcount by employment status, for the filter in force.
   *
   * On the wire since the endpoint existed and read by nothing until now.
   * `undefined` until the server answers — absent, never zeroed.
   */
  byStatus: Record<string, number> | undefined;
  loading: boolean;
  error: ApiError | null;
};

export function useDirectorySummary(
  params: EmployeeListParams = {},
): DirectorySummary {
  const { isConnected } = useSession();
  const local = useEmployeeStore();

  /* Paging and sorting do not change a count, so neither is part of the key.
     Re-fetching six aggregates every time somebody turns a page would make four
     stat cards blink for figures that had not moved. */
  const key = useMemo(() => {
    const filters: Record<string, unknown> = { ...params };
    delete filters["page"];
    delete filters["pageSize"];
    delete filters["sort"];
    delete filters["order"];
    return JSON.stringify(filters);
  }, [params]);

  const [state, setState] = useState<{
    key: string;
    row: EmployeeSummary | null;
    error: ApiError | null;
  } | null>(null);

  /* Re-ask when somebody comes back to the window. Not in the key below,
     so the answer is replaced without the screen flashing a skeleton. */
  const revalidation = useRevalidation();
  useEffect(() => {
    if (!isConnected) return;
    let cancelled = false;
    const controller = new AbortController();

    void (async () => {
      try {
        const row = await api.summary(
          JSON.parse(key) as EmployeeListParams,
          controller.signal,
        );
        if (!cancelled) setState({ key, row, error: null });
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError")
          return;
        if (!cancelled) {
          setState({
            key,
            row: null,
            error: error instanceof ApiError ? error : null,
          });
        }
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [isConnected, key, revalidation]);

  const demo = useMemo(() => {
    if (isConnected) return null;
    const parsed = JSON.parse(key) as EmployeeListParams;
    const archivedIds = new Set(local.archived);
    const rows = filterLocally(localRows(parsed, local), parsed, archivedIds);
    const unpaid = rows.filter((e) => e.notOnPayroll === true).length;
    return {
      total: rows.length,
      onPayroll: rows.length - unpaid,
      notOnPayroll: unpaid,
      notStaff: localRows({ notStaff: true }, local).length,
      departments: new Set(
        rows.map((e) => e.department).filter((name) => Boolean(name)),
      ).size,
      /* `grossMonthly` is naira on `Employee` — a legacy the type is waiting to
         shed. Converted **per row** and then added as integers, never summed as
         naira and converted once: floats do not add exactly, and a payroll total
         that is a kobo out is a payroll total nobody can reconcile. */
      /* Over the rows that have a figure. Somebody whose pay is not agreed
         adds nothing rather than a zero — a zero cannot be told apart from a
         real ₦0 and would make the total quietly wrong. */
      grossMonthlyKobo: rows.reduce(
        (sum, e) =>
          sum + (e.grossMonthly === null ? 0 : toKobo(e.grossMonthly)),
        0,
      ),
      incomplete: rows.filter((e) => missingForPayroll(e).length > 0).length,
      /* Derived from the same rows the other figures are over, so the demo's
         status chart and its total cannot disagree. */
      byStatus: rows.reduce<Record<string, number>>((acc, e) => {
        acc[e.status] = (acc[e.status] ?? 0) + 1;
        return acc;
      }, {}),
      archived: archivedIds.size,
      blockedEverywhere: local.directory.filter(
        (e) => missingForPayroll(e).length > 0,
      ).length,
    };
  }, [isConnected, key, local]);

  if (demo) return { ...demo, loading: false, error: null };

  const matched = state !== null && state.key === key;
  const row = matched ? state.row : null;

  /* Every figure is `undefined` until the server has answered for *this* filter.
     A zero here would be a claim — "no employees match" — and the reader has no
     way to tell it from a request in flight. */
  return {
    total: row?.total,
    onPayroll: row?.onPayroll,
    notOnPayroll: row?.notOnPayroll,
    notStaff: row?.notStaff,
    departments: row?.departments,
    grossMonthlyKobo: row?.grossMonthlyKobo,
    incomplete: row?.payrollBlockedInFilter,
    archived: row?.archived,
    blockedEverywhere: row?.payrollBlocked,
    /**
     * Headcount by employment status, for the filter in force.
     *
     * `EmployeeSummary.byStatus` has been on every directory response since the
     * endpoint existed and this hook returned six named fields and dropped it —
     * so the eight statuses were visible only one badge at a time, down a
     * table. `undefined` until the server has answered, like every field beside
     * it: a zero here is a claim the reader cannot tell from a request in
     * flight.
     */
    byStatus: row?.byStatus,
    loading: !matched,
    error: matched ? state.error : null,
  };
}

/* ------------------------------------------------------- one whole record */

export type EmployeeRecordState = {
  employee: Employee | null;
  /**
   * What payroll cannot file without.
   *
   * Taken from the API's own `missingForPayroll` when connected rather than
   * recomputed here. The server derives it from the row it just read, so if the
   * two ever disagree the server is right — and a second implementation of
   * "is this record ready" is exactly how a screen ends up clearing a blocker
   * the run still refuses.
   */
  missing: string[];
  archived: boolean;
  /** The manager's name, which the detail response carries without a lookup. */
  managerName: string | null;
  loading: boolean;
  error: ApiError | null;
  connected: boolean;
  /** No such record — or none this organisation can see. */
  notFound: boolean;
  /**
   * The id is a demo id (`p-08`) and this session is connected.
   *
   * Its own flag because it is not a missing record, it is a link from the other
   * mode — a bookmark, or a URL pasted out of a demo — and the sentence for it
   * is different.
   */
  demoId: boolean;
  /** The record exists; this account may not read it. */
  forbidden: boolean;
  reload: () => void;
};

/**
 * One employee, in full.
 *
 * `GET /employees/:id` and the directory list are **not** the same read. The
 * list needs no permission — knowing who your colleagues are is not privileged
 * — but the detail endpoint carries pay, bank details and a pension PIN, so it
 * needs `VIEW_SALARIES` or for the record to be your own. That asymmetry is why
 * the record page cannot just pick its person out of the directory: the
 * directory would answer, and the answer would be missing the half of the
 * record this screen exists to show.
 *
 * `forbidden` is separated from a general error for that reason. "You cannot
 * see this" and "something went wrong" need different sentences.
 *
 * State is kept as `{ id, nonce, row }` rather than a bare row, the same shape
 * as `useDepartment`: the result carries the request it belongs to, so `loading`
 * is derived rather than tracked and a slow answer for the record you have just
 * navigated away from cannot be rendered against this one. Nothing needs
 * clearing when `id` changes — the stale value simply stops matching.
 */
export function useEmployee(id: string): EmployeeRecordState {
  const { isConnected, isLoading } = useSession();
  const local = useEmployeeStore();

  const [nonce, setNonce] = useState(0);
  const [fetched, setFetched] = useState<{
    id: string;
    nonce: number;
    row: ApiEmployee | null;
    error: ApiError | null;
  } | null>(null);

  /* `isLoading` matters here: the session restores asynchronously, and firing
     this read before it resolves would send an unauthenticated request that
     comes back 401 and looks like a permission problem. */
  const active = isConnected && !isLoading;

  /**
   * An id the API would refuse is not a request worth making.
   *
   * Every route param is validated as a uuid, so `GET /employees/p-08` comes
   * back 422 "Some fields are not valid" — which renders as a broken record
   * page when the truth is that the link was made in demo mode. Found by
   * clicking a demo bookmark while signed in. The same guard is in
   * `lib/store/audit.ts` for the same reason.
   */
  const askable = active && isUuid(id);

  /* Re-ask when somebody comes back to the window. Not in the key below,
     so the answer is replaced without the screen flashing a skeleton. */
  const revalidation = useRevalidation();
  useEffect(() => {
    if (!askable) return;
    const controller = new AbortController();
    let cancelled = false;

    void (async () => {
      try {
        const row = await api.get(id, controller.signal);
        if (!cancelled) setFetched({ id, nonce, row, error: null });
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError")
          return;
        if (!cancelled) {
          setFetched({
            id,
            nonce,
            row: null,
            error: error instanceof ApiError ? error : null,
          });
        }
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [id, nonce, askable, revalidation]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);

  if (active && !askable) {
    return {
      employee: null,
      missing: [],
      archived: false,
      managerName: null,
      loading: false,
      error: null,
      connected: true,
      notFound: true,
      demoId: true,
      forbidden: false,
      reload,
    };
  }

  if (!active) {
    const employee = local.get(id) ?? null;
    const manager = employee?.managerId
      ? local.get(employee.managerId)
      : undefined;
    return {
      employee,
      missing: employee ? missingForPayroll(employee) : [],
      archived: local.isArchived(id),
      managerName: manager ? `${manager.firstName} ${manager.lastName}` : null,
      loading: false,
      error: null,
      connected: false,
      notFound: employee === null,
      demoId: false,
      forbidden: false,
      reload,
    };
  }

  const matched =
    fetched !== null && fetched.id === id && fetched.nonce === nonce;
  const row = matched ? fetched.row : null;
  const error = matched ? fetched.error : null;

  return {
    employee: row ? toEmployee(row) : null,
    missing: row?.missingForPayroll ?? [],
    archived: row?.archived ?? false,
    managerName: row?.managerName ?? null,
    loading: !matched,
    error,
    connected: true,
    notFound: error?.status === 404,
    demoId: false,
    forbidden: error?.status === 403,
    reload,
  };
}

/**
 * What a screen may change about somebody.
 *
 * `Employee` plus the two ids the record has but the display type does not.
 * `Employee.department` is a name because that is what a table cell shows;
 * assigning somebody to a department is a different act and needs the id.
 */
export type EmployeePatch = Partial<Employee> & {
  departmentId?: string;
  workLocationId?: string;
  /**
   * Email them an invitation to their portal, on create.
   *
   * An instruction rather than a field on the record — the API peels it off
   * before the employee is written, and it means nothing on an update, where
   * re-sending is `/invites` own resend. Here rather than on `Employee`
   * because the type is what a screen may *change* about somebody, and this
   * changes nothing about them.
   */
  invite?: boolean;
};

/**
 * Mutations, routed to whichever source is live.
 *
 * The API takes kobo and the frontend's `Employee` is in naira, so the
 * conversion happens here — the same boundary rule as `endpoints.ts`.
 */
export function useEmployeeMutations() {
  const { isConnected } = useSession();
  const timeZone = useOrgTimezone();
  const local = useEmployeeStore();

  /**
   * Creates a record, and refuses rather than pretending when there is no API.
   *
   * Demo mode does **not** fall through to the local store here, unlike
   * `update`. `useEmployeeStore.create` mints its own `p-NN` id, and a record
   * with a demo id created while connected would be a person the payroll run
   * cannot see and whose record page 404s in any other browser. The new-starter
   * form calls the local store directly in demo mode, where that is the honest
   * answer and the screen says so.
   *
   * `departmentId` and `managerId` are sent, `department` and `location` are
   * not: they are display names, and zod strips an unknown key rather than
   * refusing it — so a name sent here would look saved and change nothing. The
   * form sends ids from real pickers instead.
   */
  const create = useCallback(
    async (
      draft: Partial<Employee> & {
        firstName: string;
        lastName: string;
        departmentId?: string;
        workLocationId?: string;
        /** Email them an invitation. See `EmployeePatch.invite`. */
        invite?: boolean;
        /** The access the invitation carries. Omitted means the Employee role. */
        accessRoleId?: string;
        /** The Job roles catalogue row somebody chose (U47). */
        jobRoleId?: string;
      },
    ) => {
      if (!isConnected) {
        throw new ApiError(
          0,
          "offline",
          "Creating employees needs the API. Start it and sign in again.",
        );
      }
      const created = await api.create({
        firstName: draft.firstName,
        lastName: draft.lastName,
        jobTitle: draft.jobTitle ?? "Not set",
        startDate: draft.startDate ?? todayIn(timeZone),
        /* Omitted when nobody has agreed a figure. It used to be
           `toKobo(draft.grossMonthly ?? 0)`, which created the person on ₦0 a
           month — a figure the payroll run would then have prorated. */
        ...(draft.grossMonthly == null
          ? {}
          : { grossMonthlyKobo: toKobo(draft.grossMonthly) }),
        ...(draft.dailyRate == null
          ? {}
          : { dailyRateKobo: toKobo(draft.dailyRate) }),
        /* Omitted rather than defaulted to Lagos. `POST /employees` now falls
           back to the *company's* own PAYE state, which is the honest answer
           for a company in Kano — and "Lagos" here was a guess that looked like
           a decision. The API refuses only if the company has no state either,
           and says where to set one. */
        ...(draft.taxState ? { taxState: draft.taxState } : {}),
        ...(draft.middleName ? { middleName: draft.middleName } : {}),
        ...(draft.gender ? { gender: draft.gender } : {}),
        ...(draft.jobRoleId ? { jobRoleId: draft.jobRoleId } : {}),
        ...(draft.email ? { email: draft.email } : {}),
        ...(draft.phone ? { phone: draft.phone } : {}),
        ...(draft.dateOfBirth ? { dateOfBirth: draft.dateOfBirth } : {}),
        ...(draft.bankName ? { bankName: draft.bankName } : {}),
        ...(draft.bankAccount ? { bankAccount: draft.bankAccount } : {}),
        ...(draft.pensionPin ? { pensionPin: draft.pensionPin } : {}),
        ...(draft.pensionProvider
          ? { pensionProvider: draft.pensionProvider }
          : {}),
        ...(draft.tin ? { tin: draft.tin } : {}),
        ...(draft.nhfNumber ? { nhfNumber: draft.nhfNumber } : {}),
        ...(draft.addressLine ? { addressLine: draft.addressLine } : {}),
        ...(draft.nin ? { nin: draft.nin } : {}),
        ...(draft.stateOfOrigin ? { stateOfOrigin: draft.stateOfOrigin } : {}),
        ...(draft.lgaOfOrigin ? { lgaOfOrigin: draft.lgaOfOrigin } : {}),
        ...(draft.religion ? { religion: draft.religion } : {}),
        /* `!= null` rather than truthiness: zero declared rent is a declaration
           — "I pay none" — and dropping it would leave the person looking
           undeclared to the payroll run that warns about exactly that. */
        ...(draft.annualRentKobo != null
          ? { annualRentKobo: draft.annualRentKobo }
          : {}),
        ...(draft.departmentId ? { departmentId: draft.departmentId } : {}),
        ...(draft.workLocationId
          ? { workLocationId: draft.workLocationId }
          : {}),
        ...(draft.managerId ? { managerId: draft.managerId } : {}),
        ...(draft.canLogin === undefined ? {} : { canLogin: draft.canLogin }),
        /* The form asked for these and they used to be dropped here, so no
           invitation went out and the chosen access was ignored (U15). */
        ...(draft.invite ? { invite: true } : {}),
        ...(draft.accessRoleId ? { accessRoleId: draft.accessRoleId } : {}),
        /* Upper case on the wire, lower case in `Employee` — the same seam as
           `update` below. */
        ...(draft.status ? { status: draft.status.toUpperCase() } : {}),
        ...(draft.employmentType
          ? { employmentType: draft.employmentType.toUpperCase() }
          : {}),
      });
      /* `created.invited` rides on the same response as the record — see
         `ApiCreateInviteOutcome`. Attached onto the mapped `Employee` rather
         than returned alongside it in a tuple, because the one caller that
         reads it (the add-employee wizard) wants exactly this: the record it
         already knew how to use, plus one more fact it can choose to check. */
      return Object.assign(toEmployee(created), { invited: created.invited });
    },
    [isConnected, timeZone],
  );

  const update = useCallback(
    async (id: string, patch: EmployeePatch) => {
      const {
        departmentId,
        workLocationId,
        managerId,
        salaryGradeId,
        ...fields
      } = patch;
      /* Unlike `departmentId`, these two are already ids in both modes — no
         display name stands in for them locally, so the only conversion
         either needs is the same one every nullable id field needs: `""`,
         the picker's "not one of these", crosses as `null`. */
      const normalizedManagerId =
        managerId === undefined
          ? undefined
          : managerId === ""
            ? null
            : managerId;
      const normalizedSalaryGradeId =
        salaryGradeId === undefined
          ? undefined
          : salaryGradeId === ""
            ? null
            : salaryGradeId;

      if (!isConnected) {
        /* The local store holds display names, so an id has to be resolved to
           one before it can be written. Both were dropped here once, with a
           comment saying an id means nothing to the local store — true, and
           the consequence was a picker that looked saved and moved nobody.
           `demoDepartmentName` closed that for departments and this comment
           then said `workLocationId` "still has the bug… a different fix";
           `demoWorkLocationName` is that fix, and it lives in
           `store/work-locations.ts` because the locations do.

           Both seams refuse an id they cannot resolve rather than writing a
           blank, so a stale picker option fails loudly instead of quietly
           unassigning somebody. */
        local.update(id, {
          ...fields,
          ...(departmentId === undefined
            ? {}
            : { department: demoDepartmentName(departmentId) }),
          ...(workLocationId === undefined
            ? {}
            : { location: demoWorkLocationName(workLocationId) }),
          ...(normalizedManagerId === undefined
            ? {}
            : { managerId: normalizedManagerId }),
          ...(normalizedSalaryGradeId === undefined
            ? {}
            : { salaryGradeId: normalizedSalaryGradeId }),
        });
        return undefined;
      }

      const {
        grossMonthly,
        dailyRate,
        nextOfKin,
        status,
        employmentType,
        department,
        location,
        pensionPin,
        tin,
        bankAccount,
        nin,
        phone,
        personalEmail,
        ...rest
      } = fields;

      /* `department` and `location` are display names. The API takes ids, and a
         name sent to it is stripped by zod rather than refused — which would
         make an edit look saved and change nothing. So they are dropped here on
         purpose, and a screen that wants to reassign somebody sends
         `departmentId` from a real picker instead. */
      void department;
      void location;

      const updated = await api.update(id, {
        ...rest,
        /* Three states again, same as `grossMonthly` below: absent leaves the
           assignment alone, `""` — the picker's "Not assigned" / "Not set" —
           means withdraw it and has to cross the wire as `null`, because the
           API's schema wants a real UUID or nothing, never an empty string. */
        ...(departmentId === undefined
          ? {}
          : { departmentId: departmentId === "" ? null : departmentId }),
        ...(workLocationId === undefined
          ? {}
          : { workLocationId: workLocationId === "" ? null : workLocationId }),
        ...(normalizedManagerId === undefined
          ? {}
          : { managerId: normalizedManagerId }),
        ...(normalizedSalaryGradeId === undefined
          ? {}
          : { salaryGradeId: normalizedSalaryGradeId }),
        /* Same shape again: each of these is format-checked when present — an
           RSA PIN, a TIN, a NUBAN account, a NIN, a phone number — so `""`
           fails that check instead of clearing the field, and only `null` does. */
        ...(pensionPin === undefined
          ? {}
          : { pensionPin: pensionPin === "" ? null : pensionPin }),
        ...(tin === undefined ? {} : { tin: tin === "" ? null : tin }),
        ...(bankAccount === undefined
          ? {}
          : { bankAccount: bankAccount === "" ? null : bankAccount }),
        ...(nin === undefined ? {} : { nin: nin === "" ? null : nin }),
        ...(phone === undefined ? {} : { phone: phone === "" ? null : phone }),
        ...(personalEmail === undefined
          ? {}
          : {
              personalEmail:
                personalEmail === "" || personalEmail === null
                  ? null
                  : personalEmail,
            }),
        /* The enums are upper case on the wire and lower case in `Employee` —
           `toEmployee` lower-cases on the way in, so this is the way back. */
        ...(status ? { status: status.toUpperCase() } : {}),
        ...(employmentType
          ? { employmentType: employmentType.toUpperCase() }
          : {}),
        /* Three states, not interchangeable: absent from the patch leaves the
           figure alone, `null` withdraws it, a number sets it. Same shape as
           the rent declaration. */
        ...(grossMonthly === undefined
          ? {}
          : {
              grossMonthlyKobo:
                grossMonthly === null ? null : toKobo(grossMonthly),
            }),
        ...(dailyRate === undefined
          ? {}
          : {
              dailyRateKobo: dailyRate === null ? null : toKobo(dailyRate),
            }),
        ...(nextOfKin
          ? {
              nextOfKinName: nextOfKin.name,
              nextOfKinRelationship: nextOfKin.relationship,
              nextOfKinPhone: nextOfKin.phone,
            }
          : {}),
      });
      /* Saving a new sign-in address on somebody with no login now invites
         them (see the API's PATCH /employees/:id), and says so in the same
         response. Attached the way `create` does it, so a screen can tell the
         person what was sent instead of leaving them to find out. */
      return Object.assign(toEmployee(updated), { invited: updated.invited });
    },
    [isConnected, local],
  );

  const archive = useCallback(
    async (id: string) => {
      if (!isConnected) {
        local.archive(id);
        return;
      }
      await api.archive(id);
    },
    [isConnected, local],
  );

  const restore = useCallback(
    async (id: string) => {
      if (!isConnected) {
        local.restore(id);
        return;
      }
      await api.restore(id);
    },
    [isConnected, local],
  );

  return { create, update, archive, restore, connected: isConnected };
}

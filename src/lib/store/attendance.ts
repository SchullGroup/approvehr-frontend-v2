"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { BadgeTone } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import {
  attendanceApi,
  type ApiAttendancePolicy,
  type ApiCorrectionRequest,
  type ApiHistoryRow,
  type ApiRosterRow,
  type ApiTimesheetRow,
  type AttendanceStatus,
  type HistoryParams,
  type PolicyBody,
  type RequestCorrectionBody,
} from "@/lib/api/attendance";
import type { ApiRotaCell } from "@/lib/api/shifts";
import { readPosition, type PositionFix } from "@/lib/geolocation";
import {
  ATTENDANCE,
  DEFAULT_POLICY,
  recentWorkingDays,
  type AttendanceEntry,
  type AttendancePolicy,
  type AttendanceStatus as DemoStatus,
} from "@/lib/mock/attendance";
import { usePayrollSettings } from "@/lib/payroll/use-settings";
import { TODAY } from "@/lib/today";
import { formatTime } from "@/lib/time";
import { fullName } from "@/lib/types";
import {
  employedOn,
  firstRecordedDate,
  isHoliday,
  prorationFor,
  rosterFor,
  timesheet as localTimesheet,
} from "@/lib/workflows/attendance";
import { useEmployeeStore } from "./employees";
import { useLeaveStore } from "./leave";
import { createPersistedState, patched } from "./persisted";
import { useRota } from "./shifts";
import { useOrgTimezone, useSession } from "./session";
import { useRevalidation } from "@/lib/revalidate";
import { useCan } from "@/lib/permissions";
import { createSharedResource } from "@/lib/shared-resource";
import { employees as employeesApi } from "@/lib/api/endpoints";

/**
 * Clock-ins, clock-outs and the attendance policy.
 *
 * Two halves, and the split is the point:
 *
 * 1. **`useAttendanceStore`** — the localStorage store. Sparse patches over the
 *    seed, whole new records for anything raised here, hydration-safe via
 *    `createPersistedState`. This is what the demo runs on, and
 *    `components/portal/shell.tsx` reads it for the sidebar badge.
 * 2. **`useAttendanceRoster` / `useAttendanceTimesheet` / `useAttendanceMutations`
 *    / `useWorkLocations`** — the hooks a screen actually calls. Each picks its
 *    source: the API when connected, the store above when not. The screen does
 *    not know which it got, the same way `employees-api.ts` works.
 *
 * The policy lives in the store rather than in a constant for the reason
 * `workingDaysPerMonth` does in payroll settings: an office shift and a site
 * shift are different, and a product that hardcodes 09:00 has quietly decided
 * which kind of company it is for.
 */

type AttendanceState = {
  overrides: Record<string, Partial<AttendanceEntry>>;
  created: AttendanceEntry[];
  /** Sparse patch over DEFAULT_POLICY, so a new policy field is picked up. */
  policy: Partial<AttendancePolicy>;
};

const EMPTY: AttendanceState = { overrides: {}, created: [], policy: {} };

const store = createPersistedState<AttendanceState>({
  key: "approvehr.attendance.store",
  empty: EMPTY,
  version: 1,
});

/**
 * The wall-clock time of day, with the date pinned to the demo's TODAY.
 *
 * The seed dataset is a fixed snapshot, so the date has to be fixed too — but
 * the *time* is real, because clocking in at whatever time it happens to be is
 * the entire behaviour being demonstrated. Pinning both would mean every
 * clock-in landed at the same minute.
 *
 * Real, and in the company's zone: somebody travelling clocks in at 09:00
 * their own time, and the timesheet has to record the company's 09:00, not
 * theirs. `formatTime` already renders `HH:MM` in a given zone, so this is
 * that rather than a second hand-rolled clock reading `getHours()`/
 * `getMinutes()` off the browser's own idea of the time.
 */
export function nowTime(timeZone: string): string {
  return formatTime(new Date(), timeZone); // reads-the-clock: straight into formatTime with timeZone
}

const entryId = (employeeId: string, date: string) =>
  `att-${employeeId}-${date}`;

/* ==========================================================================
 * A clock event invalidates every attendance read on screen
 * ======================================================================== */

/**
 * Clocking in or out changes what four separate reads would answer, and until
 * this existed each **call site** was expected to know which ones.
 *
 * It did not work, because there are two places to clock from and they had
 * different lists. `ClockMenu` lives in the top bar on every screen and
 * reloaded the shell's roster and nothing else. `MyClockCard` reloaded its own
 * roster and called `onRecorded`, which on `/people/attendance` reloaded the
 * roster and the 15-day timesheet — but not "Your day-by-day record" or the
 * corrections beside it, because that panel takes no props and fetches for
 * itself. So clocking in left your own record showing yesterday until you
 * reloaded the page, and clocking in from the navbar left the whole screen
 * stale.
 *
 * The fix is not a longer list at each call site — that is the thing that was
 * already wrong, and the next panel added to this screen would be stale again.
 * The mutation announces, and every attendance read listens. A call site cannot
 * forget a panel it has never heard of.
 *
 * Shaped on `lib/revalidate.ts`, deliberately, and deliberately **not** that
 * module: a window regaining focus is a guess that something somewhere may have
 * changed, and is rate-limited for it. This is a write this browser just made
 * and had confirmed, so it is neither a guess nor frequent — twice a day per
 * person — and it re-asks only the four reads that a clock can actually move,
 * rather than every store in the app.
 */
let clockGeneration = 0;
const clockListeners = new Set<() => void>();

/** Called after a clock, an undo or a correction the server accepted. */
export function announceClock(): void {
  clockGeneration += 1;
  for (const listener of clockListeners) listener();
}

function subscribeClock(listener: () => void): () => void {
  clockListeners.add(listener);
  return () => {
    clockListeners.delete(listener);
  };
}

const clockSnapshot = () => clockGeneration;
/* The server has no clock events, and starting both sides at the same number
   is what keeps this out of hydration. */
const clockServerSnapshot = () => 0;

/**
 * The number that goes up on every clock event.
 *
 * Put it in a fetch effect's dependency list, never in the key a hook compares
 * during render to decide `loading` — same rule as `useRevalidation`. The
 * effect refires, the answer replaces the old one when it lands, and the panel
 * never flashes a skeleton over a row it is already showing.
 */
export function useClockGeneration(): number {
  return useSyncExternalStore(
    subscribeClock,
    clockSnapshot,
    clockServerSnapshot,
  );
}

/* -------------------------------------------------------------------------- */
/* Where you clocked in last                                                  */
/* -------------------------------------------------------------------------- */

/**
 * The location a clock-in defaults to: the one this person used last.
 *
 * Both widgets defaulted to `locations[0]` — whatever the API happened to list
 * first, which is a fact about the company's location table and never about the
 * person clocking. In a five-branch company everybody but the staff of one
 * branch re-picked theirs twice a day, and forgetting is not merely a mispress:
 * `clockIn` judges the geofence of the location it is handed, so the wrong one
 * is either a refusal at the door or a day recorded against a site they were
 * never at.
 *
 * ## Why this is captured rather than read back
 *
 * There is nowhere to read it from. `ApiRosterRow.workLocation` and
 * `ApiHistoryRow.workLocation` are both the already-resolved **name** — the
 * roster row says "There is no id on this row" in as many words — and a name
 * cannot be handed to `clockIn`. The id exists in exactly one place,
 * `ApiClockResult.workLocation.id`, which is the server's own resolution of
 * what it actually recorded rather than what the widget asked for. So it is
 * taken there, at the one choke point both widgets already go through.
 *
 * Per browser, which is the honest limit and the right trade. This is a
 * preselected dropdown, not a claim about anybody's data: getting it wrong
 * costs one click, and the alternative is a column, a migration and a write on
 * every clock-in to save that click. If it ever should follow somebody between
 * devices, the fix is a field on the employee, not a bigger cache here.
 *
 * Keyed by employee. A demo browser switches personas, and a shared terminal in
 * a factory office is exactly where two people clock from one machine.
 */
type LastLocationState = { byEmployee: Record<string, string> };

const lastLocationStore = createPersistedState<LastLocationState>({
  key: "approvehr.attendance.last-location.store",
  empty: { byEmployee: {} },
});

/**
 * Record where a clock-in was accepted. Called after the server confirms.
 *
 * A null location is not recorded, and must not be: null means the company
 * runs no locations, or this person has none assigned, and writing it would
 * turn "no opinion" into a remembered choice of nothing.
 */
function rememberClockLocation(
  employeeId: string,
  locationId: string | null | undefined,
): void {
  if (!employeeId || !locationId) return;
  /* `current()`, never `read()`. Nothing on the screens that write this
     subscribes to the store, so `read()` would compute the write from the seed
     and drop what this browser already had — the defect `store/persisted.ts`
     documents at length. */
  const state = lastLocationStore.current();
  if (state.byEmployee[employeeId] === locationId) return;
  lastLocationStore.commit({
    byEmployee: { ...state.byEmployee, [employeeId]: locationId },
  });
}

/** Where this person clocked in last, or null if they never have here. */
export function useLastClockLocation(): string | null {
  const { actingId } = useSession();
  const state = useSyncExternalStore(
    lastLocationStore.subscribe,
    lastLocationStore.read,
    lastLocationStore.getServerSnapshot,
  );
  return state.byEmployee[actingId] ?? null;
}

/**
 * Which location a clock widget shows, written once rather than in both.
 *
 * `picked` wins: it is this visit's explicit choice and nothing should move
 * under somebody who has just chosen. Then the remembered one — but only while
 * it is still on the list. A location can be archived or switched off, and
 * preselecting an id the dropdown no longer offers renders a `<select>` with
 * nothing showing, which reads as the widget being broken rather than as the
 * branch being closed. Then the first, which is where both widgets began.
 */
export function defaultClockLocationId(
  locations: readonly { id: string }[],
  remembered: string | null,
  picked: string | null,
  /**
   * The person's own work location, from their record. Before the first in
   * the list (UAT 23 Nov, U27: SELF-4): every employee was offered the first
   * office alphabetically, and refused "81 km from Abeokuta" at their own desk.
   */
  home: string | null = null,
): string {
  if (picked) return picked;
  if (remembered && locations.some((one) => one.id === remembered))
    return remembered;
  if (home && locations.some((one) => one.id === home)) return home;
  return locations[0]?.id ?? "";
}

/** Each person's own work location id, read once per session and shared. */
const homeLocations = createSharedResource<string | null>(async (employeeId) =>
  employeeId
    ? ((await employeesApi.get(employeeId)).workLocationId ?? null)
    : null,
);

/**
 * The signed-in person's own work location id, or null while it is not known
 * (or they have none). Connected only: the demo has no ids to match.
 */
export function useHomeLocationId(): string | null {
  const { isConnected, employeeId } = useSession();
  return (
    homeLocations.use(isConnected && employeeId ? employeeId : null) ?? null
  );
}

/**
 * The sentence a geofence refusal ends with: the nearest other office, by name,
 * where the device was when it was refused. Null when there was no position or
 * no other office has a point on the map.
 */
export function nearestOfficeLine(
  error: unknown,
  locations: readonly {
    id: string;
    name: string;
    latitude: number | null;
    longitude: number | null;
  }[],
  refusedId: string | null,
): string | null {
  const at = (error as { position?: PositionFix } | null)?.position;
  if (!at) return null;
  const nearest = nearestLocation(locations, at, refusedId);
  return nearest
    ? `The nearest office is ${nearest.location.name}. Choose it under Where and clock in again.`
    : null;
}

/**
 * The office nearest to where the device is, among those with a point on the
 * map, other than the one that just refused. For a refusal to name where the
 * clock-in would have been accepted (U27). Null when none has a point.
 */
export function nearestLocation<
  L extends {
    id: string;
    name: string;
    latitude: number | null;
    longitude: number | null;
  },
>(
  locations: readonly L[],
  at: { latitude: number; longitude: number },
  except: string | null,
): { location: L; metres: number } | null {
  let best: { location: L; metres: number } | null = null;
  for (const location of locations) {
    if (location.id === except) continue;
    if (location.latitude === null || location.longitude === null) continue;
    const metres = distanceMetres(at, {
      latitude: location.latitude,
      longitude: location.longitude,
    });
    if (best === null || metres < best.metres) best = { location, metres };
  }
  return best;
}

/** Great-circle distance, in metres. */
function distanceMetres(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLon = rad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.latitude)) *
      Math.cos(rad(b.latitude)) *
      Math.sin(dLon / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

export function useAttendanceStore() {
  const state = useSyncExternalStore(
    store.subscribe,
    store.read,
    store.getServerSnapshot,
  );
  const timeZone = useOrgTimezone();

  /* Memoised on `state.policy`, which useSyncExternalStore already keeps
     stable across renders that change nothing — an unmemoised copy here is a
     fresh reference every render, and useAttendancePolicy's demoPolicy below
     composes over this value, so that breaks too. */
  const policy: AttendancePolicy = useMemo(
    () => ({ ...DEFAULT_POLICY, ...state.policy }),
    [state.policy],
  );

  const entries: AttendanceEntry[] = [
    ...ATTENDANCE.map((e) => patched(e, state.overrides)),
    ...state.created.map((e) => patched(e, state.overrides)),
  ];

  /** Write a patch, creating the day's entry if it does not exist yet. */
  const upsert = useCallback(
    (employeeId: string, date: string, patch: Partial<AttendanceEntry>) => {
      const s = store.current();
      const id = entryId(employeeId, date);
      const exists =
        ATTENDANCE.some((e) => e.id === id) ||
        s.created.some((e) => e.id === id);

      if (exists) {
        store.commit({
          ...s,
          overrides: { ...s.overrides, [id]: { ...s.overrides[id], ...patch } },
        });
        return;
      }
      store.commit({
        ...s,
        created: [...s.created, { id, employeeId, date, ...patch }],
      });
    },
    [],
  );

  const clockIn = useCallback(
    (
      employeeId: string,
      locationId: string,
      at = nowTime(timeZone),
      date = TODAY,
    ) => {
      upsert(employeeId, date, { clockIn: at, locationId });
    },
    [upsert, timeZone],
  );

  const clockOut = useCallback(
    (employeeId: string, at = nowTime(timeZone), date = TODAY) => {
      upsert(employeeId, date, { clockOut: at });
    },
    [upsert, timeZone],
  );

  /**
   * An HR correction. Requires a note, because a timesheet that payroll pays
   * against must never change without a reason attached — that is the whole
   * argument for keeping attendance and payroll in one system.
   */
  const correct = useCallback(
    (
      employeeId: string,
      date: string,
      patch: Pick<AttendanceEntry, "clockIn" | "clockOut" | "locationId">,
      note: string,
    ) => {
      upsert(employeeId, date, { ...patch, note });
    },
    [upsert],
  );

  const setPolicy = useCallback((patch: Partial<AttendancePolicy>) => {
    const s = store.current();
    store.commit({ ...s, policy: { ...s.policy, ...patch } });
  }, []);

  const resetAll = useCallback(() => store.reset(), []);

  return {
    entries,
    policy,
    setPolicy,
    forDate: (date: string) => entries.filter((e) => e.date === date),
    forEmployee: (employeeId: string) =>
      entries.filter((e) => e.employeeId === employeeId),
    entryFor: (employeeId: string, date: string) =>
      entries.find((e) => e.employeeId === employeeId && e.date === date),
    clockIn,
    clockOut,
    correct,
    resetAll,
  };
}

/* ========================================================================== */
/*  The API-or-demo layer                                                     */
/* ========================================================================== */

/**
 * Which source a screen is looking at, so it can badge itself honestly.
 *
 * The shell already shows the mode; this is here for the few places where the
 * *behaviour* differs and a screen has to say so — the demo's rota does not
 * prorate a demo payslip, because there are no demo runs.
 */
export type AttendanceSource = "api" | "demo";

/** What a status is called on screen. The server picks the value; this names it. */
export const STATUS_LABEL: Record<AttendanceStatus, string> = {
  PRESENT: "In",
  LATE: "Late",
  ABSENT: "Not clocked in",
  ON_LEAVE: "On leave",
  HOLIDAY: "Public holiday",
  REST_DAY: "Rest day",
};

export const STATUS_TONE: Record<AttendanceStatus, BadgeTone> = {
  PRESENT: "success",
  LATE: "warning",
  ABSENT: "danger",
  ON_LEAVE: "info",
  HOLIDAY: "accent",
  REST_DAY: "neutral",
};

/**
 * The demo's own status values, mapped onto the wire's.
 *
 * One vocabulary reaches the screen, so the JSX has no idea which mode it is
 * rendering. The demo's `rosterFor` resolves these in the same order the API
 * does — holiday, rest day, approved leave, no clock-in, late or present — and
 * that order is the product decision rather than an implementation detail. If
 * one of the two ever moves, they both move.
 */
const DEMO_STATUS: Record<DemoStatus, AttendanceStatus> = {
  present: "PRESENT",
  late: "LATE",
  absent: "ABSENT",
  on_leave: "ON_LEAVE",
  holiday: "HOLIDAY",
  rest_day: "REST_DAY",
};

/**
 * The demo policy in the wire's shape.
 *
 * The weekday numbering is converted, not copied. The demo policy uses
 * JavaScript's `getUTCDay` where Sunday is 0; the API uses ISO weekdays where
 * Monday is 1 and Sunday is 7. Handing one to the other silently shifts
 * everybody's working week by a day.
 */
function toApiPolicy(policy: AttendancePolicy): ApiAttendancePolicy {
  return {
    id: "demo-policy",
    shiftStart: policy.shiftStart,
    shiftEnd: policy.shiftEnd,
    graceMinutes: policy.graceMinutes,
    workingWeekdays: policy.workingWeekdays.map((day) => (day === 0 ? 7 : day)),
    selfServiceClockIn: policy.selfServiceClockIn,
  };
}

/** The inverse of `toApiPolicy`'s weekday conversion, for writing a patch
 * that arrived in the API's numbering back into the demo store's own. */
function fromApiWeekday(day: number): number {
  return day === 7 ? 0 : day;
}

/* ------------------------------------------------------------------- roster */

export type RosterState = {
  /** The date these rows describe. From the server when connected. */
  date: string;
  /**
   * The server's own `HH:MM` at the moment it answered.
   *
   * Needed because attendance times are UTC-rendered throughout, so anything
   * computing an elapsed time from the browser's wall clock is out by the
   * browser's UTC offset — an hour in Lagos. Anchor on this. Demo mode has no
   * server, so it reports the browser's own time, which is the correct answer
   * there: the demo's clock-ins were made by this browser too.
   */
  time: string;
  /** Null only while the first connected request is in flight. */
  policy: ApiAttendancePolicy | null;
  /** Exceptions first. Never re-sort by status — that ordering is the point. */
  rows: ApiRosterRow[];
  /**
   * Clock-ins on file for the day. Zero is a presence check, not a count.
   *
   * With `tracked` below, this is how a screen showing a **past** day tells
   * "nobody clocked in" from "we have no record for that day". Those are
   * different claims, and rendering the first when the second is true is the
   * mistake that prorated everybody to ₦0.
   */
  recorded: number;
  /**
   * Whether attendance was being recorded at all by this date.
   *
   * False before the company's first clock-in ever. The rows still carry their
   * statuses — nothing suppresses one, because that would be a second opinion
   * about the day in a second place — so it is the screen that has to decline to
   * render a wall of absences it has been told not to believe.
   */
  tracked: boolean;
  /**
   * The caller's most recent earlier day with a clock-in and no clock-out.
   * See `ApiRoster.earlierOpen`. Always `null` in demo mode, which has no
   * server to say so, and while the first answer is in flight.
   */
  earlierOpen: { date: string; clockIn: string } | null;
  /** The reader is not a member of staff, so they are not asked to clock in. */
  callerNotStaff?: boolean;
  loading: boolean;
  error: ApiError | null;
  source: AttendanceSource;
  reload: () => void;
};

/**
 * One row per employee for a day, from whichever source is live.
 *
 * **Connected, the status is the server's and is never recomputed here.** It is
 * resolved in one place — `attendance/service.ts` — in the same order
 * `payroll/assemble.ts` resolves unpaid days, so the timesheet and the payslip
 * cannot disagree about a Tuesday. A second implementation in the browser is
 * exactly how they would.
 *
 * Demo mode has no server to ask, so `rosterFor` in `lib/workflows/attendance.ts`
 * answers instead. That file is the demo's copy of the same precedence, and the
 * comment above `DEMO_STATUS` is the standing note that the two move together.
 */
/**
 * One request for a day however many parts of the page ask for it at the same moment.
 *
 * The menu and the clock card both read today, so every page a member of staff opened asked twice.
 * Shared only while it is in flight and only between readers who have seen the same clock-ins:
 * after one, an answer already on its way is from before it.
 */
const asking = new Map<string, ReturnType<typeof attendanceApi.roster>>();
function rosterOnce(date: string | undefined, seen: string) {
  const key = `${date ?? ""}|${seen}`;
  const already = asking.get(key);
  if (already) return already;
  const request = attendanceApi.roster(date);
  asking.set(key, request);
  const done = () => asking.delete(key);
  request.then(done, done);
  return request;
}

/**
 * `enabled` exists so a screen can decline to ask a question it already knows
 * the answer to.
 *
 * An account with no employee record and no company-attendance permission gets
 * a 403 from every attendance read, carrying one correct sentence from
 * `attendance/router.ts#attendanceScope`. `/people/attendance` made three such
 * reads and rendered that sentence three times in three red callouts, which
 * reads as a product that is broken rather than a screen that has nothing for
 * you. Both facts are known on this side before any request, so the screen
 * passes `enabled: false` and says it once itself.
 *
 * Disabled is **quiet, not failed**: no request, and `error` stays null. A
 * disabled read that reported an error would put the callout straight back.
 */
export function useAttendanceRoster(
  date?: string,
  enabled = true,
): RosterState {
  const { isConnected, employeeId } = useSession();
  const timeZone = useOrgTimezone();
  const local = useAttendanceStore();
  const { directory, get: personById } = useEmployeeStore();
  const leave = useLeaveStore();

  const [tick, setTick] = useState(0);
  const [fetched, setFetched] = useState<{
    key: string;
    date: string;
    /** The server's clock when it answered. See `RosterState.time`. */
    time: string;
    policy: ApiAttendancePolicy | null;
    rows: ApiRosterRow[];
    recorded: number;
    tracked: boolean;
    earlierOpen: { date: string; clockIn: string } | null;
    callerNotStaff: boolean;
    error: ApiError | null;
  } | null>(null);

  /* Bumped when the organisation's day turns over under a window that has
     been left open. In the fetch effect's dependency list and **not** in
     `key`, for the reason `revalidation` is not: the answer is replaced when
     it lands, and nothing flashes a skeleton over a card somebody is reading. */
  const [rolled, setRolled] = useState(0);

  const key = `${date ?? ""}|${tick}`;

  /* A date change while a request is in flight must not be overwritten by the
     older answer. The key comparison below handles a stale *render*; this
     handles a stale *response*. */
  const latest = useRef(0);

  /* Re-ask when somebody comes back to the window. Not in the key below,
     so the answer is replaced without the screen flashing a skeleton. */
  const revalidation = useRevalidation();
  const clocked = useClockGeneration();
  useEffect(() => {
    if (!isConnected || !enabled) return;
    const ticket = latest.current + 1;
    latest.current = ticket;
    let cancelled = false;
    void (async () => {
      try {
        const roster = await rosterOnce(
          date,
          [employeeId, key, clocked, revalidation, rolled].join("|"),
        );
        if (!cancelled && ticket === latest.current) {
          setFetched({
            key,
            date: roster.date,
            time: roster.time,
            policy: roster.policy,
            rows: roster.rows,
            recorded: roster.recorded,
            tracked: roster.tracked,
            earlierOpen: roster.earlierOpen ?? null,
            callerNotStaff: roster.callerNotStaff ?? false,
            error: null,
          });
        }
      } catch (error) {
        if (!cancelled && ticket === latest.current) {
          setFetched({
            key,
            date: date ?? "",
            /* A failed read has no server clock either. Empty, so the timer
               renders nothing rather than anchoring on the browser's. */
            time: "",
            policy: null,
            rows: [],
            recorded: 0,
            /* A failed read knows nothing, and "not tracked" is the reading that
               claims nothing about anybody. The error is what gets rendered. */
            tracked: false,
            earlierOpen: null,
            callerNotStaff: false,
            error: error instanceof ApiError ? error : null,
          });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    isConnected,
    employeeId,
    enabled,
    date,
    key,
    revalidation,
    clocked,
    rolled,
  ]);

  /* Ask again when the day ends.
     ----------------------------
     Nothing else will. There is no polling, and revalidation fires when
     somebody comes back to the window — so a window that stays open and in
     focus overnight keeps the previous day's answer indefinitely, and a timer
     built on it ticks on from a clock-in that is no longer today's.

     Only for a roster of **today** (`date` undefined): a roster of a named day
     does not go stale at midnight. The delay is worked out from the server's
     own `HH:MM`, not the browser's calendar, for the reason `DayTimer` gives,
     and one minute is added because the server's seconds are not known — this
     can land up to a minute after midnight but never before it, which would
     only fetch the same day again. */
  const servedTime =
    fetched !== null && fetched.error === null ? fetched.time : "";
  useEffect(() => {
    if (!isConnected || !enabled || date !== undefined) return;
    const parts = /^(\d{1,2}):(\d{2})$/.exec(servedTime);
    if (!parts) return;
    const minutesIn = Number(parts[1]) * 60 + Number(parts[2]);
    const id = setTimeout(
      () => setRolled((n) => n + 1),
      (1440 - minutesIn + 1) * 60_000,
    );
    return () => clearTimeout(id);
  }, [isConnected, enabled, date, servedTime]);

  const reload = useCallback(() => setTick((t) => t + 1), []);

  /* Derived by comparing the key during render rather than cleared in an
     effect, which would be a synchronous setState and a cascaded render. */
  const matched = fetched !== null && fetched.key === key;

  if (!isConnected) {
    const on = date ?? TODAY;
    const rows: ApiRosterRow[] = rosterFor({
      date: on,
      /* Employed on the day, not merely on the payroll now. Asked for TODAY this
         is everybody; asked for a day in July it drops the two people the seed
         has starting in August, who were not absent then — they were not there.
         The API's `roster()` narrows the same way, in its `where`. */
      employees: directory.filter((employee) => employedOn(employee, on)),
      entries: local.entries,
      leaveRequests: leave.requests,
      policy: local.policy,
    }).map((row) => ({
      employeeId: row.employee.id,
      employeeName: fullName(row.employee),
      jobTitle: row.employee.jobTitle,
      status: DEMO_STATUS[row.status],
      clockIn: row.entry?.clockIn ?? null,
      clockOut: row.entry?.clockOut ?? null,
      lateByMinutes: row.lateBy,
      earlyByMinutes: row.earlyBy,
      workLocation: row.locationName ?? null,
      leave: row.leave
        ? { id: row.leave.id, type: row.leave.type, endDate: row.leave.to }
        : null,
      anomaly: row.anomaly ?? null,
      correctionNote: row.entry?.note ?? null,
      /* The demo has one set of company hours and no night shifts, so every
         row is a day-shift row. */
      overnight: false,
      startedOn: null,
    }));

    /* The demo's own boundary, from the seed rather than from a server: the
       earliest day anybody clocked in. Before it the demo has no records, and a
       screen must say that rather than badge ten people as no-shows. */
    const firstRecorded = firstRecordedDate(local.entries);

    return {
      date: on,
      /* No server to ask offline, so this reads the clock locally — but the
         company's zone, not the browser's, via the same `nowTime` a clock-in
         defaults through above: the demo's clock-ins are recorded in the
         company's time, and a live "now" reading the browser's would disagree
         with the entries it sits beside for any reader outside that zone. */
      time: nowTime(timeZone),
      policy: toApiPolicy(local.policy),
      rows,
      recorded: local.forDate(on).filter((entry) => entry.clockIn).length,
      tracked: firstRecorded !== null && on >= firstRecorded,
      earlierOpen: null,
      callerNotStaff:
        employeeId !== null && personById(employeeId)?.notStaff === true,
      loading: false,
      error: null,
      source: "demo",
      reload,
    };
  }

  return {
    date: matched ? fetched.date : (date ?? ""),
    /* Empty until the server has answered — the timer that reads it renders
       nothing rather than anchoring on a guess. */
    time: matched ? fetched.time : "",
    policy: matched ? fetched.policy : null,
    rows: matched ? fetched.rows : [],
    recorded: matched ? fetched.recorded : 0,
    tracked: matched ? fetched.tracked : false,
    earlierOpen: matched ? fetched.earlierOpen : null,
    callerNotStaff: matched ? fetched.callerNotStaff : false,
    loading: !matched,
    error: matched ? fetched.error : null,
    source: "api",
    reload,
  };
}

/* --------------------------------------------------------------- history */

export type HistoryState = {
  employeeId: string;
  from: string;
  to: string;
  /** Newest first. See `ApiHistory.rows` for what a day before the
      organisation's tracked boundary, or one still ahead, does — it is not
      in this list at all. */
  rows: ApiHistoryRow[];
  loading: boolean;
  error: ApiError | null;
  source: AttendanceSource;
  reload: () => void;
};

/** One ISO date, `days` after another. Negative goes backwards. */
function shiftDate(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Every ISO date from `from` to `to`, inclusive, ascending. */
function eachDate(from: string, to: string): string[] {
  const dates: string[] = [];
  let cursor = from;
  while (cursor <= to) {
    dates.push(cursor);
    cursor = shiftDate(cursor, 1);
  }
  return dates;
}

/**
 * One person's own day-by-day record, from whichever source is live.
 *
 * The demo answer walks the same days the API's `history()` does, resolving
 * each through `rosterFor` — the demo's copy of the one precedence order —
 * filtered to a single employee. Same discipline as `useAttendanceRoster`:
 * a day before the organisation's first-ever clock-in, or one still ahead,
 * is skipped rather than reported ABSENT.
 */
export function useAttendanceHistory(params: HistoryParams = {}): HistoryState {
  const { isConnected, actingId } = useSession();
  const local = useAttendanceStore();
  const { directory } = useEmployeeStore();
  const leave = useLeaveStore();

  const targetId = params.employeeId ?? actingId;

  const [tick, setTick] = useState(0);
  const [fetched, setFetched] = useState<{
    key: string;
    employeeId: string;
    from: string;
    to: string;
    rows: ApiHistoryRow[];
    error: ApiError | null;
  } | null>(null);

  const key = `${targetId}|${params.from ?? ""}|${params.to ?? ""}|${params.status ?? ""}|${tick}`;
  const latest = useRef(0);

  const revalidation = useRevalidation();
  const clocked = useClockGeneration();
  useEffect(() => {
    if (!isConnected) return;
    const ticket = latest.current + 1;
    latest.current = ticket;
    let cancelled = false;
    const controller = new AbortController();
    void (async () => {
      try {
        const history = await attendanceApi.history(params, controller.signal);
        if (!cancelled && ticket === latest.current) {
          setFetched({ key, ...history, error: null });
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError")
          return;
        if (!cancelled && ticket === latest.current) {
          setFetched({
            key,
            employeeId: targetId,
            from: params.from ?? "",
            to: params.to ?? "",
            rows: [],
            error: error instanceof ApiError ? error : null,
          });
        }
      }
    })();
    return () => {
      cancelled = true;
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `params` is a fresh object every render; `key` already carries every primitive field it contributes.
  }, [isConnected, key, revalidation, clocked]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  const matched = fetched !== null && fetched.key === key;

  if (!isConnected) {
    const employee = directory.find((e) => e.id === targetId);
    const to = params.to ?? TODAY;
    const from = params.from ?? shiftDate(to, -29);
    const firstRecorded = firstRecordedDate(local.entries);

    const rows: ApiHistoryRow[] = [];
    if (employee) {
      for (const date of eachDate(from, to)) {
        if (date > TODAY) continue;
        if (firstRecorded === null || date < firstRecorded) continue;

        const [row] = rosterFor({
          date,
          employees: [employee],
          entries: local.entries,
          leaveRequests: leave.requests,
          policy: local.policy,
        });
        if (!row) continue;

        const status = DEMO_STATUS[row.status];
        if (params.status === "EARLY" && row.earlyBy === 0) continue;
        if (
          params.status !== undefined &&
          params.status !== "EARLY" &&
          params.status !== status
        ) {
          continue;
        }

        rows.push({
          date,
          status,
          clockIn: row.entry?.clockIn ?? null,
          clockOut: row.entry?.clockOut ?? null,
          lateByMinutes: row.lateBy,
          earlyByMinutes: row.earlyBy,
          workLocation: row.locationName ?? null,
          leave: row.leave ? { id: row.leave.id, type: row.leave.type } : null,
          correctionNote: row.entry?.note ?? null,
        });
      }
      rows.reverse();
    }

    return {
      employeeId: targetId,
      from,
      to,
      rows,
      loading: false,
      error: null,
      source: "demo",
      reload,
    };
  }

  return {
    employeeId: matched ? fetched.employeeId : targetId,
    from: matched ? fetched.from : (params.from ?? ""),
    to: matched ? fetched.to : (params.to ?? ""),
    rows: matched ? fetched.rows : [],
    loading: !matched,
    error: matched ? fetched.error : null,
    source: "api",
    reload,
  };
}

/** Thrown by every demo refusal in this file, so a screen shows one message shape. */
function offline(message: string): never {
  throw new ApiError(0, "offline", message);
}

const CORRECTIONS_OFFLINE =
  "Attendance corrections need the API: HR reads and decides what you " +
  "raise here, and a request kept only in this browser would never reach " +
  "them.";

export type CorrectionsState = {
  requests: ApiCorrectionRequest[];
  loading: boolean;
  error: ApiError | null;
  /** False in demo mode — see `CORRECTIONS_OFFLINE`. */
  available: boolean;
  reload: () => void;
};

/** Your own pending or recently-decided correction requests. */
export function useMyCorrections(): CorrectionsState {
  const { isConnected } = useSession();
  const [tick, setTick] = useState(0);
  const [fetched, setFetched] = useState<{
    key: number;
    requests: ApiCorrectionRequest[];
    error: ApiError | null;
  } | null>(null);

  const revalidation = useRevalidation();
  const clocked = useClockGeneration();
  useEffect(() => {
    if (!isConnected) return;
    let cancelled = false;
    const controller = new AbortController();
    void (async () => {
      try {
        const requests = await attendanceApi.myCorrections(controller.signal);
        if (!cancelled) setFetched({ key: tick, requests, error: null });
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError")
          return;
        if (!cancelled) {
          setFetched({
            key: tick,
            requests: [],
            error: error instanceof ApiError ? error : null,
          });
        }
      }
    })();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [isConnected, tick, revalidation, clocked]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  const matched = fetched !== null && fetched.key === tick;

  return {
    requests: isConnected && matched ? fetched.requests : [],
    loading: isConnected && !matched,
    error: isConnected && matched ? fetched.error : null,
    available: isConnected,
    reload,
  };
}

/**
 * Raising a correction request, and taking one back. No demo simulation for
 * either — see `CORRECTIONS_OFFLINE`.
 *
 * Both announce on the clock bus once the server has accepted them, so every
 * other panel that reads your corrections (the clock card's "You did not clock
 * out" notice is one) shows the new state without a reload.
 */
export function useCorrectionActions() {
  const { isConnected } = useSession();

  return {
    editable: isConnected,
    requestCorrection: useCallback(
      async (body: RequestCorrectionBody): Promise<ApiCorrectionRequest> => {
        if (!isConnected) offline(CORRECTIONS_OFFLINE);
        const sent = await attendanceApi.requestCorrection(body);
        announceClock();
        return sent;
      },
      [isConnected],
    ),
    withdrawCorrection: useCallback(
      async (id: string): Promise<ApiCorrectionRequest> => {
        if (!isConnected) offline(CORRECTIONS_OFFLINE);
        const withdrawn = await attendanceApi.withdrawCorrection(id);
        announceClock();
        return withdrawn;
      },
      [isConnected],
    ),
  };
}

/* -------------------------------------------------------------------- policy */

export type AttendancePolicyState = {
  policy: ApiAttendancePolicy;
  loading: boolean;
  error: string | null;
  saving: boolean;
  editable: boolean;
  source: AttendanceSource;
  save: (patch: PolicyBody) => Promise<ApiAttendancePolicy>;
  reload: () => void;
};

/**
 * The company's shift hours, grace period and working weekdays — read and
 * written on their own, apart from `useAttendanceRoster`, which only ever
 * reads the policy embedded in a roster response and has no reason to write
 * it back.
 *
 * Shaped after `useOvertimePolicy` (`lib/store/overtime.ts`): a fetch-on-mount
 * for connected mode, the demo store for offline, and `save` re-reading rather
 * than trusting its own patch, because the API decides what it actually stored.
 *
 * `MANAGE_SETTINGS`, not `MANAGE_PAY_STRUCTURE` — this is when people are
 * expected at work, not what they are paid for it, and `updatePolicy` on the
 * API gates on the same permission.
 */
export function useAttendancePolicy(): AttendancePolicyState {
  const { isConnected } = useSession();
  const editable = useCan("MANAGE_SETTINGS");
  const local = useAttendanceStore();

  const [fetched, setFetched] = useState<{
    connected: boolean;
    policy: ApiAttendancePolicy;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [attempt, setAttempt] = useState(0);

  /* Re-ask when somebody comes back to the window. Not in the key below, so
     the answer is replaced without the screen flashing a skeleton. */
  const revalidation = useRevalidation();
  useEffect(() => {
    if (!isConnected) return;
    let cancelled = false;
    const controller = new AbortController();
    void (async () => {
      try {
        const policy = await attendanceApi.policy(controller.signal);
        if (cancelled) return;
        setFetched({ connected: true, policy });
        setError(null);
      } catch (caught) {
        if (cancelled) return;
        if (caught instanceof DOMException && caught.name === "AbortError")
          return;
        setError(
          caught instanceof ApiError
            ? caught.message
            : "Could not read the attendance policy.",
        );
      }
    })();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [isConnected, attempt, revalidation]);

  /* Matches useOvertimePolicy's demoPolicy: memoised so
     AttendancePolicyForm's `edited.from === policy` draft check survives a
     render instead of reverting every edit. */
  const demoPolicy = useMemo(() => toApiPolicy(local.policy), [local.policy]);

  const fromApi = fetched?.connected === true ? fetched.policy : null;
  const policy = isConnected
    ? (fromApi ?? toApiPolicy(DEFAULT_POLICY))
    : demoPolicy;

  const save = useCallback(
    async (patch: PolicyBody): Promise<ApiAttendancePolicy> => {
      setSaving(true);
      try {
        if (!isConnected) {
          /* `patch` arrives in the API's ISO weekday numbering (1=Monday) —
             the shape this whole hook speaks in — and the demo store keeps
             its own 0=Sunday numbering, so a `workingWeekdays` patch is
             converted back rather than written through unchanged. Writing it
             raw would silently rotate every day by one the next time the
             demo read it back through `toApiPolicy`.

             Read back through `store.current()` after committing, the same
             "do not trust your own patch" rule the connected branch follows
             below — `local.policy` is this render's snapshot and would still
             be the pre-save value. */
          const { workingWeekdays, ...rest } = patch;
          store.commit({
            ...store.current(),
            policy: {
              ...store.current().policy,
              ...rest,
              ...(workingWeekdays
                ? { workingWeekdays: workingWeekdays.map(fromApiWeekday) }
                : {}),
            },
          });
          return toApiPolicy({ ...DEFAULT_POLICY, ...store.current().policy });
        }
        await attendanceApi.updatePolicy(patch);
        /* Re-read rather than trust the patch: the API decides what it
           stored, and a screen showing what it sent can disagree with the
           database. */
        const settled = await attendanceApi.policy();
        setFetched({ connected: true, policy: settled });
        return settled;
      } finally {
        setSaving(false);
      }
    },
    [isConnected],
  );

  return {
    policy,
    /* Derived, not tracked: connected with nothing fetched yet *is* loading. */
    loading: isConnected && fromApi === null && error === null,
    error,
    saving,
    editable,
    source: isConnected ? "api" : "demo",
    save,
    reload: useCallback(() => setAttempt((n) => n + 1), []),
  };
}

/* ---------------------------------------------------------------- timesheet */

export type TimesheetState = {
  /** The first working day the window covered. */
  from: string;
  to: string;
  /** Working days in the window, public holidays excluded. */
  workingDays: number;
  rows: ApiTimesheetRow[];
  /**
   * How many rows have something on them, whether or not a filter is applied.
   *
   * Counted before any narrowing, so the figure describes the month rather
   * than the view — a count that shrank when you filtered to exceptions would
   * be reporting the filter back at you.
   */
  withExceptions: number;
  loading: boolean;
  error: ApiError | null;
  source: AttendanceSource;
  reload: () => void;
};

/**
 * Days present, late, on leave and unexplained over the last `days` working days.
 *
 * The proration figure is in **naira** by the time it arrives here — converted
 * at the `lib/api` boundary — and it uses payroll's own `workingDaysPerMonth`,
 * so it is the amount a run would actually withhold rather than a second
 * estimate of it. Demo mode reads the same divisor out of `PayrollSettings`
 * for the same reason.
 *
 * **It is measured against the office week.** Anyone on a rota is measured
 * against their rota by `unpaidDaysFor`, and the two answers differ by most of
 * a month for a four-on-four-off crew — so a screen showing these figures must
 * pair them with `useRotaContext` and say which basis applies.
 */
/**
 * `enabled` exists so a screen can decline to ask a question it already knows
 * the answer to.
 *
 * An account with no employee record and no company-attendance permission gets
 * a 403 from every attendance read, carrying one correct sentence from
 * `attendance/router.ts#attendanceScope`. `/people/attendance` made three such
 * reads and rendered that sentence three times in three red callouts, which
 * reads as a product that is broken rather than a screen that has nothing for
 * you. Both facts are known on this side before any request, so the screen
 * passes `enabled: false` and says it once itself.
 *
 * Disabled is **quiet, not failed**: no request, and `error` stays null. A
 * disabled read that reported an error would put the callout straight back.
 */
export function useAttendanceTimesheet(
  days = 15,
  enabled = true,
): TimesheetState {
  const { isConnected } = useSession();
  const local = useAttendanceStore();
  const { directory } = useEmployeeStore();
  const leave = useLeaveStore();
  const { settings } = usePayrollSettings();

  const [tick, setTick] = useState(0);
  const [fetched, setFetched] = useState<{
    key: string;
    from: string;
    to: string;
    workingDays: number;
    rows: ApiTimesheetRow[];
    /** The API's own count, before any narrowing. */
    withExceptions: number;
    error: ApiError | null;
  } | null>(null);

  const key = `${days}|${tick}`;
  const latest = useRef(0);

  /* Re-ask when somebody comes back to the window. Not in the key below,
     so the answer is replaced without the screen flashing a skeleton. */
  const revalidation = useRevalidation();
  const clocked = useClockGeneration();
  useEffect(() => {
    if (!isConnected || !enabled) return;
    const ticket = latest.current + 1;
    latest.current = ticket;
    let cancelled = false;
    const controller = new AbortController();
    void (async () => {
      try {
        const sheet = await attendanceApi.timesheet(
          { days },
          controller.signal,
        );
        if (!cancelled && ticket === latest.current) {
          setFetched({ key, ...sheet, error: null });
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError")
          return;
        if (!cancelled && ticket === latest.current) {
          setFetched({
            key,
            from: "",
            to: "",
            workingDays: 0,
            withExceptions: 0,
            rows: [],
            error: error instanceof ApiError ? error : null,
          });
        }
      }
    })();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [isConnected, enabled, days, key, revalidation, clocked]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  const matched = fetched !== null && fetched.key === key;

  if (!isConnected) {
    /* The same window `localTimesheet` walks, so the dates in the heading are
       the dates the figures came from. */
    const window = recentWorkingDays(days, local.policy).filter(
      (day) => !isHoliday(day),
    );
    const rows: ApiTimesheetRow[] = localTimesheet({
      employees: directory,
      entries: local.entries,
      leaveRequests: leave.requests,
      policy: local.policy,
      days,
    }).map((row) => ({
      employeeId: row.employee.id,
      employeeName: fullName(row.employee),
      workingDays: row.workingDays,
      daysPresent: row.daysPresent,
      daysLate: row.daysLate,
      daysEarly: row.daysEarly,
      daysOnLeave: row.daysOnLeave,
      daysUnexplained: row.daysAbsent,
      /* The demo's own walk does not compute short hours — it has no shift
         length to measure against — so this is 0 rather than a guess. Zero is
         honest here: nothing was found, not "nothing was looked for", because
         the exceptions list below says which checks actually ran. */
      daysShort: 0,
      exceptions: [
        ...(row.daysLate > 0
          ? [{ code: "LATE", label: "Arrived late", days: row.daysLate }]
          : []),
        ...(row.daysEarly > 0
          ? [{ code: "EARLY_OUT", label: "Early timeout", days: row.daysEarly }]
          : []),
        ...(row.daysAbsent > 0
          ? [
              {
                code: "NO_CLOCK_IN",
                label: "No clock-in",
                days: row.daysAbsent,
              },
            ]
          : []),
      ],
      hours: row.hours,
      proration: {
        unpaidDays: row.daysAbsent,
        workingDaysPerMonth: settings.workingDaysPerMonth,
        /* Null rather than zero: "payroll would withhold ₦0.00" is a claim
           about a salary, and this person has none set. */
        amount:
          row.employee.grossMonthly === null
            ? null
            : prorationFor({
                grossMonthly: row.employee.grossMonthly,
                unpaidDays: row.daysAbsent,
                workingDaysPerMonth: settings.workingDaysPerMonth,
              }).amount,
      },
    }));

    return {
      /* `recentWorkingDays` counts backwards, so the oldest day is last. */
      from: window[window.length - 1] ?? TODAY,
      to: window[0] ?? TODAY,
      workingDays: window.length,
      rows,
      withExceptions: rows.filter((row) => row.exceptions.length > 0).length,
      loading: false,
      error: null,
      source: "demo",
      reload,
    };
  }

  return {
    from: matched ? fetched.from : "",
    to: matched ? fetched.to : "",
    workingDays: matched ? fetched.workingDays : 0,
    rows: matched ? fetched.rows : [],
    /* The API's own count, which it computes before narrowing. Zero while
       nothing has arrived, which reads as "nothing to report yet" beside a
       spinner rather than as a claim about a clean month. */
    withExceptions: matched ? (fetched.withExceptions ?? 0) : 0,
    loading: !matched,
    error: matched ? fetched.error : null,
    source: "api",
    reload,
  };
}

/* ---------------------------------------------------------------- locations */

/**
 * Work locations moved to `lib/store/work-locations.ts`.
 *
 * Same reasoning as the holiday calendar leaving `leave-api.ts`: they shared an
 * API module because they share a router, and they stopped sharing a screen the
 * moment a location became a thing you edit rather than a name you pick. A
 * management surface needs archived rows, a geofence and four writes; a picker
 * needs a name and an id. One hook serving both refreshes two hundred clock-ins
 * to redraw one radius.
 *
 * `useWorkLocations` is re-exported here so nothing that imported it from this
 * module had to change.
 */
export { useWorkLocations, type LocationsState } from "./work-locations";

/**
 * Work schedules and special days live beside the locations, for the same
 * reason: a screen that edits them has no use for two hundred clock-ins. They
 * are connected-only; see `./work-schedules`.
 */
export {
  useSpecialDays,
  useWorkSchedules,
  type SpecialDaysState,
  type WorkSchedulesState,
} from "./work-schedules";

/* ---------------------------------------------------------------- mutations */

/**
 * The two facts `clockIn` needs about where somebody is clocking in.
 *
 * A structural type rather than `ApiWorkLocation`, so the caller can pass a row
 * from either mode's list without the hook depending on the rest of it.
 */
export type ClockInLocation = {
  id: string;
  /** True and the API will check a device position against this location. */
  geofenceEnforced: boolean;
};

/**
 * Clocking in, clocking out, and correcting a record.
 *
 * Connected, `clockIn` and `clockOut` deliberately send **no employee id**: the
 * API reads it off the session. Sending one is an HR action needing
 * `EDIT_RECORDS`, and the id the browser holds is a *user* id in connected mode
 * — passing it where an employee id belongs looks up nothing. Demo mode has no
 * session to read, so it attributes to `actingId`.
 *
 * Every refusal comes back as an `ApiError` with the API's own wording — "Already
 * clocked in at 08:12. Use a correction to change it." Show that, not "failed".
 *
 * ## `clockIn` takes the location, not its id, because of the geofence
 *
 * A location with `geofenceEnforced` is one the API checks a device position
 * against, and it refuses a clock-in that arrives without one. So this hook has
 * to know which kind of location it is being handed *before* the request, to
 * decide whether to ask the browser where it is — and it asks **only** then. A
 * permission prompt whose answer cannot change the outcome is how somebody
 * learns to deny location access for good; see `lib/geolocation.ts`.
 *
 * The position request can fail three distinct ways and throws a `PositionError`
 * carrying which one. That is not an `ApiError`, because no request was made —
 * a screen has to handle both, and `attendance-screen.tsx` shows how.
 */
export function useAttendanceMutations() {
  const { isConnected, actingId } = useSession();
  const local = useAttendanceStore();
  const timeZone = useOrgTimezone();

  const clockIn = useCallback(
    async (location?: ClockInLocation | null) => {
      if (!isConnected) {
        const entry = local.entryFor(actingId, TODAY);
        if (entry?.clockIn) {
          throw new ApiError(
            409,
            "conflict",
            `Already clocked in at ${entry.clockIn}. Use a correction to change it.`,
          );
        }
        const at = nowTime(timeZone);
        local.clockIn(actingId, location?.id ?? "", at);
        rememberClockLocation(actingId, location?.id);
        /* No position asked for, and none used. A demo fence is drawn and not
           enforced — there is no server here to judge it — and `store/
           work-locations.ts` says so on the settings screen rather than letting
           somebody discover that a radius they configured did nothing. Asking
           for a permission this mode cannot act on would be worse than the gap.
           `workLocation` is absent rather than null: the demo genuinely does not
           resolve a name here, and absent is not the same claim as "none". */
        announceClock();
        return { employeeId: actingId, date: TODAY, time: at };
      }

      /* On the click, not on page load, and only where the answer matters. */
      const position = location?.geofenceEnforced ? await readPosition() : null;

      const recorded = await attendanceApi
        .clockIn({
          ...(location ? { workLocationId: location.id } : {}),
          ...(position ? { position } : {}),
        })
        .catch((error: unknown) => {
          /* Where the device was, carried on a refusal, so the widget can name
             the office that would have accepted it (U27). Never sent anywhere. */
          if (position && error instanceof ApiError) {
            (error as ApiError & { position?: PositionFix }).position =
              position;
          }
          throw error;
        });
      /* After the server confirmed it, never beside the attempt — a refetch
         triggered by a clock that was refused would re-render the same rows
         and read as the refusal having worked. */
      announceClock();
      /* The server's resolution, not the widget's request. `clockIn` falls back
         to the employee's own record when no location is sent, so `recorded` is
         the only account of where this clock-in actually landed. */
      rememberClockLocation(actingId, recorded.workLocation?.id);
      return recorded;
    },
    [isConnected, actingId, local, timeZone],
  );

  const clockOut = useCallback(async () => {
    if (!isConnected) {
      const entry = local.entryFor(actingId, TODAY);
      if (!entry?.clockIn) {
        throw new ApiError(
          409,
          "conflict",
          "There is no clock-in for that day to close.",
        );
      }
      if (entry.clockOut) {
        throw new ApiError(
          409,
          "conflict",
          `Already clocked out at ${entry.clockOut}.`,
        );
      }
      const at = nowTime(timeZone);
      local.clockOut(actingId, at);
      announceClock();
      return { employeeId: actingId, date: TODAY, time: at };
    }
    const recorded = await attendanceApi.clockOut();
    announceClock();
    return recorded;
  }, [isConnected, actingId, local, timeZone]);

  /**
   * Undo your own clock-out, just after making it.
   *
   * Offline it simply clears the time — the demo's entries were made by this
   * browser and there is nothing to reconcile. Connected, the API decides,
   * including the window past which this becomes an HR correction; its refusal
   * is shown verbatim rather than pre-empted here, because the window is the
   * server's rule and a second copy would drift.
   */
  const undoClockOut = useCallback(async () => {
    if (!isConnected) {
      const entry = local
        .forDate(TODAY)
        .find((row) => row.employeeId === actingId);
      if (!entry?.clockOut) {
        throw new ApiError(409, "conflict", "You are still clocked in.");
      }
      /* `undefined`, not `null`: the demo entry types `clockOut` as optional,
         and the patch is spread over the row — an undefined key clears it. */
      local.correct(
        actingId,
        TODAY,
        { clockOut: undefined },
        "Clock-out reversed",
      );
      announceClock();
      return { employeeId: actingId, date: TODAY, clockIn: entry.clockIn };
    }
    const reversed = await attendanceApi.undoClockOut();
    announceClock();
    return reversed;
  }, [isConnected, actingId, local]);

  /**
   * A correction, and the note is not optional in either mode.
   *
   * The API's schema requires it; this checks first so the demo refuses on the
   * same terms rather than being the lenient one. Money is paid against this
   * record — a change with no stated reason is precisely the thing nobody can
   * explain six months later.
   */
  const correct = useCallback(
    async (
      employeeId: string,
      date: string,
      patch: {
        clockIn?: string | null;
        clockOut?: string | null;
        locationId?: string | null;
      },
      note: string,
    ) => {
      const reason = note.trim();
      if (reason.length < 3) {
        throw new ApiError(
          422,
          "validation_error",
          "Say why this changed, payroll pays against this record.",
          [{ field: "note", message: "Say why this changed." }],
        );
      }
      if (!isConnected) {
        local.correct(
          employeeId,
          date,
          {
            ...(patch.clockIn ? { clockIn: patch.clockIn } : {}),
            ...(patch.clockOut ? { clockOut: patch.clockOut } : {}),
            ...(patch.locationId ? { locationId: patch.locationId } : {}),
          },
          reason,
        );
        announceClock();
        return;
      }
      await attendanceApi.correct(employeeId, date, {
        ...(patch.clockIn === undefined ? {} : { clockIn: patch.clockIn }),
        ...(patch.clockOut === undefined ? {} : { clockOut: patch.clockOut }),
        ...(patch.locationId === undefined
          ? {}
          : { workLocationId: patch.locationId }),
        note: reason,
      });
      announceClock();
    },
    [isConnected, local],
  );

  return { clockIn, clockOut, undoClockOut, correct, connected: isConnected };
}

/* -------------------------------------------------------------------- rotas */

export type RotaContext = {
  /** Employees with at least one rostered day in the window. */
  onRota: Set<string>;
  /** Rostered days per person in the window. Their working month. */
  rosteredDays: Map<string, number>;
  /** The shift somebody is on for a date, or null for a day off. */
  shiftOn: (employeeId: string, date: string) => ApiRotaCell | null;
  loading: boolean;
};

/**
 * Who is on a rota over a window, and which days.
 *
 * ## Why an attendance screen has to read the rota at all
 *
 * `GET /attendance/roster` and `GET /attendance/timesheet` measure everybody
 * against `AttendancePolicy.workingWeekdays` — the office week. Payroll does
 * not: `unpaidDaysFor` in `payroll/assemble.ts` checks for rostered days first,
 * and if there are any, **the rota decides which days were expected** and rest
 * days and public holidays stop applying, because being rostered on a public
 * holiday is exactly what a rota is for.
 *
 * For a four-on-four-off crew the two bases disagree about most of the month. So
 * a screen that shows an attendance figure for somebody on a rota without saying
 * which basis it used is the "timesheet and payslip disagree" bug, printed.
 *
 * ## Read unconditionally, not behind the `shifts` feature flag
 *
 * Turning a flag off never deletes data — so a company with `shifts` off can
 * still have rostered days, and payroll will still measure those people against
 * them. Gating this read on the flag would reintroduce the exact disagreement it
 * exists to prevent, for the companies least likely to notice. One `GET
 * /shifts/rota` per attendance view is the price.
 *
 * ## What this does *not* do
 *
 * It does not change anybody's status. The badge on a row stays whatever the
 * server said it was. This only adds the fact the attendance endpoints do not
 * have, and lets the screen label a rest day as a rest day.
 */
export function useRotaContext(from: string, to: string): RotaContext {
  const { rota, loading } = useRota({ from, to });

  return useMemo(() => {
    const onRota = new Set<string>();
    const rosteredDays = new Map<string, number>();
    const cells = new Map<string, ApiRotaCell>();

    for (const row of rota?.rows ?? []) {
      /* A rest day is the absence of a cell, in the rota's own model — so
         counting rostered days is a count of non-null cells, never a filter on
         a status. */
      const worked = row.days.filter(
        (cell): cell is ApiRotaCell => cell !== null,
      );
      if (worked.length === 0) continue;
      onRota.add(row.employeeId);
      rosteredDays.set(row.employeeId, worked.length);
      for (const cell of worked) {
        cells.set(`${row.employeeId}|${cell.date}`, cell);
      }
    }

    return {
      onRota,
      rosteredDays,
      shiftOn: (employeeId: string, date: string) =>
        cells.get(`${employeeId}|${date}`) ?? null,
      loading,
    };
  }, [rota, loading]);
}

"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { CURRENT_USER, EMPLOYEES, employeeById } from "@/lib/mock/people";
import { seedRolesFor } from "@/lib/mock/roles";
import type { Employee } from "@/lib/types";
import {
  ApiError,
  SessionExpiredError,
  onAuthChange,
  tokens,
} from "@/lib/api/client";
import { auth, type ApiUser } from "@/lib/api/endpoints";
import { clearSharedResources } from "@/lib/shared-resource";

/**
 * Who is signed in.
 *
 * ## Two modes in a development build. One in production.
 *
 * **Connected** — the API is reachable and the user signed in with a password.
 * `signIn` calls `/auth/sign-in`, tokens are stored by the client, and
 * permissions come from the server. **This is the only mode a production build
 * has.**
 *
 * **Offline demo** — the API is not running. The store falls back to picking a
 * seeded employee with no password, exactly as it did before the backend
 * existed. That is not laziness: this product is demonstrated on laptops and
 * in meeting rooms without a database, and a product that cannot be shown
 * without infrastructure will not get shown.
 *
 * The mode is *detected*, never guessed, and the UI says which one it is. A demo
 * silently pretending to be connected would be the worst of both.
 *
 * ## This file is the root of the gate
 *
 * Every store in `lib/store/` decides what to serve from `isConnected`, so this
 * is the one place the demo can be switched off for everything at once. Behind
 * `DEMO_ENABLED` — a build-time constant, see `lib/demo.ts` — there is no
 * offline restore, no persona list and no `signInOffline` in a production build,
 * so `mode` can only ever be `"api"` and no store's demo branch is reachable.
 * The badges those branches used to need are gone with them.
 *
 * ## The hydration rule still applies
 *
 * `getSnapshot` returns `loading` until the client has read storage, because the
 * server has no localStorage and rendering "signed out" on the server then
 * "signed in" on the client is a hydration mismatch. See `lib/store/persisted.ts`
 * for the general form.
 */

/**
 * `unreachable` is a stored session nobody could answer for: the server was restarting, the network
 * was down, or it said "too many requests". The person is still signed in and is told so.
 */
export type SessionStatus =
  "loading" | "signed_in" | "signed_out" | "unreachable";
export type SessionMode = "api" | "offline";

type State = {
  status: SessionStatus;
  mode: SessionMode;
  /** From the API when connected; derived from the seed when offline. */
  user: ApiUser | null;
  employeeId: string | null;
};

const LOADING: State = {
  status: "loading",
  mode: "api",
  user: null,
  employeeId: null,
};

const OFFLINE_KEY = "approvehr.session.offline";

let cache: State = LOADING;
let hydrated = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

function set(next: State) {
  cache = next;
  notify();
}

/**
 * Restores a session on first subscribe.
 *
 * Order matters: a stored API token is tried first, because a real session
 * outranks a demo one. `/auth/me` is what proves the token is still good —
 * trusting its presence would leave a signed-out user looking signed in until
 * their first request failed.
 */
async function restore() {
  if (reconnect) clearTimeout(reconnect);
  reconnect = null;
  if (tokens.has()) {
    try {
      const me = await auth.me();
      tries = 0;
      set({
        status: "signed_in",
        mode: "api",
        user: me,
        employeeId: me.employeeId,
      });
      return;
    } catch (error) {
      if (error instanceof SessionExpiredError) {
        /* The refresh itself failed (or was refused), so the token is
           genuinely dead. `client.ts` has already cleared it; clearing again
           here is just belt-and-suspenders. */
        tokens.clear();
      } else if (isNoAnswer(error)) {
        /* The API being unreachable, not a bad token. This used to fall through
           to the sign-in page, which is what "it keeps logging me out" was: a
           reload that was refused as one request too many asked for a password
           the session did not need. */
        askAgain(error);
        return;
      }
    }
  }

  /* A demo session is only restorable in a build that has a demo. In production
     the whole block folds away, so a stored key from a development build on the
     same origin cannot resurrect one. */
  if (DEMO_ENABLED) {
    const offline = safeGet(OFFLINE_KEY);
    if (offline && employeeById(offline)) {
      set({
        status: "signed_in",
        mode: "offline",
        user: null,
        employeeId: offline,
      });
      return;
    }
  }

  set({ status: "signed_out", mode: "api", user: null, employeeId: null });
}

/** Seconds between tries, for an answer that does not say how long to wait. */
const RECONNECT_SECONDS = [2, 5, 10, 20, 30];
/** The longest it waits before looking again, whatever the server asked for. */
const LONGEST_WAIT_SECONDS = 60;
let reconnect: ReturnType<typeof setTimeout> | null = null;
let tries = 0;

/** No answer about this session, as opposed to the answer "no". */
function isNoAnswer(error: unknown): error is ApiError {
  if (!(error instanceof ApiError) || !tokens.has()) return false;
  /* A development build with the API off has the demo to offer instead. */
  if (DEMO_ENABLED && error.status === 0) return false;
  return (
    error.status === 0 ||
    error.status === 408 ||
    error.status === 429 ||
    error.status >= 500
  );
}

function askAgain(error: ApiError) {
  const asked = error.retryAfterSeconds;
  const wait = Math.min(
    asked ??
      RECONNECT_SECONDS[Math.min(tries, RECONNECT_SECONDS.length - 1)] ??
      LONGEST_WAIT_SECONDS,
    LONGEST_WAIT_SECONDS,
  );
  /* One quick miss is only a longer spinner. */
  if (tries > 0 || wait > 3) set({ ...LOADING, status: "unreachable" });
  tries += 1;
  reconnect = setTimeout(() => void restore(), Math.max(1, wait) * 1000);
}

/** Look again now: the button, and the network coming back. */
export function retrySession(): void {
  if (cache.status === "unreachable") void restore();
}

/**
 * Marks the session signed-in from a result the caller already has, without
 * going through `signIn` or waiting on `subscribe`'s restore-on-first-mount.
 *
 * For the one caller today outside `useSession()` that writes tokens itself:
 * `register-screen.tsx`. `tokens.set()` notifies `onAuthChange`, but that
 * listener (below) only reacts to tokens *disappearing* — and `hydrated` only
 * restores from storage the first time anything subscribes in this tab, which
 * has usually already happened by the time somebody reaches `/register`: the
 * sign-in gate they came from is itself `AuthGate`'s first subscribe. Without
 * this, `router.replace("/dashboard")` remounts `AuthGate` against a `cache`
 * still latched to that earlier `signed_out`, and a person who just created an
 * account is shown the sign-in screen again despite holding valid tokens.
 */
export function markSignedIn(user: ApiUser): void {
  safeRemove(OFFLINE_KEY);
  set({
    status: "signed_in",
    mode: "api",
    user,
    employeeId: user.employeeId,
  });
}

/**
 * Re-read `/auth/me` into the session, for a screen that knows the answer has
 * changed server-side — the Pay screen, watching for a payment to land. A
 * failure leaves the session as it was: this is a refresh, not a sign-in.
 *
 * Skips `set()` when the fetched user is structurally identical to what is
 * already cached. The Pay screen polls this every `pollMs` while waiting on
 * a transfer, and `useSession()` reads the store through
 * `useSyncExternalStore` — writing a brand-new object on every tick, even
 * when nothing changed, notified every consumer of every poll, including
 * `AppShell`'s `visibleNav` `useMemo` (it depends on `billing`). A plain
 * `JSON.stringify` comparison is enough: `me` is small JSON straight off the
 * wire, with no functions, dates-as-objects or cycles to trip it up.
 */
export async function refreshSession(): Promise<void> {
  if (cache.status !== "signed_in" || cache.mode !== "api") return;
  try {
    const me = await auth.me();
    if (JSON.stringify(me) === JSON.stringify(cache.user)) return;
    set({ ...cache, user: me });
  } catch {
    /* Keep what we had; the next restore or poll tries again. */
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!hydrated) {
    hydrated = true;
    queueMicrotask(() => void restore());
    window.addEventListener("online", retrySession);
  }
  /* Tokens can change from another tab, or from the client clearing them after a
     failed refresh. Either must re-render the gate. */
  const off = onAuthChange(() => {
    if (!tokens.has() && cache.mode === "api" && cache.status === "signed_in") {
      set({ status: "signed_out", mode: "api", user: null, employeeId: null });
    }
  });
  return () => {
    listeners.delete(listener);
    off();
  };
}

function safeGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}
function safeSet(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* Private browsing. */
  }
}
function safeRemove(key: string) {
  try {
    window.localStorage.removeItem(key);
  } catch {
    /* Private browsing. */
  }
}

/**
 * One account on the offline sign-in screen.
 *
 * The role travels with the person because the picker is the one moment where
 * choosing an account *is* choosing a role: every screen afterwards behaves as
 * that person. It used to guess — anybody in the People department was labelled
 * "Full access", which was true of nobody in particular and wrong for the
 * Payroll officer, who holds a genuinely narrower set.
 */
export type SignInOption = {
  employee: Employee;
  /** From the demo seed. Empty for a persona in no role, which is not an error. */
  roles: { id: string; name: string }[];
};

/**
 * Accounts offered on the offline sign-in screen, the seed user first.
 *
 * Empty in a production build, where `EMPLOYEES` is empty and nothing calls
 * this: the sign-in screen's demo branch does not exist there.
 */
export function signInOptions(): SignInOption[] {
  if (!DEMO_ENABLED) return [];
  return [...EMPLOYEES]
    .sort((a, b) => {
      if (a.id === CURRENT_USER?.id) return -1;
      if (b.id === CURRENT_USER?.id) return 1;
      return a.firstName.localeCompare(b.firstName);
    })
    .map((employee) => ({ employee, roles: seedRolesFor(employee.id) }));
}

/** A sign-in that stopped for a code. Held by the screen, never by the store. */
export type TwoFactorChallengeState = {
  challengeId: string;
  expiresAt: string;
  delivery: { token: string; expiresAt: string; note: string } | null;
  recoveryCodesLeft: number;
};

export function useSession() {
  const state = useSyncExternalStore(
    subscribe,
    () => cache,
    () => LOADING,
  );

  /**
   * Sign in, or report that a second factor is due.
   *
   * Returns the challenge rather than throwing, because a challenge is not a
   * failure — it is the next step, and the screen renders a code field rather
   * than an error. **Nothing is set on the session in that case**: no token
   * exists yet, and a store that recorded a half-signed-in state would be a
   * store some other screen could read as signed in.
   */
  const signIn = useCallback(
    async (
      email: string,
      password: string,
    ): Promise<
      { challenge: null } | { challenge: TwoFactorChallengeState }
    > => {
      const outcome = await auth.signIn(email, password);
      if (outcome.kind === "two-factor") {
        return {
          challenge: {
            challengeId: outcome.challengeId,
            expiresAt: outcome.expiresAt,
            delivery: outcome.delivery,
            recoveryCodesLeft: outcome.recoveryCodesLeft,
          },
        };
      }
      set({
        status: "signed_in",
        mode: "api",
        user: outcome.user,
        employeeId: outcome.user.employeeId,
      });
      /* An API sign-in supersedes any demo session, so it does not linger. */
      safeRemove(OFFLINE_KEY);
      return { challenge: null };
    },
    [],
  );

  /** Finish a challenged sign-in. The session is opened only here. */
  const completeTwoFactor = useCallback(
    async (input: {
      challengeId: string;
      code?: string;
      recoveryCode?: string;
    }): Promise<void> => {
      const user = await auth.completeTwoFactor(input);
      set({
        status: "signed_in",
        mode: "api",
        user,
        employeeId: user.employeeId,
      });
      safeRemove(OFFLINE_KEY);
    },
    [],
  );

  /**
   * The offline path. No password, and the UI says so.
   *
   * A no-op in a production build. Not merely unused — unreachable: the branch
   * folds away, so nothing that gets shipped can open a session with no
   * authentication behind it, whatever calls this.
   */
  const signInOffline = useCallback((employeeId: string): void => {
    if (!DEMO_ENABLED) return;
    safeSet(OFFLINE_KEY, employeeId);
    set({
      status: "signed_in",
      mode: "offline",
      user: null,
      employeeId,
    });
  }, []);

  /**
   * Mark the guided tour shown — finished or skipped, both count.
   *
   * Written locally first so the tour closes on the click rather than after a
   * round trip, and a failed request is swallowed on purpose: the cost of
   * losing it is the tour appearing once more on the next load, which is a far
   * smaller failure than a dismissal that appears to work and does not, or an
   * error toast about a tour nobody wanted to think about again.
   *
   * A no-op in demo mode. There is no `user` there to have dismissed anything,
   * and `<GuidedTour />` only opens itself for a real one — see its header.
   */
  const dismissTour = useCallback(async (): Promise<void> => {
    const current = cache;
    if (current.mode !== "api" || !current.user) return;
    set({
      ...current,
      user: { ...current.user, tourDismissedAt: new Date().toISOString() },
    });
    try {
      await auth.dismissTour();
    } catch {
      /* See above. */
    }
  }, []);

  const signOut = useCallback(async (): Promise<void> => {
    safeRemove(OFFLINE_KEY);
    if (cache.mode === "api") await auth.signOut();
    else tokens.clear();
    /* Before the state change, so nothing re-renders against the outgoing
       person's permissions on the way out. See `lib/shared-resource.ts`. */
    clearSharedResources();
    set({ status: "signed_out", mode: "api", user: null, employeeId: null });
  }, []);

  /* The employee record behind the session, for a name and a job title. When
     connected this is the seed record matching the id, which is correct because
     the seed mirrors the API's own fixture; a live directory lookup would be a
     request on every render. */
  const employee = state.employeeId
    ? employeeById(state.employeeId)
    : undefined;

  const displayName = state.user
    ? `${state.user.firstName} ${state.user.lastName}`
    : employee
      ? `${employee.firstName} ${employee.lastName}`
      : null;

  return {
    status: state.status,
    mode: state.mode,
    /**
     * ## `user` is an account. `employee` is a person on the payroll.
     *
     * They are different records with different ids, and both have `id`,
     * `firstName` and `lastName` — so TypeScript cannot tell you when you have
     * reached for the wrong one. It has already gone wrong once: four screens
     * wrote `user ?? CURRENT_USER` and used `.id` as an employee id, which is a
     * `User` id in connected mode and the seed default in demo mode.
     *
     * Rules:
     *   - Attributing an action to a person → `employeeId`
     *   - Showing a name → `displayName`
     *   - Anything about the account (email, permissions) → `user`
     */
    isLoading: state.status === "loading",
    isSignedIn: state.status === "signed_in",
    /** Signed in, as far as anybody knows, with nobody to confirm it yet. */
    isUnreachable: state.status === "unreachable",
    /** True when talking to the API rather than the seed data. */
    isConnected: state.mode === "api" && state.status === "signed_in",
    user: state.user,
    /**
     * The company this account belongs to. Only `/auth/me` populates it — see
     * `ApiUser.organization` for why sign-in and refresh leave it absent — so a
     * reader must handle the gap the same way that field's own doc says.
     */
    organization: state.user?.organization,
    /**
     * The roles on the *account*, named. Empty in demo mode, where there is no
     * account — `useSessionRoles()` in `lib/roles.ts` is the hook that answers
     * for both modes and the one screens should use.
     *
     * Defaulted rather than read straight off `user`: the field is new, and an
     * API one deploy behind sends a user object without it. An undefined array
     * reaching `.map` is a blank screen; an empty one is a missing badge.
     */
    roles: state.user?.roles ?? [],
    /**
     * Whether the signed-in account's email is confirmed.
     *
     * Only an explicit `null` means genuinely unverified. Everything else —
     * demo mode (`state.user` is `null`, nothing to confirm), a real ISO
     * date, and `undefined` (an API a deploy behind `/auth/me`, which has
     * carried this field for a while — see the comment on
     * `ApiUser.emailVerifiedAt`) — defaults to verified. A missing signal
     * must never *look like* an unverified account, or everyone gets a
     * banner the moment `sign-in`/`register` lag `/auth/me` by one deploy.
     */
    emailVerified: state.user?.emailVerifiedAt !== null,
    employee,
    displayName,
    employeeId: state.employeeId,
    /**
     * Who to attribute an action to.
     *
     * Falls back to the seed persona in a demo build. In production there is no
     * seed, and the fallback is the empty string — which matches nobody, so a
     * "mine" filter returns nothing rather than somebody else's rows. That is
     * the honest answer: `employeeId` is only null for an account with no staff
     * record behind it, and such an account genuinely owns nothing.
     */
    actingId:
      state.employeeId ?? (DEMO_ENABLED ? (CURRENT_USER?.id ?? "") : ""),
    permissions: state.user?.permissions ?? [],
    /**
     * A demo session holds everything, because there is no account behind it to
     * hold a narrower set. In production the first clause folds to `false` and
     * the answer is the server's permission list and nothing else.
     */
    can: (permission: string) =>
      (DEMO_ENABLED && state.mode === "offline") ||
      (state.user?.permissions ?? []).includes(permission),
    /**
     * Whether this person has already been shown the guided tour.
     *
     * A boolean rather than the timestamp, because every reading of it is the
     * same question and the three states it collapses are easy to get the
     * wrong way round: **null** is "never dismissed" and is the only value
     * that shows the tour; a **string** is when they dismissed it; and
     * **undefined** — an API one deploy behind, which the type does not admit
     * but the wire can still produce — counts as seen, since nagging somebody
     * the server cannot answer for is the worse of the two failures.
     *
     * True with no account at all, so demo mode never opens it by itself.
     */
    tourSeen: state.user ? state.user.tourDismissedAt !== null : true,
    dismissTour,
    signIn,
    completeTwoFactor,
    signInOffline,
    signOut,
  };
}

/**
 * The company's timezone, for formatting every date on every screen.
 *
 * Defaults to Africa/Lagos while the session is loading and when offline,
 * rather than falling back to the browser's zone. A browser fallback is how
 * two colleagues in different countries end up reading different dates off
 * the same record, which is the bug this whole feature exists to fix — and a
 * default that is wrong for one company is better than one that is wrong
 * differently for every reader.
 */
export function useOrgTimezone(): string {
  const { organization } = useSession();
  return organization?.timezone ?? "Africa/Lagos";
}

/**
 * Whether the API answers.
 *
 * Used by the sign-in screen to decide which path to offer, and by the shell to
 * show which mode you are in. Deliberately a hook with its own state rather than
 * part of the session store: it is a property of the environment, not of the
 * user, and it can change while the app is open.
 *
 * ## It re-checks, and it used to say "once per mount"
 *
 * A single probe deciding a question this consequential — see `ping`'s own
 * header for what answering `false` costs — had no way back from a wrong
 * answer. Somebody whose laptop woke on a train, or whose first request
 * happened to land while the server was compiling, stayed in the wrong product
 * until they reloaded the page.
 *
 * So the probe re-runs when the browser says the network came back, and when a
 * hidden tab is looked at again. Both are the events that follow a false
 * negative, and neither fires while somebody is working — this is not polling,
 * and it must not become polling: `ping` costs three requests in the bad case,
 * and turning it into a heartbeat would reintroduce the load the same incident
 * was caused by.
 */
export function useApiReachable(): boolean | null {
  const [reachable, setReachable] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    let checking = false;

    async function check() {
      /* One probe at a time. `online` and `visibilitychange` fire together often
         enough — closing a laptop lid and opening it is both — and two overlapping
         probes would race to answer the same question. */
      if (checking) return;
      checking = true;
      try {
        const { ping } = await import("@/lib/api/client");
        const ok = await ping();
        if (!cancelled) setReachable(ok);
      } finally {
        checking = false;
      }
    }

    void check();

    /* Named, because `removeEventListener` compares by reference: an inline
       arrow here adds a listener that cleanup silently fails to remove, and the
       probe then outlives every unmount. */
    const onOnline = () => void check();
    const onVisible = () => {
      if (document.visibilityState === "visible") void check();
    };
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      cancelled = true;
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  return reachable;
}

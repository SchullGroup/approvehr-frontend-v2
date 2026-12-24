"use client";

/**
 * The API client.
 *
 * One place that knows how to talk to `approvehr-api`, so no component ever
 * calls `fetch` directly. It handles four things that are easy to get wrong
 * repeatedly:
 *
 * 1. **Access-token refresh, once.** A 401 triggers a refresh and a single
 *    retry. Concurrent 401s share one refresh promise rather than each firing
 *    their own — otherwise a screen loading five panels would send five refresh
 *    requests, and because refresh tokens *rotate*, four of them would present
 *    an already-rotated token. The API treats that as theft and revokes every
 *    session, so the naive version logs the user out on every token expiry.
 *
 * 2. **One error shape.** Everything throws `ApiError`, which carries the
 *    machine-readable `code` and the field-level `details` the API returns, so a
 *    form can highlight the right input.
 *
 * 3. **Money at the boundary.** The API speaks integer kobo. The frontend's
 *    existing domain types are in naira, so conversion happens here — in the
 *    adapter — and nowhere else. See `mappers.ts`.
 *
 * 4. **Aborting.** Every request accepts a signal, so a screen that unmounts
 *    mid-load does not resolve into a dead component.
 *
 * 5. **A refused read waits, briefly, once.** A 429 on a `GET` that says it
 *    will clear within `MAX_RETRY_WAIT_SECONDS` is sent again after that wait,
 *    so a burst that tipped the limiter over at the end of its window does not
 *    show as an error. Nothing else is retried: see `readAfterThrottle`.
 */

const BASE_URL = (
  process.env["NEXT_PUBLIC_API_URL"] ?? "http://localhost:8000/api/v1"
).replace(/\/$/, "");

const ACCESS_KEY = "approvehr.auth.access";
const REFRESH_KEY = "approvehr.auth.refresh";

export type ApiErrorDetail = { field: string; message: string };

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: ApiErrorDetail[] | Record<string, unknown>,
    /**
     * Seconds until the server will answer again, on a 429 that said so.
     * Absent when it did not, which is not the same as "no wait": an older
     * server, or one whose CORS does not expose `Retry-After`, says nothing.
     */
    readonly retryAfterSeconds?: number | undefined,
  ) {
    super(message);
    this.name = "ApiError";
  }

  /** Field-level messages, for a form. Empty when the error is not per-field. */
  get fieldErrors(): ApiErrorDetail[] {
    return Array.isArray(this.details) ? this.details : [];
  }

  messageFor(field: string): string | undefined {
    return this.fieldErrors.find((d) => d.field === field)?.message;
  }
}

/** Thrown when the session is gone and the caller should show the sign-in screen. */
export class SessionExpiredError extends ApiError {
  constructor() {
    super(401, "session_expired", "Your session has ended. Sign in again.");
    this.name = "SessionExpiredError";
  }
}

/* ------------------------------------------------------------------ tokens */

/**
 * Tokens live in localStorage.
 *
 * Not the most secure option — an httpOnly cookie would be, because script
 * cannot read it — but the API is on a different origin from the app, and doing
 * cookies properly across origins means `SameSite=None`, a shared parent domain
 * and CSRF tokens. That is the right destination and it is a deployment change,
 * not a client change. Recording the trade rather than pretending localStorage
 * is fine: an XSS on this app can steal a session today.
 */
export const tokens = {
  access: (): string | null => safeGet(ACCESS_KEY),
  refresh: (): string | null => safeGet(REFRESH_KEY),
  set(access: string, refresh: string) {
    safeSet(ACCESS_KEY, access);
    safeSet(REFRESH_KEY, refresh);
    listeners.forEach((l) => l());
  },
  clear() {
    safeRemove(ACCESS_KEY);
    safeRemove(REFRESH_KEY);
    listeners.forEach((l) => l());
  },
  has: (): boolean => safeGet(ACCESS_KEY) !== null,
};

const listeners = new Set<() => void>();

/** Notified when tokens change, so the session store can re-render. */
export function onAuthChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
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
    /* Private browsing. The session lasts this page load. */
  }
}
function safeRemove(key: string) {
  try {
    window.localStorage.removeItem(key);
  } catch {
    /* As above. */
  }
}

/* ----------------------------------------------------------------- refresh */

/**
 * The shared refresh promise.
 *
 * The single most important variable in this file. Because refresh tokens rotate,
 * two concurrent refreshes mean the second presents a token the first already
 * invalidated — which the API correctly reads as a stolen token and answers by
 * revoking every session for that user. Sharing one in-flight promise is what
 * stops a page with several panels from signing itself out.
 */
let refreshing: Promise<Renewal> | null = null;

/**
 * What a renewal came to.
 *
 * - `renewed`: new tokens are stored.
 * - `rejected`: the server read the refresh token and said no. The session is
 *   over, and only this answer ends it.
 * - `unavailable`: no answer worth believing: the network was down, the server
 *   errored, or it said "too many requests". The token may be perfectly good, so
 *   nothing is cleared and nobody is signed out.
 *
 * Until now every one of these was "false", and the callers cleared the tokens
 * on false. A laptop waking from sleep before its wifi was back, one 502 during
 * a deploy, or a burst of requests that earned a 429 each signed somebody out
 * of a session that was fine, which is what "always logged out" was.
 */
type Renewal = "renewed" | "rejected" | "unavailable";

/**
 * Waits before the second and third try, for a network that is still coming
 * back. Both fall inside the API's 30-second window in which a token that was
 * rotated a moment ago is still honoured, so a retry after a response that was
 * lost on the way back is safe.
 */
const RENEWAL_RETRY_MS = [1500, 3500];

/**
 * One renewal at a time, shared by everything that needs one.
 *
 * The slot is released when the renewal settles, from outside it. Releasing it
 * from inside, in a `finally`, does nothing for a renewal that finishes before
 * the slot has been filled (no refresh token to try is exactly that): the slot
 * was cleared and then filled with the settled answer, and every later renewal
 * on the page, including the one after the next sign-in, got that old "no".
 */
function refreshTokens(): Promise<Renewal> {
  if (refreshing) return refreshing;

  const attempt = renew();
  refreshing = attempt;
  const release = () => {
    if (refreshing === attempt) refreshing = null;
  };
  attempt.then(release, release);
  return attempt;
}

async function renew(): Promise<Renewal> {
  for (let attempt = 0; ; attempt += 1) {
    /* Read on every attempt: another tab may have renewed in the meantime, and
       the token it stored is the one that is still good. */
    const refreshToken = tokens.refresh();
    if (!refreshToken) return "rejected";

    let response: Response | null = null;
    try {
      response = await fetch(`${BASE_URL}/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken }),
      });
    } catch {
      response = null;
    }

    if (response?.ok) {
      try {
        const body = (await response.json()) as {
          data: { accessToken: string; refreshToken: string };
        };
        tokens.set(body.data.accessToken, body.data.refreshToken);
        return "renewed";
      } catch {
        /* A 200 that is not the answer, such as a gateway's page. */
        response = null;
      }
    }

    /* The server looked at the token and refused it. 400 and 422 are a token it
       cannot read at all, which will never get better. */
    if (
      response &&
      (response.status === 401 ||
        response.status === 403 ||
        response.status === 400 ||
        response.status === 422)
    ) {
      tokens.clear();
      return "rejected";
    }

    /* Anything else is not an answer about the token. "Too many requests" is
       not retried: asking again is what it is refusing. */
    const wait = RENEWAL_RETRY_MS[attempt];
    if (wait === undefined || response?.status === 429) return "unavailable";
    await pause(wait, undefined);
  }
}

/**
 * Renews the session for a request that came back 401, or stops that request.
 *
 * A rejected renewal is the end of the session. An unavailable one is only a
 * failed request, the same error any request gets when the network is down,
 * and the tokens stay so the next one can renew.
 */
async function renewOrThrow(): Promise<void> {
  const renewal = await refreshTokens();
  if (renewal === "renewed") return;
  if (renewal === "rejected") {
    tokens.clear();
    throw new SessionExpiredError();
  }
  throw new ApiError(
    0,
    "network_error",
    "The app cannot reach the server. Check your internet connection, then " +
      "try again.",
  );
}

/* A refusal that is about the person is refused again, so it is not asked about on
   every request. */
const REFUSED_RENEWAL_GAP_MS = 60_000;
let lastRefusedRenewal = -Infinity;

/** What a sign-in lets its holder do, as one comparable line. Null when unreadable. */
function heldBy(token: string | null): string | null {
  try {
    const body = token?.split(".")[1];
    if (!body) return null;
    const { perms } = JSON.parse(
      atob(body.replace(/-/g, "+").replace(/_/g, "/")),
    ) as { perms?: unknown };
    return Array.isArray(perms) ? [...perms].sort().join() : null;
  } catch {
    return null;
  }
}

/**
 * Whether somebody just refused may now do more than when they asked.
 *
 * A sign-in carries what its holder may do and lasts fifteen minutes, so somebody
 * given a permission was refused the page it opened until it renewed itself (UAT
 * 24 Dec 2026). A refusal renews it early, and the request is sent again only when
 * what they hold really changed: a refusal that is right is not asked twice.
 */
async function heldMoved(sentWith: string | null): Promise<boolean> {
  const before = heldBy(sentWith);
  if (before === null) return false;
  if (refreshing) await refreshing;
  else if (tokens.access() === sentWith) {
    if (performance.now() - lastRefusedRenewal < REFUSED_RENEWAL_GAP_MS)
      return false;
    lastRefusedRenewal = performance.now();
    await refreshTokens();
  }
  const after = heldBy(tokens.access());
  return after !== null && after !== before;
}

/* ------------------------------------------------------------------ request */

type RequestOptions = {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
  signal?: AbortSignal;
  /** Set for sign-in and refresh, which must not attach or retry a token. */
  anonymous?: boolean;
  /**
   * The request checks a code, and the API answers a wrong one with 401 (U10).
   *
   * On any other request a 401 means the session expired, so the client
   * refreshes and sends it again. Here that resend would spend a second
   * attempt on the same code and end in a sign-out for a typo. So a 401 is
   * read as the answer about the code: the session is still refreshed, so an
   * expired one is put right for the next press, but the request is not
   * resent, and the person is signed out only if the refresh itself fails.
   */
  codeCheck?: boolean;
};

/** The paging half of a list envelope. Identical to the API's `PageMeta`. */
export type PageMeta = {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  hasMore: boolean;
};

/**
 * `{ data, meta }` — what every list endpoint answers.
 *
 * `Extra` is for the counts an endpoint puts **in the envelope** rather than on a
 * row: how many payslips are unsent, how many claims are still open. They belong
 * there because they are facts about the query, and because that is the only
 * place a screen can find a number to put beside a filter that is the server's
 * count rather than `rows.length`. The API's `page()` helper merges them into
 * `meta`; this type is the other end of that.
 */
export type Paged<T, Extra = unknown> = {
  data: T[];
  meta: PageMeta & Extra;
};

/**
 * The one place a query string is built.
 *
 * Exported so `api/download.ts` can send a file request under exactly the query
 * the JSON request would have used. An export whose filter is serialised by a
 * second function is an export that can disagree with the table it came from —
 * the same argument `employees.summary` makes for sending the list's own object.
 */
export function buildUrl(
  path: string,
  query?: RequestOptions["query"],
): string {
  const url = new URL(`${BASE_URL}${path}`);
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value === undefined || value === null || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

/**
 * A sentence for a response that carried no sentence of its own.
 *
 * The API always sends `{ error: { code, message } }`, so this is only reached
 * when something in front of it did not: a gateway page, a proxy timeout, an
 * HTML error from a load balancer. The previous version returned
 * `Request failed with 502.` and that string went straight onto the screen —
 * a raw status code is not something a payroll clerk can act on, and it is the
 * one class of message that reaches a user having been written for a developer.
 *
 * Keyed on the class rather than the code, because that is the granularity at
 * which the *advice* differs: wait, sign in again, ask somebody with access.
 * `ApiError.status` still carries the number for anything that needs to branch.
 */
function fallbackMessage(status: number): string {
  if (status === 401) return "Your session has ended. Sign in again.";
  if (status === 403) {
    return "Your account does not have access to this. Ask an administrator if you need it.";
  }
  if (status === 404) return "That is not here, it may have been removed.";
  if (status === 408 || status === 504) {
    return "The server took too long to answer. Try again in a moment.";
  }
  if (status === 429) {
    return "Too many requests at once. Wait a moment and try again.";
  }
  if (status >= 500) {
    return (
      "Something went wrong on our side, so this did not load. Try again in a " +
      "moment; if it keeps happening, tell your administrator."
    );
  }
  return "That request could not be completed. Try again.";
}

async function toApiError(response: Response): Promise<ApiError> {
  let code = "http_error";
  let message = fallbackMessage(response.status);
  let details: ApiError["details"];

  try {
    const body = (await response.json()) as {
      error?: { code?: string; message?: string; details?: never };
    };
    if (body.error) {
      code = body.error.code ?? code;
      /* The API's own sentence wins wherever it sent one: it knows which
         permission is missing or which field is wrong, and this function does
         not. The fallback is for the case where nothing wrote one. */
      message = body.error.message ?? message;
      details = body.error.details;
    }
  } catch {
    /* A non-JSON body — a gateway error page, most likely. Keep the fallback. */
  }

  const wait = response.status === 429 ? retryAfterSeconds(response) : null;
  return new ApiError(
    response.status,
    code,
    message,
    details,
    wait ?? undefined,
  );
}

/**
 * The seconds a refused request says to wait, or `null`.
 *
 * Whole seconds only, which is the one form this API sends (`Retry-After` from the
 * rate limiter). The other form HTTP allows, a date, is read as "does not say",
 * because guessing at it against the browser's clock would turn a header into a
 * claim about time this side cannot check.
 *
 * A browser can read this header only where the API lists it in CORS
 * `exposedHeaders`. Where it does not, `get` returns `null` and everything below
 * behaves as it did before this existed: no retry, no wait in the sentence.
 */
export function retryAfterSeconds(response: Response): number | null {
  const raw = response.headers.get("retry-after");
  if (raw === null || !/^\d{1,6}$/.test(raw.trim())) return null;
  return Number(raw.trim());
}

/**
 * The longest a refused read is held before it is sent again. Past this the
 * answer is not "wait a moment" any more, and a screen that sat on a spinner for
 * a minute would read as hung. Short enough to be a pause, long enough to cross
 * the end of a window that was nearly over.
 */
export const MAX_RETRY_WAIT_SECONDS = 8;

/** Added to the wait, so a screen's worth of refused reads do not all return in one instant. */
const RETRY_SPREAD_MS = 600;

/** A pause that a screen unmounting can cut short, the way a request is. */
function pause(ms: number, signal: AbortSignal | undefined): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Sends a read, and sends it once more if it was refused for going too fast and
 * the refusal says the wait is short.
 *
 * ## Why only a read, only once, only a short wait
 *
 * - **Only a `GET`.** A read that was refused did nothing, so sending it again
 *   cannot do it twice. A write that was refused did nothing too, but this
 *   function does not know which writes a person would rather decide about, and
 *   the cost of being wrong is a duplicate objective or a second bonus.
 * - **Only once.** A second refusal is the answer. Looping would turn a limiter
 *   into a queue the whole screen stands in.
 * - **Only if the wait is short.** The limiter's window is fifteen minutes and
 *   fixed, so a refusal early in it can mean a wait of fourteen. Sitting through
 *   that is not an improvement on telling the person, so it is not attempted: the
 *   error carries the wait and the sentence says it.
 *
 * What it cannot do is make the budget bigger. It helps the case where a burst
 * crossed the line near the end of a window, which is the case the person cannot
 * see coming and cannot do anything about.
 */
async function readAfterThrottle(
  send: () => Promise<Response>,
  method: string,
  signal: AbortSignal | undefined,
): Promise<Response> {
  const first = await send();
  if (first.status !== 429 || method !== "GET") return first;

  const wait = retryAfterSeconds(first);
  if (wait === null || wait > MAX_RETRY_WAIT_SECONDS) return first;

  await pause(wait * 1000 + Math.random() * RETRY_SPREAD_MS, signal);
  return send();
}

/** The single entry point. Every typed helper below goes through this. */
export async function request<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const { method = "GET", body, query, signal, anonymous, codeCheck } = options;

  let sentWith: string | null = null;
  const send = async (): Promise<Response> => {
    const headers: Record<string, string> = {};
    if (body !== undefined) headers["Content-Type"] = "application/json";

    const access = anonymous ? null : tokens.access();
    sentWith = access;
    if (access) headers["Authorization"] = `Bearer ${access}`;

    return fetch(buildUrl(path, query), {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      ...(signal ? { signal } : {}),
    });
  };

  let response: Response;
  try {
    response = await readAfterThrottle(send, method, signal);
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError")
      throw error;
    throw new ApiError(
      0,
      "network_error",
      "The app cannot reach the server. Check your internet connection, then " +
        "try again.",
    );
  }

  /* One refresh, one retry. A second 401 after a successful refresh means the
     new token is not being accepted either, and retrying again would loop. */
  if (response.status === 401 && !anonymous && codeCheck) {
    const answer = await toApiError(response);
    await renewOrThrow();
    throw answer;
  }

  if (response.status === 401 && !anonymous) {
    await renewOrThrow();
    response = await readAfterThrottle(send, method, signal);
    if (response.status === 401) {
      tokens.clear();
      throw new SessionExpiredError();
    }
  }

  /* A refusal did nothing, so a write is as safe to send again as a read. */
  if (response.status === 403 && !codeCheck && (await heldMoved(sentWith)))
    response = await readAfterThrottle(send, method, signal);

  if (!response.ok) throw await toApiError(response);

  if (response.status === 204) return undefined as T;

  const payload = (await response.json()) as { data: T };
  /* Every response is enveloped. Unwrapping here means no caller writes
     `.data.data`, and a list's `meta` is still reachable via `requestPaged`. */
  return payload.data;
}

/**
 * A request whose body is read rather than parsed — the streaming counterpart.
 *
 * Returns the `Response` itself, because the point is the body: an SSE turn is
 * consumed a chunk at a time and there is no JSON envelope to unwrap. Everything
 * *around* the body is the same as `request` and is here for the same reason —
 * in particular the **one refresh, one retry** rule, which shares the single
 * in-flight refresh promise above. A streaming call that rolled its own refresh
 * would rotate the token out from under every other request on the page, which
 * is the sign-out this file's header exists to describe.
 *
 * The retry is safe because the caller has not been handed the body yet: nothing
 * has been rendered, so nothing has to be taken back. Once the body starts, a
 * failure is the stream's problem and not this function's — see `ai2.ts`.
 */
export async function requestStream(
  path: string,
  options: Omit<RequestOptions, "anonymous"> & { accept?: string } = {},
): Promise<Response> {
  const {
    method = "POST",
    body,
    query,
    signal,
    accept = "text/event-stream",
  } = options;

  const send = async (): Promise<Response> => {
    const headers: Record<string, string> = { Accept: accept };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    const access = tokens.access();
    if (access) headers["Authorization"] = `Bearer ${access}`;

    return fetch(buildUrl(path, query), {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      ...(signal ? { signal } : {}),
    });
  };

  let response: Response;
  try {
    response = await send();
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError")
      throw error;
    throw new ApiError(
      0,
      "network_error",
      "The app cannot reach the server. Check your internet connection, then " +
        "try again.",
    );
  }

  if (response.status === 401) {
    await renewOrThrow();
    response = await send();
    if (response.status === 401) {
      tokens.clear();
      throw new SessionExpiredError();
    }
  }

  /* A refusal still arrives as JSON — validation, rate limiting, a gateway
     page — so the ordinary error path reads it. The stream only begins on a
     response that was accepted. */
  if (!response.ok) throw await toApiError(response);
  if (!response.body) {
    throw new ApiError(
      response.status,
      "no_stream",
      "This browser could not read a streamed answer. Try again, or use a " +
        "different browser.",
    );
  }

  return response;
}

/** For list endpoints, which return `{ data, meta }`. */
export async function requestPaged<T, Extra = unknown>(
  path: string,
  options: RequestOptions = {},
): Promise<Paged<T, Extra>> {
  const { method = "GET", query, signal } = options;

  let sentWith: string | null = null;
  const send = async () => {
    const headers: Record<string, string> = {};
    const access = tokens.access();
    sentWith = access;
    if (access) headers["Authorization"] = `Bearer ${access}`;
    return fetch(buildUrl(path, query), {
      method,
      headers,
      ...(signal ? { signal } : {}),
    });
  };

  let response: Response;
  try {
    response = await readAfterThrottle(send, method, signal);
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError")
      throw error;
    throw new ApiError(
      0,
      "network_error",
      "The app cannot reach the server. Check your internet connection, then " +
        "try again.",
    );
  }

  if (response.status === 401) {
    await renewOrThrow();
    response = await readAfterThrottle(send, method, signal);
    if (response.status === 401) {
      tokens.clear();
      throw new SessionExpiredError();
    }
  }

  if (response.status === 403 && (await heldMoved(sentWith)))
    response = await readAfterThrottle(send, method, signal);

  if (!response.ok) throw await toApiError(response);
  return (await response.json()) as Paged<T, Extra>;
}

/**
 * Timeouts for the reachability probe, one per attempt.
 *
 * Five seconds rather than the three this used to allow itself, and three
 * attempts rather than one. The cost of patience is asymmetric: a server that
 * is genuinely down refuses the connection immediately — all three attempts
 * fail in well under a second, so nobody waits — while a server that is merely
 * slow is the case where being wrong is expensive.
 */
const PROBE_TIMEOUTS_MS = [5000, 5000, 5000];

/** Grows with each retry, so a struggling server is not hit three times in a row. */
const PROBE_GAP_MS = 300;

/**
 * True when the API is reachable.
 *
 * ## What this decides, and why it earned a rewrite
 *
 * This is not a banner. `lib/store/session.ts` reads it to choose which product
 * the reader is in: answer `false` and a *development* build swaps a live,
 * authenticated session for the offline demo, whose figures are invented and
 * whose personas are seeded. A production build has no demo to fall back to, so
 * the same answer instead reports an outage on a server that is serving.
 *
 * The version this replaces made that decision from **one attempt with a
 * three-second fuse**, and returned `false` for every way it could fail —
 * timeout, navigation abort, transient blip, DNS hiccup, all alike. It was
 * observed on 5 September 2026 doing exactly what that implies: mid-session,
 * with `/health` answering 200 to every request made against it by hand, two
 * screens dropped to *"The API is not running, so this is the demo."*
 *
 * Three seconds is not a long time on a Lagos mobile connection, and it was not
 * a long time on this app either while a single page load fired sixty requests
 * — see `lib/shared-resource.ts` for that half, which is the same incident from
 * the other end.
 *
 * ## Any answer means reachable, and 404 is the exception
 *
 * `response.ok` was too strict. A 429 is the rate limiter, a 503 is a database
 * that has not finished waking up, a 500 is a bug — every one of them is a
 * server that is **there**, answering, holding a session that is still valid.
 * Swapping the product out from under somebody because their own request burst
 * tripped a rate limit is the worst reading of a 429 available.
 *
 * A 404 is the one status that genuinely means "not our API": `NEXT_PUBLIC_API_URL`
 * points somewhere that is not this backend. It is not retried, because a second
 * request to a wrong URL is still a wrong URL.
 */
export async function ping(): Promise<boolean> {
  const url = `${BASE_URL.replace(/\/api\/v1$/, "")}/health`;

  for (let attempt = 0; attempt < PROBE_TIMEOUTS_MS.length; attempt += 1) {
    if (attempt > 0) {
      await new Promise((resolve) =>
        setTimeout(resolve, PROBE_GAP_MS * attempt),
      );
    }
    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(PROBE_TIMEOUTS_MS[attempt] ?? 5000),
        /* A cached 200 from before an outage would answer for a server that is
           no longer there — the one direction this must not be wrong in. */
        cache: "no-store",
      });
      return response.status !== 404;
    } catch {
      /* Timed out, refused, or the network went away. Try again — and if this
         was the last attempt, fall through to the `false` below. */
    }
  }
  return false;
}

export const apiBaseUrl = BASE_URL;

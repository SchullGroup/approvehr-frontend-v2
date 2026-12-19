import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ApiError,
  SessionExpiredError,
  request,
  tokens,
} from "@/lib/api/client";

/**
 * Only a refused renewal signs somebody out.
 *
 * The access token lasts 15 minutes and is renewed in the background. Every
 * failure of that renewal used to clear the tokens: a laptop waking before its
 * wifi was back, one 502 while the API redeployed, a burst of requests that
 * earned a 429. Each signed somebody out of a session that was fine.
 *
 * The rule now: the server saying no (401 or 403) ends the session; anything
 * that is not an answer leaves the tokens where they are, fails only the request
 * that needed them, and lets the next one renew.
 */

const fetchMock = vi.fn();

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

const renewed = () =>
  json(200, { data: { accessToken: "access-2", refreshToken: "refresh-2" } });

const refreshCalls = () =>
  fetchMock.mock.calls.filter(([url]) => String(url).includes("/auth/refresh"))
    .length;

/** Everything but the renewal answers 401 until the access token has changed. */
function api(renewal: () => Response | Promise<Response>) {
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    if (String(url).includes("/auth/refresh")) return renewal();
    const sent = new Headers(init?.headers).get("Authorization");
    return sent === "Bearer access-2"
      ? json(200, { data: { id: "emp-1" } })
      : json(401, { error: { code: "unauthorized", message: "Expired" } });
  });
}

/** Runs a request to the end, letting the retry waits pass without a real clock. */
async function settle<T>(sent: Promise<T>) {
  const outcome = sent.then(
    (value) => ({ value }),
    (error: unknown) => ({ error }),
  );
  await vi.advanceTimersByTimeAsync(10_000);
  return outcome;
}

beforeEach(() => {
  vi.useFakeTimers();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  tokens.set("access-1", "refresh-1");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  tokens.clear();
});

describe("a renewal that fails without an answer", () => {
  it("keeps the session when the network is down, and tries again first", async () => {
    api(() => {
      throw new TypeError("Failed to fetch");
    });

    const result = await settle(request("/employees"));

    expect(result).toHaveProperty("error");
    const { error } = result as { error: unknown };
    expect(error).toBeInstanceOf(ApiError);
    expect(error).not.toBeInstanceOf(SessionExpiredError);
    expect((error as ApiError).code).toBe("network_error");
    expect(tokens.has()).toBe(true);
    expect(tokens.refresh()).toBe("refresh-1");
    expect(refreshCalls()).toBe(3);
  });

  it("carries on when the network comes back on the second try", async () => {
    let attempt = 0;
    api(() => {
      attempt += 1;
      if (attempt === 1) throw new TypeError("Failed to fetch");
      return renewed();
    });

    const result = await settle(request<{ id: string }>("/employees"));

    expect(result).toEqual({ value: { id: "emp-1" } });
    expect(tokens.access()).toBe("access-2");
    expect(refreshCalls()).toBe(2);
  });

  it("keeps the session through a server error, and tries again", async () => {
    api(() => json(502, { error: { code: "bad_gateway", message: "Bad" } }));

    const result = await settle(request("/employees"));

    expect((result as { error: ApiError }).error).not.toBeInstanceOf(
      SessionExpiredError,
    );
    expect(tokens.has()).toBe(true);
    expect(refreshCalls()).toBe(3);
  });

  it("keeps the session on 'too many requests', and does not ask again", async () => {
    api(() => json(429, { error: { code: "rate_limited", message: "Slow" } }));

    const result = await settle(request("/employees"));

    expect((result as { error: ApiError }).error).not.toBeInstanceOf(
      SessionExpiredError,
    );
    expect(tokens.has()).toBe(true);
    expect(tokens.refresh()).toBe("refresh-1");
    expect(refreshCalls()).toBe(1);
  });

  it("keeps the session when a 200 is not the answer", async () => {
    api(
      () =>
        new Response("<html>gateway</html>", {
          status: 200,
          headers: { "content-type": "text/html" },
        }),
    );

    const result = await settle(request("/employees"));

    expect((result as { error: ApiError }).error).not.toBeInstanceOf(
      SessionExpiredError,
    );
    expect(tokens.has()).toBe(true);
  });
});

describe("a renewal the server refuses", () => {
  it.each([401, 403])(
    "signs out on %i, once, without asking again",
    async (status) => {
      api(() =>
        json(status, { error: { code: "unauthorized", message: "No" } }),
      );

      const result = await settle(request("/employees"));

      expect((result as { error: unknown }).error).toBeInstanceOf(
        SessionExpiredError,
      );
      expect(tokens.has()).toBe(false);
      expect(refreshCalls()).toBe(1);
    },
  );

  it("signs out when there is no refresh token to try", async () => {
    tokens.clear();
    api(renewed);

    const result = await settle(request("/employees"));

    expect((result as { error: unknown }).error).toBeInstanceOf(
      SessionExpiredError,
    );
    expect(refreshCalls()).toBe(0);
  });
});

describe("a renewal that works", () => {
  it("is not answered by an earlier attempt that had nothing to renew with", async () => {
    /* A request that finds nobody signed in used to leave its "no" in the
       shared slot, and the renewal after the next sign-in got that answer: a
       person signed in again was signed out when the first 15 minutes ran out. */
    tokens.clear();
    api(renewed);
    const before = await settle(request("/employees"));
    expect((before as { error: unknown }).error).toBeInstanceOf(
      SessionExpiredError,
    );

    tokens.set("access-1", "refresh-1");
    const after = await settle(request<{ id: string }>("/employees"));

    expect(after).toEqual({ value: { id: "emp-1" } });
    expect(refreshCalls()).toBe(1);
  });

  it("is shared by every request that needed one", async () => {
    api(renewed);

    const both = await settle(
      Promise.all([request("/employees"), request("/departments")]),
    );
    expect(both).toHaveProperty("value");
    expect(refreshCalls()).toBe(1);
    expect(tokens.access()).toBe("access-2");
  });
});

import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LoadFailure, failureMessage } from "@/components/ui";
import {
  ApiError,
  MAX_RETRY_WAIT_SECONDS,
  request,
  requestPaged,
  retryAfterSeconds,
} from "@/lib/api/client";
import { retryAfterOf } from "@/lib/api/failure";
import { actionMessage } from "@/lib/use-action";
import { waitWords } from "@/lib/wait-words";

/**
 * A refused read waits when the wait is short, and says the wait when it is not.
 *
 * The API refuses a session that has spent its budget with a 429 and, in `Retry-After`, the seconds
 * until its fixed window ends. That can be two seconds or thirteen minutes. What the client does with
 * it is decided here, and it is deliberately small:
 *
 * - a `GET` that will clear within `MAX_RETRY_WAIT_SECONDS` is sent again, once;
 * - nothing else is sent again, and in particular no write, however short the wait;
 * - a wait that is long, absent or unreadable is not waited for, and the error carries it so the
 *   sentence can say it.
 *
 * `fetch` is stubbed, so this is about what the client sends and what it throws, not about a server.
 */

const refusal = (retryAfter: string | null) =>
  new Response(
    JSON.stringify({
      error: {
        code: "rate_limited",
        message: "Too many requests. Slow down and try again shortly.",
      },
    }),
    {
      status: 429,
      headers: {
        "Content-Type": "application/json",
        ...(retryAfter === null ? {} : { "Retry-After": retryAfter }),
      },
    },
  );

const answer = <T,>(data: T) =>
  new Response(JSON.stringify({ data }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(Math, "random").mockReturnValue(0);
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Settles a request that is expected to reject, without an unhandled rejection in between. */
async function failure(promise: Promise<unknown>): Promise<unknown> {
  const settled = promise.then(
    () => null,
    (error: unknown) => error,
  );
  await vi.runAllTimersAsync();
  return settled;
}

describe("a read that was refused for going too fast", () => {
  it("is sent again once, after the wait, and the second answer is the answer", async () => {
    fetchMock
      .mockResolvedValueOnce(refusal("2"))
      .mockResolvedValueOnce(answer({ ok: true }));

    const pending = request<{ ok: boolean }>("/people");
    await vi.advanceTimersByTimeAsync(1999);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1);
    await expect(pending).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("is not sent a third time: a second refusal is the answer, and it carries its own wait", async () => {
    fetchMock
      .mockResolvedValueOnce(refusal("2"))
      .mockResolvedValueOnce(refusal("5"));

    const error = await failure(request("/people"));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(429);
    expect((error as ApiError).retryAfterSeconds).toBe(5);
  });

  it("is retried at the longest wait it will sit through, and not at one second more", async () => {
    fetchMock
      .mockResolvedValueOnce(refusal(String(MAX_RETRY_WAIT_SECONDS)))
      .mockResolvedValueOnce(answer(1));
    const pending = request<number>("/people");
    await vi.runAllTimersAsync();
    await expect(pending).resolves.toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    fetchMock.mockReset();
    fetchMock.mockResolvedValueOnce(
      refusal(String(MAX_RETRY_WAIT_SECONDS + 1)),
    );
    const error = await failure(request("/people"));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((error as ApiError).retryAfterSeconds).toBe(
      MAX_RETRY_WAIT_SECONDS + 1,
    );
  });

  it("is not waited for when the wait is long, and the error says how long", async () => {
    fetchMock.mockResolvedValueOnce(refusal("780"));
    const error = await failure(request("/people"));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((error as ApiError).status).toBe(429);
    expect((error as ApiError).retryAfterSeconds).toBe(780);
  });

  it("is not retried when the browser was not allowed to read a wait", async () => {
    fetchMock.mockResolvedValueOnce(refusal(null));
    const error = await failure(request("/people"));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((error as ApiError).retryAfterSeconds).toBeUndefined();
  });

  it("is not retried when the wait is a date and not seconds", async () => {
    fetchMock.mockResolvedValueOnce(refusal("Wed, 09 Dec 2026 10:00:00 GMT"));
    const error = await failure(request("/people"));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((error as ApiError).retryAfterSeconds).toBeUndefined();
  });

  it("is dropped, with no second request, when the screen goes away during the wait", async () => {
    fetchMock.mockResolvedValueOnce(refusal("5"));
    const controller = new AbortController();
    const pending = request("/people", { signal: controller.signal });
    const settled = pending.then(
      () => null,
      (error: unknown) => error,
    );
    await vi.advanceTimersByTimeAsync(1000);
    controller.abort();
    await vi.runAllTimersAsync();

    const error = await settled;
    expect(error).toBeInstanceOf(DOMException);
    expect((error as DOMException).name).toBe("AbortError");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("is also retried when it is a list", async () => {
    fetchMock.mockResolvedValueOnce(refusal("1")).mockResolvedValueOnce(
      new Response(JSON.stringify({ data: [1], meta: { total: 1 } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const pending = requestPaged<number>("/people");
    await vi.runAllTimersAsync();
    await expect(pending).resolves.toEqual({ data: [1], meta: { total: 1 } });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("a write that was refused for going too fast", () => {
  it.each(["POST", "PATCH", "PUT", "DELETE"] as const)(
    "is not sent again, whatever the wait: %s",
    async (method) => {
      fetchMock.mockResolvedValueOnce(refusal("1"));
      const error = await failure(request("/people", { method, body: {} }));
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect((error as ApiError).status).toBe(429);
      expect((error as ApiError).retryAfterSeconds).toBe(1);
    },
  );
});

describe("what a refusal that is not about speed does", () => {
  it("carries no wait on a 500, even when a Retry-After is attached to it", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: { code: "x", message: "no" } }), {
        status: 503,
        headers: { "Retry-After": "30" },
      }),
    );
    const error = await failure(request("/people"));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((error as ApiError).status).toBe(503);
    expect((error as ApiError).retryAfterSeconds).toBeUndefined();
  });
});

describe("retryAfterSeconds", () => {
  const withHeader = (value: string | null) =>
    new Response(null, {
      status: 429,
      headers: value === null ? {} : { "Retry-After": value },
    });

  it.each([
    ["0", 0],
    ["1", 1],
    [" 42 ", 42],
    ["899", 899],
  ])("reads %j as %i seconds", (raw, seconds) => {
    expect(retryAfterSeconds(withHeader(raw))).toBe(seconds);
  });

  it.each([null, "", "soon", "-3", "1.5", "12s", "1234567"])(
    "reads %j as no wait",
    (raw) => {
      expect(retryAfterSeconds(withHeader(raw))).toBeNull();
    },
  );
});

describe("retryAfterOf", () => {
  it("is the wait on a 429 that carried one", () => {
    const error = new ApiError(
      429,
      "rate_limited",
      "Slow down.",
      undefined,
      90,
    );
    expect(retryAfterOf(error)).toBe(90);
  });

  it("is null for a 429 that did not, and for anything that is not a 429", () => {
    expect(
      retryAfterOf(new ApiError(429, "rate_limited", "Slow down.")),
    ).toBeNull();
    expect(
      retryAfterOf(new ApiError(500, "internal", "No.", undefined, 90)),
    ).toBeNull();
    expect(retryAfterOf(new Error("boom"))).toBeNull();
    expect(retryAfterOf("text")).toBeNull();
  });
});

describe("waitWords", () => {
  it.each([
    [1, "less than a minute"],
    [59, "less than a minute"],
    [60, "about a minute"],
    [61, "about 2 minutes"],
    [120, "about 2 minutes"],
    [121, "about 3 minutes"],
    [720, "about 12 minutes"],
    [899, "about 15 minutes"],
    [3599, "more than an hour"],
    [3600, "more than an hour"],
  ])("says %i seconds as %j", (seconds, words) => {
    expect(waitWords(seconds)).toBe(words);
  });

  it("rounds up, so somebody who comes back at the time named is not refused again", () => {
    expect(waitWords(661)).toBe("about 12 minutes");
    expect(waitWords(721)).toBe("about 13 minutes");
  });

  it.each([0, -5, Number.NaN, Number.POSITIVE_INFINITY, null, undefined])(
    "makes no claim about %s",
    (seconds) => {
      expect(waitWords(seconds)).toBeNull();
    },
  );
});

describe("the sentences", () => {
  const throttled = (seconds?: number) =>
    new ApiError(429, "rate_limited", "Too many requests.", undefined, seconds);

  it("a failed read says when to come back, where the server said", () => {
    expect(failureMessage(throttled(720), "the payslips")).toBe(
      "Too many requests at once. Try again in about 12 minutes.",
    );
  });

  it("a failed read keeps its old sentence where the server did not say", () => {
    expect(failureMessage(throttled(), "the payslips")).toBe(
      "Too many requests at once. Wait a moment, then try again.",
    );
  });

  it("a failed save says when to come back, where the server said", () => {
    expect(actionMessage(throttled(45), "the change")).toBe(
      "Too many requests at once. Try again in less than a minute.",
    );
  });

  it("a failed save keeps its old sentence where the server did not say", () => {
    expect(actionMessage(throttled(), "the change")).toBe(
      "Too many requests at once. Wait a moment, then try again.",
    );
  });

  it("the card a person sees carries the wait", () => {
    render(<LoadFailure error={throttled(720)} subject="the payslips" />);
    expect(
      screen.getByText(
        /Too many requests at once\. Try again in about 12 minutes\./,
      ),
    ).toBeTruthy();
  });

  it("never prints the status code or a countdown", () => {
    const text = failureMessage(throttled(720), "the payslips");
    expect(text).not.toMatch(/429|720|\bseconds?\b/);
  });
});

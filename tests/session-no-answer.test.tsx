import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A reload nobody answered is not a sign-out.
 *
 * Production held each person to 300 requests in fifteen minutes and Home alone asks for 28, so ten
 * reloads were refused, and the page put up the sign-in form over a session that was fine. Waiting a
 * quarter of an hour opened the app again with no password, which is how we know it was.
 */

const fetchMock = vi.fn();
const USER = {
  id: "u1",
  email: "ada@example.com",
  firstName: "Ada",
  lastName: "Obi",
  organizationId: "o1",
  employeeId: "e1",
  permissions: [],
  roles: [],
  tourDismissedAt: null,
};
const answer = (
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
const refused = (seconds: number) =>
  answer(
    429,
    { error: { code: "rate_limited", message: "Too many requests." } },
    { "retry-after": String(seconds) },
  );

let meAnswers: (() => Response)[] = [];

async function open() {
  vi.resetModules();
  const { tokens } = await import("@/lib/api/client");
  tokens.set("access-1", "refresh-1");
  const { AuthGate } = await import("@/components/portal/auth-gate");
  render(<AuthGate>The app</AuthGate>);
  await act(async () => vi.advanceTimersByTimeAsync(50));
  return tokens;
}

beforeEach(() => {
  vi.useFakeTimers();
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (url: string) => {
    if (!String(url).includes("/auth/me")) return answer(404, {});
    const next = meAnswers.length > 1 ? meAnswers.shift()! : meAnswers[0]!;
    return next();
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

const signInForm = () => screen.queryByRole("heading", { name: "Sign in" });

describe("a page load that was refused as one request too many", () => {
  it("says they are still signed in, and opens by itself", async () => {
    meAnswers = [() => refused(30), () => answer(200, { data: USER })];
    const tokens = await open();
    expect(signInForm()).toBeNull();
    expect(screen.getByRole("status").textContent).toContain("still signed in");
    expect(tokens.has()).toBe(true);

    await act(async () => vi.advanceTimersByTimeAsync(31_000));
    expect(screen.getByText("The app")).toBeTruthy();
  });

  it("looks again when asked", async () => {
    meAnswers = [() => refused(600), () => answer(200, { data: USER })];
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await act(async () => vi.advanceTimersByTimeAsync(50));
    expect(screen.getByText("The app")).toBeTruthy();
  });
});

describe("a page load during a release", () => {
  it("keeps the spinner for one miss, then opens", async () => {
    meAnswers = [() => answer(503, {}), () => answer(200, { data: USER })];
    await open();
    expect(signInForm()).toBeNull();
    expect(screen.getByText("Loading your session")).toBeTruthy();
    await act(async () => vi.advanceTimersByTimeAsync(2_100));
    expect(screen.getByText("The app")).toBeTruthy();
  });

  it("keeps looking for as long as it takes", async () => {
    meAnswers = [() => answer(502, {})];
    await open();
    await act(async () => vi.advanceTimersByTimeAsync(400_000));
    expect(signInForm()).toBeNull();
    meAnswers = [() => answer(200, { data: USER })];
    await act(async () => vi.advanceTimersByTimeAsync(31_000));
    expect(screen.getByText("The app")).toBeTruthy();
  });
});

describe("a session the server has ended", () => {
  it("still shows the sign-in form", async () => {
    fetchMock.mockImplementation(async () =>
      answer(401, { error: { code: "unauthorized", message: "Expired" } }),
    );
    meAnswers = [];
    const tokens = await open();
    await act(async () => vi.advanceTimersByTimeAsync(100));
    expect(signInForm()).toBeTruthy();
    expect(tokens.has()).toBe(false);
  });
});

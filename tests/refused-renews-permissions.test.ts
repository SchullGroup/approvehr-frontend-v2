import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A new permission works as soon as the page it opens is refused.
 *
 * The sign-in carries what its holder may do for up to fifteen minutes, so somebody
 * just given "Approve expenses" read "You cannot see the claims waiting for you" until
 * it renewed itself (UAT 24 Dec 2026).
 */

const fetchMock = vi.fn();

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

const signedInWith = (...perms: string[]) =>
  `h.${btoa(JSON.stringify({ perms })).replace(/=+$/, "")}.s`;

const OLD = signedInWith("VIEW_REPORTS");
const NEW = signedInWith("VIEW_REPORTS", "APPROVE_EXPENSES");

const calls = (path: string) =>
  fetchMock.mock.calls.filter(([url]) => String(url).includes(path)).length;

/** Refuses anybody whose sign-in does not carry the permission. */
function api(renewsTo: string) {
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    if (String(url).includes("/auth/refresh"))
      return json(200, {
        data: { accessToken: renewsTo, refreshToken: "refresh-2" },
      });
    const sent = new Headers(init?.headers).get("Authorization");
    return sent === `Bearer ${NEW}`
      ? json(200, { data: [{ id: "claim-1" }], meta: { total: 1 } })
      : json(403, { error: { code: "forbidden", message: "Not yours." } });
  });
}

async function client() {
  vi.resetModules();
  const loaded = await import("@/lib/api/client");
  loaded.tokens.set(OLD, "refresh-1");
  return loaded;
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe("being refused with an old sign-in", () => {
  it("renews it and asks again when there is more in the new one", async () => {
    api(NEW);
    const { requestPaged, request } = await client();
    const page = await requestPaged("/reimbursements/pending");
    expect(page.data).toEqual([{ id: "claim-1" }]);
    await expect(request("/reimbursements/pending")).resolves.toBeTruthy();
    expect(calls("/auth/refresh")).toBe(1);
  });

  it("lets every panel on the page share the one renewal", async () => {
    api(NEW);
    const { request } = await client();
    const answers = await Promise.all([
      request("/reimbursements/pending"),
      request("/reimbursements/pending"),
      request("/reimbursements/pending"),
    ]);
    expect(answers).toHaveLength(3);
    expect(calls("/auth/refresh")).toBe(1);
  });

  it("does not ask twice, or renew again, when nothing changed", async () => {
    api(OLD);
    const { request, ApiError } = await client();
    await expect(request("/reimbursements/pending")).rejects.toBeInstanceOf(
      ApiError,
    );
    await expect(request("/reimbursements/pending")).rejects.toThrow(
      "Not yours.",
    );
    expect(calls("/reimbursements/pending")).toBe(2);
    expect(calls("/auth/refresh")).toBe(1);
  });
});

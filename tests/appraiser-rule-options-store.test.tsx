import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/client";
import type { ApiAppraiserRuleOptions } from "@/lib/api/appraiser-rule-options";

/**
 * The hook behind the Appraisers tab.
 *
 * What a screen can rely on: not connected, or no permission to change settings (the server refuses the
 * read to anybody else), is no request and no settings; a
 * server that predates the route is not a failure and not a company on its defaults; an answer it cannot
 * read is a failure and never "both at their defaults"; and **a write never blanks the screen**: the
 * server's reply is published into the view at once and the whole view is read again, and an older answer
 * never covers a newer one.
 */

const api = vi.hoisted(() => ({ read: vi.fn(), save: vi.fn() }));
const session = vi.hoisted(() => ({ isConnected: true }));
const can = vi.hoisted(() => ({ held: new Set<string>() }));

vi.mock("@/lib/api/appraiser-rule-options", async (original) => ({
  ...(await original<typeof import("@/lib/api/appraiser-rule-options")>()),
  appraiserRuleOptionsApi: api,
}));
vi.mock("@/lib/store/session", async (original) => ({
  ...(await original<typeof import("@/lib/store/session")>()),
  useSession: () => session,
}));
vi.mock("@/lib/permissions", async (original) => ({
  ...(await original<typeof import("@/lib/permissions")>()),
  useCan: (permission: string) => can.held.has(permission),
}));

import { useAppraiserRuleOptions } from "@/lib/store/appraiser-rule-options";

const options = (
  over: Partial<ApiAppraiserRuleOptions> = {},
): ApiAppraiserRuleOptions => ({
  departmentRulesReachSubDepartments: false,
  appraiserRulePrecedence: "CONFLICT",
  reach: { sentence: "Off now.", people: 0 },
  precedence: { sentence: "Neither.", people: 0 },
  when: "When a period starts.",
  ...over,
});

beforeEach(() => {
  vi.resetAllMocks();
  session.isConnected = true;
  can.held = new Set(["MANAGE_SETTINGS", "EDIT_RECORDS"]);
  api.read.mockResolvedValue(options());
});

describe("reading", () => {
  it("asks once, and gives the settings the server sent", async () => {
    const { result } = renderHook(() => useAppraiserRuleOptions());
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.view).not.toBeNull());
    expect(result.current.view).toEqual(options());
    expect(result.current.loading).toBe(false);
    expect(api.read).toHaveBeenCalledTimes(1);
  });

  it("asks nothing with no server, and is quiet about it", () => {
    session.isConnected = false;
    const { result } = renderHook(() => useAppraiserRuleOptions());
    expect(api.read).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({
      view: null,
      loading: false,
      error: null,
      predates: false,
      connected: false,
    });
  });

  it("asks nothing for somebody who may not change settings", () => {
    can.held = new Set();
    const { result } = renderHook(() => useAppraiserRuleOptions());
    expect(api.read).not.toHaveBeenCalled();
    expect(result.current.view).toBeNull();
    expect(result.current.editable).toBe(false);
  });

  it("asks nothing for somebody who can edit records but not settings: the server would refuse", () => {
    can.held = new Set(["EDIT_RECORDS"]);
    const { result } = renderHook(() => useAppraiserRuleOptions());
    expect(api.read).not.toHaveBeenCalled();
    expect(result.current.view).toBeNull();
    expect(result.current.editable).toBe(false);
  });

  it("asks for somebody who may only change settings", async () => {
    can.held = new Set(["MANAGE_SETTINGS"]);
    const { result } = renderHook(() => useAppraiserRuleOptions());
    await waitFor(() => expect(result.current.view).not.toBeNull());
    expect(result.current.editable).toBe(true);
  });

  it("is a server that predates the route, not a failure and not a company on its defaults", async () => {
    api.read.mockRejectedValue(new ApiError(404, "not_found", "No route."));
    const { result } = renderHook(() => useAppraiserRuleOptions());
    await waitFor(() => expect(result.current.predates).toBe(true));
    expect(result.current.error).toBeNull();
    expect(result.current.view).toBeNull();
  });

  it("is a failure, and not a company on its defaults, for an answer it cannot read", async () => {
    api.read.mockResolvedValue(null);
    const { result } = renderHook(() => useAppraiserRuleOptions());
    await waitFor(() => expect(result.current.error).not.toBeNull());
    expect(result.current.view).toBeNull();
    expect(result.current.predates).toBe(false);
  });
});

describe("a write never blanks the screen", () => {
  it("publishes the server's answer at once, while the whole view is read again", async () => {
    const { result } = renderHook(() => useAppraiserRuleOptions());
    await waitFor(() => expect(result.current.view).not.toBeNull());

    const after = options({
      departmentRulesReachSubDepartments: true,
      reach: { sentence: "On now.", people: 3 },
    });
    api.save.mockResolvedValue(after);
    let release: (view: ApiAppraiserRuleOptions) => void = () => undefined;
    api.read.mockReturnValue(new Promise((resolve) => (release = resolve)));

    await act(async () => {
      await result.current.save({ departmentRulesReachSubDepartments: true });
    });
    /* The read has not answered. The screen already shows what the server said. */
    expect(result.current.view).toEqual(after);
    expect(result.current.loading).toBe(false);
    expect(api.save).toHaveBeenCalledWith({
      departmentRulesReachSubDepartments: true,
    });

    /* A fresh read replaces it, so an older answer never covers a newer one. */
    const newer = options({
      departmentRulesReachSubDepartments: true,
      reach: { sentence: "On now, and 4 are covered.", people: 4 },
    });
    await act(async () => release(newer));
    await waitFor(() => expect(result.current.view).toEqual(newer));
  });

  it("throws a refusal for the screen to say in the server's words, and leaves the view as it was", async () => {
    const { result } = renderHook(() => useAppraiserRuleOptions());
    await waitFor(() => expect(result.current.view).not.toBeNull());
    api.save.mockRejectedValue(
      new ApiError(403, "forbidden", "You cannot choose your own appraiser."),
    );
    await act(async () => {
      await expect(
        result.current.save({ appraiserRulePrecedence: "TEAM" }),
      ).rejects.toThrow("You cannot choose your own appraiser.");
    });
    expect(result.current.view).toEqual(options());
  });
});

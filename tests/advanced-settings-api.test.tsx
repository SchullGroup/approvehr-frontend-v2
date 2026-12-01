import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { ApiError } from "@/lib/api/client";
import { wireHow, wireRead } from "./advanced-settings-fixtures";

/**
 * A period's Advanced settings: the five calls, and the hooks that read them.
 *
 * What each hook does with a missing route, a started period on the old maths, a failed read and no
 * server matters as much as the path. A server that does not have the route must read as "no button",
 * the old-maths period must keep its sentence, and a failed read must never read as either: a button
 * that was hidden because a request stumbled is a feature the product quietly lost.
 */

let request: Mock<(...args: unknown[]) => Promise<unknown>>;
let connected = true;

vi.mock("@/lib/api/client", async (original) => {
  const real = await original<typeof import("@/lib/api/client")>();
  return {
    ...real,
    request: (...args: unknown[]) => request(...args),
    requestPaged: vi.fn(),
  };
});
vi.mock("@/lib/store/session", async (original) => ({
  ...(await original<typeof import("@/lib/store/session")>()),
  useSession: () => ({ isConnected: connected }),
}));

const { advancedSettingsApi } = await import("@/lib/api/advanced-settings");
const { useAdvancedSettings, useHowItWorks } =
  await import("@/lib/store/advanced-settings");

const READ = wireRead();

beforeEach(() => {
  connected = true;
  request = vi.fn().mockResolvedValue(READ);
});

describe("the calls", () => {
  it("reads one period's settings by its id", async () => {
    await advancedSettingsApi.read("a/b c");
    expect(request.mock.calls[0]![0]).toBe(
      "/performance/cycles/a%2Fb%20c/advanced-settings",
    );
  });

  it("saves the changes, whole values, as a PUT with a `changes` list", async () => {
    const changes = [
      {
        key: "appraisalWeights",
        value: { RESULTS: 5000, MANAGER: 3000, SELF: 2000 },
      },
    ];
    await advancedSettingsApi.save("c1", changes);
    expect(request.mock.calls[0]).toEqual([
      "/performance/cycles/c1/advanced-settings",
      { method: "PUT", body: { changes } },
    ]);
  });

  it("checks the same body, writing nothing", async () => {
    const changes = [{ key: "weightSubsections", value: false }];
    const controller = new AbortController();
    await advancedSettingsApi.check("c1", changes, controller.signal);
    expect(request.mock.calls[0]).toEqual([
      "/performance/cycles/c1/advanced-settings/check",
      { method: "POST", body: { changes }, signal: controller.signal },
    ]);
  });

  it("resets one key with a DELETE on that key", async () => {
    await advancedSettingsApi.reset("c1", "sections.MANAGER");
    expect(request.mock.calls[0]).toEqual([
      "/performance/cycles/c1/advanced-settings/sections.MANAGER",
      { method: "DELETE" },
    ]);
  });

  it("asks how it works for a period, or for the company with none", async () => {
    await advancedSettingsApi.howItWorks("c 1");
    await advancedSettingsApi.howItWorks();
    expect(request.mock.calls[0]![0]).toBe(
      "/performance/how-it-works?cycleId=c%201",
    );
    expect(request.mock.calls[1]![0]).toBe("/performance/how-it-works");
  });
});

describe("the read", () => {
  it("answers the period's settings", async () => {
    const { result } = renderHook(() => useAdvancedSettings("cycle-1"));
    await waitFor(() => expect(result.current.read).not.toBeNull());
    expect(result.current.read?.keys.length).toBeGreaterThan(5);
    expect(result.current.predates).toBe(false);
    expect(result.current.oldMaths).toBeNull();
    expect(result.current.error).toBeNull();
  });

  it("reads a server without the route as absent, not as off and not as a failure", async () => {
    request.mockRejectedValue(new ApiError(404, "not_found", "No such route."));
    const { result } = renderHook(() => useAdvancedSettings("cycle-1"));
    await waitFor(() => expect(result.current.predates).toBe(true));
    expect(result.current.read).toBeNull();
    expect(result.current.error).toBeNull();
    expect(result.current.oldMaths).toBeNull();
  });

  it("keeps the server's sentence for a started period on the old maths", async () => {
    const SAID =
      "This period was scored before the new structure existed, so there is nothing to show for it.";
    request.mockRejectedValue(new ApiError(409, "conflict", SAID));
    const { result } = renderHook(() => useAdvancedSettings("cycle-1"));
    await waitFor(() => expect(result.current.oldMaths).toBe(SAID));
    expect(result.current.read).toBeNull();
    expect(result.current.predates).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it("keeps a failed read as a failure, never as absent", async () => {
    request.mockRejectedValue(new ApiError(500, "server_error", "Boom"));
    const { result } = renderHook(() => useAdvancedSettings("cycle-1"));
    await waitFor(() => expect(result.current.error).not.toBeNull());
    expect(result.current.predates).toBe(false);
    expect(result.current.read).toBeNull();
  });

  it("reads an answer with no keys as absent: a button over nothing has no outcome", async () => {
    request.mockResolvedValue({ cycle: { id: "cycle-1" } });
    const { result } = renderHook(() => useAdvancedSettings("cycle-1"));
    await waitFor(() => expect(result.current.predates).toBe(true));
    expect(result.current.read).toBeNull();
  });

  it("says nothing while no server is connected", () => {
    connected = false;
    const { result } = renderHook(() => useAdvancedSettings("cycle-1"));
    expect(result.current.read).toBeNull();
    expect(result.current.predates).toBe(false);
    expect(result.current.loading).toBe(false);
    expect(request).not.toHaveBeenCalled();
  });

  it("holds the last answer while the next one is on its way", async () => {
    const { result } = renderHook(() => useAdvancedSettings("cycle-1"));
    await waitFor(() => expect(result.current.read).not.toBeNull());
    request.mockImplementation(() => new Promise(() => undefined));
    act(() => result.current.reload());
    expect(result.current.read).not.toBeNull();
    expect(result.current.loading).toBe(false);
  });

  it("reads again after a refused write, because the screen is probably out of date", async () => {
    const { result } = renderHook(() => useAdvancedSettings("cycle-1"));
    await waitFor(() => expect(result.current.read).not.toBeNull());
    const before = request.mock.calls.length;
    request.mockRejectedValueOnce(
      new ApiError(409, "conflict", "It has started."),
    );
    await expect(
      result.current.save([{ key: "weightSubsections", value: false }]),
    ).rejects.toThrow("It has started.");
    await waitFor(() =>
      expect(request.mock.calls.length).toBeGreaterThan(before + 1),
    );
    expect(request.mock.calls.at(-1)![0]).toBe(
      "/performance/cycles/cycle-1/advanced-settings",
    );
  });

  it("drops a held answer the moment a read fails", async () => {
    const { result, rerender } = renderHook(() =>
      useAdvancedSettings("cycle-1"),
    );
    await waitFor(() => expect(result.current.read).not.toBeNull());
    request.mockRejectedValue(new ApiError(500, "server_error", "Boom"));
    act(() => result.current.reload());
    rerender();
    await waitFor(() => expect(result.current.error).not.toBeNull());
    expect(result.current.read).toBeNull();
  });
});

describe("how it works", () => {
  it("answers the explanation", async () => {
    request.mockResolvedValue(wireHow());
    const { result } = renderHook(() => useHowItWorks("cycle-1"));
    await waitFor(() => expect(result.current.data).not.toBeNull());
    expect(result.current.absent).toBe(false);
  });

  it("is absent for a server without it, with no server, and for a shape it cannot read", async () => {
    request.mockRejectedValue(new ApiError(404, "not_found", "No such route."));
    const missing = renderHook(() => useHowItWorks(null));
    await waitFor(() => expect(missing.result.current.absent).toBe(true));
    expect(missing.result.current.error).toBeNull();

    connected = false;
    expect(renderHook(() => useHowItWorks(null)).result.current.absent).toBe(
      true,
    );

    connected = true;
    request.mockResolvedValue({ nothing: "useful" });
    const odd = renderHook(() => useHowItWorks("c2"));
    await waitFor(() => expect(odd.result.current.absent).toBe(true));
    expect(odd.result.current.data).toBeNull();
  });

  it("keeps a failure as a failure, not as absent, so the old words never stand in for a stumble", async () => {
    request.mockRejectedValue(new ApiError(500, "server_error", "Boom"));
    const { result } = renderHook(() => useHowItWorks(null));
    await waitFor(() => expect(result.current.error).not.toBeNull());
    expect(result.current.absent).toBe(false);
  });
});

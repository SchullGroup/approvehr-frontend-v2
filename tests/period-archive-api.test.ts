import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { ApiError } from "@/lib/api/client";

/**
 * Putting a period away: the paths, the verbs, what the store does offline, and the one list that asks
 * for the archive.
 *
 * None of it is visible to `tsc`: a path is a string, and a list that asks for the archive from a
 * server that does not have one gets every period back, which would then be listed as archived.
 */

let request: Mock<(...args: unknown[]) => Promise<unknown>>;
let requestPaged: Mock<(...args: unknown[]) => Promise<unknown>>;
let connected = true;

vi.mock("@/lib/api/client", async (original) => {
  const real = await original<typeof import("@/lib/api/client")>();
  return {
    ...real,
    request: (...args: unknown[]) => request(...args),
    requestPaged: (...args: unknown[]) => requestPaged(...args),
  };
});
vi.mock("@/lib/store/session", async (original) => ({
  ...(await original<typeof import("@/lib/store/session")>()),
  useSession: () => ({ isConnected: connected }),
}));

const { performanceApi } = await import("@/lib/api/performance");
const { useCycleMutations, useArchivedPeriods } =
  await import("@/lib/store/performance");

beforeEach(() => {
  request = vi.fn().mockResolvedValue({});
  requestPaged = vi.fn().mockResolvedValue({ data: [] });
  connected = true;
});

describe("the two calls", () => {
  it("archive is a POST to the period's archive route and sends no body", async () => {
    await performanceApi.archiveCycle("cyc-1");
    expect(request).toHaveBeenCalledWith("/performance/cycles/cyc-1/archive", {
      method: "POST",
    });
  });

  it("restore is a POST to the period's restore route and sends no body", async () => {
    await performanceApi.restoreCycle("cyc-1");
    expect(request).toHaveBeenCalledWith("/performance/cycles/cyc-1/restore", {
      method: "POST",
    });
  });

  it("hands back the period as the server sends it, with its archive date", async () => {
    const sent = { id: "cyc-1", archivedAt: "2026-12-07T10:00:00.000Z" };
    request.mockResolvedValue(sent);
    await expect(performanceApi.archiveCycle("cyc-1")).resolves.toBe(sent);
  });

  it("ends a period by the route that has always published it, and no new one", async () => {
    await performanceApi.closeCycle("cyc-1");
    expect(request).toHaveBeenCalledWith("/performance/cycles/cyc-1/close", {
      method: "POST",
    });
  });
});

describe("the store, connected", () => {
  it("archives and restores through those calls", async () => {
    const { result } = renderHook(() => useCycleMutations());
    await result.current.archive("cyc-2");
    await result.current.restore("cyc-2");
    expect(request).toHaveBeenNthCalledWith(
      1,
      "/performance/cycles/cyc-2/archive",
      { method: "POST" },
    );
    expect(request).toHaveBeenNthCalledWith(
      2,
      "/performance/cycles/cyc-2/restore",
      { method: "POST" },
    );
  });

  it("lets the server's refusal through in its own words", async () => {
    request.mockRejectedValue(
      new ApiError(
        409,
        "conflict",
        '"H2" is still running, so it cannot be archived. End it first (publish its results), then archive it.',
      ),
    );
    const { result } = renderHook(() => useCycleMutations());
    await expect(result.current.archive("cyc-3")).rejects.toThrow(
      /End it first/,
    );
  });
});

describe("the store, offline", () => {
  it("refuses both: an archive kept in this browser would hide nothing from anybody else", async () => {
    connected = false;
    const { result } = renderHook(() => useCycleMutations());
    await expect(result.current.archive("cyc-4")).rejects.toThrow(
      /needs the API/,
    );
    await expect(result.current.restore("cyc-4")).rejects.toThrow(
      /needs the API/,
    );
    expect(request).not.toHaveBeenCalled();
  });
});

describe("the archived list", () => {
  const row = (id: string, archivedAt: string | null | undefined) => ({
    id,
    name: id,
    stage: "PUBLISHED",
    ...(archivedAt === undefined ? {} : { archivedAt }),
  });

  it("asks for the archive, newest first", async () => {
    renderHook(() => useArchivedPeriods(true));
    await waitFor(() => expect(requestPaged).toHaveBeenCalled());
    const [path, options] = requestPaged.mock.calls[0] as [
      string,
      { query: Record<string, unknown> },
    ];
    expect(path).toBe("/performance/cycles");
    expect(options.query).toMatchObject({
      archived: "only",
      sort: "createdAt",
      order: "desc",
    });
  });

  it("keeps only the rows that say they are archived", async () => {
    requestPaged.mockResolvedValue({
      data: [
        row("away", "2026-12-07T10:00:00.000Z"),
        row("live", null),
        row("unsaid", undefined),
      ],
    });
    const { result } = renderHook(() => useArchivedPeriods(true));
    await waitFor(() => expect(result.current.periods).toHaveLength(1));
    expect(result.current.periods[0]?.id).toBe("away");
  });

  it("lists nothing from a server that has no archive: it answers with every period, none of them archived", async () => {
    requestPaged.mockResolvedValue({
      data: [row("a", undefined), row("b", undefined)],
    });
    const { result } = renderHook(() => useArchivedPeriods(true));
    await waitFor(() => expect(requestPaged).toHaveBeenCalled());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.periods).toEqual([]);
  });

  it("asks nothing until the tab is open", () => {
    renderHook(() => useArchivedPeriods(false));
    expect(requestPaged).not.toHaveBeenCalled();
  });

  it("asks nothing offline", () => {
    connected = false;
    renderHook(() => useArchivedPeriods(true));
    expect(requestPaged).not.toHaveBeenCalled();
  });
});

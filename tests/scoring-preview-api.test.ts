import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { ApiError } from "@/lib/api/client";

/**
 * The scoring preview call, and the hook that reads it.
 *
 * What the hook does with a refusal, a missing route and no server matters as much as the path:
 * a reader who may not see it must never be asked, a server that predates it must read as "no
 * preview" and a failure must never read as that, or "could not be read" would be drawn as "nothing
 * counts" under a warning that is not there.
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

const { performanceApi } = await import("@/lib/api/performance");
const { useScoringPreview } = await import("@/lib/store/performance");

const PREVIEW = {
  basis: null,
  from: "saved",
  appraisals: [],
  problems: [],
};

beforeEach(() => {
  request = vi.fn().mockResolvedValue(PREVIEW);
  connected = true;
});

describe("performanceApi.scoringPreview", () => {
  it("reads /performance/scoring-preview, with no period named", async () => {
    await performanceApi.scoringPreview();
    expect(request).toHaveBeenCalledWith("/performance/scoring-preview", {});
  });

  it("names a period in the query, encoded, when it is given one", async () => {
    await performanceApi.scoringPreview(undefined, "a b&c");
    expect(request).toHaveBeenCalledWith(
      "/performance/scoring-preview?cycleId=a%20b%26c",
      {},
    );
  });

  it("passes an abort signal through", async () => {
    const controller = new AbortController();
    await performanceApi.scoringPreview(controller.signal);
    expect(request).toHaveBeenCalledWith("/performance/scoring-preview", {
      signal: controller.signal,
    });
  });
});

describe("useScoringPreview", () => {
  it("does not ask for somebody who may not manage settings", () => {
    const { result } = renderHook(() => useScoringPreview(false));
    expect(request).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({
      preview: null,
      loading: false,
      error: null,
      predates: false,
    });
  });

  it("does not ask with no server, and is quiet about it", () => {
    connected = false;
    const { result } = renderHook(() => useScoringPreview(true));
    expect(request).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({
      preview: null,
      loading: false,
      error: null,
      predates: false,
    });
  });

  it("asks once and reads what came back", async () => {
    const { result } = renderHook(() => useScoringPreview(true));
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.preview).toEqual(PREVIEW));
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("reads a 404 as a server that predates it, not as an error", async () => {
    request = vi.fn().mockRejectedValue(new ApiError(404, "not_found", "gone"));
    const { result } = renderHook(() => useScoringPreview(true));
    await waitFor(() => expect(result.current.predates).toBe(true));
    expect(result.current.error).toBeNull();
    expect(result.current.preview).toBeNull();
  });

  it("keeps a failure a failure, and never reads it as a server without the preview", async () => {
    request = vi
      .fn()
      .mockRejectedValue(new ApiError(500, "server_error", "boom"));
    const { result } = renderHook(() => useScoringPreview(true));
    await waitFor(() => expect(result.current.error).not.toBeNull());
    expect(result.current.predates).toBe(false);
    expect(result.current.preview).toBeNull();
  });
});

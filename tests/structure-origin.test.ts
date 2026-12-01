import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { ApiError } from "@/lib/api/client";
import { wireStructure } from "./structure-fixtures";

/**
 * Where the company's scoring structure came from, as the draft period's weights card reads it.
 *
 * Only a clear answer is a claim: `edited`, `converted` or `default`. Everything else is `null`
 * (still reading, no server, switched off for a period that has started, a server that predates the
 * structure, a failed read, an answer this side does not know), and null keeps the card as it was.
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

const { useStructureOrigin } = await import("@/lib/store/structure-origin");

beforeEach(() => {
  request = vi.fn();
  connected = true;
});

const answers = (origin: unknown) =>
  request.mockResolvedValue({ ...wireStructure(), origin });

describe("the answers it gives", () => {
  it.each(["edited", "converted", "default"] as const)(
    "says %s when the server says so",
    async (origin) => {
      answers(origin);
      const { result } = renderHook(() => useStructureOrigin());
      await waitFor(() => expect(result.current).toBe(origin));
    },
  );

  it("reads the structure from /performance/scoring-structure and nothing else", async () => {
    answers("edited");
    const { result } = renderHook(() => useStructureOrigin());
    await waitFor(() => expect(result.current).toBe("edited"));
    expect(request.mock.calls[0]![0]).toBe("/performance/scoring-structure");
  });

  it("says nothing while the read is on its way", () => {
    request.mockReturnValue(new Promise(() => undefined));
    const { result } = renderHook(() => useStructureOrigin());
    expect(result.current).toBeNull();
  });

  it("says nothing for an origin it does not know, or one the server left out", async () => {
    answers("somebody-elses");
    const unknown = renderHook(() => useStructureOrigin());
    await waitFor(() => expect(request).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(unknown.result.current).toBeNull();

    request.mockReset();
    request.mockResolvedValue({ ...wireStructure(), origin: undefined });
    const absent = renderHook(() => useStructureOrigin());
    await waitFor(() => expect(request).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(absent.result.current).toBeNull();
  });

  it("says nothing for a server that predates the structure, and for one that failed", async () => {
    request.mockRejectedValue(new ApiError(404, "not_found", "No such route."));
    const missing = renderHook(() => useStructureOrigin());
    await waitFor(() => expect(request).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(missing.result.current).toBeNull();

    request.mockReset();
    request.mockRejectedValue(new ApiError(500, "server", "Something broke."));
    const failed = renderHook(() => useStructureOrigin());
    await waitFor(() => expect(request).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(failed.result.current).toBeNull();
  });
});

describe("when it does not ask", () => {
  it("asks nothing, and says nothing, with no server", () => {
    connected = false;
    answers("edited");
    const { result } = renderHook(() => useStructureOrigin());
    expect(request).not.toHaveBeenCalled();
    expect(result.current).toBeNull();
  });

  it("asks nothing, and says nothing, when it is switched off (a period that has started)", () => {
    answers("edited");
    const { result } = renderHook(() => useStructureOrigin(false));
    expect(request).not.toHaveBeenCalled();
    expect(result.current).toBeNull();
  });

  it("lets go of an answer when it is switched off afterwards", async () => {
    answers("edited");
    const { result, rerender } = renderHook(
      ({ on }: { on: boolean }) => useStructureOrigin(on),
      { initialProps: { on: true } },
    );
    await waitFor(() => expect(result.current).toBe("edited"));
    rerender({ on: false });
    expect(result.current).toBeNull();
  });
});

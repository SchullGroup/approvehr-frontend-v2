import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { ApiError } from "@/lib/api/client";
import { EMPTY_DRAFT, fromWire, toBody } from "@/lib/performance/structure";
import { wireStructure } from "./structure-fixtures";

/**
 * The three calls on the scoring structure, and the hook that reads and writes it.
 *
 * Nothing about a path or a body is visible to `tsc` (both are strings and objects), and the API
 * refuses a wrong one in a way that looks like a bug in the screen. What the hook does with a 404,
 * a failure and no server matters just as much: a server that predates the structure must leave the
 * parts list as it was, and **a failure must never read as that**, or a failed read would send the
 * wizard to write weights this server does not score on.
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
const { useScoringStructure } = await import("@/lib/store/performance");

beforeEach(() => {
  request = vi.fn().mockResolvedValue(wireStructure());
  connected = true;
});

describe("performanceApi", () => {
  it("reads the structure from /performance/scoring-structure", async () => {
    await performanceApi.scoringStructure();
    expect(request).toHaveBeenCalledWith("/performance/scoring-structure", {});
  });

  it("passes an abort signal through on the read", async () => {
    const controller = new AbortController();
    await performanceApi.scoringStructure(controller.signal);
    expect(request).toHaveBeenCalledWith("/performance/scoring-structure", {
      signal: controller.signal,
    });
  });

  it("asks the server's dry run with a POST of the whole set, and nothing else", async () => {
    const body = toBody(fromWire(wireStructure()), EMPTY_DRAFT);
    await performanceApi.checkStructure(body);
    expect(request).toHaveBeenCalledWith(
      "/performance/scoring-structure/check",
      {
        method: "POST",
        body,
      },
    );
  });

  it("passes an abort signal through on the dry run, so a draft that has moved on is dropped", async () => {
    const controller = new AbortController();
    const body = toBody(fromWire(wireStructure()), EMPTY_DRAFT);
    await performanceApi.checkStructure(body, controller.signal);
    expect(request).toHaveBeenCalledWith(
      "/performance/scoring-structure/check",
      {
        method: "POST",
        body,
        signal: controller.signal,
      },
    );
  });

  it("saves the whole set with a PUT to the same path as the read", async () => {
    const body = toBody(fromWire(wireStructure()), EMPTY_DRAFT);
    await performanceApi.putStructure(body);
    expect(request).toHaveBeenCalledWith("/performance/scoring-structure", {
      method: "PUT",
      body,
    });
  });
});

describe("useScoringStructure", () => {
  it("reads the structure and hands it over as the editor holds it", async () => {
    const { result } = renderHook(() => useScoringStructure());
    await waitFor(() => expect(result.current.structure).not.toBeNull());
    expect(
      result.current.structure!.appraisals.map((one) => one.appraisal),
    ).toEqual(["RESULTS", "MANAGER", "SELF"]);
    expect(result.current.predates).toBe(false);
    expect(result.current.source).toBe("api");
    expect(result.current.editable).toBe(true);
  });

  it("is a server that predates the structure on a 404, and not an error", async () => {
    request.mockRejectedValue(new ApiError(404, "not_found", "No such route."));
    const { result } = renderHook(() => useScoringStructure());
    await waitFor(() => expect(result.current.predates).toBe(true));
    expect(result.current.structure).toBeNull();
    expect(result.current.error).toBeNull();
    expect(result.current.loading).toBe(false);
  });

  it("is an error, and not a server that predates it, on a failure", async () => {
    request.mockRejectedValue(new ApiError(500, "server", "Something broke."));
    const { result } = renderHook(() => useScoringStructure());
    await waitFor(() => expect(result.current.error).not.toBeNull());
    expect(result.current.predates).toBe(false);
    expect(result.current.structure).toBeNull();
  });

  it("is an error on a refusal of the read too, never a server that predates it", async () => {
    request.mockRejectedValue(new ApiError(403, "forbidden", "No."));
    const { result } = renderHook(() => useScoringStructure());
    await waitFor(() => expect(result.current.error).not.toBeNull());
    expect(result.current.predates).toBe(false);
  });

  it("asks nothing, and is neither loading nor failed, with no server", () => {
    connected = false;
    const { result } = renderHook(() => useScoringStructure());
    expect(request).not.toHaveBeenCalled();
    expect(result.current.structure).toBeNull();
    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBeNull();
    expect(result.current.predates).toBe(false);
    expect(result.current.source).toBe("demo");
    expect(result.current.editable).toBe(false);
  });

  it("refuses to check or save with no server, in words that say why", async () => {
    connected = false;
    const { result } = renderHook(() => useScoringStructure());
    const body = toBody(fromWire(wireStructure()), EMPTY_DRAFT);
    expect(() => result.current.check(body)).toThrow(/needs the API/);
    await expect(result.current.save(body)).rejects.toThrow(/needs the API/);
    expect(request).not.toHaveBeenCalled();
  });

  it("checks with the body it is given, and does not read again", async () => {
    const { result } = renderHook(() => useScoringStructure());
    await waitFor(() => expect(result.current.structure).not.toBeNull());
    request.mockClear();
    request.mockResolvedValue({ ok: true, problems: [] });
    const body = toBody(fromWire(wireStructure()), EMPTY_DRAFT);
    await expect(result.current.check(body)).resolves.toEqual({
      ok: true,
      problems: [],
    });
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0]![0]).toBe(
      "/performance/scoring-structure/check",
    );
  });

  it("saves, reads again, and answers with what the server saved", async () => {
    const { result } = renderHook(() => useScoringStructure());
    await waitFor(() => expect(result.current.structure).not.toBeNull());
    const saved = wireStructure({ origin: "edited" });
    request.mockClear();
    request.mockResolvedValue(saved);
    const body = toBody(fromWire(wireStructure()), EMPTY_DRAFT);
    let answer: unknown;
    await act(async () => {
      answer = await result.current.save(body);
    });
    expect(answer).toBe(saved);
    const paths = request.mock.calls.map((call) => [
      call[0],
      (call[1] as { method?: string }).method ?? "GET",
    ]);
    expect(paths[0]).toEqual(["/performance/scoring-structure", "PUT"]);
    await waitFor(() =>
      expect(
        request.mock.calls.some(
          (call) =>
            call[0] === "/performance/scoring-structure" &&
            !(call[1] as { method?: string }).method,
        ),
      ).toBe(true),
    );
  });

  it("passes a refusal of the save through, and does not read again", async () => {
    const { result } = renderHook(() => useScoringStructure());
    await waitFor(() => expect(result.current.structure).not.toBeNull());
    request.mockClear();
    request.mockRejectedValue(
      new ApiError(422, "unprocessable", "A BLOCKER SENTENCE"),
    );
    const body = toBody(fromWire(wireStructure()), EMPTY_DRAFT);
    await expect(result.current.save(body)).rejects.toThrow(
      "A BLOCKER SENTENCE",
    );
    expect(request).toHaveBeenCalledTimes(1);
  });
});

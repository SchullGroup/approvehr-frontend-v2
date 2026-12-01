import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";

/**
 * The calls behind a section's own overall rating (Phase 4c), and what the store does with them offline.
 *
 * Nothing about a path or a body is visible to `tsc` (both are strings and objects), and the API
 * refuses a wrong one in a way that looks like a bug in the screen. The offline refusal matters for
 * another reason: a setting that changes a score, and a rating that is the assessment of record, kept
 * in one browser would move no score anywhere.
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

const { sectionRatingApi } = await import("@/lib/api/section-rating");
const {
  usePeriodSections,
  useRecordableItems,
  useSectionAsk,
  useSectionRating,
} = await import("@/lib/store/item-ratings");

beforeEach(() => {
  request = vi.fn().mockResolvedValue({});
  requestPaged = vi.fn().mockResolvedValue({ data: [] });
  connected = true;
});

describe("the reads Record a level makes", () => {
  it("reads the sections for a period with its id as a query, and bare for none", async () => {
    await sectionRatingApi.sections("cycle-1");
    expect(request).toHaveBeenLastCalledWith("/performance/sections", {
      query: { cycleId: "cycle-1" },
    });
    await sectionRatingApi.sections(null);
    expect(request).toHaveBeenLastCalledWith("/performance/sections", {});
  });

  it("reads the subsections the same way, a hundred at a time", async () => {
    await sectionRatingApi.competencies("cycle-1");
    expect(requestPaged).toHaveBeenLastCalledWith("/performance/competencies", {
      query: { pageSize: 100, cycleId: "cycle-1" },
    });
    await sectionRatingApi.competencies(null);
    expect(requestPaged).toHaveBeenLastCalledWith("/performance/competencies", {
      query: { pageSize: 100 },
    });
  });

  it("passes an abort signal through where it is given", async () => {
    const controller = new AbortController();
    await sectionRatingApi.sections("c", controller.signal);
    expect(request).toHaveBeenLastCalledWith("/performance/sections", {
      query: { cycleId: "c" },
      signal: controller.signal,
    });
  });
});

describe("recording a section's rating", () => {
  it("is a POST to the section's own rate route, with the body as it is", async () => {
    await sectionRatingApi.rate("s-beh", {
      employeeId: "e1",
      level: 4,
      reviewCycleId: "c1",
      note: "Strong",
    });
    expect(request).toHaveBeenCalledWith("/performance/sections/s-beh/rate", {
      method: "POST",
      body: { employeeId: "e1", level: 4, reviewCycleId: "c1", note: "Strong" },
    });
  });

  it("hands back what the server wrote", async () => {
    request.mockResolvedValue({ id: "r1", corrected: true });
    expect(
      await sectionRatingApi.rate("s", { employeeId: "e", level: 3 }),
    ).toMatchObject({ id: "r1", corrected: true });
  });
});

describe("asking it on a period's review form", () => {
  it("is a PUT to the period's section-questions route for that section, carrying who is asked", async () => {
    await sectionRatingApi.ask("cycle-1", "s-beh", ["SELF", "MANAGER"]);
    expect(request).toHaveBeenCalledWith(
      "/performance/cycles/cycle-1/section-questions/s-beh",
      { method: "PUT", body: { askedOf: ["SELF", "MANAGER"] } },
    );
  });

  it("is a DELETE of the same route to stop, with no body", async () => {
    await sectionRatingApi.stopAsking("cycle-1", "s-beh");
    expect(request).toHaveBeenCalledWith(
      "/performance/cycles/cycle-1/section-questions/s-beh",
      { method: "DELETE" },
    );
  });
});

describe("offline", () => {
  it("refuses to record a rating, and says why, without a request", async () => {
    connected = false;
    const { result } = renderHook(() => useSectionRating());
    expect(result.current.editable).toBe(false);
    await expect(
      result.current.rate("s", { employeeId: "e", level: 3 }),
    ).rejects.toThrow(/needs the API/);
    expect(request).not.toHaveBeenCalled();
  });

  it("refuses to ask or stop asking a section, without a request", async () => {
    connected = false;
    const { result } = renderHook(() => useSectionAsk());
    expect(result.current.editable).toBe(false);
    await expect(result.current.ask("c", "s", ["SELF"])).rejects.toThrow(
      /needs the API/,
    );
    await expect(result.current.stop("c", "s")).rejects.toThrow(
      /needs the API/,
    );
    expect(request).not.toHaveBeenCalled();
  });

  it("sends the calls when connected", async () => {
    const { result } = renderHook(() => useSectionAsk());
    await result.current.ask("c", "s", ["MANAGER"]);
    await result.current.stop("c", "s");
    expect(request).toHaveBeenCalledTimes(2);
  });
});

describe("the reads behind Record a level", () => {
  beforeEach(() => {
    request.mockResolvedValue([]);
  });

  it("asks for the sections and the subsections of the period, once it is open", async () => {
    const { result } = renderHook(() => useRecordableItems("cycle-1", true));
    await waitFor(() => expect(result.current.sections).not.toBeNull());
    expect(request).toHaveBeenCalledWith("/performance/sections", {
      query: { cycleId: "cycle-1" },
      signal: expect.any(AbortSignal),
    });
    expect(requestPaged).toHaveBeenCalledWith("/performance/competencies", {
      query: { pageSize: 100, cycleId: "cycle-1" },
      signal: expect.any(AbortSignal),
    });
  });

  it("asks nothing while the dialog is closed, and says nothing", () => {
    const { result } = renderHook(() => useRecordableItems("cycle-1", false));
    expect(request).not.toHaveBeenCalled();
    expect(requestPaged).not.toHaveBeenCalled();
    expect(result.current.sections).toBeNull();
    expect(result.current.competencies).toBeNull();
    expect(result.current.loading).toBe(false);
  });

  it("asks nothing offline, and says nothing: null is the server not having said", () => {
    connected = false;
    const { result } = renderHook(() => useRecordableItems("cycle-1", true));
    expect(request).not.toHaveBeenCalled();
    expect(result.current.sections).toBeNull();
    expect(result.current.competencies).toBeNull();
  });

  it("reads for no period when there is none, so the company's own setting is what answers", async () => {
    const { result } = renderHook(() => useRecordableItems(null, true));
    await waitFor(() => expect(result.current.sections).not.toBeNull());
    expect(request).toHaveBeenCalledWith("/performance/sections", {
      signal: expect.any(AbortSignal),
    });
  });

  it("gives the period page its sections, and none without a period or a server", async () => {
    const { result } = renderHook(() => usePeriodSections("cycle-1"));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(request).toHaveBeenCalledWith("/performance/sections", {
      query: { cycleId: "cycle-1" },
      signal: expect.any(AbortSignal),
    });
    request.mockClear();
    const none = renderHook(() => usePeriodSections(null));
    expect(request).not.toHaveBeenCalled();
    expect(none.result.current.sections).toEqual([]);
  });
});

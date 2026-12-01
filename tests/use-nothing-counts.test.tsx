import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/client";
import type { ApiQuestion, ApiScoringPreview } from "@/lib/api/performance";

/**
 * The period's "nothing counts towards this section" sentences, read for the Add questions step: when
 * it asks, what it holds while it asks again, and that a read that did not answer draws nothing.
 */

let session = { isConnected: true };
vi.mock("@/lib/store/session", () => ({
  useSession: () => session,
  useOrgTimezone: () => "Africa/Lagos",
}));
vi.mock("@/lib/permissions", () => ({
  useCan: () => true,
  useIsManager: () => false,
}));

const scoringPreview = vi.fn();
vi.mock("@/lib/api/performance", async (original) => {
  const actual = await original<typeof import("@/lib/api/performance")>();
  return {
    ...actual,
    performanceApi: {
      ...actual.performanceApi,
      scoringPreview: (...args: unknown[]) => scoringPreview(...args),
    },
  };
});

const { useNothingCounts } = await import("@/lib/store/performance");

const SENTENCE =
  "Core has a weight under Manager appraisal and nothing counts towards it, so it is left out of the score and the other sections share its weight.";

const preview = (marks: Record<string, string | null>): ApiScoringPreview =>
  ({
    basis: null,
    from: "period",
    problems: [],
    appraisals: [
      {
        appraisal: "MANAGER",
        label: "Manager appraisal",
        sections: Object.entries(marks).map(([sectionId, mark]) => ({
          sectionId,
          name: sectionId,
          weightBp: 5000,
          mark,
          items: [],
        })),
      },
    ],
  }) as unknown as ApiScoringPreview;

const question = (
  id: string,
  countsTowardsScore: boolean,
): Pick<ApiQuestion, "id" | "sectionId" | "countsTowardsScore"> & ApiQuestion =>
  ({ id, sectionId: "core", countsTowardsScore }) as ApiQuestion & {
    id: string;
    sectionId: string;
    countsTowardsScore: boolean;
  };

beforeEach(() => {
  session = { isConnected: true };
  scoringPreview.mockReset();
});

describe("useNothingCounts", () => {
  it("asks for this period's preview and gives the server's sentence for each section it marks", async () => {
    scoringPreview.mockResolvedValue(preview({ core: SENTENCE, lead: null }));
    const { result } = renderHook(() =>
      useNothingCounts("c1", true, [question("q1", false)]),
    );
    await waitFor(() => expect(result.current.get("core")).toEqual([SENTENCE]));
    expect(result.current.has("lead")).toBe(false);
    expect(scoringPreview).toHaveBeenCalledWith(expect.anything(), "c1");
  });

  it("asks nothing, and gives nothing, while it is not enabled", async () => {
    const { result } = renderHook(() =>
      useNothingCounts("c1", false, [question("q1", false)]),
    );
    await Promise.resolve();
    expect(scoringPreview).not.toHaveBeenCalled();
    expect(result.current.size).toBe(0);
  });

  it("asks nothing with no server", async () => {
    session = { isConnected: false };
    const { result } = renderHook(() =>
      useNothingCounts("c1", true, [question("q1", false)]),
    );
    await Promise.resolve();
    expect(scoringPreview).not.toHaveBeenCalled();
    expect(result.current.size).toBe(0);
  });

  it("gives nothing, not a claim, when the read is refused or fails", async () => {
    scoringPreview.mockRejectedValue(new ApiError(403, "forbidden", "No."));
    const { result } = renderHook(() =>
      useNothingCounts("c1", true, [question("q1", false)]),
    );
    await waitFor(() => expect(scoringPreview).toHaveBeenCalledTimes(1));
    await Promise.resolve();
    expect(result.current.size).toBe(0);
  });

  it("asks again when a question's switch moves, and keeps the last answer while it does", async () => {
    let finish: (value: ApiScoringPreview) => void = () => {};
    scoringPreview.mockResolvedValueOnce(preview({ core: SENTENCE }));
    scoringPreview.mockImplementationOnce(
      () =>
        new Promise<ApiScoringPreview>((resolve) => {
          finish = resolve;
        }),
    );
    const { result, rerender } = renderHook(
      ({ on }: { on: boolean }) =>
        useNothingCounts("c1", true, [question("q1", on)]),
      { initialProps: { on: false } },
    );
    await waitFor(() => expect(result.current.get("core")).toEqual([SENTENCE]));

    rerender({ on: true });
    await waitFor(() => expect(scoringPreview).toHaveBeenCalledTimes(2));
    /* The next answer is on its way: the warning does not blink out. */
    expect(result.current.get("core")).toEqual([SENTENCE]);

    finish(preview({ core: null }));
    await waitFor(() => expect(result.current.size).toBe(0));
  });

  it("drops the answer it held when the next read fails: a read that did not answer draws nothing", async () => {
    scoringPreview.mockResolvedValueOnce(preview({ core: SENTENCE }));
    scoringPreview.mockRejectedValueOnce(
      new ApiError(500, "internal", "Something went wrong."),
    );
    const { result, rerender } = renderHook(
      ({ on }: { on: boolean }) =>
        useNothingCounts("c1", true, [question("q1", on)]),
      { initialProps: { on: false } },
    );
    await waitFor(() => expect(result.current.get("core")).toEqual([SENTENCE]));

    /* The switch moves, so the preview is read again, and this time the read fails. What was held is
       the answer to a question nobody is asking any more: keeping it would warn about a section that
       may well count now. */
    rerender({ on: true });
    await waitFor(() => expect(scoringPreview).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(result.current.size).toBe(0));
  });

  it("does not ask again for the same questions in another order", async () => {
    scoringPreview.mockResolvedValue(preview({ core: SENTENCE }));
    const { result, rerender } = renderHook(
      ({ list }: { list: ReturnType<typeof question>[] }) =>
        useNothingCounts("c1", true, list),
      { initialProps: { list: [question("q1", false), question("q2", true)] } },
    );
    await waitFor(() => expect(result.current.size).toBe(1));
    rerender({ list: [question("q2", true), question("q1", false)] });
    await Promise.resolve();
    expect(scoringPreview).toHaveBeenCalledTimes(1);
  });

  it("asks for a different period's preview when the period changes", async () => {
    scoringPreview.mockResolvedValue(preview({ core: SENTENCE }));
    const { rerender } = renderHook(
      ({ id }: { id: string }) =>
        useNothingCounts(id, true, [question("q1", false)]),
      { initialProps: { id: "c1" } },
    );
    await waitFor(() => expect(scoringPreview).toHaveBeenCalledTimes(1));
    rerender({ id: "c2" });
    await waitFor(() => expect(scoringPreview).toHaveBeenCalledTimes(2));
    expect(scoringPreview).toHaveBeenLastCalledWith(expect.anything(), "c2");
  });
});

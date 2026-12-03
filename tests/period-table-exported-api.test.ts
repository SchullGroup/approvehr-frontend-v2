import { beforeEach, describe, expect, it, vi } from "vitest";

const request = vi.hoisted(() => vi.fn(() => Promise.resolve(undefined)));
vi.mock("@/lib/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/client")>()),
  request,
}));

import { periodTableExported } from "@/lib/api/exports";

/**
 * Telling the server an appraisal table is about to be saved: the route, the verb and the three
 * things it is told. The file is not made unless this answers, so the wrapper must not swallow a
 * refusal either.
 */
beforeEach(() => request.mockClear());

describe("recording an export", () => {
  it("posts the period, the table and the row count to the audit route", async () => {
    await periodTableExported("cycle-1", "people", 42);
    expect(request).toHaveBeenCalledWith(
      "/exports/performance-period/exported",
      {
        method: "POST",
        body: { cycleId: "cycle-1", table: "people", rows: 42 },
      },
    );
  });

  it("says which table, for the appraisers", async () => {
    await periodTableExported("cycle-1", "appraisers", 0);
    expect(request).toHaveBeenCalledWith(
      "/exports/performance-period/exported",
      expect.objectContaining({
        body: { cycleId: "cycle-1", table: "appraisers", rows: 0 },
      }),
    );
  });

  it("lets a refusal through, so no file is made", async () => {
    request.mockRejectedValueOnce(new Error("You need Export."));
    await expect(periodTableExported("cycle-1", "people", 1)).rejects.toThrow(
      "You need Export.",
    );
  });
});

import { describe, expect, it } from "vitest";
import { pickRun, runHref } from "@/lib/api/payroll";

/**
 * A month can hold the regular payroll and extra ones beside it. The run page
 * used to open "the" run for a month, which was always the first, so an extra run
 * could be made and then never opened again: its people could not be taken off
 * it, its pay could not be adjusted and it could not be approved.
 */

const regular = {
  id: "run-1",
  period: "2026-12",
  status: "APPROVED",
  sequence: 1,
};
const extra = {
  id: "run-2",
  period: "2026-12",
  status: "IN_REVIEW",
  sequence: 2,
};
const other = { id: "run-n", period: "2026-11", status: "PAID", sequence: 1 };

describe("opening a run from its link", () => {
  it("opens the regular run when the link names only a month, whatever order the API lists them in", () => {
    expect(pickRun([extra, regular, other], "2026-12", null)?.id).toBe("run-1");
    expect(pickRun([regular, extra, other], "2026-12", null)?.id).toBe("run-1");
  });

  it("opens the extra run when the link names it", () => {
    expect(pickRun([regular, extra, other], "2026-12", "run-2")?.id).toBe(
      "run-2",
    );
  });

  it("ignores a run from another month or one that was cancelled", () => {
    expect(pickRun([regular, extra, other], "2026-12", "run-n")?.id).toBe(
      "run-1",
    );
    const cancelled = { ...extra, status: "CANCELLED" };
    expect(pickRun([regular, cancelled], "2026-12", "run-2")?.id).toBe("run-1");
  });

  it("falls back to the extra run when it is all the month has left", () => {
    const cancelledRegular = { ...regular, status: "CANCELLED" };
    expect(pickRun([cancelledRegular, extra], "2026-12", null)?.id).toBe(
      "run-2",
    );
  });

  it("treats a run with no sequence as the regular one", () => {
    const old = { id: "run-old", period: "2026-10", status: "PAID" };
    expect(pickRun([old], "2026-10", null)?.id).toBe("run-old");
  });

  it("finds nothing for a month with no run", () => {
    expect(pickRun([regular], "2027-01", null)).toBeNull();
  });
});

describe("the link to a run", () => {
  it("is just the month for the regular run, so every existing link and email still works", () => {
    expect(runHref(regular)).toBe("/payroll/runs/new?period=2026-12");
    expect(runHref(regular, "approve")).toBe(
      "/payroll/runs/new?period=2026-12&step=approve",
    );
    expect(runHref({ id: "x", period: "2026-10" })).toBe(
      "/payroll/runs/new?period=2026-10",
    );
  });

  it("names the run for an extra one", () => {
    expect(runHref(extra)).toBe("/payroll/runs/new?period=2026-12&run=run-2");
    expect(runHref(extra, "approve")).toBe(
      "/payroll/runs/new?period=2026-12&run=run-2&step=approve",
    );
  });
});

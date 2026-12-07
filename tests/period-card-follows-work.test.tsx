import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiCycle, ApiCycleReport } from "@/lib/api/performance";

/**
 * A running period's card follows the work, and only a running period's.
 *
 * The card asks for the period's report so its bar can fill by the forms that have come in. A draft
 * has nothing to count and a published period is a record, so neither asks. Somebody who may not see
 * the company's figures is not sent a request that would be refused, and gets the bar by stage alone.
 */

let canSee: boolean;
let report: ApiCycleReport | null;
const asked: { id: string; enabled: boolean }[] = [];

vi.mock("@/lib/permissions", () => ({
  useCan: () => canSee,
}));
vi.mock("@/lib/store/performance", () => ({
  useCycleReport: (id: string, enabled: boolean) => {
    asked.push({ id, enabled });
    return {
      cycle: null,
      report: enabled ? report : null,
      loading: false,
      error: null,
      reload: vi.fn(),
    };
  },
}));

const { PeriodCard } = await import("@/app/(app)/performance/periods");

afterEach(cleanup);

const period = (id: string, stage: ApiCycle["stage"]) =>
  ({
    id,
    name: `Period ${id}`,
    stage,
    stageLabel: stage.toLowerCase(),
    dueDate: null,
    periodStart: null,
    periodEnd: null,
  }) as unknown as ApiCycle;

const bar = (id: string) =>
  screen.getByRole("progressbar", { name: `Period ${id} progress` });

beforeEach(() => {
  canSee = true;
  asked.length = 0;
  report = {
    progress: {
      self: { done: 3, of: 4 },
      manager: { done: 0, of: 0 },
      finalised: { done: 0, of: 0 },
      acknowledged: { done: 0, of: 0 },
    },
  } as unknown as ApiCycleReport;
});

describe("the card of a running period", () => {
  it.each(["SELF", "MANAGER", "CALIBRATION"] as const)(
    "asks for the report at %s, and the bar follows it",
    (stage) => {
      render(<PeriodCard period={period("a", stage)} />);
      expect(asked).toEqual([{ id: "a", enabled: true }]);
      expect(bar("a")).toHaveAttribute("aria-valuenow", "19");
    },
  );

  it.each(["DRAFT", "PUBLISHED"] as const)(
    "does not ask for the report of a period at %s",
    (stage) => {
      render(<PeriodCard period={period("a", stage)} />);
      expect(asked.every((one) => !one.enabled)).toBe(true);
      expect(bar("a")).toHaveAttribute("aria-valuemax", "4");
    },
  );

  it("does not ask for the report of somebody who may not see the company's figures, and shows the stage alone", () => {
    canSee = false;
    render(<PeriodCard period={period("a", "SELF")} />);
    expect(asked.every((one) => !one.enabled)).toBe(true);
    expect(bar("a")).toHaveAttribute("aria-valuemax", "4");
  });

  it("is the stage alone until the report arrives", () => {
    report = null;
    render(<PeriodCard period={period("a", "SELF")} />);
    expect(bar("a")).toHaveAttribute("aria-valuemax", "4");
  });
});

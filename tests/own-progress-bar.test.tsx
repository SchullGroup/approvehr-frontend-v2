import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiCycle, ApiProgressStep } from "@/lib/api/performance";
import { ownCounts, ownStage } from "@/lib/performance/stage-fill";

/**
 * A person's own bar moves when they do (owner, 14 Dec 2026).
 *
 * The period card drew its bar from the period's stage, which HR moves, so an employee who had answered
 * everything and pressed Send saw the same quarter they saw before they began. While the period is in its
 * self stage, the bar of somebody who is not shown the company's figures follows their own form: it fills as
 * questions are answered, is full once the form is sent, and the current stage becomes Manager.
 */

const state = vi.hoisted(() => ({
  mine: null as unknown,
  asked: [] as unknown[],
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("@/lib/store/performance", () => ({
  useCycleReport: () => ({ report: null, loading: false }),
  useAppraiserMap: () => ({ map: null, loading: false }),
  useAppraisalProgress: (cycleId: string | null) => {
    state.asked.push(cycleId);
    return { progress: cycleId ? { mine: state.mine } : null };
  },
}));

const { PeriodStatus } = await import("@/app/(app)/performance/period-status");

const cycle = (over: Partial<ApiCycle> = {}) =>
  ({
    id: "c-1",
    name: "2026 Appraisal",
    stage: "SELF",
    dueDate: "2026-12-14",
    ...over,
  }) as unknown as ApiCycle;

const step = (answered: number, total: number): ApiProgressStep => ({
  key: "questions",
  label: "Questions",
  total,
  answered,
  done: answered === total,
});

const mine = (submitted: boolean, steps: ApiProgressStep[]) => ({
  reviewId: "r-1",
  submitted,
  currentStep: null,
  steps,
});

beforeEach(() => {
  state.mine = null;
  state.asked = [];
});

describe("the pure rules", () => {
  it("fills Self by the questions answered and leaves the other three stages empty", () => {
    const counts = ownCounts(mine(false, [step(1, 4), step(1, 4)]));
    expect(counts.self).toEqual({ done: 2, of: 8 });
    for (const other of [
      counts.manager,
      counts.finalised,
      counts.acknowledged,
    ]) {
      expect(other).toEqual({ done: 0, of: 0 });
    }
  });

  it("fills Self completely once the form is sent, whatever the steps say", () => {
    expect(ownCounts(mine(true, [step(0, 4)])).self).toEqual({
      done: 1,
      of: 1,
    });
  });

  it("is at Manager once the self form is sent, and only while the period is in its self stage", () => {
    expect(ownStage("SELF", { submitted: true })).toBe("MANAGER");
    expect(ownStage("SELF", { submitted: false })).toBe("SELF");
    expect(ownStage("MANAGER", { submitted: true })).toBe("MANAGER");
    expect(ownStage("CALIBRATION", { submitted: true })).toBe("CALIBRATION");
    expect(ownStage("DRAFT", { submitted: false })).toBe("DRAFT");
  });
});

describe("the card of somebody who is not shown figures", () => {
  it("is empty before they have answered anything, though the period is at Self", () => {
    state.mine = mine(false, [step(0, 4)]);
    render(<PeriodStatus cycle={cycle()} canSeeCompany={false} />);
    expect(screen.getByRole("progressbar")).toHaveAttribute(
      "aria-valuetext",
      "Self, 0% of the work done",
    );
  });

  it("moves as they answer", () => {
    state.mine = mine(false, [step(2, 4)]);
    render(<PeriodStatus cycle={cycle()} canSeeCompany={false} />);
    expect(screen.getByRole("progressbar")).toHaveAttribute(
      "aria-valuetext",
      "Self, 13% of the work done",
    );
  });

  it("moves to Manager, at a quarter, once the self form is sent", () => {
    state.mine = mine(true, [step(4, 4)]);
    render(<PeriodStatus cycle={cycle()} canSeeCompany={false} />);
    const bar = screen.getByRole("progressbar");
    expect(bar).toHaveAttribute(
      "aria-valuetext",
      "Manager, 25% of the work done",
    );
    expect(screen.getByText("25%")).toBeInTheDocument();
  });

  it("draws the stage bar as it always did for somebody with no form of their own", () => {
    state.mine = null;
    render(<PeriodStatus cycle={cycle()} canSeeCompany={false} />);
    expect(screen.getByRole("progressbar")).toHaveAttribute(
      "aria-valuetext",
      "Self, stage 1 of 4",
    );
  });

  it("asks for their progress only in the self stage, and never for a reader who is shown figures", () => {
    render(<PeriodStatus cycle={cycle()} canSeeCompany={false} />);
    expect(state.asked).toEqual(["c-1"]);

    state.asked = [];
    render(
      <PeriodStatus
        cycle={cycle({ stage: "MANAGER" })}
        canSeeCompany={false}
      />,
    );
    expect(state.asked).toEqual([null]);

    state.asked = [];
    render(<PeriodStatus cycle={cycle()} canSeeCompany />);
    expect(state.asked).toEqual([null]);
  });

  it("does not change what the stage bar says once the period has moved on", () => {
    state.mine = mine(true, [step(4, 4)]);
    render(
      <PeriodStatus
        cycle={cycle({ stage: "CALIBRATION" })}
        canSeeCompany={false}
      />,
    );
    expect(screen.getByRole("progressbar")).toHaveAttribute(
      "aria-valuetext",
      "Final, stage 3 of 4",
    );
  });
});

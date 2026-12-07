import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { ApiCycleReport } from "@/lib/api/performance";
import { StageProgress } from "@/components/performance/stage-progress";
import {
  countsFromReport,
  fillOf,
  overallShare,
  stageFills,
  type StageCounts,
} from "@/lib/performance/stage-fill";

/**
 * A period's progress bar follows the work, not the stage.
 *
 * It was drawn from the stage alone, so it stood at 25% while every self-review came
 * in and moved only when somebody pressed Move to manager review (UAT, 7 Dec 2026:
 * "I have to move it to Manager appraisal before it moves"). Each of its four stages
 * now fills by its own "done of how many", the percentage is the average of the four,
 * and the stage is still the bold word under it.
 */

afterEach(cleanup);

const counts = (over: Partial<StageCounts> = {}): StageCounts => ({
  self: { done: 0, of: 0 },
  manager: { done: 0, of: 0 },
  finalised: { done: 0, of: 0 },
  acknowledged: { done: 0, of: 0 },
  ...over,
});

const bar = () => screen.getByRole("progressbar");
const fills = () =>
  Array.from(bar().children).map(
    (segment) =>
      (segment.firstElementChild as HTMLElement | null)?.style.width ?? "",
  );

describe("how full a stage is", () => {
  it("is the share done, and never more than all of it", () => {
    expect(fillOf({ done: 3, of: 4 })).toBe(0.75);
    expect(fillOf({ done: 9, of: 4 })).toBe(1);
  });

  it("is empty where there is nothing to measure, never full", () => {
    expect(fillOf({ done: 0, of: 0 })).toBe(0);
    expect(fillOf({ done: 5, of: 0 })).toBe(0);
    expect(fillOf({ done: Number.NaN, of: 4 })).toBe(0);
    expect(fillOf({ done: -1, of: 4 })).toBe(0);
  });

  it("makes each stage a quarter of the whole", () => {
    const c = counts({
      self: { done: 4, of: 4 },
      manager: { done: 2, of: 4 },
    });
    expect(stageFills(c)).toEqual([1, 0.5, 0, 0]);
    expect(overallShare(c)).toBe(0.375);
  });
});

describe("the four counts from a period's report", () => {
  const report = (over: Partial<ApiCycleReport> = {}) =>
    ({
      forms: { people: 9, selfIn: 5, managerIn: 2, managerOutstanding: 6 },
      marks: { people: 9, finalised: 1, acknowledged: 1 },
      ...over,
    }) as unknown as ApiCycleReport;

  it("takes the API's own set where it sends one", () => {
    const own = counts({ self: { done: 7, of: 9 } });
    expect(countsFromReport(report({ progress: own }))).toBe(own);
  });

  it("works them out from the older fields where it does not", () => {
    expect(countsFromReport(report())).toEqual({
      self: { done: 5, of: 9 },
      manager: { done: 2, of: 8 },
      finalised: { done: 1, of: 9 },
      acknowledged: { done: 1, of: 1 },
    });
  });

  it("is nothing known, not nothing done, with no report", () => {
    expect(countsFromReport(null)).toBeNull();
  });
});

describe("the bar", () => {
  it("moves while the forms come in, with the stage still at Self", () => {
    render(
      <StageProgress
        stage="SELF"
        counts={counts({ self: { done: 3, of: 4 } })}
      />,
    );
    expect(fills()).toEqual(["75%", "", "", ""]);
    expect(screen.getByText("19%")).toBeInTheDocument();
    expect(bar()).toHaveAttribute("aria-valuenow", "19");
    expect(bar()).toHaveAttribute("aria-valuemax", "100");
    expect(bar()).toHaveAttribute(
      "aria-valuetext",
      "Self, 19% of the work done",
    );
  });

  it("moves again as the next stage's work comes in", () => {
    render(
      <StageProgress
        stage="MANAGER"
        counts={counts({
          self: { done: 4, of: 4 },
          manager: { done: 1, of: 4 },
        })}
      />,
    );
    expect(fills()).toEqual(["100%", "25%", "", ""]);
    expect(screen.getByText("31%")).toBeInTheDocument();
  });

  it("leaves each section's track plain when it follows the work, so a part-filled section is not drawn full", () => {
    const tracks = () =>
      Array.from(bar().children).map(
        (segment) => (segment as HTMLElement).style.background,
      );
    const { unmount } = render(
      <StageProgress
        stage="SELF"
        counts={counts({ self: { done: 1, of: 4 } })}
      />,
    );
    expect(tracks()).toEqual(["", "", "", ""]);
    unmount();
    /* The control: from the stage alone, the sections it has reached are coloured whole. */
    render(<StageProgress stage="SELF" />);
    expect(tracks()[0]).not.toBe("");
    expect(tracks().slice(1)).toEqual(["", "", ""]);
  });

  it("is drawn from the stage alone where there are no counts, as it always was", () => {
    render(<StageProgress stage="MANAGER" />);
    expect(screen.getByText("50%")).toBeInTheDocument();
    expect(bar()).toHaveAttribute("aria-valuemax", "4");
    expect(bar()).toHaveAttribute("aria-valuenow", "2");
    cleanup();
    render(<StageProgress stage="MANAGER" counts={null} />);
    expect(screen.getByText("50%")).toBeInTheDocument();
  });

  it("draws a stage with nothing to measure as empty, and says 0% rather than claiming progress", () => {
    render(<StageProgress stage="SELF" counts={counts()} />);
    expect(fills()).toEqual(["", "", "", ""]);
    expect(screen.getByText("0%")).toBeInTheDocument();
  });

  it("draws a period that has not started as not started, whatever it is handed", () => {
    render(
      <StageProgress
        stage="DRAFT"
        counts={counts({ self: { done: 4, of: 4 } })}
      />,
    );
    expect(bar()).toHaveAttribute("aria-valuetext", "Not started");
    expect(screen.queryByText(/%/)).toBeNull();
    // Not a quarter of the bar filled for work that has not begun either.
    expect(fills()).toEqual(["", "", "", ""]);
  });

  it("is full only when every stage is", () => {
    render(
      <StageProgress
        stage="PUBLISHED"
        counts={counts({
          self: { done: 4, of: 4 },
          manager: { done: 4, of: 4 },
          finalised: { done: 4, of: 4 },
          acknowledged: { done: 4, of: 4 },
        })}
      />,
    );
    expect(fills()).toEqual(["100%", "100%", "100%", "100%"]);
    expect(screen.getByText("100%")).toBeInTheDocument();
  });

  it("keeps the stage as the bold word, however much work is done", () => {
    render(
      <StageProgress
        stage="SELF"
        counts={counts({ self: { done: 4, of: 4 } })}
      />,
    );
    const current = screen.getByText("Self", { selector: "li" });
    expect(current).toHaveClass("font-semibold");
  });
});

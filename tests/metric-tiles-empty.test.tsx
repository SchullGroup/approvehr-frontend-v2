import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MetricTiles } from "@/components/projects/program-parts";
import { EMPTY_METRICS, type Metrics } from "@/lib/projects/programs";

/**
 * The four tiles above a program or the company's work add up tasks. With no
 * task there is nothing to add up: no strip of zeros and no "of 0 tasks".
 */

const WITH_WORK: Metrics = {
  total: 12,
  open: 7,
  overdue: 0,
  dueThisWeek: 3,
  doneThisWeek: 2,
  byCategory: { TODO: 4, IN_PROGRESS: 3, DONE: 5 },
};

describe("the tiles over a program's work", () => {
  it("draw nothing when there are no tasks", () => {
    const { container } = render(<MetricTiles metrics={EMPTY_METRICS} />);
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByText(/of 0 tasks/)).not.toBeInTheDocument();
  });

  it("draw the four figures once there is work, and no line under Overdue", () => {
    render(<MetricTiles metrics={WITH_WORK} />);
    for (const label of [
      "Open",
      "Overdue",
      "Due this week",
      "Done this week",
    ]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
    expect(screen.getByText("of 12 tasks")).toBeInTheDocument();
    expect(screen.queryByText("None past their deadline")).toBeNull();
    expect(screen.queryByText("Past their deadline")).toBeNull();
  });
});

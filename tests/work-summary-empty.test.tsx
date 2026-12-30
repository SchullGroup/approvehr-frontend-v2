import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { WorkSummary } from "@/components/projects/program-parts";
import { EMPTY_METRICS, type Metrics } from "@/lib/projects/programs";

/**
 * The figure above a program or the company's work adds up tasks. With no task
 * there is nothing to add up, and a nought is never said.
 */

const WITH_WORK: Metrics = {
  total: 12,
  open: 7,
  overdue: 0,
  dueThisWeek: 3,
  doneThisWeek: 2,
  byCategory: { TODO: 4, IN_PROGRESS: 3, DONE: 5 },
};
const hrefFor = (bucket: string) => `/list?bucket=${bucket}`;

describe("the figure over a program's work", () => {
  it("draws nothing when there are no tasks", () => {
    const { container } = render(
      <WorkSummary metrics={EMPTY_METRICS} hrefFor={hrefFor} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("says what is left, and each figure opens the list it counts", () => {
    render(<WorkSummary metrics={WITH_WORK} hrefFor={hrefFor} />);
    for (const [name, bucket] of [
      ["7 tasks left", "open"],
      ["3 due this week", "dueThisWeek"],
      ["2 finished this week", "doneThisWeek"],
    ] as const) {
      expect(screen.getByRole("link", { name })).toHaveAttribute(
        "href",
        `/list?bucket=${bucket}`,
      );
    }
    expect(screen.queryByText(/late/)).toBeNull();
  });

  it("says how many are late once any are", () => {
    render(
      <WorkSummary metrics={{ ...WITH_WORK, overdue: 2 }} hrefFor={hrefFor} />,
    );
    expect(screen.getByRole("link", { name: "2 late" })).toHaveAttribute(
      "href",
      "/list?bucket=overdue",
    );
  });

  it("says all done rather than nought left", () => {
    render(
      <WorkSummary
        metrics={{ ...WITH_WORK, open: 0, dueThisWeek: 0 }}
        hrefFor={hrefFor}
      />,
    );
    expect(screen.getByText("All done")).toBeInTheDocument();
  });
});

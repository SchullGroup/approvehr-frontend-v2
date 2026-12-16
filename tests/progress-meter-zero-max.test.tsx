import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ProgressMeter } from "@/components/ui/progress";

/**
 * 0 of 0 divides to NaN, and Math.min / Math.max pass NaN straight through, so
 * a meter with nothing to measure against printed "NaN%" and set a NaN width.
 * It is an empty bar instead.
 */
describe("ProgressMeter with nothing to measure against", () => {
  it("reads 0%, not NaN, when max is 0", () => {
    const { container } = render(
      <ProgressMeter value={0} max={0} label="0 of 0 done" />,
    );
    expect(container.textContent).not.toMatch(/NaN/);
    expect(container.innerHTML).not.toMatch(/NaN/);
    expect(container.textContent).toContain("0%");
  });

  it("still fills in proportion when there is something to measure", () => {
    const { container } = render(
      <ProgressMeter value={1} max={4} label="1 of 4 done" />,
    );
    expect(container.textContent).toContain("25%");
  });
});

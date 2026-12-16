import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import {
  DivergingBars,
  GapBar,
} from "@/app/(app)/performance/periods/[id]/fairness/visuals";
import {
  pointsWord,
  signedPoints,
  wholePct,
} from "@/components/performance/record-check";

describe("fairness number words", () => {
  it("rounds for reading and always names the unit", () => {
    expect(wholePct(6071)).toBe("61%");
    expect(pointsWord(-1571)).toBe("16 points");
    expect(pointsWord(100)).toBe("1 point");
    expect(signedPoints(-640)).toBe("−6.4");
    expect(signedPoints(200)).toBe("+2");
  });
});

describe("GapBar", () => {
  it("names both figures", () => {
    render(<GapBar markBp={4500} expectedBp={6071} />);
    expect(screen.getByText("45%")).toBeTruthy();
    expect(screen.getByText("61%")).toBeTruthy();
  });
});

describe("DivergingBars", () => {
  it("prints each signed figure and marks flagged rows", () => {
    render(
      <DivergingBars
        caption="Test"
        centreLabel="company average"
        countUnit="people"
        rows={[
          { label: "Remote", valueBp: -640, count: 12, flagged: true },
          { label: "Office", valueBp: 200, count: 30 },
        ]}
      />,
    );
    expect(screen.getByText("−6.4")).toBeTruthy();
    expect(screen.getByText("+2")).toBeTruthy();
    expect(screen.getByText("12 people")).toBeTruthy();
    expect(screen.getByText("Remote").className).toContain("font-semibold");
    expect(screen.getByText("Office").className).not.toContain("font-semibold");
  });
});

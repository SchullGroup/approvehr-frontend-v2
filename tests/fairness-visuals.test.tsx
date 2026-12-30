import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { ComparisonTable } from "@/app/(app)/performance/periods/[id]/fairness/visuals";
import { GapBar } from "@/components/performance/record-check";
import {
  bpFromOutOf5,
  gapWords,
  movedWords,
  onOutOf5,
  outOf5,
  signedOutOf5,
  sizeOutOf5,
} from "@/lib/performance/fairness-words";

/**
 * The fairness check reads on the same scale as the rest of Performance: scores
 * from 1.0 to 5.0 and the difference between two of them, never a percentage
 * and never "points".
 */
describe("fairness figures in words", () => {
  it("writes a score out of 5", () => {
    expect(outOf5(4000)).toBe("2.6");
    expect(outOf5(0)).toBe("1.0");
    expect(outOf5(10_000)).toBe("5.0");
  });

  it("writes a gap as the difference of the two figures on screen", () => {
    // 2.94 prints as 2.9 and 3.56 as 3.6, so the gap a reader finds is 0.7.
    expect(outOf5(4850)).toBe("2.9");
    expect(outOf5(6400)).toBe("3.6");
    expect(gapWords(4850, 6400)).toBe("0.7 below the evidence");
    expect(gapWords(6400, 4850)).toBe("0.7 above the evidence");
    expect(gapWords(6400, 6400)).toBe("Level with the evidence");
  });

  it("signs a change, and never writes a size of nothing", () => {
    expect(signedOutOf5(-840)).toBe("-0.3");
    expect(signedOutOf5(200)).toBe("+0.1");
    expect(signedOutOf5(50)).toBe("0.0");
    expect(sizeOutOf5(840)).toBe("0.3");
    expect(sizeOutOf5(50)).toBe("less than 0.1");
  });

  it("shows two decimals when one would say nothing changed", () => {
    expect(movedWords(5822, 5200)).toBe("from 3.3 to 3.1");
    expect(movedWords(5200, 5250)).toBe("from 3.08 to 3.10");
  });

  it("reads a typed score, and refuses anything off the scale", () => {
    expect(bpFromOutOf5("3.4")).toBe(6000);
    expect(bpFromOutOf5(" 3,4 ")).toBe(6000);
    expect(bpFromOutOf5("5")).toBe(10_000);
    for (const typed of ["", "0", "5.1", "3.45", "60", "good"]) {
      expect(bpFromOutOf5(typed)).toBeNull();
    }
  });

  it("puts the API's own sentences on the scale", () => {
    expect(onOutOf5("Women are marked 8.4 points below men this period.")).toBe(
      "Women are marked 0.3 below men this period.",
    );
    expect(
      onOutOf5(
        "Ada's mark is 48.25%, 15.15 points below the 63.4% the evidence suggests.",
      ),
    ).toBe("Ada's mark is 2.9, 0.6 below the 3.5 the evidence suggests.");
  });

  it("leaves a share of people and progress on an objective as percentages", () => {
    for (const text of [
      "Their manager gave 60% of their team the same band.",
      "They have 3 agreed objectives, 80% achieved.",
    ]) {
      expect(onOutOf5(text)).toBe(text);
    }
  });
});

describe("GapBar", () => {
  it("names both figures, and the score by its word where there is one", () => {
    render(
      <GapBar scoreBp={4000} evidenceBp={6800} word="Meets Expectations" />,
    );
    expect(screen.getByText(/Meets Expectations · 2\.6/)).toBeTruthy();
    expect(screen.getByText("3.7")).toBeTruthy();
    expect(
      screen.getByRole("figure", {
        name: "Given Meets Expectations, 2.6. Evidence 3.7.",
      }),
    ).toBeTruthy();
  });
});

describe("ComparisonTable", () => {
  it("gives each group its count, its average and how far that is from the centre", () => {
    render(
      <ComparisonTable
        caption="Average score by work location"
        what="Work location"
        counted="People"
        centre="Against the average, 3.4"
        centreBp={6000}
        rows={[
          {
            label: "Remote",
            count: 12,
            meanBp: 5360,
            valueBp: -640,
            flagged: true,
          },
          { label: "Office", count: 30, meanBp: 6200, valueBp: 200 },
        ]}
      />,
    );
    const remote = within(screen.getByRole("row", { name: /Remote/ }));
    expect(remote.getByText("12")).toBeTruthy();
    expect(remote.getByText("3.1")).toBeTruthy();
    expect(remote.getByText("-0.3").className).toContain("font-semibold");
    const office = within(screen.getByRole("row", { name: /Office/ }));
    expect(office.getByText("+0.1").className).not.toContain("font-semibold");
  });
});

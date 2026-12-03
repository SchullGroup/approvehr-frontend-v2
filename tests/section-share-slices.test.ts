import { describe, expect, it } from "vitest";
import { sectionSlices } from "@/lib/performance/section-share";

/**
 * The pie of how the score is split between sections: the slices, the ones left
 * out and what is left over. Nothing here works out a score; every figure is a
 * section's own weight.
 */
describe("the sections as slices of a pie", () => {
  it("makes a slice of each weighted section, largest first", () => {
    const r = sectionSlices([
      { name: "Behavioural competency", weightBp: 2000 },
      { name: "Core competency", weightBp: 2500 },
      { name: "Key result area", weightBp: 4000 },
      { name: "Leadership", weightBp: 1500 },
    ]);
    expect(r.slices.map((s) => s.label)).toEqual([
      "Key result area",
      "Core competency",
      "Behavioural competency",
      "Leadership",
    ]);
    expect(r.totalBp).toBe(10_000);
    expect(r.elsewhereBp).toBe(0);
    expect(r.outside).toEqual([]);
  });

  it("names a section with no weight apart and never draws it as nought", () => {
    const r = sectionSlices([
      { name: "A", weightBp: 5000 },
      { name: "B", weightBp: null },
      { name: "C", weightBp: 0 },
      { name: "D", weightBp: undefined },
    ]);
    expect(r.slices).toEqual([{ label: "A", bp: 5000 }]);
    expect(r.outside).toEqual(["B", "C", "D"]);
  });

  it("gives what the sections do not carry to other parts, so no section looks bigger than it is", () => {
    const r = sectionSlices([
      { name: "A", weightBp: 3000 },
      { name: "B", weightBp: 2000 },
    ]);
    expect(r.totalBp).toBe(5000);
    expect(r.elsewhereBp).toBe(5000);
  });

  it("has no left-over when the sections add up to the whole or more", () => {
    expect(sectionSlices([{ name: "A", weightBp: 12_000 }]).elsewhereBp).toBe(
      0,
    );
  });

  it("breaks a tie by name so the pie never reshuffles", () => {
    const r = sectionSlices([
      { name: "Zed", weightBp: 1000 },
      { name: "Amy", weightBp: 1000 },
    ]);
    expect(r.slices.map((s) => s.label)).toEqual(["Amy", "Zed"]);
  });

  it("has nothing to draw when nothing is weighted", () => {
    const r = sectionSlices([{ name: "A", weightBp: null }]);
    expect(r.slices).toEqual([]);
    expect(r.totalBp).toBe(0);
  });
});

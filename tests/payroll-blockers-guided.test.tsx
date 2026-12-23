import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { sortOutLabel } from "@/app/(app)/payroll/runs/new/next-action";

/**
 * Owner direction, 24 Nov and 23 Dec 2026: no warning walls. What is missing on
 * a payroll is one button that says how many people, and the dialog behind it
 * takes them one at a time. Nothing on the page lists who, or is red.
 */
const read = (file: string) =>
  readFileSync(`src/app/(app)/payroll/runs/new/${file}`, "utf8");

describe("what is missing on a payroll", () => {
  it("is a count of people on one button", () => {
    expect(sortOutLabel(1)).toBe("Sort out 1 person");
    expect(sortOutLabel(5)).toBe("Sort out 5 people");
  });

  it("opens the dialog, and is not a list of warnings", () => {
    const wizard = read("wizard.tsx");
    expect(wizard).toContain("<SortOutDialog");
    expect(wizard).not.toMatch(/BlockerRows|IssueList/);
  });

  it("is never red", () => {
    for (const file of ["wizard.tsx", "sort-out.tsx", "review-step.tsx"]) {
      expect(read(file), file).not.toMatch(/(text|bg|border)-danger/);
    }
  });
});

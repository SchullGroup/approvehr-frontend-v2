import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const weights = {
  source: "company",
  rows: [
    {
      component: "OBJECTIVES",
      label: "Delivery against objectives",
      weightBp: 5000,
    },
    { component: "TASKS", label: "Weekly tasks", weightBp: 1000 },
  ],
  totalBp: 10000,
  selfAssessmentNote: null,
};

vi.mock("@/lib/store/performance", () => ({
  useScoringWeights: () => ({
    weights,
    loading: false,
    error: null,
    source: "api",
  }),
  useFramework: () => ({ loading: false, error: null, groups: [] }),
}));

const { HowItWorksBody } = await import("@/app/(app)/performance/how-it-works");
const { weightsFromNote } = await import("@/lib/api/performance");

describe("weightsFromNote", () => {
  it("has copy for a draft previewing its own weights", () => {
    expect(weightsFromNote("period")).toBe(
      "Previewed with the weights set for this period.",
    );
  });
});

describe("How it works", () => {
  it("explains Tasks done, from linked Projects tasks, with no grading", () => {
    render(<HowItWorksBody />);
    expect(screen.getByText(/Tasks done is part of the score/i)).toBeTruthy();
    expect(screen.getByText(/linked to the period/i)).toBeTruthy();
    expect(screen.queryByText(/Partly completed counts half/i)).toBeNull();
  });
});

import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type {
  ApiComponentScore,
  ApiSectionPartScore,
} from "@/lib/api/performance";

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

const { breakdownSentence } =
  await import("@/app/(app)/performance/periods/[id]/period-screen");
const { HowItWorksBody } = await import("@/app/(app)/performance/how-it-works");
const { weightsFromNote, visibleComponents } =
  await import("@/lib/api/performance");

const tasks: ApiComponentScore = {
  component: "TASKS",
  label: "Weekly tasks",
  scoreBp: 7500,
  weightBp: 1000,
  effectiveWeightBp: 1000,
  included: true,
  excludedBecause: null,
  excludedNote: null,
  evidenceCount: 4,
};

describe("a Weekly tasks row in a score's breakdown", () => {
  it("is named by the API's label with its score", () => {
    expect(breakdownSentence([tasks])).toBe("Weekly tasks 75%.");
  });

  it("says why it was left out, in the API's own words", () => {
    const left: ApiComponentScore = {
      ...tasks,
      scoreBp: null,
      included: false,
      excludedBecause: "NO_GRADED_TASKS",
      excludedNote: "No graded weekly tasks against this period's objectives.",
      evidenceCount: 0,
    };
    expect(breakdownSentence([left])).toContain(
      "Weekly tasks: No graded weekly tasks against this period's objectives.",
    );
  });
});

describe("a Weekly tasks row nobody weighted", () => {
  /* Every period that existed before Weekly tasks became a component carries
     it at 0%. Saying so on every mark is noise, so the row is left out. */
  const unweighted: ApiComponentScore = {
    ...tasks,
    scoreBp: null,
    weightBp: 0,
    effectiveWeightBp: 0,
    included: false,
    excludedBecause: "NOT_WEIGHTED",
    excludedNote: "Weighted at 0%, so it does not count.",
    evidenceCount: 0,
  };
  const objectives: ApiComponentScore = {
    ...tasks,
    component: "OBJECTIVES",
    label: "Delivery against objectives",
    scoreBp: 8000,
    weightBp: 5000,
    effectiveWeightBp: 5000,
  };
  const leadership: ApiComponentScore = {
    ...unweighted,
    component: "LEADERSHIP",
    label: "Leadership",
  };

  it("is not mentioned in the breakdown", () => {
    const sentence = breakdownSentence([objectives, unweighted]);
    expect(sentence).not.toContain("Weekly tasks");
    expect(sentence).toBe("Delivery against objectives 80%.");
  });

  it("still appears when it is weighted", () => {
    expect(breakdownSentence([objectives, tasks])).toContain(
      "Weekly tasks 75%",
    );
  });

  it("leaves other unweighted parts as they were", () => {
    expect(breakdownSentence([objectives, leadership])).toContain(
      "Leadership: Weighted at 0%",
    );
    expect(visibleComponents([objectives, unweighted, leadership])).toEqual([
      objectives,
      leadership,
    ]);
  });
});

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

describe("a section listed by its own name beside the parts", () => {
  const ownPart = (
    over: Partial<ApiSectionPartScore> = {},
  ): ApiSectionPartScore => ({
    sectionId: "s-craft",
    appraisal: "MANAGER",
    label: "Craft",
    scoreBp: 10000,
    weightBp: 3000,
    effectiveWeightBp: 3000,
    included: true,
    excludedBecause: null,
    excludedNote: null,
    evidenceCount: 1,
    ...over,
  });

  it("is in the account of a score, after the parts", () => {
    expect(breakdownSentence([], [ownPart()])).toBe("Craft 100%.");
  });

  it("is named as left out, in the API's sentence, when it did not count", () => {
    expect(
      breakdownSentence(
        [],
        [
          ownPart({
            scoreBp: null,
            included: false,
            excludedBecause: "NO_DATA",
            excludedNote: "Nothing was recorded against it.",
          }),
        ],
      ),
    ).toBe(
      "Nothing counted yet. Left out: Craft: Nothing was recorded against it.",
    );
  });

  it("changes nothing where the API sends none", () => {
    expect(breakdownSentence([])).toBe("Nothing counted yet.");
    expect(breakdownSentence([], [])).toBe("Nothing counted yet.");
  });
});

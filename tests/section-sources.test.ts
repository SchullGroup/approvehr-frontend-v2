import { describe, expect, it } from "vitest";
import type { ApiScoringWeights } from "@/lib/api/performance";
import {
  scoreShareWords,
  sectionSourcesOf,
  suggestedSections,
} from "@/lib/performance/section-sources";

/**
 * Which parts of the score a section can feed, which of them are worth suggesting, and what a section's
 * share of the score reads as. Nothing here works a score out.
 */

const row = (component: string, label: string, isPart?: boolean) =>
  ({
    component,
    label,
    weightBp: 1000,
    ...(isPart === undefined ? {} : { isPart }),
  }) as ApiScoringWeights["rows"][number];

const settings = (rows: ApiScoringWeights["rows"]): ApiScoringWeights =>
  ({ source: "saved", rows, totalBp: 10000 }) as ApiScoringWeights;

describe("sectionSourcesOf", () => {
  it("lists the parts a rating can feed, by the company's own names, in Settings' order", () => {
    expect(
      sectionSourcesOf(
        settings([
          row("OBJECTIVES", "Delivery"),
          row("CORE_COMPETENCY", "Our craft"),
          row("LEADERSHIP", "Leading"),
          row("TASKS", "Tasks done"),
          row("SELF_ASSESSMENT", "How I did"),
        ]),
      ),
    ).toEqual([
      { component: "CORE_COMPETENCY", label: "Our craft" },
      { component: "LEADERSHIP", label: "Leading" },
      { component: "SELF_ASSESSMENT", label: "How I did" },
    ]);
  });

  it("leaves out a source the company has no part for: a section filed under it would count for nothing", () => {
    expect(
      sectionSourcesOf(
        settings([
          row("CORE_COMPETENCY", "Core", true),
          row("LEADERSHIP", "Leadership", false),
        ]),
      ),
    ).toEqual([{ component: "CORE_COMPETENCY", label: "Core" }]);
  });

  it("treats an API that does not say as having every part", () => {
    expect(
      sectionSourcesOf(settings([row("BEHAVIOURAL_COMPETENCY", "Values")])),
    ).toEqual([{ component: "BEHAVIOURAL_COMPETENCY", label: "Values" }]);
  });

  it("is null while the parts are on their way, never an empty list", () => {
    expect(sectionSourcesOf(null)).toBeNull();
  });
});

describe("suggestedSections", () => {
  const sources = [
    { component: "CORE_COMPETENCY", label: "Core" },
    { component: "LEADERSHIP", label: "Leadership" },
  ] as const;

  it("suggests every part when there are no sections", () => {
    expect(suggestedSections(sources, [])).toEqual([...sources]);
  });

  it("suggests only the parts no section feeds yet", () => {
    expect(
      suggestedSections(sources, [{ component: "CORE_COMPETENCY" }]),
    ).toEqual([{ component: "LEADERSHIP", label: "Leadership" }]);
  });

  it("is not moved by a section that feeds nothing", () => {
    expect(suggestedSections(sources, [{ component: null }])).toEqual([
      ...sources,
    ]);
  });

  it("suggests nothing once every part has a section", () => {
    expect(
      suggestedSections(sources, [
        { component: "CORE_COMPETENCY" },
        { component: "LEADERSHIP" },
      ]),
    ).toEqual([]);
  });
});

describe("scoreShareWords", () => {
  it("says a share of the whole score, with the percent as the rest of the product writes it", () => {
    expect(scoreShareWords(3000)).toBe("30% of the score");
    expect(scoreShareWords(2083)).toBe("20.83% of the score");
  });

  it("says not in the score for an absent or empty weight, never 0%", () => {
    expect(scoreShareWords(null)).toBe("Not in the score");
    expect(scoreShareWords(undefined)).toBe("Not in the score");
    expect(scoreShareWords(0)).toBe("Not in the score");
  });
});

import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  ApiAppraisalGroup,
  ApiComponentScore,
  ApiSectionPartScore,
  AppraisalKey,
} from "@/lib/api/performance";
import { ScoreParts, scorePartsOf } from "@/components/performance/score-parts";

/**
 * A section that reads as none of the old parts is a row of the breakdown, by its own name.
 *
 * The parts of a score are the old seven. A section filed under none of them has no part to be listed as,
 * and since the "Counts towards" setting was dropped that is every section a company makes. The API lists
 * each one beside the parts (`sectionParts`), and this draws it under the appraisal the API says it sits
 * under, held to the same rules as a part: a row only for one that counted and has a figure, the API's own
 * reason for one that held a weight and did not, and nothing at all from an API that sends none.
 */

vi.mock("@/lib/store/project-session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/store/project-session")>()),
  useProjectsGate: () => ({ enabled: true, loading: false }),
}));

afterEach(cleanup);

const part = (
  component: ApiComponentScore["component"],
  label: string,
  appraisal: AppraisalKey,
  effectiveWeightBp: number,
  scoreBp: number | null = 7500,
): ApiComponentScore => ({
  component,
  appraisal,
  label,
  scoreBp,
  weightBp: effectiveWeightBp,
  effectiveWeightBp,
  included: scoreBp !== null && effectiveWeightBp > 0,
  excludedBecause: effectiveWeightBp > 0 ? null : "NOT_WEIGHTED",
  excludedNote: effectiveWeightBp > 0 ? null : "Weighted at 0%.",
  evidenceCount: 1,
});

const own = (
  over: Partial<ApiSectionPartScore> & { sectionId: string; label: string },
): ApiSectionPartScore => ({
  appraisal: "MANAGER",
  scoreBp: 10000,
  weightBp: 3000,
  effectiveWeightBp: 3000,
  included: true,
  excludedBecause: null,
  excludedNote: null,
  evidenceCount: 1,
  ...over,
});

const group = (
  appraisal: AppraisalKey,
  label: string,
  components: ApiAppraisalGroup["components"],
  subtotalBp: number,
): ApiAppraisalGroup => ({
  appraisal,
  label,
  components,
  subtotalBp,
  shareBp: subtotalBp,
});

/* A company whose sections are all its own: no old part under Manager appraisal carries anything. */
const ownCompany = {
  components: [
    part("OBJECTIVES", "Delivery", "RESULTS", 4000, 5000),
    part("CORE_COMPETENCY", "Core competencies", "MANAGER", 0, null),
    part(
      "BEHAVIOURAL_COMPETENCY",
      "Behavioural competencies",
      "MANAGER",
      0,
      null,
    ),
    part("LEADERSHIP", "Leadership", "MANAGER", 0, null),
    part("SELF_ASSESSMENT", "Self-assessment", "SELF", 0, null),
  ],
  sectionParts: [
    own({
      sectionId: "s-craft",
      label: "Craft",
      effectiveWeightBp: 3600,
      scoreBp: 10000,
    }),
    own({
      sectionId: "s-conduct",
      label: "Conduct",
      weightBp: 2000,
      effectiveWeightBp: 2400,
      scoreBp: 5000,
    }),
  ],
  appraisals: [
    group("RESULTS", "Results", ["OBJECTIVES"], 4000),
    group("MANAGER", "Manager appraisal", [], 6000),
    group("SELF", "Self appraisal", [], 0),
  ],
};

describe("scorePartsOf", () => {
  it("lists a section after the old parts, by its own name, with its figure and the weight it carried", () => {
    const { rows } = scorePartsOf(ownCompany.components, {
      projects: true,
      sectionParts: ownCompany.sectionParts,
    });
    expect(rows).toEqual([
      {
        key: "OBJECTIVES",
        component: "OBJECTIVES",
        appraisal: "RESULTS",
        label: "Delivery",
        scoreBp: 5000,
        effectiveWeightBp: 4000,
      },
      {
        key: "section:s-craft",
        appraisal: "MANAGER",
        label: "Craft",
        scoreBp: 10000,
        effectiveWeightBp: 3600,
      },
      {
        key: "section:s-conduct",
        appraisal: "MANAGER",
        label: "Conduct",
        scoreBp: 5000,
        effectiveWeightBp: 2400,
      },
    ]);
  });

  it("draws none from an API that sends none: absent is not a list of nothing", () => {
    const without = scorePartsOf(ownCompany.components, { projects: true });
    expect(without.rows.map((row) => row.key)).toEqual(["OBJECTIVES"]);
    const empty = scorePartsOf(ownCompany.components, {
      projects: true,
      sectionParts: [],
    });
    expect(empty).toEqual(without);
  });

  it("gives no row to one that did not count, and says why in the API's own sentence", () => {
    const { rows, lines } = scorePartsOf(ownCompany.components, {
      projects: true,
      sectionParts: [
        ownCompany.sectionParts[0]!,
        own({
          sectionId: "s-conduct",
          label: "Conduct",
          scoreBp: null,
          weightBp: 2000,
          effectiveWeightBp: 0,
          included: false,
          excludedBecause: "NO_DATA",
          excludedNote: "Nothing has been recorded for this yet.",
        }),
      ],
    });
    expect(rows.map((row) => row.key)).toEqual([
      "OBJECTIVES",
      "section:s-craft",
    ]);
    expect(lines).toContain("Conduct: Nothing has been recorded for this yet.");
    /* It held a weight and gave it up, so it is named as a reason the others count for more. */
    expect(lines[0]).toBe(
      "Conduct was left out, so the other parts share its weight and count for more than the company set.",
    );
  });

  it("never draws a figure for one with none: no row at nought", () => {
    const { rows } = scorePartsOf([], {
      projects: true,
      sectionParts: [
        own({
          sectionId: "s-x",
          label: "No figure",
          scoreBp: null,
          included: true,
        }),
      ],
    });
    expect(rows).toEqual([]);
  });

  it("says what the company set for one that carried a different weight", () => {
    const { lines } = scorePartsOf(ownCompany.components, {
      projects: true,
      sectionParts: ownCompany.sectionParts,
    });
    expect(lines).toContain("Craft: Set at 30% by the company.");
    expect(lines).toContain("Conduct: Set at 20% by the company.");
  });
});

describe("the breakdown", () => {
  it("lists a company's own sections under Manager appraisal, which says the share it carried", () => {
    render(<ScoreParts {...ownCompany} />);
    const manager = screen
      .getByRole("button", { name: /Manager appraisal/ })
      .closest("li") as HTMLElement;
    /* It carried 60% of the score. With no old part under it, it used to read "Not counted". */
    expect(within(manager).getByText("60% of the score")).toBeInTheDocument();
    expect(within(manager).queryByText("Not counted")).not.toBeInTheDocument();
    expect(
      within(manager).getByRole("progressbar", { name: "Craft" }),
    ).toBeInTheDocument();
    expect(
      within(manager).getByRole("progressbar", { name: "Conduct" }),
    ).toBeInTheDocument();
    expect(within(manager).getByText("5.0 out of 5")).toBeInTheDocument();
    expect(within(manager).getByText("36% weight")).toBeInTheDocument();
    expect(within(manager).getByText("3.0 out of 5")).toBeInTheDocument();
    expect(within(manager).getByText("24% weight")).toBeInTheDocument();
  });

  it("lists an old part and a section of the company's own together, the old part first", () => {
    render(
      <ScoreParts
        components={[
          part("OBJECTIVES", "Delivery", "RESULTS", 5000),
          part("CORE_COMPETENCY", "Core competencies", "MANAGER", 2500),
        ]}
        sectionParts={[
          own({
            sectionId: "s-craft",
            label: "Craft",
            effectiveWeightBp: 2500,
          }),
        ]}
        appraisals={[
          group("RESULTS", "Results", ["OBJECTIVES"], 5000),
          group("MANAGER", "Manager appraisal", ["CORE_COMPETENCY"], 5000),
          group("SELF", "Self appraisal", [], 0),
        ]}
      />,
    );
    const manager = screen
      .getByRole("button", { name: /Manager appraisal/ })
      .closest("li") as HTMLElement;
    expect(
      within(manager)
        .getAllByRole("progressbar")
        .map((bar) => bar.getAttribute("aria-label")),
    ).toEqual(["Core competencies", "Craft"]);
  });

  it("is a flat list, sections included, from an API that sends no appraisals", () => {
    render(
      <ScoreParts
        components={ownCompany.components}
        sectionParts={ownCompany.sectionParts}
      />,
    );
    expect(
      screen
        .getAllByRole("progressbar")
        .map((bar) => bar.getAttribute("aria-label")),
    ).toEqual(["Delivery", "Craft", "Conduct"]);
  });

  it("draws nothing new without them", () => {
    render(
      <ScoreParts
        components={ownCompany.components}
        appraisals={[
          group("RESULTS", "Results", ["OBJECTIVES"], 4000),
          group("MANAGER", "Manager appraisal", [], 0),
          group("SELF", "Self appraisal", [], 0),
        ]}
      />,
    );
    expect(
      screen
        .getAllByRole("progressbar")
        .map((bar) => bar.getAttribute("aria-label")),
    ).toEqual(["Delivery"]);
    expect(screen.queryByText("Craft")).not.toBeInTheDocument();
  });
});

import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  ApiAppraisalGroup,
  ApiComponentScore,
  AppraisalKey,
} from "@/lib/api/performance";
import { ScoreParts } from "@/components/performance/score-parts";

/**
 * The parts of a score read under the three appraisals the server placed them in:
 * Results, Manager appraisal and Self appraisal, each with the share of the score
 * it carried. Which appraisal a part is under, and what each carried, are the
 * server's; this draws them.
 *
 * Pinned: every appraisal is named, in the server's order, and the parts are under
 * the one the server placed them in; one nothing counted for says so and lists
 * nothing; and without the groups (an older server) or with a part the server did
 * not place, the list is flat as it always was.
 */

vi.mock("@/lib/store/project-session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/store/project-session")>()),
  useProjectsGate: () => ({ enabled: true, loading: false }),
}));

afterEach(cleanup);

const part = (
  component: ApiComponentScore["component"],
  label: string,
  appraisal: AppraisalKey | undefined,
  effectiveWeightBp: number,
  scoreBp: number | null = 7500,
): ApiComponentScore => ({
  component,
  ...(appraisal ? { appraisal } : {}),
  label,
  scoreBp,
  weightBp: effectiveWeightBp,
  effectiveWeightBp,
  included: scoreBp !== null,
  excludedBecause: null,
  excludedNote: null,
  evidenceCount: 1,
});

const parts = [
  part("OBJECTIVES", "Delivery against objectives", "RESULTS", 3334),
  part("TASKS", "Tasks done", "RESULTS", 1111, 10000),
  part("CORE_COMPETENCY", "Core competencies", "MANAGER", 2222, 6250),
  part("BEHAVIOURAL_COMPETENCY", "Behavioural competencies", "MANAGER", 2222),
  part("MANAGER_APPRAISAL", "Manager appraisal", "MANAGER", 1111),
  part("SELF_ASSESSMENT", "Self-assessment", "SELF", 0, null),
];

const groups: ApiAppraisalGroup[] = [
  {
    appraisal: "RESULTS",
    label: "Results",
    components: ["OBJECTIVES", "TASKS"],
    subtotalBp: 4445,
    shareBp: 4445,
  },
  {
    appraisal: "MANAGER",
    label: "Manager appraisal",
    components: [
      "CORE_COMPETENCY",
      "BEHAVIOURAL_COMPETENCY",
      "MANAGER_APPRAISAL",
    ],
    subtotalBp: 5555,
    shareBp: 5555,
  },
  {
    appraisal: "SELF",
    label: "Self appraisal",
    components: [],
    subtotalBp: 0,
    shareBp: 0,
  },
];

/* Each appraisal is a group of rows under a heading row of its own. */
const groupHeadings = () =>
  Array.from(document.querySelectorAll('th[scope="rowgroup"]'));
const headings = () => groupHeadings().map((one) => one.textContent);
/** One appraisal's rows: its own heading row and the parts under it. */
const under = (name: string) =>
  within(
    groupHeadings()
      .find((one) => one.textContent === name)
      ?.closest("tbody") as HTMLElement,
  );

describe("the parts of a score under the three appraisals", () => {
  it("names all three, in the server's order, with the share each carried", () => {
    render(<ScoreParts components={parts} appraisals={groups} />);
    expect(headings()).toEqual([
      "Results",
      "Manager appraisal",
      "Self appraisal",
    ]);
  });

  it("says a group's share as what the shares under it add up to", () => {
    render(<ScoreParts components={parts} appraisals={groups} />);
    const shares = (name: string) =>
      under(name)
        .getAllByRole("row")
        .map((row) => row.lastElementChild?.textContent);
    expect(shares("Results")).toEqual(["45%", "34%", "11%"]);
    expect(shares("Manager appraisal")).toEqual(["55%", "22%", "22%", "11%"]);
  });

  it("lists each part under the appraisal the server placed it in", () => {
    render(<ScoreParts components={parts} appraisals={groups} />);
    expect(
      under("Results").getByText("Delivery against objectives"),
    ).toBeTruthy();
    expect(under("Results").getByText("Tasks done")).toBeTruthy();
    expect(under("Results").queryByText("Core competencies")).toBeNull();
    expect(
      under("Manager appraisal").getByText("Core competencies"),
    ).toBeTruthy();
    /* The part named like its appraisal is the second of the two. */
    expect(
      under("Manager appraisal").getAllByText("Manager appraisal"),
    ).toHaveLength(2);
  });

  it("names an appraisal nothing counted for, and lists nothing under it", () => {
    render(<ScoreParts components={parts} appraisals={groups} />);
    expect(under("Self appraisal").getByText("Not counted")).toBeTruthy();
    expect(under("Self appraisal").getAllByRole("row")).toHaveLength(1);
  });

  it("follows the server's order and not a fixed one", () => {
    render(
      <ScoreParts
        components={parts}
        appraisals={[groups[1]!, groups[0]!, groups[2]!]}
      />,
    );
    expect(headings()).toEqual([
      "Manager appraisal",
      "Results",
      "Self appraisal",
    ]);
  });

  it("is the flat list it always was where the server sent no groups", () => {
    render(<ScoreParts components={parts} />);
    expect(headings()).toEqual([]);
    expect(screen.getByText("Delivery against objectives")).toBeTruthy();
    expect(screen.queryByText("Not counted")).toBeNull();
  });

  it("is flat when any part is not placed, so nothing is guessed", () => {
    const unplaced = [
      ...parts.slice(0, 5),
      part("SELF_ASSESSMENT", "Self-assessment", undefined, 0, null),
    ];
    const withUnplacedCounted = [
      part("OBJECTIVES", "Delivery against objectives", undefined, 5000),
      ...unplaced.slice(1),
    ];
    render(
      <ScoreParts
        components={withUnplacedCounted}
        appraisals={[
          { ...groups[0]!, components: ["TASKS"] },
          groups[1]!,
          groups[2]!,
        ]}
      />,
    );
    expect(headings()).toEqual([]);
    expect(screen.getByText("Delivery against objectives")).toBeTruthy();
  });
});

import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import type {
  ApiAppraisalGroup,
  ApiScoringWeights,
  ScoreComponent,
} from "@/lib/api/performance";
import {
  PeriodWeights,
  weightsToText,
  type WeightText,
} from "@/components/performance/period-weights";

/**
 * A period's weights under the three appraisals.
 *
 * The group of a part is the server's, and so is a saved group's sum. While a
 * weight is being typed the figure beside the group's name is the plain sum of
 * what is typed, said to be that; a half-typed row claims no figure; and a server
 * that sent no groups gets exactly the flat list it always had.
 */

const company: ApiScoringWeights = {
  source: "saved",
  rows: [
    ["OBJECTIVES", "Delivery against objectives", 3000, "RESULTS"],
    ["CORE_COMPETENCY", "Core competencies", 2000, "MANAGER"],
    ["MANAGER_APPRAISAL", "Manager appraisal", 2000, "MANAGER"],
    ["SELF_ASSESSMENT", "Self-assessment", 3000, "SELF"],
  ].map(([component, label, weightBp, appraisal]) => ({
    component: component as ScoreComponent,
    label: label as string,
    weightBp: weightBp as number,
    isPart: true,
    appraisal: appraisal as ApiAppraisalGroup["appraisal"],
  })),
  totalBp: 10000,
  selfAssessmentNote: "",
};

const GROUPS: ApiAppraisalGroup[] = [
  {
    appraisal: "RESULTS",
    label: "Results",
    components: ["OBJECTIVES"],
    subtotalBp: 3000,
    shareBp: 3000,
  },
  {
    appraisal: "MANAGER",
    label: "Manager appraisal",
    components: ["CORE_COMPETENCY", "MANAGER_APPRAISAL"],
    subtotalBp: 4000,
    shareBp: 4000,
  },
  {
    appraisal: "SELF",
    label: "Self appraisal",
    components: ["SELF_ASSESSMENT"],
    subtotalBp: 3000,
    shareBp: 3000,
  },
];

const saved = weightsToText({
  OBJECTIVES: 3000,
  TASKS: 0,
  CORE_COMPETENCY: 2000,
  BEHAVIOURAL_COMPETENCY: 0,
  LEADERSHIP: 0,
  MANAGER_APPRAISAL: 2000,
  SELF_ASSESSMENT: 3000,
});

function Harness({
  appraisals = GROUPS,
  readOnly = false,
}: {
  /** `null` is a server that sent no groups (a default of `undefined` would be replaced). */
  appraisals?: ApiAppraisalGroup[] | null;
  readOnly?: boolean;
}) {
  const [value, setValue] = useState<WeightText>(saved);
  return (
    <PeriodWeights
      value={value}
      onChange={setValue}
      companyDefaults={company}
      appraisals={appraisals ?? undefined}
      {...(readOnly ? { readOnly: true } : {})}
    />
  );
}

const group = (name: string) => screen.getByRole("group", { name });

describe("PeriodWeights, under the three appraisals", () => {
  it("lists each part under the appraisal the server put it in, in the server's order", () => {
    render(<Harness />);
    const groups = screen.getAllByRole("group");
    expect(groups.map((one) => one.getAttribute("aria-labelledby"))).toEqual([
      "weights-appraisal-results",
      "weights-appraisal-manager",
      "weights-appraisal-self",
    ]);
    expect(
      within(group("Results")).getByLabelText("Delivery against objectives"),
    ).toBeInTheDocument();
    expect(
      within(group("Manager appraisal")).getByLabelText("Core competencies"),
    ).toBeInTheDocument();
    expect(
      within(group("Manager appraisal")).getByLabelText("Manager appraisal"),
    ).toBeInTheDocument();
    expect(
      within(group("Self appraisal")).getByLabelText("Self-assessment"),
    ).toBeInTheDocument();
  });

  it("says what is typed, as typed, beside each group's name", () => {
    render(<Harness />);
    expect(
      within(group("Results")).getByText("30% as typed"),
    ).toBeInTheDocument();
    expect(
      within(group("Manager appraisal")).getByText("40% as typed"),
    ).toBeInTheDocument();
  });

  it("follows what is typed, without waiting for a save", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const field = within(group("Manager appraisal")).getByLabelText(
      "Core competencies",
    );
    await user.clear(field);
    await user.type(field, "25");
    expect(
      within(group("Manager appraisal")).getByText("45% as typed"),
    ).toBeInTheDocument();
    // Nothing else moves.
    expect(
      within(group("Results")).getByText("30% as typed"),
    ).toBeInTheDocument();
  });

  it("claims no figure over a half-typed row, and does not put a nought in its place", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const field = within(group("Manager appraisal")).getByLabelText(
      "Core competencies",
    );
    await user.clear(field);
    expect(
      within(group("Manager appraisal")).queryByText(/as typed/),
    ).toBeNull();
    expect(within(group("Manager appraisal")).queryByText(/^0%/)).toBeNull();
  });

  it("shows the server's sum, not a typed one, once the weights are fixed", () => {
    render(<Harness readOnly />);
    // Results is one part at 30%, so the group's figure and the row both say it.
    expect(within(group("Results")).getAllByText("30%")).toHaveLength(2);
    // Manager appraisal's two parts are 20% each: 40% is the server's sum alone.
    expect(
      within(group("Manager appraisal")).getByText("40%"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/as typed/)).toBeNull();
  });

  it("says what a sum counts for where the whole does not add up to 100%", () => {
    render(
      <Harness
        readOnly
        appraisals={GROUPS.map((one) =>
          one.appraisal === "MANAGER"
            ? { ...one, subtotalBp: 6000, shareBp: 5455 }
            : one,
        )}
      />,
    );
    expect(
      within(group("Manager appraisal")).getByText("60%, 54.55% of the score"),
    ).toBeInTheDocument();
  });

  it("is the flat list it always was from a server that sent no groups", () => {
    render(<Harness appraisals={null} />);
    expect(screen.queryAllByRole("group")).toHaveLength(0);
    expect(screen.queryByText(/as typed/)).toBeNull();
    expect(
      screen.getByLabelText("Delivery against objectives"),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Self-assessment")).toBeInTheDocument();
  });

  it("is not grouped when a part is in none of the server's groups", () => {
    render(
      <Harness
        appraisals={GROUPS.map((one) =>
          one.appraisal === "SELF" ? { ...one, components: [] } : one,
        )}
      />,
    );
    expect(screen.queryAllByRole("group")).toHaveLength(0);
    expect(screen.getByLabelText("Self-assessment")).toBeInTheDocument();
  });

  it("leaves out an appraisal with no part under it", () => {
    render(
      <Harness
        appraisals={GROUPS.map((one) =>
          one.appraisal === "RESULTS" ? { ...one, components: [] } : one,
        ).filter((one) => one.appraisal !== "RESULTS")}
      />,
    );
    // Objectives is in no group now, so nothing is claimed about any of them.
    expect(screen.queryAllByRole("group")).toHaveLength(0);
  });
});

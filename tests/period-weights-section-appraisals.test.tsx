import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  ApiAppraisalGroup,
  ApiCycle,
  ApiScoringWeights,
} from "@/lib/api/performance";

/**
 * A period's own weights under the three appraisals, on its screen.
 *
 * The screen hands the period's own groups (`weights.appraisals`) to the editor:
 * a draft shows the plain sum of what is typed under each appraisal, and a period
 * that has started shows the server's sum. A period whose weights carry no groups
 * gets the flat list it always had.
 */

const updateCycle = vi.fn();
const company: ApiScoringWeights = {
  source: "saved",
  rows: [
    ["OBJECTIVES", "Delivery against objectives", 5000],
    ["CORE_COMPETENCY", "Core competencies", 3000],
    ["SELF_ASSESSMENT", "Their own rating", 2000],
  ].map(([component, label, weightBp]) => ({
    component: component as "OBJECTIVES",
    label: label as string,
    weightBp: weightBp as number,
    isPart: true,
  })),
  totalBp: 10000,
  selfAssessmentNote: "",
};

vi.mock("@/lib/store/performance", () => ({
  useScoringWeights: () => ({
    weights: company,
    loading: false,
    error: null,
    source: "api",
    editable: true,
    refusal: "",
    save: vi.fn(),
    reload: vi.fn(),
  }),
  useCycleMutations: () => ({ updateCycle }),
}));
vi.mock("@/components/ui", async (original) => ({
  ...(await original<typeof import("@/components/ui")>()),
  useToast: () => ({ push: vi.fn() }),
}));

const { PeriodWeightsSection } =
  await import("@/app/(app)/performance/periods/[id]/period-weights-section");

const group = (
  appraisal: ApiAppraisalGroup["appraisal"],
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

const GROUPS: ApiAppraisalGroup[] = [
  group("RESULTS", "Results", ["OBJECTIVES"], 5000),
  group("MANAGER", "Manager appraisal", ["CORE_COMPETENCY"], 3000),
  group("SELF", "Self appraisal", ["SELF_ASSESSMENT"], 2000),
];

const period = (stage: ApiCycle["stage"], withGroups = true): ApiCycle =>
  ({
    id: "c-1",
    name: "H2 2026",
    stage,
    weights: {
      basis: stage === "DRAFT" ? "period" : "frozen",
      values: {
        OBJECTIVES: 5000,
        TASKS: 0,
        CORE_COMPETENCY: 3000,
        BEHAVIOURAL_COMPETENCY: 0,
        LEADERSHIP: 0,
        MANAGER_APPRAISAL: 0,
        SELF_ASSESSMENT: 2000,
      },
      parts: ["OBJECTIVES", "CORE_COMPETENCY", "SELF_ASSESSMENT"],
      ...(withGroups ? { appraisals: GROUPS } : {}),
    },
  }) as ApiCycle;

beforeEach(() => vi.clearAllMocks());

const group$ = (name: string) => screen.getByRole("group", { name });

describe("a period's weights, under the three appraisals", () => {
  it("shows a draft's sums as typed, from the period's own groups", async () => {
    const user = userEvent.setup();
    render(
      <PeriodWeightsSection period={period("DRAFT")} onChanged={vi.fn()} />,
    );
    expect(
      within(group$("Results")).getByText("50% as typed"),
    ).toBeInTheDocument();
    const core = within(group$("Manager appraisal")).getByLabelText(
      "Core competencies",
    );
    await user.clear(core);
    await user.type(core, "40");
    expect(
      within(group$("Manager appraisal")).getByText("40% as typed"),
    ).toBeInTheDocument();
  });

  it("shows a period that has started the server's sums, fixed", () => {
    render(
      <PeriodWeightsSection period={period("SELF")} onChanged={vi.fn()} />,
    );
    expect(
      within(group$("Manager appraisal")).getByRole("heading").parentElement,
    ).toHaveTextContent("30%");
    expect(screen.queryByText(/as typed/)).toBeNull();
    expect(screen.queryByRole("spinbutton")).toBeNull();
  });

  it("is the flat list for a period whose weights carry no groups", () => {
    render(
      <PeriodWeightsSection
        period={period("DRAFT", false)}
        onChanged={vi.fn()}
      />,
    );
    expect(screen.queryAllByRole("group")).toHaveLength(0);
    expect(screen.getByLabelText("Core competencies")).toBeInTheDocument();
  });
});

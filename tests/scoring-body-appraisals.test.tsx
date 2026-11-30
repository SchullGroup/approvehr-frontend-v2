import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  ApiAppraisalGroup,
  ApiCycle,
  ApiScoringWeights,
  ScoreComponent,
} from "@/lib/api/performance";

/**
 * "How a score is made", on the Overview, under the three appraisals.
 *
 * The list is the same one (the period's parts when the period has weights, the
 * company's as they are today otherwise) with each part under the appraisal the
 * server put it in and the appraisal's figure beside its name. The groups are the
 * period's when the parts are, the company's otherwise; a server that sent none
 * gets the flat list it always had.
 */

const store = vi.hoisted(() => ({
  weights: null as unknown,
  loading: false,
}));
vi.mock("@/lib/store/performance", async (original) => ({
  ...(await original<typeof import("@/lib/store/performance")>()),
  useScoringWeights: () => ({
    weights: store.weights,
    loading: store.loading,
  }),
  useRatingScale: () => ({
    scale: { levels: [{ level: 1, label: "Poor" }] },
    loading: false,
  }),
}));

const { ScoringSettingsBody } = await import("@/app/(app)/performance/now");

const group = (
  appraisal: ApiAppraisalGroup["appraisal"],
  label: string,
  components: ScoreComponent[],
  subtotalBp: number,
): ApiAppraisalGroup => ({
  appraisal,
  label,
  components,
  subtotalBp,
  shareBp: subtotalBp,
});

const COMPANY_GROUPS: ApiAppraisalGroup[] = [
  group("RESULTS", "Results", ["OBJECTIVES"], 5000),
  group("MANAGER", "Manager appraisal", ["CORE_COMPETENCY"], 3000),
  group("SELF", "Self appraisal", ["SELF_ASSESSMENT"], 2000),
];

const company = (withGroups: boolean): ApiScoringWeights => ({
  source: "saved",
  rows: (
    [
      ["OBJECTIVES", "Delivery against objectives", 5000],
      ["CORE_COMPETENCY", "Core competencies", 3000],
      ["LEADERSHIP", "Leadership", 0],
      ["SELF_ASSESSMENT", "Their own rating", 2000],
    ] as const
  ).map(([component, label, weightBp]) => ({
    component,
    label,
    weightBp,
    isPart: true,
  })),
  totalBp: 10000,
  selfAssessmentNote: "",
  ...(withGroups ? { appraisals: COMPANY_GROUPS } : {}),
});

const cycle = (weights?: ApiCycle["weights"]): ApiCycle =>
  ({
    id: "cycle-1",
    name: "Q4 2026 appraisal",
    stage: "SELF",
    weights,
  }) as ApiCycle;

/* A period that froze different parts from the company's today: Leadership
   counted for it and Self-assessment did not. */
const FROZEN: NonNullable<ApiCycle["weights"]> = {
  basis: "frozen",
  values: {
    OBJECTIVES: 6000,
    TASKS: 0,
    CORE_COMPETENCY: 2000,
    BEHAVIOURAL_COMPETENCY: 0,
    LEADERSHIP: 2000,
    MANAGER_APPRAISAL: 0,
    SELF_ASSESSMENT: 0,
  },
  parts: ["OBJECTIVES", "CORE_COMPETENCY", "LEADERSHIP"],
  appraisals: [
    group("RESULTS", "Results", ["OBJECTIVES"], 6000),
    group(
      "MANAGER",
      "Manager appraisal",
      ["CORE_COMPETENCY", "LEADERSHIP"],
      4000,
    ),
    group("SELF", "Self appraisal", [], 0),
  ],
};

beforeEach(() => {
  store.weights = company(true);
  store.loading = false;
});

const groupNamed = (name: string) => screen.getByRole("group", { name });
const termsIn = (element: HTMLElement) =>
  [...element.querySelectorAll("dt")].map((term) => [
    term.textContent,
    term.nextElementSibling?.textContent,
  ]);

describe("the Overview's How a score is made, under the three appraisals", () => {
  it("lists the company's parts under their appraisals, with the server's figure", () => {
    render(<ScoringSettingsBody canManage={false} period={undefined} />);
    expect(
      screen
        .getAllByRole("group")
        .map((one) => one.getAttribute("aria-labelledby")),
    ).toEqual([
      "score-appraisal-results",
      "score-appraisal-manager",
      "score-appraisal-self",
    ]);
    expect(termsIn(groupNamed("Results"))).toEqual([
      ["Delivery against objectives", "50%"],
    ]);
    expect(termsIn(groupNamed("Manager appraisal"))).toEqual([
      ["Core competencies", "30%"],
    ]);
    expect(
      within(groupNamed("Self appraisal")).getByRole("heading").parentElement,
    ).toHaveTextContent("20%");
  });

  it("uses the period's own groups, not the company's, when the period has weights", () => {
    render(<ScoringSettingsBody canManage={false} period={cycle(FROZEN)} />);
    expect(termsIn(groupNamed("Manager appraisal"))).toEqual([
      ["Core competencies", "20%"],
      ["Leadership", "20%"],
    ]);
    // An appraisal none of the period's parts is in is not drawn.
    expect(screen.queryByRole("group", { name: "Self appraisal" })).toBeNull();
    expect(
      within(groupNamed("Manager appraisal")).getByRole("heading")
        .parentElement,
    ).toHaveTextContent("40%");
  });

  it("is the flat list it always was from a server that sent no groups", () => {
    store.weights = company(false);
    render(<ScoringSettingsBody canManage={false} period={undefined} />);
    expect(screen.queryAllByRole("group")).toHaveLength(0);
    expect(screen.getByText("Delivery against objectives")).toBeInTheDocument();
    expect(screen.getByText("Their own rating")).toBeInTheDocument();
  });

  it("is flat when a period has weights but the server sent it no groups", () => {
    const withoutGroups = { ...FROZEN };
    delete withoutGroups.appraisals;
    render(
      <ScoringSettingsBody canManage={false} period={cycle(withoutGroups)} />,
    );
    expect(screen.queryAllByRole("group")).toHaveLength(0);
    expect(screen.getByText("Leadership")).toBeInTheDocument();
  });
});

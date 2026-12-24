import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import type {
  ApiAppraiser,
  ApiAppraiserMap,
  ApiAppraiserMapRow,
} from "@/lib/api/performance";

/**
 * The words around the manager's overall mark, now that it can be scored.
 *
 * Four sentences used to say the opposite of what the code did, and then one said
 * what it did only until the part existed: "Your review counts for 100% of the
 * mark", "how much of the mark each one carries", "Each appraiser gets a share of
 * the mark", and "not counted in it". The first three were never true of anything
 * the manager wrote. What is said now is true at every weight, or comes from the
 * API; and a server that predates the part is told nothing about it.
 */

const state = vi.hoisted(() => ({ weights: null as unknown }));

const appraiser = (name: string): ApiAppraiser => ({
  assignmentId: `a-${name}`,
  appraiserId: `id-${name}`,
  appraiserName: name,
  jobTitle: "Lead",
  role: "LINE_MANAGER",
  roleLabel: "Line manager",
  weightBp: 10_000,
  note: null,
  reviewId: null,
  submitted: false,
  rating: null,
  unavailable: false,
});

const row = (
  name: string,
  appraisers: ApiAppraiser[] = [appraiser("Hana Test")],
): ApiAppraiserMapRow => ({
  employeeId: `e-${name}`,
  employeeName: name,
  jobTitle: "Analyst",
  departmentId: null,
  departmentName: null,
  lineManagerId: null,
  lineManagerName: null,
  appraisers,
  totalWeightBp: appraisers.length > 0 ? 10_000 : 0,
  submittedWeightBp: 0,
  weightedRating: null,
  exceptions: [],
});

const MAP: ApiAppraiserMap = {
  cycleId: "cy1",
  cycleName: "H2 2026",
  stage: "SELF",
  started: true,
  rows: [row("Pat Test"), row("Ola Test", [])],
  counts: {
    people: 2,
    simple: 1,
    multiAppraiser: 0,
    unassigned: 1,
    blockers: 1,
    warnings: 0,
  },
};

const setAppraisers = vi.fn(async () => ({}));

/* The page opens on "All appraisal periods" now (owner, 24 Nov 2026); these
   tests are about one period's rows, so they open on it the way a period's own
   page links here. */
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams("period=cy1"),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/performance/appraisers",
}));
vi.mock("@/lib/store/performance", async (original) => ({
  ...(await original<typeof import("@/lib/store/performance")>()),
  useStandingAppraiserMap: () => ({
    map: null,
    loading: false,
    error: null,
    available: true,
    reload: vi.fn(),
  }),
  useAppraiserRules: () => ({
    rules: null,
    loading: false,
    error: null,
    reload: vi.fn(),
  }),
  useScoringWeights: () => ({
    weights: state.weights,
    loading: false,
    error: null,
    source: "api",
  }),
  useFramework: () => ({ loading: false, error: null, groups: [] }),
  useAppraisals: () => ({
    cycles: [
      {
        id: "cy1",
        name: "H2 2026",
        stage: "SELF",
        stageLabel: "Self-appraisal",
      },
    ],
    loading: false,
  }),
  useAppraiserMap: () => ({
    map: MAP,
    loading: false,
    error: null,
    editable: true,
    refusal: "",
    reload: vi.fn(),
  }),
  useAppraiserMutations: () => ({
    editable: true,
    refusal: "",
    autoAssign: vi.fn(),
    setAppraisers,
  }),
}));
vi.mock("@/lib/store/employees-api", () => ({
  /* The mapping is an "edit records" screen, so it reads the full rows. */
  useEmployeeDirectory: () => ({
    employees: [
      { id: "id-hana", firstName: "Hana", lastName: "Test", jobTitle: "Lead" },
    ],
    people: [],
  }),
}));

const { HowItWorksBody } = await import("@/app/(app)/performance/how-it-works");
const { AppraiserMapTab } =
  await import("@/app/(app)/performance/appraiser-map");
const { FEATURE_COPY } = await import("@/lib/store/features");

const base = [
  {
    component: "OBJECTIVES",
    label: "Delivery against objectives",
    weightBp: 5000,
  },
  { component: "LEADERSHIP", label: "Leadership", weightBp: 5000 },
];
const serve = (managerLabel: string | null, note?: string) => {
  state.weights = {
    source: "saved",
    rows: [
      ...base,
      ...(managerLabel === null
        ? []
        : [
            {
              component: "MANAGER_APPRAISAL",
              label: managerLabel,
              weightBp: 0,
            },
          ]),
    ],
    totalBp: 10000,
    selfAssessmentNote: "THE SELF NOTE",
    ...(note === undefined ? {} : { managerAppraisalNote: note }),
  };
};

beforeEach(() => {
  setAppraisers.mockClear();
  serve("Manager appraisal", "THE API'S MANAGER NOTE");
});
afterEach(cleanup);

describe("How it works", () => {
  it("explains the part, by the company's own name for it, where the server has it", () => {
    serve("Line view", "THE API'S MANAGER NOTE");
    render(<HowItWorksBody />);
    expect(screen.getByText("Line view can count too")).toBeInTheDocument();
    expect(
      screen.getByText(
        /Line view counts toward the score only when the period gives it a weight\./,
      ),
    ).toBeInTheDocument();
  });

  it("states the rules that hold at every weight, and none that depends on one", () => {
    render(<HowItWorksBody />);
    const text =
      screen.getByText(/counts toward the score only when/).textContent ?? "";
    expect(text).toContain(
      "weighted by their share when a person has more than one",
    );
    expect(text).toContain(
      "a manager’s form asks for an overall rating and needs one",
    );
    expect(text).toContain("spread over the other parts");
    expect(text).not.toMatch(/\d+%/);
  });

  it("draws the API's own note about the saved weight, once, and writes none of its own", () => {
    render(<HowItWorksBody />);
    expect(screen.getAllByText("THE API'S MANAGER NOTE")).toHaveLength(1);
  });

  /* UAT 23 Nov, U97 / PERF-22: disputes were removed in October, and the only
     button on a final rating is "I have seen this". */
  it("does not promise a formal disagreement nobody can make", () => {
    render(<HowItWorksBody />);
    expect(screen.queryByText(/formally disagree/)).toBeNull();
    expect(screen.getByText(/tells HR/)).toBeInTheDocument();
  });

  it("says nothing about the part where the server has none", () => {
    serve(null);
    render(<HowItWorksBody />);
    expect(screen.queryByText(/Manager appraisal can count too/)).toBeNull();
    expect(screen.queryByText(/overall rating/i)).toBeNull();
  });
});

describe("the appraiser mapping", () => {
  it("opens the shares from a button that does not call it the score", async () => {
    render(
      <ToastProvider>
        <AppraiserMapTab />
      </ToastProvider>,
    );
    await userEvent.click(
      screen.getAllByRole("button", { name: /\d+ (person|people)$/ })[0]!,
    );
    expect(
      screen.queryByRole("button", { name: /Share the score for/ }),
    ).toBeNull();
    await userEvent.click(
      screen.getByRole("button", {
        name: "Set several appraisers for Pat Test and their shares",
      }),
    );
    expect(
      screen.getByText(
        "Everybody who has a say, and how much each one's overall rating weighs against the others'. The shares have to make 100%.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/how much of the score each one carries/),
    ).toBeNull();
  });

  it("says a chosen appraiser is the only one, never that they hold the whole score, which is true at no weight", async () => {
    /* At 0% the overall mark counts for nothing and at 30% it counts for 30%, so
       "for the whole mark" was true of neither. What the pick does is set a set of
       one. */
    render(
      <ToastProvider>
        <AppraiserMapTab />
      </ToastProvider>,
    );
    await userEvent.click(
      screen.getAllByRole("button", { name: /\d+ (person|people)$/ })[0]!,
    );
    await userEvent.selectOptions(
      screen.getByLabelText("Appraiser for Ola Test"),
      "Hana Test",
    );
    expect(
      await screen.findByText(
        "In H2 2026, as the only appraiser. Change it any time.",
      ),
    ).toBeInTheDocument();
    expect(setAppraisers).toHaveBeenCalledWith("cy1", "e-Ola Test", [
      { appraiserId: "id-hana", role: "LINE_MANAGER", weightBp: 10000 },
    ]);
    expect(screen.queryByText(/whole score/)).toBeNull();
  });

  it("describes the feature as deciding how much an appraiser's overall rating weighs, which is true at any weight", () => {
    const line = FEATURE_COPY.multiAppraiser.line;
    expect(line).toContain(
      "share decides how much their overall rating weighs",
    );
    expect(line).not.toMatch(/share of the score/);
  });
});

/* UAT 23 Nov, L14 / PERF-39: How it works said "the shares always add up to
   100%" while the period page said the weights "do not have to make 100%". */
describe("one rule about weights", () => {
  it("is the sentence How it works and the period weights both say", async () => {
    const { WEIGHTS_RULE } = await import("@/lib/performance/score-wording");
    render(<HowItWorksBody />);
    expect(screen.getByText(WEIGHTS_RULE)).toBeInTheDocument();
    expect(screen.queryByText(/always add up/)).toBeNull();
  });
});

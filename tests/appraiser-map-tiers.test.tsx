import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import type { ApiAppraiserMap } from "@/lib/api/performance";

/**
 * Who appraises whom, with the tiers: a period that splits a score across tiers of appraiser is set up by
 * tier, and the weights editor is for the periods that do not.
 *
 * The one rule is the early return in `AppraiserMapTab`: a chosen period whose tiers read says **it uses tiers**
 * is handed to the tiers screen, because the weights editor would write rows that are in no tier. Every other
 * case is the screen it always was: a period that uses none, a server that has no tiers, no period chosen, and
 * a read that is still on its way.
 */

type TiersRead = {
  map: { inUse: boolean } | null;
  predates: boolean;
};

const state = vi.hoisted(() => ({
  search: "",
  tiers: { map: null, predates: false } as {
    map: { inUse: boolean } | null;
    predates: boolean;
  },
  tierReads: [] as (string | null)[],
}));

/* One object per period, as the real read keeps it: a new one on every render would redraw for ever. */
const mapOf = vi.hoisted(() => {
  const kept = new Map<string, ApiAppraiserMap>();
  return (cycleId: string) => {
    const known = kept.get(cycleId);
    if (known) return known;
    const made = {
      cycleId,
      rows: [
        {
          employeeId: "ada",
          employeeName: "Ada Eze",
          jobTitle: "Analyst",
          departmentId: "fin",
          departmentName: "Finance",
          lineManagerId: null,
          lineManagerName: null,
          appraisers: [],
          totalWeightBp: 0,
          submittedWeightBp: 0,
          weightedRating: null,
          exceptions: [],
        },
      ],
      counts: {
        people: 0,
        simple: 0,
        multiAppraiser: 0,
        unassigned: 0,
        blockers: 0,
        warnings: 0,
      },
    } as unknown as ApiAppraiserMap;
    kept.set(cycleId, made);
    return made;
  };
});

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(state.search),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/performance/appraisers",
}));
vi.mock("@/lib/store/performance", () => ({
  /* A server that has no standing map: the screen falls back to the reporting line worked out in the
     browser, which is what these tests are about. The standing read and the rules have their own tests. */
  useStandingAppraiserMap: () => ({
    map: null,
    loading: false,
    error: null,
    available: false,
    reload: vi.fn(),
  }),
  useStandingAppraiserMutations: () => ({
    editable: true,
    refusal: "",
    setStanding: vi.fn(),
    setRule: vi.fn(),
  }),
  useAppraiserRules: () => ({
    rules: null,
    loading: false,
    error: null,
    available: false,
    reload: vi.fn(),
  }),
  useAppraisals: () => ({
    cycles: [
      { id: "h2", name: "H2 2026", stage: "DRAFT", stageLabel: "Draft" },
    ],
    loading: false,
  }),
  useAppraiserMap: (cycleId: string | null) => ({
    map: cycleId ? mapOf(cycleId) : null,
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
    setAppraisers: vi.fn(),
  }),
}));
vi.mock("@/lib/store/appraiser-tiers", () => ({
  useAppraiserTiers: (cycleId: string | null): TiersRead => {
    state.tierReads.push(cycleId);
    return state.tiers;
  },
}));
vi.mock("@/components/performance/appraiser-tiers-view", () => ({
  TiersForPeriod: ({ cycleId }: { cycleId: string }) => (
    <p>The tiers for {cycleId}</p>
  ),
}));
vi.mock("@/lib/store/employees-api", () => ({
  useEmployeeDirectory: () => ({ employees: [], people: [] }),
}));
vi.mock("@/lib/store/departments", () => ({
  useDepartments: () => ({ flat: [] }),
  useHeadedDepartmentIds: () => new Set<string>(),
}));
vi.mock("@/lib/store/features", () => ({
  useFeatureSettings: () => ({ workInAnswers: false }),
}));

const { AppraiserMapTab } =
  await import("@/app/(app)/performance/appraiser-map");

const show = () =>
  render(
    <ToastProvider>
      <AppraiserMapTab />
    </ToastProvider>,
  );

beforeEach(() => {
  state.search = "period=h2";
  state.tiers = { map: null, predates: false };
  state.tierReads = [];
});

describe("a period that uses tiers", () => {
  it("is handed to the tiers screen, with the period that was chosen", () => {
    state.tiers = { map: { inUse: true }, predates: false };
    show();
    expect(screen.getByText("The tiers for h2")).toBeInTheDocument();
    expect(state.tierReads).toContain("h2");
  });

  it("leaves the weights editor out, because it would write rows that are in no tier", () => {
    state.tiers = { map: { inUse: true }, predates: false };
    show();
    expect(screen.queryByRole("columnheader", { name: /^Finance/ })).toBeNull();
  });
});

describe("everything else is the screen it always was", () => {
  it("a period that uses no tiers", () => {
    state.tiers = { map: { inUse: false }, predates: false };
    show();
    expect(screen.queryByText("The tiers for h2")).toBeNull();
    expect(
      screen.getByRole("columnheader", { name: /^Finance/ }),
    ).toBeInTheDocument();
  });

  it("a server that has no tiers", () => {
    state.tiers = { map: null, predates: true };
    show();
    expect(screen.queryByText("The tiers for h2")).toBeNull();
    expect(
      screen.getByRole("columnheader", { name: /^Finance/ }),
    ).toBeInTheDocument();
  });

  it("a read that is still on its way", () => {
    state.tiers = { map: null, predates: false };
    show();
    expect(screen.queryByText("The tiers for h2")).toBeNull();
  });

  it("no period chosen: the default view asks for no period's tiers", () => {
    state.search = "";
    state.tiers = { map: { inUse: true }, predates: false };
    show();
    expect(screen.queryByText(/The tiers for/)).toBeNull();
    expect(state.tierReads.every((id) => id === null)).toBe(true);
  });
});

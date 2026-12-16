import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import type { ApiStandingMap, ApiStandingRow } from "@/lib/api/performance";

/**
 * "All appraisal periods", read from the server.
 *
 * The browser could only work out the reporting line. The server also knows a person's own setting and the
 * team, job role and department rules, so the view now reads what it says: who each person's appraiser is and
 * where that comes from. What is under test is that the screen says the server's answer and not its own guess,
 * does not show a guess while the answer is on its way or has failed, offers a change only to somebody who
 * may make it, and sends the whole set for that person.
 */

const state = vi.hoisted(() => ({
  map: null as unknown,
  loading: false,
  error: null as unknown,
  available: true,
  canManage: true,
  setStanding: vi.fn(),
  reload: vi.fn(),
  search: "",
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(state.search),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/performance/appraisers",
}));
vi.mock("@/lib/permissions", () => ({
  useCan: () => state.canManage,
}));
vi.mock("@/lib/store/performance", () => ({
  useStandingAppraiserMap: () => ({
    map: state.map,
    loading: state.loading,
    error: state.error,
    available: state.available,
    reload: state.reload,
  }),
  useStandingAppraiserMutations: () => ({
    editable: true,
    refusal: "",
    setStanding: state.setStanding,
    setRule: vi.fn(),
  }),
  useAppraiserRules: () => ({
    rules: [],
    loading: false,
    error: null,
    available: true,
    reload: vi.fn(),
  }),
  useAppraisals: () => ({
    cycles: [
      { id: "h2", name: "H2 2026", stage: "SELF", stageLabel: "Self-review" },
    ],
    loading: false,
  }),
  useAppraiserMap: () => ({
    map: null,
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
const lookups = [
  {
    id: "ada",
    fullName: "Ada Eze",
    jobTitle: "Analyst",
    department: "Platform",
    departmentId: "d1",
    managerId: "boss",
  },
  {
    id: "boss",
    fullName: "Boss Obi",
    jobTitle: "Head",
    department: "Platform",
    departmentId: "d1",
    managerId: null,
  },
  {
    id: "ngozi",
    fullName: "Ngozi Ade",
    jobTitle: "Lead",
    department: "Platform",
    departmentId: "d1",
    managerId: "boss",
  },
];
vi.mock("@/lib/store/employees-api", () => ({
  useEmployeeDirectory: () => ({
    employees: lookups.map((one) => ({
      id: one.id,
      firstName: one.fullName.split(" ")[0],
      lastName: one.fullName.split(" ")[1],
      jobTitle: one.jobTitle,
    })),
    people: lookups,
  }),
}));
vi.mock("@/lib/store/departments", () => ({
  useDepartments: () => ({
    flat: [{ id: "d1", name: "Platform", headId: "boss" }],
  }),
  useHeadedDepartmentIds: () => new Set<string>(),
}));
vi.mock("@/lib/store/features", () => ({
  useFeatureSettings: () => ({ workInAnswers: false }),
}));
vi.mock("@/lib/store/teams", () => ({ useTeams: () => ({ teams: [] }) }));
vi.mock("@/lib/store/job-roles", () => ({
  useJobRoles: () => ({ roles: [] }),
}));
vi.mock("@/lib/store/shared-projects", () => ({
  useSharedProjects: () => ({ colleagues: null, loading: false }),
}));

const standing = (over: Partial<ApiStandingRow> = {}): ApiStandingRow => ({
  employeeId: "ada",
  employeeName: "Ada Eze",
  jobTitle: "Analyst",
  departmentId: "d1",
  departmentName: "Platform",
  lineManagerId: "boss",
  lineManagerName: "Boss Obi",
  source: "REPORTING_LINE",
  via: null,
  appraisers: [
    {
      appraiserId: "boss",
      appraiserName: "Boss Obi",
      jobTitle: "Head",
      role: "LINE_MANAGER",
      roleLabel: "Line manager",
      weightBp: 10_000,
      note: null,
      source: "REPORTING_LINE",
      via: null,
      unavailable: false,
    },
  ],
  standing: [],
  exceptions: [],
  ...over,
});

const mapOf = (rows: ApiStandingRow[]): ApiStandingMap => ({
  rows,
  counts: {
    people: rows.length,
    reportingLine: 0,
    departmentHead: 0,
    set: 0,
    unassigned: 0,
    warnings: 0,
  },
});

beforeEach(() => {
  state.map = mapOf([standing()]);
  state.loading = false;
  state.error = null;
  state.available = true;
  state.canManage = true;
  state.setStanding = vi.fn().mockResolvedValue({});
  state.reload = vi.fn();
  state.search = "";
});

async function openMap() {
  const { AppraiserMapTab } =
    await import("@/app/(app)/performance/appraiser-map");
  return render(
    <ToastProvider>
      <AppraiserMapTab />
    </ToastProvider>,
  );
}

const openDepartment = async () => {
  await userEvent.click(
    await screen.findByRole("button", { name: /Platform/ }),
  );
};

describe("where each appraiser comes from", () => {
  it("says a rule's appraiser is the rule's, with the group, and not the reporting line", async () => {
    const via = { kind: "TEAM" as const, id: "t1", name: "Platform" };
    state.map = mapOf([
      standing({
        source: "SET",
        via,
        appraisers: [
          {
            ...standing().appraisers[0]!,
            appraiserId: "ngozi",
            appraiserName: "Ngozi Ade",
            source: "SET",
            via,
          },
        ],
      }),
    ]);
    await openMap();
    await openDepartment();
    expect(await screen.findByText("Rule for the Platform team")).toBeTruthy();
    expect(screen.queryByText("Line manager")).toBeNull();
  });

  it("says a person's own setting is theirs", async () => {
    state.map = mapOf([
      standing({
        source: "SET",
        standing: standing().appraisers,
        appraisers: [{ ...standing().appraisers[0]!, source: "SET" }],
      }),
    ]);
    await openMap();
    await openDepartment();
    expect(await screen.findByText("Set for them")).toBeTruthy();
  });

  it("puts what is wrong beside the person, in the server's words", async () => {
    state.map = mapOf([
      standing({
        exceptions: [
          {
            severity: "WARNING",
            code: "CONFLICTING_RULES",
            message: "Ada is covered by two rules that disagree.",
          },
        ],
      }),
    ]);
    await openMap();
    await openDepartment();
    expect(
      await screen.findByRole("button", {
        name: /covered by two rules that disagree/,
      }),
    ).toBeTruthy();
  });
});

describe("while the answer is on its way, and when it fails", () => {
  it("shows no appraiser at all while the server has not answered, not the browser's guess", async () => {
    state.map = null;
    state.loading = true;
    await openMap();
    expect(screen.queryByRole("button", { name: /Platform/ })).toBeNull();
  });

  it("shows the failure with a way to try again, never the browser's guess", async () => {
    state.map = null;
    state.error = new ApiError(500, "internal", "Broken");
    await openMap();
    expect(screen.queryByRole("button", { name: /Platform/ })).toBeNull();
    await userEvent.click(
      await screen.findByRole("button", { name: /Try again/i }),
    );
    expect(state.reload).toHaveBeenCalled();
  });

  it("falls back to the reporting line only for a server that has no such read", async () => {
    state.map = null;
    state.available = false;
    await openMap();
    expect(
      await screen.findByRole("button", { name: /Platform/ }),
    ).toBeTruthy();
  });
});

describe("changing a person's own setting", () => {
  it("is offered to somebody who may, and sends the whole set for that person", async () => {
    await openMap();
    await openDepartment();
    await userEvent.click(
      await screen.findByRole("button", {
        name: /Change who appraises Ada Eze in every period/,
      }),
    );
    expect(await screen.findByText("Who appraises Ada Eze")).toBeTruthy();
    await userEvent.click(
      screen.getByRole("button", { name: "Save for every period" }),
    );
    await waitFor(() =>
      expect(state.setStanding).toHaveBeenCalledWith("ada", [
        { appraiserId: "boss", role: "LINE_MANAGER", weightBp: 10_000 },
      ]),
    );
    await waitFor(() => expect(state.reload).toHaveBeenCalled());
  });

  it("is not offered to somebody who may not", async () => {
    state.canManage = false;
    await openMap();
    await openDepartment();
    expect(await screen.findByText("Line manager")).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: /Change who appraises/ }),
    ).toBeNull();
  });
});

describe("the rules for groups", () => {
  it("are on this view, above the people", async () => {
    await openMap();
    expect(await screen.findByText("Rules for groups")).toBeTruthy();
  });

  it("are not on a period's own view, where the period has its own mapping", async () => {
    state.search = "period=h2";
    await openMap();
    await waitFor(() =>
      expect(screen.queryByText("Rules for groups")).toBeNull(),
    );
    expect(within(document.body).queryByText("Rules for groups")).toBeNull();
  });
});

import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import type { ApiCompetencyRow } from "@/lib/api/performance";
import type { ApiSectionRow } from "@/lib/api/section-rating";

/**
 * A person's own competencies, with a section's own overall rating among them (Phase 4c).
 *
 * A section worked out from its overall rating has one rating of its own, listed under the section's
 * name once somebody has recorded it. Only what is recorded is drawn, as for every other row: an
 * unrecorded one is never a nought, and a server that sends no section rows draws the list as it was.
 */

const RATED = "2026-10-20T09:00:00.000Z";

const row = (over: Partial<ApiCompetencyRow>): ApiCompetencyRow => ({
  competencyId: "c",
  name: "Punctuality",
  sectionId: "s-core",
  sectionName: "Core competency",
  isCore: false,
  scaleMax: 5,
  answerKind: "RATING",
  level: null,
  target: null,
  gap: null,
  note: null,
  ratedAt: null,
  ...over,
});

const sectionRow = (over: Partial<ApiSectionRow> = {}): ApiSectionRow => ({
  sectionId: "s-beh",
  name: "Behavioural competency",
  order: 1,
  managersOnly: false,
  workedOutFrom: "OVERALL_RATING",
  scaleMax: 5,
  level: null,
  note: null,
  ratedAt: null,
  ...over,
});

let mineRows: ApiCompetencyRow[];
let sectionRows: ApiSectionRow[] | undefined;

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, back: () => {}, replace: () => {} }),
  usePathname: () => "/performance",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/permissions", () => ({ useCan: () => true }));
vi.mock("@/lib/store/session", () => ({
  useSession: () => ({
    isConnected: true,
    isLoading: false,
    mode: "api",
    employeeId: "me",
    actingId: "me",
  }),
}));
vi.mock("@/lib/store/employees-api", () => ({
  useEmployeeDirectory: () => ({ employees: [], people: [] }),
}));
vi.mock("@/lib/store/departments", () => ({
  useDepartments: () => ({ flat: [] }),
}));
vi.mock("@/lib/store/item-ratings", () => ({
  useRecordableItems: () => ({
    sections: null,
    competencies: null,
    loading: false,
    error: null,
  }),
  useSectionRating: () => ({ editable: true, rate: vi.fn() }),
}));
vi.mock("@/lib/store/performance", () => ({
  CATEGORY_ORDER: ["Core competency", "Behavioural competency"],
  useRatingScale: () => ({ scale: { levels: [] } }),
  useFramework: () => ({
    competencies: [],
    groups: [],
    loading: false,
    error: null,
  }),
  useSections: () => ({ sections: [], loading: false, reload: () => {} }),
  useAppraisals: () => ({ cycles: [], loading: false }),
  useSkills: () => ({
    skills: {
      employeeId: "me",
      employeeName: "Me",
      rows: mineRows,
      ...(sectionRows ? { sectionRows } : {}),
      summary: { total: mineRows.length, rated: 0, gaps: 0 },
    },
    loading: false,
    error: null,
    source: "api",
    reload: () => {},
  }),
  useGaps: () => ({ gaps: [], loading: false, error: null, reload: () => {} }),
  useRating: () => ({ editable: true, rate: vi.fn() }),
}));

const { SkillsTab } = await import("@/app/(app)/performance/skills");

const show = () =>
  render(
    <ToastProvider>
      <SkillsTab canSeeCompany isManager />
    </ToastProvider>,
  );

beforeEach(() => {
  mineRows = [];
  sectionRows = undefined;
});

describe("a section's own rating on a person's list", () => {
  it("is listed under its section's name as Overall rating, in a level out of five", () => {
    sectionRows = [sectionRow({ level: 4, ratedAt: RATED })];
    show();
    expect(screen.getByText("Behavioural competency")).toBeInTheDocument();
    expect(screen.getByText("Overall rating")).toBeInTheDocument();
    expect(screen.getByText("4 of 5")).toBeInTheDocument();
  });

  it("is not drawn while nothing is recorded, and is never a nought", () => {
    sectionRows = [sectionRow()];
    show();
    expect(screen.queryByText("Overall rating")).toBeNull();
    expect(screen.queryByText(/0 of 5/)).toBeNull();
  });

  it("sits beside the competencies somebody has recorded", () => {
    mineRows = [
      row({
        competencyId: "c1",
        name: "Punctuality",
        level: 3,
        ratedAt: RATED,
      }),
    ];
    sectionRows = [sectionRow({ level: 5, ratedAt: RATED })];
    show();
    expect(screen.getByText("Punctuality")).toBeInTheDocument();
    expect(screen.getByText("Overall rating")).toBeInTheDocument();
    expect(screen.getByText("5 of 5")).toBeInTheDocument();
  });

  it("is not drawn by a server that sends none, and the list is as it was", () => {
    mineRows = [
      row({
        competencyId: "c1",
        name: "Punctuality",
        level: 3,
        ratedAt: RATED,
      }),
    ];
    show();
    expect(screen.getByText("Punctuality")).toBeInTheDocument();
    expect(screen.queryByText("Overall rating")).toBeNull();
  });
});

import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Competency ratings while Use subsections is off: the page still lists what was recorded, because
 * nothing is deleted, and says in one line that ratings are off, with the way back to the switch
 * for somebody who may change it.
 */

const state = vi.hoisted(() => ({
  on: true,
  canChange: true,
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/performance/skills",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/store/features", () => ({
  useShowsSubsections: () => state.on,
}));
vi.mock("@/lib/permissions", () => ({
  useCan: () => state.canChange,
}));
vi.mock("@/lib/store/session", () => ({
  useSession: () => ({
    isConnected: true,
    employeeId: "e1",
    actingId: "e1",
  }),
}));
vi.mock("@/lib/store/performance", () => ({
  CATEGORY_ORDER: [],
  useSkills: () => ({
    skills: { rows: [], sectionRows: [], summary: { rated: 0, total: 0 } },
    loading: false,
    error: null,
    reload: vi.fn(),
    source: "api",
  }),
  useGaps: () => ({ gaps: [], loading: false, error: null, reload: vi.fn() }),
  useRating: () => ({ editable: true, rate: vi.fn() }),
}));
vi.mock("@/lib/store/item-ratings", () => ({
  useSectionRating: () => ({ rate: vi.fn() }),
}));
vi.mock("@/lib/store/departments", () => ({
  useDepartments: () => ({ flat: [], loading: false, error: null }),
}));
vi.mock("@/lib/store/employees-api", () => ({
  useEmployeeDirectory: () => ({ employees: [], people: [] }),
}));
vi.mock("@/app/(app)/performance/rating-dialog", () => ({
  RecordLevelDialog: () => null,
}));

const { SkillsTab } = await import("@/app/(app)/performance/skills");

const NOTE = /Competency ratings are switched off/;

beforeEach(() => {
  state.on = true;
  state.canChange = true;
});

describe("the competency ratings page and Use subsections", () => {
  it("says nothing while subsections are on", () => {
    render(<SkillsTab canSeeCompany isManager />);
    expect(screen.queryByText(NOTE)).toBeNull();
  });

  it("says they are off in plain words, and that what was recorded is kept", () => {
    state.on = false;
    render(<SkillsTab canSeeCompany isManager />);
    const line = screen.getByText(NOTE);
    expect(line.textContent).toContain("Anything already recorded is kept");
    /* The setting's own name means nothing to somebody reading their ratings. */
    expect(line.textContent).not.toMatch(/subsection/i);
  });

  it("links to the switch for somebody who may change settings", () => {
    state.on = false;
    render(<SkillsTab canSeeCompany isManager />);
    expect(screen.getByRole("link", { name: "Switch it on" })).toHaveAttribute(
      "href",
      "/settings/performance?tab=sections",
    );
  });

  it("offers no link to somebody who may not, and still says it", () => {
    state.on = false;
    state.canChange = false;
    render(<SkillsTab canSeeCompany isManager />);
    expect(screen.getByText(NOTE)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Switch it on" })).toBeNull();
  });
});

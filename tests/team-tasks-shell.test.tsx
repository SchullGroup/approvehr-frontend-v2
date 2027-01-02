import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The shell asks "do I lead anybody?" (`useLeadsTeam`) and hands the answer to the
 * sidebar as `rows["team-tasks"]`; this proves that wiring, with the sidebar
 * stubbed to list the rows it was given.
 */

const state = vi.hoisted(() => ({
  seesAll: false,
  /** What the permission set, confirmed from the database, says of the Master grant. */
  confirmed: true,
  leads: false,
  /** Holds `EDIT_RECORDS`: HR, who read everybody's finished work. */
  editRecords: false,
  projectsOn: true,
  /** Whether the company rates people on competencies. */
  competencies: true,
  asked: [] as boolean[],
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
}));
vi.mock("@/lib/nav-history", () => ({ useCanGoBack: () => false }));
vi.mock("@/lib/permissions", () => ({
  hasAnyPermission: () => false,
  hasPermission: (_set: unknown, key: string) =>
    (key === "SEE_ALL_WORK" && state.confirmed) ||
    (key === "EDIT_RECORDS" && state.editRecords),
  useIsManager: () => false,
  /* The account menu asks it since U57 (Settings is the administrator's). */
  useCan: () => false,
  usePermissions: () => ({ permissions: new Set(), can: () => false }),
}));
vi.mock("@/lib/store/features", () => ({
  useShowsSubsections: () => state.competencies,
  useFeatures: () => ({
    projects: state.projectsOn,
    earlyPay: false,
    earnedWage: null,
    earnedWageOffered: null,
    loading: false,
  }),
}));
vi.mock("@/lib/store/programs", () => ({
  useProgramsNav: () => ({
    programs: [],
    canCreate: false,
    seesAll: state.seesAll,
    unassigned: false,
    loaded: true,
  }),
}));
vi.mock("@/lib/store/ai", () => ({
  useAssistantAvailable: () => ({ available: false }),
}));
vi.mock("@/lib/store/notifications", () => ({ useUnreadCount: () => 0 }));
vi.mock("@/lib/store/approvals-api", () => ({
  useApprovalQueue: () => ({ items: [], rows: [], loading: false }),
}));
vi.mock("@/lib/store/leave-api", () => ({
  useLeaveRequests: () => ({ requests: [], rows: [], loading: false }),
}));
vi.mock("@/lib/store/attendance", () => ({
  useAttendanceRoster: () => ({ status: "idle", rows: [] }),
}));
vi.mock("@/lib/hiring/access/collaborator", () => ({
  useIsCollaborator: () => false,
}));
vi.mock("@/lib/hiring/pipeline/use-mine", () => ({
  useHaveInterviews: () => false,
}));
vi.mock("@/lib/store/team-tasks", () => ({
  useLeadsTeam: (enabled: boolean) => {
    state.asked.push(enabled);
    return enabled && state.leads;
  },
}));
vi.mock("@/lib/store/one-on-ones", () => ({ useAmIInAOneOnOne: () => false }));
vi.mock("@/lib/store/signatures", () => ({
  useHaveIAnySignatures: () => false,
}));
vi.mock("@/app/(app)/approvals/approve-permissions", () => ({
  APPROVE_PERMISSIONS: [],
}));
vi.mock("@/lib/store/session", () => ({
  useSession: () => ({
    employeeId: "e-1",
    displayName: "Ada",
    employee: null,
    user: null,
    mode: "api",
    signOut: vi.fn(),
    isConnected: true,
  }),
}));
vi.mock("@/lib/store/company", () => ({ useCompanyLogo: () => null }));
vi.mock("@/lib/billing", () => ({
  useBilling: () => null,
  moduleLocked: () => false,
}));
vi.mock("@/components/portal/collaborator-gate", () => ({
  CollaboratorGate: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/components/portal/command-palette", () => ({
  CommandPalette: () => null,
}));
vi.mock("@/components/portal/tour/guided-tour", () => ({
  GuidedTour: () => null,
  openTour: () => {},
}));
vi.mock("@/components/portal/role-badge", () => ({
  SessionRoleBadge: () => null,
}));
vi.mock("@/components/portal/holiday-banner", () => ({
  HolidayBanner: () => null,
}));
vi.mock("@/components/portal/install-prompt", () => ({
  InstallPrompt: () => null,
}));
vi.mock("@/components/portal/verification-banner", () => ({
  VerificationBanner: () => null,
}));
vi.mock("@/components/portal/billing-banner", () => ({
  BillingBanner: () => null,
}));
vi.mock("@/components/portal/billing-gate", () => ({
  BillingGate: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/components/portal/sidebar", () => ({
  SidebarNav: ({
    groups,
  }: {
    groups: { id?: string; items: { label: string }[] }[];
  }) => (
    <ul>
      {groups.flatMap((g) =>
        g.items.map((i) => (
          <li key={`${g.id}/${i.label}`} data-group={g.id}>
            {i.label}
          </li>
        )),
      )}
    </ul>
  ),
}));

const { AppShell } = await import("@/components/portal/shell");

beforeEach(() => {
  state.seesAll = false;
  state.confirmed = true;
  state.leads = false;
  state.editRecords = false;
  state.projectsOn = true;
  state.competencies = true;
  state.asked = [];
});

describe("the shell's Team tasks wiring", () => {
  it("shows the row when the person leads people", () => {
    state.leads = true;
    render(<AppShell>page</AppShell>);
    expect(screen.getAllByText("Team tasks").length).toBeGreaterThan(0);
  });

  it("hides the row when they lead nobody", () => {
    render(<AppShell>page</AppShell>);
    expect(screen.queryByText("Team tasks")).not.toBeInTheDocument();
    expect(screen.getAllByText("My tasks").length).toBeGreaterThan(0);
  });

  it("shows the row to HR even when they lead nobody", () => {
    state.editRecords = true;
    render(<AppShell>page</AppShell>);
    expect(screen.getAllByText("Team tasks").length).toBeGreaterThan(0);
  });

  it("does not show it to HR while Projects is off", () => {
    state.editRecords = true;
    state.projectsOn = false;
    render(<AppShell>page</AppShell>);
    expect(screen.queryByText("Team tasks")).not.toBeInTheDocument();
  });

  it("asks only while Projects is on", () => {
    state.projectsOn = false;
    state.leads = true;
    render(<AppShell>page</AppShell>);
    expect(state.asked.every((enabled) => enabled === false)).toBe(true);
    expect(screen.queryByText("Team tasks")).not.toBeInTheDocument();
  });

  it("shows Overview only to somebody who holds the Master grant", () => {
    render(<AppShell>page</AppShell>);
    const projects = Array.from(
      document.querySelectorAll('[data-group="projects"]'),
    ).map((node) => node.textContent);
    expect(projects).not.toContain("Overview");
    expect(projects).toContain("My tasks");
  });

  it("shows Overview when the grant is held", () => {
    state.seesAll = true;
    render(<AppShell>page</AppShell>);
    const projects = Array.from(
      document.querySelectorAll('[data-group="projects"]'),
    ).map((node) => node.textContent);
    expect(projects[0]).toBe("Overview");
  });

  it("drops Overview once the confirmed permission set no longer holds the grant", () => {
    /* A sign-in token outlives a revoked grant by minutes, so the programs answer can
       still say yes; the page itself asks the confirmed set and says no. The row must
       follow the page, or it opens a screen that turns the person away. */
    state.seesAll = true;
    state.confirmed = false;
    render(<AppShell>page</AppShell>);
    const projects = Array.from(
      document.querySelectorAll('[data-group="projects"]'),
    ).map((node) => node.textContent);
    expect(projects).not.toContain("Overview");
    expect(projects).toContain("My tasks");
  });

  it("shows Competency ratings only while the company rates them", () => {
    const { unmount } = render(<AppShell>page</AppShell>);
    expect(screen.getAllByText("Competency ratings").length).toBeGreaterThan(0);
    unmount();
    state.competencies = false;
    render(<AppShell>page</AppShell>);
    expect(screen.queryByText("Competency ratings")).not.toBeInTheDocument();
  });
});

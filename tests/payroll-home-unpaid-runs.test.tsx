import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PermissionKey } from "@/lib/permission-keys";
import type { PayrollRun, PayrollRunStatus } from "@/lib/api/payroll";
import { PayrollScreen } from "@/app/(app)/payroll/payroll-screen";

/**
 * Which payroll the home page is about, and what it says about the rest.
 *
 * One card for the payroll that needs somebody now, with one button, and a row
 * for every other payroll that is not finished: a month approved and never
 * marked as paid must not disappear because a newer one was prepared.
 */

let runs: PayrollRun[] = [];
let held = new Set<PermissionKey>();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("@/lib/permissions", async (original) => ({
  ...(await original<typeof import("@/lib/permissions")>()),
  useCan: (permission: PermissionKey) => held.has(permission),
}));

vi.mock("@/lib/store/session", async (original) => ({
  ...(await original<typeof import("@/lib/store/session")>()),
  useOrgTimezone: () => "Africa/Lagos",
  useSession: () => ({ employeeId: "e-me", user: null }),
}));

vi.mock("@/lib/store/payroll", async (original) => ({
  ...(await original<typeof import("@/lib/store/payroll")>()),
  usePayrollRuns: () => ({
    runs,
    total: runs.length,
    loading: false,
    error: null,
    connected: true,
    reload: () => {},
  }),
  usePayrollActions: () => ({ prepare: vi.fn(), cancel: vi.fn() }),
  usePayrollRun: () => ({
    run: null,
    loading: false,
    error: null,
    reload: () => {},
  }),
}));

vi.mock("@/components/portal/shell", () => ({
  LedgerPage: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  PageHeader: ({ action }: { action?: React.ReactNode }) => <div>{action}</div>,
  PageBody: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));

vi.mock("@/lib/today", async (original) => ({
  ...(await original<typeof import("@/lib/today")>()),
  workingToday: () => "2026-10-20",
}));

function run(
  period: string,
  status: PayrollRunStatus,
  over: Partial<PayrollRun> = {},
): PayrollRun {
  return {
    id: `run-${period}`,
    period,
    payDate: `${period}-28`,
    status,
    label: null,
    employeeCount: 10,
    excludedCount: 0,
    grossKobo: 2_000_000_00,
    netKobo: 1_500_000_00,
    ...over,
  } as unknown as PayrollRun;
}

beforeEach(() => {
  runs = [];
  held = new Set<PermissionKey>(["VIEW_SALARIES", "RUN_PAYROLL"]);
});

describe("the payroll the page is about", () => {
  it("is this month, not started, with one press to run it", () => {
    runs = [run("2026-09", "PAID")];
    render(<PayrollScreen />);
    expect(
      screen.getByRole("heading", { name: "October 2026 payroll" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Not started")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Run payroll" })).toBeEnabled();
  });

  it("offers no Run to somebody who only approves", () => {
    held = new Set<PermissionKey>(["VIEW_SALARIES", "APPROVE_PAYROLL"]);
    runs = [run("2026-09", "PAID")];
    render(<PayrollScreen />);
    expect(screen.queryByRole("button", { name: "Run payroll" })).toBeNull();
  });

  it("is the oldest open month, because nothing else can start until it closes", () => {
    runs = [run("2026-10", "IN_REVIEW"), run("2026-09", "IN_REVIEW")];
    render(<PayrollScreen />);
    expect(
      screen.getByRole("heading", { name: "September 2026 payroll" }),
    ).toBeInTheDocument();
  });

  it("is the approved month until it is paid, with a way to pay it", () => {
    held.add("APPROVE_PAYROLL");
    runs = [run("2026-10", "APPROVED")];
    render(<PayrollScreen />);
    expect(screen.getByRole("link", { name: "Pay 10 people" })).toHaveAttribute(
      "href",
      "/payroll/runs/new?period=2026-10",
    );
  });
});

describe("payrolls that are not finished", () => {
  it("lists an unpaid month behind a newer one", () => {
    runs = [run("2026-10", "IN_REVIEW"), run("2026-09", "APPROVED")];
    render(<PayrollScreen />);
    expect(screen.getByText("Not finished")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Pay" })).toHaveAttribute(
      "href",
      "/payroll/runs/new?period=2026-09",
    );
  });

  it("says nothing when the rest are paid", () => {
    runs = [run("2026-10", "PAID"), run("2026-09", "PAID")];
    render(<PayrollScreen />);
    expect(screen.queryByText("Not finished")).toBeNull();
  });

  it("counts the rest rather than listing a year of old runs", () => {
    runs = [
      "2026-10",
      "2026-09",
      "2026-08",
      "2026-07",
      "2026-06",
      "2026-05",
    ].map((period) => run(period, "APPROVED"));
    render(<PayrollScreen />);
    expect(screen.getAllByRole("link", { name: "Pay" })).toHaveLength(3);
    expect(screen.getByText("2 more below")).toBeInTheDocument();
  });
});

/* A bonus for one person, still in review, used to be the whole top of the page,
   with the payroll that paid everybody listed below it. */
describe("a month with an extra payroll", () => {
  const extra = (status: PayrollRunStatus) =>
    run("2026-10", status, {
      id: "run-extra",
      sequence: 2,
      label: "Site bonus",
      employeeCount: 1,
      netKobo: 330_000_00,
    });

  it("leads with the main payroll and lists the extra one under it", () => {
    runs = [extra("IN_REVIEW"), run("2026-10", "PAID", { sequence: 1 })];
    render(<PayrollScreen />);
    expect(
      screen.getByRole("heading", { name: "October 2026 payroll" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Extra payrolls for October 2026" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Site bonus")).toBeInTheDocument();
    /* Not a second time further down. */
    expect(screen.queryByText("Not finished")).toBeNull();
    expect(screen.queryByText("Past payrolls")).toBeNull();
  });

  it("does not offer next month while the extra one is waiting", () => {
    runs = [extra("IN_REVIEW"), run("2026-10", "PAID", { sequence: 1 })];
    const { unmount } = render(<PayrollScreen />);
    expect(screen.queryByRole("button", { name: /^Run November/ })).toBeNull();
    unmount();
    runs = [extra("PAID"), run("2026-10", "PAID", { sequence: 1 })];
    render(<PayrollScreen />);
    expect(screen.getByRole("button", { name: /^Run November/ })).toBeEnabled();
  });
});

import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { grossParts, type ReportsData } from "@/lib/api/insights";

/**
 * Two things Reports got wrong on a real account: bonuses and overtime were shown
 * as "Allowances", and "Waiting now" sent a reader to a page without the requests.
 */

const state = vi.hoisted(() => ({
  gross: null as unknown,
  load: null as unknown,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/reports",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/permissions", () => ({
  usePermissions: () => ({ can: () => true, loading: false }),
  useCan: () => true,
}));
vi.mock("@/components/portal/shell", () => ({
  PageHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
  PageBody: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));
vi.mock("@/lib/store/insights", () => ({
  useReports: () => ({
    loading: false,
    error: null,
    reload: vi.fn(),
    data: {
      payrollByDepartment: null,
      grossBreakdown: state.gross,
      headcount: { byDepartment: [], byEmploymentType: [] },
      operationalLoad: state.load,
      workforce: {
        trend: [],
        headcountNow: 0,
        turnoverBp: null,
        turnoverWindowMonths: 12,
        averageTenureMonths: null,
      },
    },
  }),
}));

const { ReportsScreen } = await import("@/app/(app)/reports/reports-screen");

const GROSS: NonNullable<ReportsData["grossBreakdown"]> = {
  basicKobo: 25_000_00,
  housingKobo: 15_000_00,
  transportKobo: 10_000_00,
  allowancesKobo: 6_500_00,
  bonusesKobo: 3_500_00,
  overtimeKobo: 1_000_00,
  employerPensionKobo: 5_000_00,
};

beforeEach(() => {
  state.gross = null;
  state.load = {
    leaveRequests: 0,
    ticketsOpen: 0,
    approvalsPending: 0,
    attendanceCorrections: 0,
  };
});

describe("what gross pay is made of", () => {
  it("gives bonuses and overtime a line each, out of the allowances", () => {
    state.gross = GROSS;
    render(<ReportsScreen />);
    expect(screen.getByText("Bonuses")).toBeInTheDocument();
    expect(screen.getByText("Overtime")).toBeInTheDocument();
    expect(screen.getByText("₦2,000.00")).toBeInTheDocument();
  });

  it("adds up to the same total however it is split", () => {
    const sum = grossParts(GROSS).reduce((total, row) => total + row.kobo, 0);
    expect(sum).toBe(56_500_00);
  });

  it("leaves an older API's allowances whole", () => {
    const older = { ...GROSS };
    delete older.bonusesKobo;
    delete older.overtimeKobo;
    expect(grossParts(older).map((row) => row.label)).toEqual([
      "Basic",
      "Housing",
      "Transport",
      "Allowances",
    ]);
  });
});

describe("waiting now", () => {
  it("opens corrections where they are decided", () => {
    state.load = {
      leaveRequests: 0,
      ticketsOpen: 0,
      approvalsPending: 4,
      attendanceCorrections: 4,
    };
    render(<ReportsScreen />);
    const label = screen.getByText("Attendance corrections");
    const row = label.closest("div")!;
    expect(within(row).getByRole("link")).toHaveAttribute("href", "/approvals");
  });
});

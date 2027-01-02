import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import type { PayrollRun } from "@/lib/api/payroll";

/**
 * The payslips list opens on the month's main payroll. It took the first payroll
 * the API sent, which was a bonus for one person, and the month everybody was paid
 * on had to be found in the menu.
 */

const state = vi.hoisted(() => ({
  runs: [] as unknown[],
  asked: [] as (string | null)[],
  address: "",
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/payroll/payslips",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(state.address),
}));
vi.mock("@/lib/permissions", async (original) => ({
  ...(await original<typeof import("@/lib/permissions")>()),
  useCan: () => true,
  usePermissions: () => ({
    permissions: new Set(["VIEW_SALARIES"]),
    can: () => true,
    loading: false,
  }),
}));
vi.mock("@/lib/store/payroll", async (original) => ({
  ...(await original<typeof import("@/lib/store/payroll")>()),
  usePayrollRuns: () => ({
    runs: state.runs,
    total: state.runs.length,
    loading: false,
    error: null,
    connected: true,
    reload: vi.fn(),
  }),
  useRunPayslips: (runId: string | null) => {
    state.asked.push(runId);
    return {
      payslips: [],
      total: 0,
      counts: { notSent: 0, sent: 0, opened: 0 },
      loading: false,
      error: null,
      reload: vi.fn(),
    };
  },
}));

const { PayslipRoute } =
  await import("@/app/(app)/payroll/payslips/index-table");

const run = (id: string, over: Partial<PayrollRun>): PayrollRun =>
  ({
    id,
    period: "2026-12",
    payDate: "2026-12-23",
    status: "PAID",
    label: null,
    sequence: 1,
    employeeCount: 68,
    excludedCount: 0,
    grossKobo: 0,
    netKobo: 0,
    ...over,
  }) as unknown as PayrollRun;

const show = () =>
  render(
    <ToastProvider>
      <PayslipRoute />
    </ToastProvider>,
  );

beforeEach(() => {
  state.asked = [];
  state.address = "";
  state.runs = [
    run("extra", { sequence: 2, label: "Site bonus", employeeCount: 1 }),
    run("main", {}),
    run("november", { period: "2026-11" }),
  ];
});

describe("the payslips list", () => {
  it("opens on the main payroll, with the extra one next in the menu", () => {
    show();
    expect(state.asked.at(-1)).toBe("main");
    expect(
      screen.getByRole("heading", { name: "December 2026 payslips" }),
    ).toBeInTheDocument();
    expect(
      screen
        .getAllByRole("option")
        .map((option) => option.textContent)
        .slice(0, 3),
    ).toEqual(["December 2026", "December 2026 (Site bonus)", "November 2026"]);
  });

  it("still opens the extra one when the address names it, and says so", () => {
    state.address = "run=extra";
    show();
    expect(state.asked.at(-1)).toBe("extra");
    expect(
      screen.getByRole("heading", {
        name: "December 2026 payslips (Site bonus)",
      }),
    ).toBeInTheDocument();
  });
});

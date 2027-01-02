/**
 * Pay early and Expenses keep a tab each for what waits for the reader, what is
 * owed and the whole list, and open on the one with something in it.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ApiAdvance } from "@/lib/api/advances";
import type { Claim } from "@/lib/store/reimbursements";
import { ToastProvider } from "@/components/ui";

const state = vi.hoisted(() => ({
  approver: true,
  notOffered: false,
  advances: [] as unknown[],
  claims: [] as unknown[],
  loading: false,
}));

const advance = (over: Partial<ApiAdvance> = {}): ApiAdvance => ({
  id: "a1",
  employeeId: "e-musa",
  employeeName: "Musa Ibrahim",
  period: "2026-11-01",
  amountKobo: 1_000_000,
  feeKobo: 0,
  outstandingKobo: 1_000_000,
  earnedAtRequestKobo: 5_000_000,
  capAtRequestKobo: 2_500_000,
  status: "REQUESTED",
  requestedAt: "2026-11-20T09:00:00Z",
  decidedAt: null,
  declineReason: null,
  paidAt: null,
  recoveredAt: null,
  recoveredKobo: 0,
  ...over,
});
const claim = (over: Partial<Claim> = {}) =>
  ({
    id: "c1",
    employeeId: "e-chidi",
    employeeName: "Chidi Nwosu",
    typeId: "t1",
    typeName: "Travel",
    amount: 185_000,
    description: "Lagos to Abuja",
    incurredOn: "2026-10-12",
    submittedAt: "2026-10-13T09:00:00Z",
    status: "SUBMITTED",
    settledThrough: null,
    editable: true,
    outstanding: false,
    ...over,
  }) as unknown as Claim;

vi.mock("@/lib/store/advances", () => {
  /* The same answer each time it is read, as the store gives. */
  let from: unknown = null;
  let kept = new Map<string | undefined, ApiAdvance[]>();
  const byStatus = (status?: string) => {
    if (from !== state.advances) {
      from = state.advances;
      kept = new Map();
    }
    const known = kept.get(status);
    if (known) return known;
    const rows = (state.advances as ApiAdvance[]).filter(
      (one) => !status || one.status === status,
    );
    kept.set(status, rows);
    return rows;
  };
  const read = (data: unknown) => ({
    available: true,
    refusal: "",
    data: state.loading ? null : data,
    loading: state.loading,
    error: null,
    reload: vi.fn(),
  });
  return {
    useMyAdvance: () => read(null),
    useAdvances: (status?: string) => read(byStatus(status)),
    useAdvancePolicy: () => ({ available: false, reload: vi.fn() }),
    useAdvanceMutations: () => ({ approve: vi.fn().mockResolvedValue({}) }),
  };
});
vi.mock("@/lib/store/reimbursements", async (original) => ({
  ...(await original<typeof import("@/lib/store/reimbursements")>()),
  useExpenseClaims: (which: string, query: { status?: string } = {}) => {
    const all = state.claims as Claim[];
    const claims =
      which === "pending"
        ? all.filter((one) => one.status === "SUBMITTED")
        : query.status
          ? all.filter((one) => one.status === query.status)
          : all;
    const none = { claimCount: 0, amount: 0 };
    return {
      claims,
      total: claims.length,
      loading: state.loading,
      error: null,
      reload: vi.fn(),
      myEmployeeId: "e-me",
      outstanding: none,
      awaitingDecision: none,
    };
  },
  useExpenseClaim: () => null,
  useExpenseSummary: () => {
    const owed = (state.claims as Claim[]).filter(
      (one) => one.status === "APPROVED",
    );
    return {
      outstanding: {
        claimCount: owed.length,
        amount: owed.reduce((sum, one) => sum + one.amount, 0),
      },
    };
  },
  useExpenseTypes: () => ({ types: [], loading: false, error: null }),
}));
vi.mock("@/lib/permissions", async (original) => ({
  ...(await original<typeof import("@/lib/permissions")>()),
  useCan: () => state.approver,
  usePermissions: () => ({ can: () => state.approver, loading: false }),
}));
vi.mock("@/lib/store/session", async (original) => ({
  ...(await original<typeof import("@/lib/store/session")>()),
  useSession: () => ({ employeeId: "e-me", isConnected: true }),
  useOrgTimezone: () => "Africa/Lagos",
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/payroll/expenses",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock("@/components/portal/feature-off-line", () => ({
  FeatureOffLine: () => null,
  useNotOffered: () => state.notOffered,
}));
vi.mock("@/components/portal/shell", () => ({
  PageHeader: ({ title, tabs }: { title: string; tabs?: React.ReactNode }) => (
    <>
      <h1>{title}</h1>
      {tabs}
    </>
  ),
  PageBody: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  LedgerPage: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

import { AdvancesScreen } from "@/app/(app)/payroll/advances/advances-screen";
import { ExpensesScreen } from "@/app/(app)/payroll/expenses/expenses-screen";

const show = (page: React.ReactNode) =>
  render(<ToastProvider>{page}</ToastProvider>);
const open = () => screen.getByRole("tab", { selected: true }).textContent;
const tabs = () => screen.getAllByRole("tab").map((one) => one.textContent);

beforeEach(() => {
  state.approver = true;
  state.notOffered = false;
  state.advances = [];
  state.claims = [];
  state.loading = false;
  window.history.replaceState(null, "", "/");
});

describe("Pay early", () => {
  it("opens on what waits for the approver, and counts what has to be sent too", () => {
    state.advances = [
      advance(),
      advance({ id: "a2", employeeName: "Ada Eze", status: "APPROVED" }),
    ];
    show(<AdvancesScreen />);
    expect(tabs()).toEqual(["Earned", "Waiting on you2", "All requests"]);
    expect(open()).toBe("Waiting on you2");
    expect(screen.getByText("Musa Ibrahim asked for pay early")).toBeVisible();
    expect(screen.getByRole("button", { name: "Mark as paid" })).toBeVisible();
  });

  it("opens on their own pay when nothing waits", () => {
    show(<AdvancesScreen />);
    expect(open()).toBe("Earned");
  });

  it("opens where a link asks, whatever waits", () => {
    state.advances = [advance()];
    show(<AdvancesScreen asked="all" />);
    expect(open()).toBe("All requests");
  });

  it("has no tabs for somebody with nothing but their own pay", () => {
    state.approver = false;
    show(<AdvancesScreen />);
    expect(screen.queryByRole("tab")).toBeNull();
  });

  it("does not guess before it knows", () => {
    state.loading = true;
    show(<AdvancesScreen />);
    expect(screen.queryByText("Nothing is waiting for you")).toBeNull();
    expect(screen.queryByText("Nobody has asked for pay early")).toBeNull();
  });
});

describe("Expenses", () => {
  it("opens on the claims waiting for the approver", () => {
    state.claims = [claim()];
    show(<ExpensesScreen />);
    expect(tabs()).toEqual([
      "Waiting on you1",
      "Owed to staff",
      "All claims",
      "Kinds of expense",
    ]);
    expect(open()).toBe("Waiting on you1");
    expect(screen.getByRole("button", { name: "Approve claim" })).toBeVisible();
  });

  it("opens on the list when none are", () => {
    state.claims = [claim({ status: "APPROVED", outstanding: true })];
    show(<ExpensesScreen />);
    expect(open()).toBe("All claims");
  });

  it("keeps what is owed on its own tab, with the way to say it was paid", async () => {
    state.claims = [claim({ status: "APPROVED", outstanding: true })];
    show(<ExpensesScreen />);
    await userEvent.click(screen.getByRole("tab", { name: /^Owed to staff/ }));
    expect(screen.getByRole("button", { name: "Mark as paid" })).toBeVisible();
    expect(new URL(window.location.href).searchParams.get("tab")).toBe("owed");
  });

  it("gives staff their claims and what they can claim, and nothing to decide", () => {
    state.approver = false;
    state.claims = [claim({ employeeId: "e-me" })];
    show(<ExpensesScreen />);
    expect(tabs()).toEqual(["Your claims", "What you can claim"]);
    expect(screen.queryByRole("button", { name: /Approve/ })).toBeNull();
  });

  it("offers staff no claim, and no list of kinds, where expenses are not taken", () => {
    state.approver = false;
    state.notOffered = true;
    show(<ExpensesScreen />);
    expect(tabs()).toEqual(["Your claims"]);
    expect(
      screen.queryByRole("button", { name: "Claim an expense" }),
    ).toBeNull();
  });
});

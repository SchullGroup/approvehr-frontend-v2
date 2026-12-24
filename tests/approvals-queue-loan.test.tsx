import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { ToastProvider } from "@/components/ui";
import type { ApprovalRow } from "@/lib/api/approvals";
import { queueItemFromApproval } from "@/lib/workflows/queue";

/**
 * A staff loan in My approvals. The approvals endpoint refuses loans, so both
 * buttons go through the loans module, and only for somebody it would let.
 */

const wire = {
  id: "ap-loan",
  kind: "loan",
  kindLabel: "Loan",
  subjectType: "loans",
  subjectId: "loan-1",
  title: "Loan — Halima Sani",
  summary: "₦100,000.00 over 6 months",
  amount: 100_000,
  deadlineAt: null,
  status: "pending",
  requestedAt: "2026-12-20",
  waitingDays: 1,
  decidedAt: null,
  decisionNote: null,
} as unknown as ApprovalRow;

const loan = {
  id: "loan-1",
  employeeId: "e-halima",
  employeeName: "Halima Sani",
  jobTitle: "Operations Lead",
  status: "PENDING",
  principalKobo: 10_000_000,
  termMonths: 6,
  interestRate: 0,
  monthlyRepaymentKobo: 1_666_666,
  startPeriod: "2027-01-01",
  reason: "School fees",
  combinesWith: { count: 1, owedKobo: 15_000_000 },
  schedule: [],
};

const state = vi.hoisted(() => ({
  loan: null as unknown,
  held: new Set<string>(),
}));
let approve: Mock<(...args: unknown[]) => Promise<unknown>>;
let decline: Mock<(...args: unknown[]) => Promise<unknown>>;
let noteDecision: Mock<(...args: unknown[]) => void>;
const item = queueItemFromApproval(wire, "Africa/Lagos");
const ITEMS = [item];

vi.mock("@/lib/store/approvals-api", () => ({
  useRecordChanges: () => null,
  useApprovalQueue: () => ({
    items: ITEMS,
    counts: { pending: 1, withDeadline: 0, ageing: 0, atStake: 0 },
    decided: [],
    loading: false,
    error: null,
    connected: true,
    decide: vi.fn(),
    reopen: vi.fn(),
    noteDecision: (...args: unknown[]) => noteDecision(...args),
    reload: vi.fn(),
  }),
  useSentApprovals: () => ({
    rows: [],
    loading: false,
    error: null,
    connected: true,
    reload: vi.fn(),
  }),
  useDecidedApprovals: () => ({
    rows: [],
    loading: false,
    error: null,
    connected: true,
    reload: vi.fn(),
  }),
}));
vi.mock("@/lib/store/loans", async (original) => ({
  ...(await original<typeof import("@/lib/store/loans")>()),
  useLoan: () => ({
    loan: state.loan,
    loading: false,
    error: null,
    live: true,
  }),
  useLoanStartMonth: () => "2027-01-01",
  useLoanActions: () => ({
    approve: (...args: unknown[]) => approve(...args),
    decline: (...args: unknown[]) => decline(...args),
  }),
}));
vi.mock("@/lib/store/pay-components", async (original) => ({
  ...(await original<typeof import("@/lib/store/pay-components")>()),
  usePayPreview: (id: string | null) => ({
    data: id ? { payslip: { netKobo: 77_313_000 } } : null,
  }),
}));
vi.mock("@/lib/store/session", async (original) => ({
  ...(await original<typeof import("@/lib/store/session")>()),
  useSession: () => ({ isConnected: true, employeeId: "e-me", user: null }),
}));
vi.mock("@/lib/permissions", () => ({
  hasAnyPermission: () => true,
  useIsManager: () => false,
  usePermissions: () => ({ permissions: state.held }),
  useCan: (key: string) => state.held.has(key),
}));

const { ApprovalInbox } = await import("@/app/(app)/approvals/inbox");

const show = () =>
  render(
    <ToastProvider>
      <ApprovalInbox />
    </ToastProvider>,
  );
const factOf = (label: string) =>
  screen.getByText(label).nextElementSibling?.textContent;

beforeEach(() => {
  state.loan = loan;
  state.held = new Set(["APPROVE_LOANS"]);
  approve = vi.fn().mockResolvedValue({ ...loan, status: "ACTIVE" });
  decline = vi.fn().mockResolvedValue({ ...loan, status: "DECLINED" });
  noteDecision = vi.fn();
});

describe("a loan request", () => {
  it("shows what comes off their pay, what they still owe, and what that leaves", () => {
    show();
    /* One loan each: ₦100,000 asked for and ₦150,000 owed, over six months. */
    expect(factOf("Comes off pay each month")).toBe("₦41,666.66");
    expect(factOf("From")).toBe("January to June 2027");
    expect(factOf("Still owes")).toBe("₦150,000.00");
    expect(factOf("New total")).toBe("₦250,000.00");
    expect(factOf("With this loan")).toBe("₦731,463.34");
  });

  it("is approved through the loans module, in one press", async () => {
    show();
    await userEvent.click(screen.getByRole("button", { name: "Approve" }));
    await waitFor(() =>
      expect(noteDecision).toHaveBeenCalledWith(item, "approved"),
    );
    expect(approve).toHaveBeenCalledWith("loan-1");
  });

  it("is declined there too, with a reason", async () => {
    show();
    await userEvent.click(screen.getByRole("button", { name: "Decline" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.type(within(dialog).getByRole("textbox"), "Too soon.");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Decline" }),
    );
    await waitFor(() =>
      expect(noteDecision).toHaveBeenCalledWith(item, "declined"),
    );
    expect(decline).toHaveBeenCalledWith("loan-1", "Too soon.");
  });

  it.each([
    ["their own", () => (state.loan = { ...loan, employeeId: "e-me" })],
    ["already decided", () => (state.loan = { ...loan, status: "ACTIVE" })],
    ["not theirs to approve", () => (state.held = new Set())],
  ])("only opens the loan when it is %s", (_, arrange) => {
    arrange();
    show();
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Decline" })).toBeNull();
    expect(screen.getByRole("link", { name: "Open loan" })).toHaveAttribute(
      "href",
      "/payroll/loans/loan-1",
    );
  });
});

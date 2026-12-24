import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { ToastProvider } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import type { ApprovalRow } from "@/lib/api/approvals";
import { queueItemFromApproval } from "@/lib/workflows/queue";

/**
 * A payroll in My approvals is decided there only when the run page would offer
 * the same button. Both read `runStage`, so a payroll with something to fix, or
 * one that is somebody else's to approve, opens the payroll instead.
 */

const wire = (over: Partial<ApprovalRow> = {}): ApprovalRow => ({
  id: "ap-pay",
  kind: "payroll_run",
  kindLabel: "Payroll run",
  subjectType: "payroll_runs",
  subjectId: "run-1",
  title: "2026-12 payroll",
  summary: "62 people · gross ₦41,000,000.00",
  amount: 30_541_588.58,
  deadlineAt: null,
  status: "pending",
  requestedAt: "2026-12-20",
  waitingDays: 1,
  decidedAt: null,
  decisionNote: null,
  ...over,
});

const run = {
  id: "run-1",
  period: "2026-12",
  sequence: 1,
  label: null,
  status: "IN_REVIEW",
  preparedAt: "2026-12-20T09:00:00.000Z",
  payDate: "2026-12-28",
  paidAt: null,
  employeeCount: 62,
  excludedCount: 0,
  netKobo: 3_054_158_858,
  grossKobo: 4_100_000_000,
  totalCostKobo: 4_300_000_000,
  payeKobo: 500_000_000,
  pensionEmployeeKobo: 100_000_000,
  pensionEmployerKobo: 120_000_000,
  nhfKobo: 0,
  payslips: [],
  exceptions: [] as { severity: string }[],
  approval: null as { approvers: { id: string; name: string }[] } | null,
};

const state = vi.hoisted(() => ({
  run: null as unknown,
  held: new Set<string>(),
}));
let approve: Mock<(...args: unknown[]) => Promise<unknown>>;
let noteDecision: Mock<(...args: unknown[]) => void>;
const item = queueItemFromApproval(wire(), "Africa/Lagos");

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
vi.mock("@/lib/store/payroll", async (original) => ({
  ...(await original<typeof import("@/lib/store/payroll")>()),
  usePayrollRun: (id: string | null) => ({
    run: id === "run-1" ? state.run : null,
    loading: false,
    error: null,
    connected: true,
    notFound: false,
    reload: vi.fn(),
  }),
  usePayrollRuns: () => ({ runs: [] }),
  usePayrollActions: () => ({
    approve: (...args: unknown[]) => approve(...args),
  }),
}));
vi.mock("@/lib/permissions", () => ({
  hasAnyPermission: () => true,
  useIsManager: () => false,
  usePermissions: () => ({ permissions: state.held }),
  useCan: (key: string) => state.held.has(key),
}));

const ITEMS = [item];
const { ApprovalInbox } = await import("@/app/(app)/approvals/inbox");

const show = () =>
  render(
    <ToastProvider>
      <ApprovalInbox />
    </ToastProvider>,
  );

beforeEach(() => {
  state.run = run;
  state.held = new Set(["APPROVE_PAYROLL", "RUN_PAYROLL"]);
  approve = vi.fn().mockResolvedValue({
    id: "run-1",
    settled: { loans: 0, claims: 0, overtime: 0 },
    batch: null,
    batchProblem: null,
  });
  noteDecision = vi.fn();
});

describe("the row", () => {
  it("says the month in words", () => {
    show();
    expect(
      screen.getByRole("button", { name: /December 2026 payroll\s*62 people/ }),
    ).toBeInTheDocument();
  });
});

describe("a payroll that is ready", () => {
  it("is confirmed first, then approved through its own module, and offers paying people next", async () => {
    show();
    await userEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect(approve).not.toHaveBeenCalled();

    const dialog = await screen.findByRole("dialog", {
      name: "Approve December payroll?",
    });
    await userEvent.click(
      within(dialog).getByRole("button", { name: /^Approve ₦30,541,588.58/ }),
    );

    await waitFor(() => expect(approve).toHaveBeenCalledWith("run-1"));
    await waitFor(() =>
      expect(noteDecision).toHaveBeenCalledWith(item, "approved"),
    );
    expect(
      await screen.findByRole("heading", { name: "Nothing left to approve" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Pay 62 people" })).toHaveAttribute(
      "href",
      "/payroll/runs/new?period=2026-12",
    );
  });

  it("has no Decline: a payroll is changed, not turned down", () => {
    show();
    expect(screen.queryByRole("button", { name: "Decline" })).toBeNull();
  });

  it("stays, and says why, when the server refuses it", async () => {
    approve.mockRejectedValue(
      new ApiError(403, "forbidden", "You cannot approve this payroll."),
    );
    show();
    await userEvent.click(screen.getByRole("button", { name: "Approve" }));
    await userEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: /^Approve/,
      }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "You cannot approve this payroll.",
    );
    expect(noteDecision).not.toHaveBeenCalled();
  });
});

describe("a payroll that is not this reader's to approve now", () => {
  const opensInstead = () => {
    show();
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    expect(screen.getByRole("link", { name: "Open payroll" })).toHaveAttribute(
      "href",
      "/payroll/runs/new?period=2026-12",
    );
  };

  it("opens the payroll while something still has to be fixed", () => {
    state.run = { ...run, exceptions: [{ severity: "BLOCKER" }] };
    opensInstead();
    expect(screen.getByText("Almost ready")).toBeInTheDocument();
  });

  it("opens it when somebody else has to approve it", () => {
    state.run = {
      ...run,
      approval: { approvers: [{ id: "somebody", name: "Tunde Bakare" }] },
    };
    opensInstead();
  });

  it("opens it without the permission", () => {
    state.held = new Set(["RUN_PAYROLL"]);
    opensInstead();
  });

  it("opens it once it is approved", () => {
    state.run = { ...run, status: "APPROVED" };
    opensInstead();
  });
});

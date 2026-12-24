import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import type { ApiExit, ApiExitReadiness } from "@/lib/api/offboarding";

/**
 * Where an approver or HR reads an exit, a resignation that came in under the
 * company's notice says so, once, under their name: `Short notice: 12 of 30
 * days`. Only when the server flagged it. It is information for whoever decides,
 * and it changes nothing they can press.
 */

let exit: ApiExit;

vi.mock("@/lib/permissions", () => ({
  useCan: () => true,
}));
vi.mock("@/lib/store/session", () => ({
  useSession: () => ({ employeeId: "hr1", displayName: "Somebody" }),
}));
vi.mock("@/lib/store/assets", () => ({
  useEquipment: () => ({ takeBack: vi.fn() }),
}));
vi.mock("@/lib/store/offboarding", () => ({
  useExit: () => ({
    exit,
    readiness: READINESS,
    loading: false,
    error: null,
    source: "api",
    reload: vi.fn(),
    withdraw: vi.fn(),
    managerApprove: vi.fn(),
    hrApprove: vi.fn(),
    decline: vi.fn(),
    complete: vi.fn(),
    updateTask: vi.fn(),
    verifyTask: vi.fn(),
    saveInterview: vi.fn(),
  }),
}));
vi.mock("@/components/portal/shell", () => ({
  PageHeader: ({
    title,
    meta,
    subline,
    action,
  }: {
    title: string;
    meta?: React.ReactNode;
    subline?: React.ReactNode;
    action?: React.ReactNode;
  }) => (
    <header>
      <h1>{title}</h1>
      {meta}
      {subline}
      {action}
    </header>
  ),
  PageBody: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));
vi.mock("@/app/(app)/people/offboarding/[id]/checklist", () => ({
  Checklist: () => null,
}));
vi.mock("@/app/(app)/people/offboarding/[id]/interview-panel", () => ({
  InterviewPanel: () => null,
}));

const { ExitDetailScreen } =
  await import("@/app/(app)/people/offboarding/[id]/exit-detail-screen");

const PROGRESS = {
  total: 5,
  done: 1,
  mandatory: 3,
  mandatoryDone: 1,
  percent: 20,
};

const READINESS: ApiExitReadiness = {
  exitId: "x1",
  status: "AWAITING_MANAGER",
  statusLabel: "Waiting for their manager",
  lastWorkingDay: "2026-11-30",
  daysToLastWorkingDay: 52,
  progress: PROGRESS,
  approvals: {
    manager: { required: true, done: false, byName: null, at: null },
    hr: { done: false, byName: null, at: null },
  },
  canComplete: false,
  blockers: ["Final pay is not agreed"],
  outstanding: [],
  awaitingConfirmation: [],
  assetsStillHeld: [],
  finalPay: {
    lastWorkingDay: "2026-11-30",
    outstandingLoanKobo: 0,
    untakenLeave: [],
    heldValueKobo: 0,
    agreed: false,
  },
};

const BASE: ApiExit = {
  id: "x1",
  employee: {
    id: "e1",
    name: "Emeka Anyanwu",
    employeeNo: "AHR-0007",
    jobTitle: "Analyst",
    departmentName: null,
  },
  manager: { id: "m1", name: "Adaeze Okonkwo" },
  kind: "RESIGNATION",
  kindLabel: "Resignation",
  reason: "Moving abroad",
  lastWorkingDay: "2026-11-30",
  noticeGivenOn: "2026-11-18",
  noticeDays: 12,
  status: "AWAITING_MANAGER",
  statusLabel: "Waiting for their manager",
  managerApprovedByName: null,
  managerApprovedAt: null,
  hrApprovedByName: null,
  hrApprovedAt: null,
  declinedReason: null,
  completedAt: null,
  createdAt: "2026-11-18T09:00:00.000Z",
  progress: PROGRESS,
  groups: [],
  interview: null,
};

const mount = () =>
  render(
    <ToastProvider>
      <ExitDetailScreen id="x1" />
    </ToastProvider>,
  );

const MARK = /Short notice/;

beforeEach(() => {
  exit = BASE;
});

describe("the short-notice mark on an exit", () => {
  it("reads how many days were given against how many were asked for", () => {
    exit = { ...BASE, requiredNoticeDays: 30, shortNotice: true };
    mount();
    const mark = screen.getByText("Short notice: 12 of 30 days");
    expect(mark).toBeInTheDocument();
    /* With the status, in the page header. */
    expect(mark.closest("header")).toContainElement(
      screen.getByText("Waiting for their manager"),
    );
  });

  it("counts a last day already past as none given", () => {
    exit = {
      ...BASE,
      noticeDays: -3,
      requiredNoticeDays: 30,
      shortNotice: true,
    };
    mount();
    expect(screen.getByText("Short notice: 0 of 30 days")).toBeInTheDocument();
  });

  it("is not there when the notice met the rule", () => {
    exit = {
      ...BASE,
      noticeDays: 45,
      requiredNoticeDays: 30,
      shortNotice: false,
    };
    mount();
    expect(screen.queryByText(MARK)).not.toBeInTheDocument();
  });

  it("is not there when there was no rule", () => {
    exit = { ...BASE, requiredNoticeDays: null, shortNotice: false };
    mount();
    expect(screen.queryByText(MARK)).not.toBeInTheDocument();
  });

  it("is not there on a server that does not send the fields yet", () => {
    exit = BASE;
    expect("shortNotice" in exit).toBe(false);
    mount();
    expect(screen.queryByText(MARK)).not.toBeInTheDocument();
  });

  it("does not take anything away from the person deciding", () => {
    exit = { ...BASE, requiredNoticeDays: 30, shortNotice: true };
    mount();
    expect(
      screen.getByRole("button", { name: "Release for them" }),
    ).toBeEnabled();
  });
});

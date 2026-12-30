import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import type { ApiExit, ApiExitReadiness } from "@/lib/api/offboarding";

/**
 * The manager's release on an exit HR started.
 *
 * Nobody was offered it (UAT 24 Dec 2026), so such an exit could never be closed. It
 * is the manager's own button now, and HR can do it in their place, which goes on the
 * record as that.
 */

let held: ReadonlySet<string>;
let signedInAs: string;
let exit: ApiExit;
let readiness: ApiExitReadiness;
const managerApprove = vi.fn();

vi.mock("@/lib/permissions", () => ({
  useCan: (permission: string) => held.has(permission),
}));
vi.mock("@/lib/store/session", () => ({
  useSession: () => ({ employeeId: signedInAs, displayName: "Somebody" }),
}));
vi.mock("@/lib/store/assets", () => ({
  useEquipment: () => ({ takeBack: vi.fn() }),
}));
vi.mock("@/lib/store/offboarding", () => ({
  useExit: () => ({
    exit,
    readiness,
    loading: false,
    error: null,
    source: "api",
    reload: vi.fn(),
    withdraw: vi.fn(),
    managerApprove,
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
    subline,
    action,
  }: {
    title: string;
    subline?: React.ReactNode;
    action?: React.ReactNode;
  }) => (
    <header>
      <h1>{title}</h1>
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
  total: 1,
  done: 1,
  mandatory: 1,
  mandatoryDone: 1,
  percent: 100,
};

const STARTED_BY_HR: ApiExit = {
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
  noticeGivenOn: "2026-10-01",
  noticeDays: 60,
  status: "IN_PROGRESS",
  statusLabel: "Checklist open",
  awaitingRelease: true,
  managerApprovedByName: null,
  managerApprovedForName: null,
  managerApprovedAt: null,
  hrApprovedByName: "Fatima Bello",
  hrApprovedAt: "2026-10-03T09:00:00.000Z",
  declinedReason: null,
  completedAt: null,
  createdAt: "2026-10-01T09:00:00.000Z",
  progress: PROGRESS,
  groups: [],
  interview: null,
};

const READINESS: ApiExitReadiness = {
  exitId: "x1",
  status: "IN_PROGRESS",
  statusLabel: "Checklist open",
  lastWorkingDay: "2026-11-30",
  daysToLastWorkingDay: 52,
  progress: PROGRESS,
  approvals: {
    manager: { required: true, done: false, byName: null, at: null },
    hr: { done: true, byName: "Fatima Bello", at: "2026-10-03T09:00:00.000Z" },
  },
  canComplete: false,
  blockers: ["Adaeze Okonkwo has not released them yet."],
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

const mount = () =>
  render(
    <ToastProvider>
      <ExitDetailScreen id="x1" />
    </ToastProvider>,
  );

beforeEach(() => {
  held = new Set();
  signedInAs = "hr1";
  exit = STARTED_BY_HR;
  readiness = READINESS;
  managerApprove.mockReset().mockResolvedValue(undefined);
});

describe("the manager's release", () => {
  it("is the manager's own button, whoever started the exit", async () => {
    signedInAs = "m1";
    held = new Set(["APPROVE_LEAVE"]);
    mount();
    await userEvent.click(
      screen.getByRole("button", { name: "Release Emeka" }),
    );
    expect(managerApprove).toHaveBeenCalledOnce();
    expect(screen.queryByText(/^Waiting for/)).toBeNull();
  });

  it("can be given by HR in the manager's place, saying whose it is", async () => {
    held = new Set(["EDIT_RECORDS"]);
    mount();
    expect(
      screen.getByText(/Waiting for Adaeze Okonkwo to release Emeka/),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Release for them" }),
    );
    expect(managerApprove).not.toHaveBeenCalled();
    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByText("Release Emeka for Adaeze Okonkwo?"),
    ).toBeInTheDocument();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Release Emeka" }),
    );
    await waitFor(() => expect(managerApprove).toHaveBeenCalledWith(true));
  });

  it("is not offered to the person leaving, even one who works in HR", () => {
    signedInAs = "e1";
    held = new Set(["EDIT_RECORDS"]);
    mount();
    expect(
      screen.getByText(/Waiting for Adaeze Okonkwo to release you/),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Release/ })).toBeNull();
  });

  it("is not offered to somebody with no say", () => {
    mount();
    expect(screen.queryByRole("button", { name: /Release/ })).toBeNull();
  });

  it("says who gave it and for whom", async () => {
    exit = {
      ...STARTED_BY_HR,
      awaitingRelease: false,
      managerApprovedByName: "Amara Nwachukwu",
      managerApprovedForName: "Adaeze Okonkwo",
      managerApprovedAt: "2026-10-04T09:00:00.000Z",
    };
    held = new Set(["EDIT_RECORDS"]);
    mount();
    await userEvent.click(screen.getByRole("tab", { name: /^Details/ }));
    expect(
      screen.getByText(/Amara Nwachukwu, for Adaeze Okonkwo/),
    ).toBeInTheDocument();
  });
});

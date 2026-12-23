import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderInToasts } from "./pipeline-workspace-helpers";

/**
 * Archiving somebody who is on an open payroll run.
 *
 * A message is a notice, so it needs what posting a notice needs
 * (`MANAGE_SETTINGS`) and a live API. Nothing pinned that: taking the permission
 * out left every neighbouring test passing, which would have offered the button
 * to anybody who can open a record, and the API's refusal would have been the
 * only thing standing between them and the company's noticeboard.
 */

const state = vi.hoisted(() => ({
  can: new Set<string>(),
  connected: true,
  archive: vi.fn(),
  archived: false,
  access: undefined as
    undefined | { state: string; expiresAt: null; roles: [] },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/people/01a15d35-2e09-721e-90c2-df532f05d9d7",
}));
vi.mock("@/lib/store/session", () => ({
  useSession: () => ({ employeeId: "somebody-else", isConnected: true }),
}));
vi.mock("@/lib/permissions", () => ({
  useCan: (permission: string) => state.can.has(permission),
}));
vi.mock("@/lib/store/leave-api", () => ({
  useEmployeeLeaveBalances: () => ({ balances: [], loading: false }),
  useLeaveRequests: () => ({ requests: [], loading: false }),
}));
vi.mock("@/lib/store/employees-api", () => ({
  useEmployee: () => ({
    employee: {
      id: "01a15d35-2e09-721e-90c2-df532f05d9d7",
      employeeNo: "EMP-001",
      firstName: "Ada",
      lastName: "Okafor",
      status: "active",
      managerId: null,
      ...(state.access ? { access: state.access } : {}),
    },
    loading: false,
    connected: state.connected,
    archived: state.archived,
    managerName: null,
    reload: vi.fn(),
  }),
  useEmployeeDirectory: () => ({ employees: [], error: null, reload: vi.fn() }),
  useEmployeeMutations: () => ({
    update: vi.fn(),
    archive: state.archive,
    restore: vi.fn(),
  }),
}));
/* The record itself is a thousand lines of tabs and is not what is under test. */
vi.mock("@/app/(app)/people/[id]/record", () => ({
  EmployeeRecord: () => <div>the record</div>,
  enumKey: (value: string) => value.toLowerCase(),
  statusOf: () => ({ tone: "good", label: "Active" }),
}));
/* What the header's menu opens, and what decides whether it is offered. */
vi.mock("@/app/(app)/people/documents", () => ({
  EmployeeFileDrawer: () => null,
}));
vi.mock("@/app/(app)/people/offboarding", () => ({
  StartExitDialog: () => null,
}));
vi.mock("@/lib/store/departments", () => ({
  useDepartments: () => ({ flat: [] }),
}));
vi.mock("@/lib/store/queries", () => ({
  useQueriesSwitch: () => ({ on: false }),
  useQueryRegister: () => ({ data: null }),
}));
vi.mock("@/components/portal/shell", () => ({
  PageBody: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  PageHeader: ({
    title,
    meta,
    action,
  }: {
    title: string;
    meta?: React.ReactNode;
    action?: React.ReactNode;
  }) => (
    <header>
      <h1>{title}</h1>
      {meta}
      {action}
    </header>
  ),
}));

const { EmployeeRecordPage } =
  await import("@/app/(app)/people/[id]/record-page");

beforeEach(() => {
  state.can = new Set(["MANAGE_SETTINGS"]);
  state.connected = true;
  state.archived = false;
  state.access = undefined;
});

beforeEach(() => {
  state.can = new Set(["MANAGE_SETTINGS", "EDIT_RECORDS"]);
  state.connected = true;
  state.archived = false;
  state.access = undefined;
});

describe("archiving somebody on an open payroll run", () => {
  it("says why inside the dialog, and will not offer the same click again", async () => {
    const { ApiError } = await import("@/lib/api/client");
    state.archive = vi
      .fn()
      .mockRejectedValue(
        new ApiError(
          409,
          "CONFLICT",
          "They are on the 2026-12 payroll run, which is still open. Approve or cancel that run first.",
        ),
      );
    renderInToasts(
      <EmployeeRecordPage id="01a15d35-2e09-721e-90c2-df532f05d9d7" />,
    );
    await userEvent.click(
      screen.getByRole("button", { name: "More actions for Ada Okafor" }),
    );
    await userEvent.click(screen.getByRole("menuitem", { name: "Archive" }));
    await userEvent.click(
      screen.getByRole("button", { name: "Archive record" }),
    );

    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("They are on the 2026-12 payroll run");
    expect(
      screen.getByRole("button", { name: "Archive record" }),
    ).toBeDisabled();
  });
});

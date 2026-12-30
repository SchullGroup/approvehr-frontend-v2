import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderInToasts } from "./pipeline-workspace-helpers";

/**
 * Who is offered "Invite to sign in" on a staff record, and where.
 *
 * It turns on where their login stands (`access.state`), on the API's own
 * condition that they may have one at all (`canLogin`), and on the reader's
 * permission to invite. An invitation already out is a menu item about that
 * invitation, never a second one.
 */

const ID = "01a15d35-2e09-721e-90c2-df532f05d9d7";

const state = vi.hoisted(() => ({
  can: new Set<string>(),
  employee: {} as Record<string, unknown>,
  archived: false,
  reload: vi.fn(),
  send: vi.fn(),
  revoke: vi.fn(),
  pending: [] as unknown[],
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/people/01a15d35-2e09-721e-90c2-df532f05d9d7",
}));
vi.mock("@/lib/store/session", () => ({
  useSession: () => ({ employeeId: "somebody-else", isConnected: true }),
  useOrgTimezone: () => "Africa/Lagos",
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
    employee: state.employee,
    loading: false,
    connected: true,
    archived: state.archived,
    managerName: null,
    reload: state.reload,
  }),
  useEmployeeDirectory: () => ({ employees: [], error: null, reload: vi.fn() }),
  useEmployeeMutations: () => ({
    update: vi.fn(),
    archive: vi.fn(),
    restore: vi.fn(),
  }),
}));
vi.mock("@/app/(app)/people/[id]/record", () => ({
  EmployeeRecord: () => <div>the record</div>,
  enumKey: (value: string) => value.toLowerCase(),
  statusOf: () => ({ tone: "good", label: "Active" }),
}));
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
vi.mock("@/lib/api/invites", () => ({
  invitesApi: {
    delivery: () => Promise.resolve({ email: true, note: null }),
    list: () => Promise.resolve({ data: state.pending }),
    send: (...args: unknown[]) => state.send(...args),
    revoke: (...args: unknown[]) => state.revoke(...args),
  },
}));
vi.mock("@/lib/api/permissions", () => ({
  permissionsApi: {
    roles: () =>
      Promise.resolve({ roles: [{ id: "role-employee", name: "Employee" }] }),
  },
}));

const { EmployeeRecordPage } =
  await import("@/app/(app)/people/[id]/record-page");

type AccessState = "NONE" | "SENT" | "EXPIRED" | "ACCEPTED" | "DISABLED";

const person = (access: AccessState, over: Record<string, unknown> = {}) => ({
  id: ID,
  employeeNo: "EMP-001",
  firstName: "Ada",
  lastName: "Okafor",
  email: "ada@example.com",
  status: "active",
  managerId: null,
  canLogin: true,
  access: { state: access, expiresAt: null, roles: [] },
  ...over,
});

beforeEach(() => {
  state.can = new Set(["INVITE_STAFF", "EDIT_RECORDS"]);
  state.archived = false;
  state.pending = [];
  state.reload.mockReset();
  state.send.mockReset().mockResolvedValue({ userId: "u1", delivery: {} });
  state.revoke.mockReset().mockResolvedValue(undefined);
});

const open = (employee: Record<string, unknown>) => {
  state.employee = employee;
  renderInToasts(<EmployeeRecordPage id={ID} />);
};
const mainButton = () =>
  screen.queryByRole("button", { name: "Invite to sign in" });
const menu = async () => {
  await userEvent.click(
    screen.getByRole("button", { name: "More actions for Ada Okafor" }),
  );
  return screen
    .getAllByRole("menuitem")
    .map((item) => item.textContent?.trim());
};
const INVITING = ["Invite to sign in", "Their invitation"];

describe("inviting somebody from their record", () => {
  it.each(["NONE", "EXPIRED"] as const)(
    "is the main button when their login is %s",
    async (access) => {
      open(person(access));
      expect(mainButton()).toBeInTheDocument();
      /* Offered once: not in the menu as well. */
      expect(await menu()).not.toEqual(
        expect.arrayContaining([expect.stringMatching(/invit/i)]),
      );
    },
  );

  it("is their invitation, in the menu, while one is out", async () => {
    open(person("SENT"));
    expect(mainButton()).toBeNull();
    const items = await menu();
    expect(items).toContain("Their invitation");
    expect(items).not.toContain("Invite to sign in");
  });

  it.each(["ACCEPTED", "DISABLED"] as const)(
    "is not offered at all when their login is %s",
    async (access) => {
      open(person(access));
      expect(mainButton()).toBeNull();
      const items = await menu();
      for (const label of INVITING) expect(items).not.toContain(label);
    },
  );

  it("waits in the menu for somebody with no address to send it to", async () => {
    open(person("NONE", { email: null }));
    expect(mainButton()).toBeNull();
    expect(await menu()).toContain("Invite to sign in");
  });

  it.each([
    ["who may not have a login", { canLogin: false }],
    ["whose record does not say they may have one", { canLogin: undefined }],
    ["who has left", { status: "exited" }],
  ])("is not offered for somebody %s", async (_, over) => {
    open(person("NONE", over));
    expect(mainButton()).toBeNull();
    const items = await menu();
    for (const label of INVITING) expect(items).not.toContain(label);
  });

  it("is not offered for an archived record", async () => {
    state.archived = true;
    open(person("NONE"));
    expect(mainButton()).toBeNull();
    const items = await menu();
    for (const label of INVITING) expect(items).not.toContain(label);
  });

  it("is not offered to a reader who cannot invite staff", async () => {
    state.can = new Set(["EDIT_RECORDS", "VIEW_SALARIES", "MANAGE_ROLES"]);
    open(person("NONE"));
    expect(mainButton()).toBeNull();
    const items = await menu();
    for (const label of INVITING) expect(items).not.toContain(label);
  });
});

describe("once it has been sent", () => {
  it("reads the record again on closing, so nobody is offered a second one", async () => {
    open(person("NONE"));
    await userEvent.click(mainButton() as HTMLElement);
    const dialog = await screen.findByRole("dialog", {
      name: "Invite Ada Okafor to sign in",
    });
    await userEvent.click(
      await within(dialog).findByRole("button", {
        name: "Send the invitation",
      }),
    );
    await waitFor(() =>
      expect(state.send).toHaveBeenCalledWith(ID, ["role-employee"]),
    );
    const done = await screen.findByRole("button", { name: "Done" });
    expect(state.reload).not.toHaveBeenCalled();
    await userEvent.click(done);
    expect(state.reload).toHaveBeenCalledTimes(1);
  });

  it("does not read it again when nothing was done", async () => {
    open(person("NONE"));
    await userEvent.click(mainButton() as HTMLElement);
    const dialog = await screen.findByRole("dialog", {
      name: "Invite Ada Okafor to sign in",
    });
    const close = within(dialog).getAllByRole("button", { name: "Close" });
    await userEvent.click(close[close.length - 1]!);
    expect(state.reload).not.toHaveBeenCalled();
  });
});

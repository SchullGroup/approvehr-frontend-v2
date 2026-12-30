import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import type { Employee } from "@/lib/types";

/**
 * The NIN was printed in full on the record and on My profile, beside an
 * account number that was masked. Every one of these numbers now reads the same
 * way in both places: the last four, and a button for the rest.
 */

const state = vi.hoisted(() => ({ can: new Set<string>() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(window.location.search),
  usePathname: () => "/people/e1",
}));
vi.mock("@/lib/permissions", async (original) => ({
  ...(await original<typeof import("@/lib/permissions")>()),
  useCan: (permission: string) => state.can.has(permission),
}));
vi.mock("@/lib/store/my-record", () => ({
  SELF_SERVICE_OFFLINE: "Offline.",
  useMyPendingChanges: () => ({
    changes: [],
    loading: false,
    error: null,
    editable: true,
    reload: vi.fn(),
  }),
  useMyRecordMutations: () => ({ save: vi.fn(), editable: true }),
  useMyRequiredDetails: () => ({
    required: new Set<string>(),
    missing: [],
    reload: vi.fn(),
  }),
}));

const { EmployeeRecord } = await import("@/app/(app)/people/[id]/record");
const { MyDetails } = await import("@/app/(app)/profile/my-details");

const PERSON = {
  id: "e1",
  employeeNo: "EMP-001",
  firstName: "Ada",
  lastName: "Okafor",
  jobTitle: "Accountant",
  department: "Finance",
  status: "active",
  employmentType: "full_time",
  startDate: "2024-01-08",
  nin: "22100000137",
  bankName: "Access Bank",
  bankAccount: "0123456789",
  pensionPin: "PEN100000000001",
  tin: "1234567890",
  nhfNumber: "9876543210",
} as unknown as Employee;

const record = () =>
  render(
    <ToastProvider>
      <EmployeeRecord
        employee={PERSON}
        connected={false}
        manager={null}
        managerName={null}
        reports={[]}
        companyDirectory={[]}
        balances={[]}
        leaveRequests={[]}
        onSave={vi.fn()}
      />
    </ToastProvider>,
  );

/** The row a label sits in, whichever list it is drawn in. */
const row = (label: string) =>
  screen.getByText(label, { selector: "dt" }).parentElement as HTMLElement;

beforeEach(() => {
  state.can = new Set(["EDIT_RECORDS", "VIEW_SALARIES"]);
});

describe("the NIN on somebody's record", () => {
  it("shows the last four until HR asks for the rest", async () => {
    record();
    expect(screen.queryByText("22100000137")).toBeNull();
    expect(row("NIN")).toHaveTextContent("•••• 0137");
    await userEvent.click(
      within(row("NIN")).getByRole("button", { name: "Show" }),
    );
    expect(row("NIN")).toHaveTextContent("22100000137");
  });

  it("offers no button to a reader who may not see it", () => {
    state.can = new Set(["EDIT_RECORDS"]);
    record();
    expect(row("NIN")).toHaveTextContent("•••• 0137");
    expect(within(row("NIN")).queryByRole("button")).toBeNull();
  });
});

describe("their own numbers on My profile", () => {
  it("are all masked, and each can be shown", async () => {
    render(<MyDetails me={PERSON} only="approval" />);
    for (const [label, whole, last] of [
      ["NIN", "22100000137", "0137"],
      ["Account number", "0123456789", "6789"],
      ["Pension PIN", "PEN100000000001", "0001"],
      ["TIN", "1234567890", "7890"],
      ["NHF number", "9876543210", "3210"],
    ] as const) {
      expect(row(label)).toHaveTextContent(`•••• ${last}`);
      expect(screen.queryByText(whole)).toBeNull();
      await userEvent.click(
        within(row(label)).getByRole("button", { name: "Show" }),
      );
      expect(row(label)).toHaveTextContent(whole);
    }
  });
});

import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import type { Employee } from "@/lib/types";

/**
 * "Still to add", the one line on a record that says what is missing.
 *
 * Its button opens the tab that holds the first of them, already editing, with
 * the caret in that field: nobody has to find it.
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
/* The panels beside the fields read their own data and are not under test. */
vi.mock("@/app/(app)/payroll/pay-setup/pay-components-panel", () => ({
  PayComponentsPanel: () => null,
}));
vi.mock("@/lib/store/pay-components", async (original) => ({
  ...(await original<typeof import("@/lib/store/pay-components")>()),
  usePayPreview: () => ({ data: null, loading: false, error: null }),
}));
vi.mock("@/components/payments/account-verification", () => ({
  AccountVerificationHint: () => null,
}));
vi.mock("@/components/people/payroll-status-card", () => ({
  PayrollStatusCard: () => null,
}));

const { EmployeeRecord, missingDetails } =
  await import("@/app/(app)/people/[id]/record");

const FULL = {
  id: "e1",
  employeeNo: "EMP-001",
  firstName: "Ada",
  lastName: "Okafor",
  middleName: null,
  email: "ada@example.com",
  phone: "08030000000",
  dateOfBirth: "1990-04-02",
  jobTitle: "Accountant",
  department: "Finance",
  managerId: null,
  location: "Not set",
  employmentType: "full_time",
  startDate: "2024-01-08",
  status: "active",
  grossMonthly: 500000,
  bankName: "Access Bank",
  bankAccount: "0123456789",
  pensionPin: "PEN100000000001",
  pensionProvider: null,
  taxState: "Lagos",
  tin: "1234567890",
  nhfNumber: null,
  nextOfKin: null,
} as unknown as Employee;

const onSave = vi.fn();

beforeEach(() => {
  state.can = new Set(["EDIT_RECORDS", "VIEW_SALARIES"]);
  window.history.replaceState(null, "", "/people/e1");
  onSave.mockReset().mockResolvedValue(undefined);
});

const mount = (over: Partial<Employee> = {}) =>
  render(
    <ToastProvider>
      <EmployeeRecord
        employee={{ ...FULL, ...over }}
        connected={false}
        manager={null}
        managerName={null}
        reports={[]}
        companyDirectory={[]}
        balances={[]}
        leaveRequests={[]}
        onSave={onSave}
      />
    </ToastProvider>,
  );

const line = () => screen.queryByText(/^Still to add:/);
const selected = () =>
  screen
    .getAllByRole("tab")
    .find((tab) => tab.getAttribute("aria-selected") === "true")?.textContent;

describe("the line", () => {
  it("names everything that is missing, in the order it matters", () => {
    mount({ bankAccount: null, tin: null, dateOfBirth: null });
    expect(line()).toHaveTextContent(
      "Still to add: bank account, TIN and date of birth",
    );
  });

  it("is not there when nothing is missing", () => {
    mount();
    expect(line()).toBeNull();
  });

  it("is not there for somebody who has left, or a reader who cannot fill it in", () => {
    const { unmount } = mount({
      bankAccount: null,
      status: "exited" as Employee["status"],
    });
    expect(line()).toBeNull();
    unmount();
    state.can = new Set(["VIEW_SALARIES"]);
    mount({ bankAccount: null });
    expect(line()).toBeNull();
  });

  it("asks for nothing payroll wants from somebody it does not pay", () => {
    expect(
      missingDetails({
        ...FULL,
        notOnPayroll: true,
        bankAccount: null,
        pensionPin: null,
        tin: null,
        phone: null,
      }).map((item) => item.field),
    ).toEqual(["phone"]);
    expect(
      missingDetails({ ...FULL, pensionExempt: true, pensionPin: null }),
    ).toEqual([]);
  });
});

describe("its button", () => {
  it.each([
    ["bankAccount", "Pay", "Account"],
    ["pensionPin", "Pay", "Pension PIN"],
    ["tin", "Pay", "TIN"],
    ["email", "Personal", "Work email"],
    ["phone", "Personal", "Phone"],
    ["dateOfBirth", "Personal", "Date of birth"],
  ] as const)(
    "opens %s on the %s tab, with the caret in it",
    async (field, tab, label) => {
      mount({ [field]: null });
      await userEvent.click(screen.getByRole("button", { name: "Add it" }));
      expect(selected()).toBe(tab);
      await waitFor(() =>
        expect(screen.getByLabelText(new RegExp(`^${label}`))).toHaveFocus(),
      );
    },
  );

  it("goes to the first of several, and saves only what was typed", async () => {
    mount({ bankAccount: null, tin: null, phone: null });
    await userEvent.click(screen.getByRole("button", { name: "Add them" }));
    const account = screen.getByLabelText(/^Account/);
    await waitFor(() => expect(account).toHaveFocus());
    await userEvent.type(account, "0123456789");
    const section = account.closest("section") as HTMLElement;
    await userEvent.click(
      within(section).getByRole("button", { name: "Save" }),
    );
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith({ bankAccount: "0123456789" }),
    );
  });

  it("works again from the tab it already opened", async () => {
    mount({ bankAccount: null, tin: null });
    await userEvent.click(screen.getByRole("button", { name: "Add them" }));
    await userEvent.click(screen.getByRole("tab", { name: "Pay" }));
    await userEvent.click(screen.getByRole("button", { name: "Add them" }));
    await waitFor(() =>
      expect(screen.getByLabelText(/^Account/)).toHaveFocus(),
    );
  });
});

describe("a link that names the field", () => {
  it("opens the same place, so nobody is told twice what is missing", async () => {
    window.history.replaceState(
      null,
      "",
      "/people/e1?tab=pay&field=bankAccount",
    );
    mount({ bankAccount: null });
    expect(selected()).toBe("Pay");
    await waitFor(() =>
      expect(screen.getByLabelText(/^Account/)).toHaveFocus(),
    );
    expect(line()).toBeNull();
  });

  it("stays on the tab after a save, and does not open the field again", async () => {
    window.history.replaceState(
      null,
      "",
      "/people/e1?tab=pay&field=bankAccount",
    );
    const { unmount } = mount({ bankAccount: null });
    const account = screen.getByLabelText(/^Account/);
    await userEvent.type(account, "0123456789");
    await userEvent.click(
      within(account.closest("section") as HTMLElement).getByRole("button", {
        name: "Save",
      }),
    );
    await waitFor(() => expect(window.location.search).toBe("?tab=pay"));

    /* What the page does next: reads the record again and draws it afresh. */
    unmount();
    mount();
    expect(selected()).toBe("Pay");
    expect(screen.queryByLabelText(/^Account/)).toBeNull();
  });
});

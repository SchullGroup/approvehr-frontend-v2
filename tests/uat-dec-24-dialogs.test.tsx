import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import type { ApiEmploymentChangeRow } from "@/lib/api/endpoints";

/**
 * Three dialogs that said or offered something that was not so (UAT 24 Dec 2026):
 * "Agreeing does not change their record today" on a change that starts today, a
 * payment marked as paid on a day that has not come, and people with no work email
 * offered for an invitation that is then refused.
 */

const mocks = vi.hoisted(() => ({
  decide: vi.fn(),
  cancel: vi.fn(),
  markPaid: vi.fn(),
  people: [] as unknown[],
}));

const TODAY = "2026-12-24";

vi.mock("@/lib/time", async (original) => ({
  ...(await original<typeof import("@/lib/time")>()),
  todayIn: () => TODAY,
}));
vi.mock("@/lib/use-today", () => ({ useToday: () => TODAY }));
vi.mock("@/lib/store/session", async (original) => ({
  ...(await original<typeof import("@/lib/store/session")>()),
  useOrgTimezone: () => "Africa/Lagos",
}));
vi.mock("@/lib/store/employment-changes", () => ({
  useEmploymentChangeActions: () => ({
    decide: mocks.decide,
    cancel: mocks.cancel,
    readOnly: false,
  }),
}));
vi.mock("@/app/(app)/people/changes/changes-screen", () => ({
  summarise: () => "To Senior Analyst",
}));
vi.mock("@/lib/store/payments", () => ({
  usePaymentActions: () => ({ markPaid: mocks.markPaid }),
}));
vi.mock("@/lib/store/employees-api", async (original) => ({
  ...(await original<typeof import("@/lib/store/employees-api")>()),
  useEmployeeDirectory: () => ({ employees: mocks.people, loading: false }),
}));

const { DecideChangeDialog } =
  await import("@/app/(app)/people/changes/decide-dialog");
const { RecordPaidDialog } =
  await import("@/components/payroll/record-paid-dialog");
const { SendInviteDialog } =
  await import("@/app/(app)/settings/roles/send-invite");

beforeEach(() => {
  for (const mock of [mocks.decide, mocks.cancel, mocks.markPaid])
    mock.mockReset();
});

describe("deciding a promotion", () => {
  const mount = (over: Partial<ApiEmploymentChangeRow>) => {
    const onClose = vi.fn();
    render(
      <ToastProvider>
        <DecideChangeDialog
          onClose={onClose}
          row={
            {
              id: "ch-1",
              name: "Chidi Nwosu",
              kindLabel: "Promotion",
              status: "PENDING_APPROVAL",
              effectiveOn: TODAY,
              ...over,
            } as ApiEmploymentChangeRow
          }
        />
      </ToastProvider>,
    );
    return { onClose };
  };

  it.each([
    [TODAY, /starts today, so their record changes as soon as you agree/],
    ["2026-12-01", /start 1 Dec 2026, so their record changes as soon as/],
    ["2027-02-01", /changes on 1 Feb 2027. Until then it stays/],
  ])("starting %s, says when the record changes", (effectiveOn, words) => {
    mount({ effectiveOn });
    expect(screen.getByText(words)).toBeInTheDocument();
  });

  it("wants a reason to turn it down, and none to agree", async () => {
    mocks.decide.mockResolvedValue({ appliedAt: "2026-12-24T09:00:00.000Z" });
    const { onClose } = mount({});
    await userEvent.click(screen.getByRole("button", { name: "Turn it down" }));
    expect(mocks.decide).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Agree to it" }));
    expect(mocks.decide).toHaveBeenCalledWith("ch-1", true, undefined);
    expect(onClose).toHaveBeenCalled();
    expect(
      await screen.findByText("Chidi Nwosu's promotion is on their record"),
    ).toBeInTheDocument();
  });
});

describe("marking a payment as paid", () => {
  it("does not take a day that has not come", async () => {
    render(
      <RecordPaidDialog
        batchId="b1"
        amountKobo={500_000}
        people="2 people"
        onClose={vi.fn()}
        onRecorded={vi.fn()}
      />,
    );
    const day = screen.getByLabelText("Date the bank paid");
    fireEvent.change(day, { target: { value: "2027-01-05" } });
    await userEvent.click(screen.getByRole("button", { name: "Mark as paid" }));
    expect(screen.getByText(/That day has not come yet/)).toBeInTheDocument();
    expect(mocks.markPaid).not.toHaveBeenCalled();

    mocks.markPaid.mockResolvedValue({
      reference: "PAY-1",
      totalKobo: 500_000,
      settled: 2,
    });
    fireEvent.change(day, { target: { value: "2026-12-22" } });
    expect(screen.queryByText(/That day has not come yet/)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Mark as paid" }));
    expect(mocks.markPaid).toHaveBeenCalledWith("b1", { paidOn: "2026-12-22" });
  });
});

describe("the list of people to invite", () => {
  it("leaves out anybody an invitation would be refused for", async () => {
    const person = (id: string, firstName: string, over: object = {}) => ({
      id,
      firstName,
      lastName: "Bello",
      jobTitle: "Analyst",
      email: `${firstName}@example.com`,
      canLogin: true,
      access: { state: "NONE" },
      ...over,
    });
    mocks.people = [
      person("1", "Ada"),
      person("2", "Nomail", { email: "" }),
      person("3", "Signedin", { access: { state: "ACTIVE" } }),
      person("4", "Nologin", { canLogin: false }),
    ];
    render(
      <SendInviteDialog
        roles={[]}
        held={new Set()}
        pending={[]}
        open
        onClose={vi.fn()}
        onSend={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByLabelText(/^Who/));
    expect(await screen.findByText("Ada Bello")).toBeInTheDocument();
    for (const name of ["Nomail", "Signedin", "Nologin"])
      expect(screen.queryByText(new RegExp(name))).toBeNull();
  });
});

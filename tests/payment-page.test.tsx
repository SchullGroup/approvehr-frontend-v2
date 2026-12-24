/**
 * One payment's own page: who was paid, who was not, and only the buttons this
 * reader can use. The server says what can be done (`batch.can`); nothing here
 * reads it off the status, and nothing says "Paid" over money that has not moved.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { ApiError } from "@/lib/api/client";
import type { ApiBatchDetail, ApiPaymentInstruction } from "@/lib/api/payments";

const state = vi.hoisted(() => ({
  batch: null as unknown,
  permissions: new Set<string>(),
  connected: false,
}));
const acts = vi.hoisted(() => ({
  check: vi.fn(),
  approve: vi.fn(),
  release: vi.fn(),
  sendAgain: vi.fn(),
  cancel: vi.fn(),
  downloadFile: vi.fn(),
  markPaid: vi.fn(),
  createBatch: vi.fn(),
}));
const update = vi.hoisted(() => vi.fn());
const push = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, back: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/payroll/payments/b1",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/permissions", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/permissions")>()),
  usePermissions: () => ({
    can: (permission: string) => state.permissions.has(permission),
    loading: false,
    permissions: state.permissions,
  }),
  useCan: (permission: string) => state.permissions.has(permission),
}));
vi.mock("@/lib/store/session", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/store/session")>()),
  useOrgTimezone: () => "Africa/Lagos",
}));
vi.mock("@/lib/store/payments", async (importActual) => {
  const actions = { ...acts, live: true };
  const connected = { provider: { connected: true } };
  const none = { provider: { connected: false } };
  return {
    ...(await importActual<typeof import("@/lib/store/payments")>()),
    usePaymentBatch: () => ({
      batch: state.batch,
      loading: false,
      error: null,
      live: true,
    }),
    usePaymentsSummary: () => ({ summary: state.connected ? connected : none }),
    usePaymentActions: () => actions,
  };
});
vi.mock("@/lib/store/employees-api", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/store/employees-api")>()),
  useEmployee: () => ({
    employee: { bankName: "Access Bank", bankAccount: "0100000001" },
    loading: false,
  }),
  useEmployeeMutations: () => ({ update }),
}));
vi.mock("@/components/payments/account-verification", () => ({
  AccountVerificationHint: () => null,
}));
vi.mock("@/components/ui", async (importActual) => ({
  ...(await importActual<typeof import("@/components/ui")>()),
  useToast: () => ({ push: vi.fn() }),
}));

import { BatchDetailScreen } from "@/app/(app)/payroll/payments/[id]/batch-detail-screen";
import {
  groupPeople,
  whoLine,
} from "@/app/(app)/payroll/payments/[id]/payment-copy";

const person = (
  id: string,
  payeeName: string,
  over: Partial<ApiPaymentInstruction> = {},
): ApiPaymentInstruction => ({
  id,
  employeeId: `e-${id}`,
  payslipId: null,
  payeeName,
  bankName: "Access Bank",
  accountNumberMasked: "******0001",
  accountNumber: "0100000001",
  accountNumberOk: true,
  bankCode: "044",
  amountKobo: 50_000_050,
  narration: null,
  status: "SETTLED",
  failureReason: null,
  settledAt: null,
  ...over,
});

const NOTHING = {
  check: false,
  approve: false,
  submit: false,
  cancel: false,
  downloadFile: false,
};

function batch(over: Partial<ApiBatchDetail> = {}): ApiBatchDetail {
  const instructions = over.instructions ?? [
    person("1", "Ada Obi"),
    person("2", "Bola Ade"),
  ];
  const total = instructions.reduce((sum, row) => sum + row.amountKobo, 0);
  return {
    id: "b1",
    reference: "PAY-202612-1",
    narration: null,
    status: "COMPLETED",
    payrollRunId: "run1",
    period: "2026-12-01",
    payDate: "2026-12-23",
    sourceAccountId: "a1",
    sourceBankName: "Guaranty Trust Bank",
    sourceAccountName: "Payroll",
    sourceAccountMasked: "******6789",
    expectedTotalKobo: total,
    computedTotalKobo: total,
    itemCount: instructions.length,
    balanced: true,
    approvedById: null,
    approvedByName: null,
    approvedAt: "2026-12-22T10:00:00.000Z",
    submittedAt: null,
    completedAt: null,
    providerRef: null,
    providerName: null,
    failureReason: null,
    createdAt: "2026-12-22T09:00:00.000Z",
    can: NOTHING,
    check: { ok: true, discrepancies: [], instructionTotalKobo: total },
    ...over,
    instructions,
  };
}

const draw = (over: Partial<ApiBatchDetail> = {}) => {
  state.batch = batch(over);
  return render(<BatchDetailScreen id="b1" />);
};
const button = (name: string | RegExp) =>
  screen.queryByRole("button", { name });
const press = (name: string | RegExp) =>
  fireEvent.click(screen.getByRole("button", { name }));
const inDialog = () => within(screen.getByRole("dialog"));

const partPaid: Partial<ApiBatchDetail> = {
  status: "PARTIALLY_SETTLED",
  can: { ...NOTHING, downloadFile: true, markPaid: true },
  canSendAgain: ["2"],
  instructions: [
    person("1", "Ada Obi"),
    person("2", "Bola Ade", {
      status: "FAILED",
      failureReason: "The bank could not find that account number.",
    }),
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  state.connected = false;
  state.permissions = new Set([
    "RUN_PAYROLL",
    "APPROVE_PAYROLL",
    "EDIT_RECORDS",
  ]);
  for (const act of Object.values(acts)) act.mockResolvedValue(undefined);
});

describe("who was paid and who was not", () => {
  it("puts the people who were not paid first, with why", () => {
    draw(partPaid);
    expect(screen.getByText("1 person paid, 1 not paid")).toBeInTheDocument();
    const unpaid = screen.getByRole("table", { name: "Not paid (1)" });
    expect(within(unpaid).getByText("Bola Ade")).toBeInTheDocument();
    expect(
      within(unpaid).getAllByText(
        "The bank could not find that account number.",
      ).length,
    ).toBeGreaterThan(0);
    const paid = screen.getByRole("table", { name: "Paid (1)" });
    expect(within(paid).getByText("Ada Obi")).toBeInTheDocument();
    expect(within(paid).queryByText("Bola Ade")).toBeNull();
  });

  it("writes the amounts in full, with the kobo", () => {
    draw(partPaid);
    expect(screen.getAllByText("₦500,000.50").length).toBe(2);
  });

  it("does not call an approved payment paid", () => {
    draw({
      status: "APPROVED",
      can: { ...NOTHING, submit: true, downloadFile: true },
      instructions: [person("1", "Ada Obi", { status: "PENDING" })],
    });
    expect(screen.getByText("Approved, not paid")).toBeInTheDocument();
    expect(screen.queryByText("Paid")).toBeNull();
  });

  it("counts somebody whose money came back as not paid", () => {
    const back = batch({
      status: "PARTIALLY_SETTLED",
      instructions: [
        person("1", "Ada Obi"),
        person("2", "Bola Ade", { status: "REVERSED" }),
        person("3", "Chi Eze", { status: "SUBMITTED" }),
      ],
    });
    expect(whoLine(back)).toBe("1 person paid, 1 not paid, 1 waiting");
    expect(groupPeople(back).map((group) => group.rows.length)).toEqual([
      1, 1, 1,
    ]);
  });
});

describe("only buttons that can work", () => {
  const approved: Partial<ApiBatchDetail> = {
    status: "APPROVED",
    can: { ...NOTHING, submit: true, cancel: true, downloadFile: true },
    instructions: [person("1", "Ada Obi", { status: "PENDING" })],
  };

  it("sends money only with a bank connected and the right to approve", () => {
    const { unmount } = draw(approved);
    expect(button("Pay 1 person")).toBeNull();
    expect(button("Download payment file")).toBeInTheDocument();
    unmount();

    state.connected = true;
    const second = draw(approved);
    expect(button("Pay 1 person")).toBeInTheDocument();
    second.unmount();

    state.permissions = new Set(["RUN_PAYROLL"]);
    draw(approved);
    expect(button("Pay 1 person")).toBeNull();
    expect(button("Mark as paid")).toBeNull();
  });

  it("sending takes a second press that repeats the amount and the account", async () => {
    state.connected = true;
    draw(approved);
    press("Pay 1 person");
    expect(acts.release).not.toHaveBeenCalled();
    expect(
      inDialog().getByText("Pay ₦500,000.50 to 1 person?"),
    ).toBeInTheDocument();
    expect(
      inDialog().getByText(/Guaranty Trust Bank \*{6}6789/),
    ).toBeInTheDocument();
    expect(inDialog().getByText(/cannot be undone/)).toBeInTheDocument();
    fireEvent.click(
      inDialog().getByRole("button", { name: "Pay ₦500,000.50" }),
    );
    await waitFor(() => expect(acts.release).toHaveBeenCalledWith("b1"));
  });

  it("offers the bank file only to somebody who runs payroll", () => {
    state.permissions = new Set(["APPROVE_PAYROLL"]);
    draw(approved);
    expect(button("Download payment file")).toBeNull();
    expect(button("Mark as paid")).toBeInTheDocument();
  });

  it("approving repeats the amount and says whose name goes on it", async () => {
    draw({
      status: "AWAITING_APPROVAL",
      approvedAt: null,
      can: { ...NOTHING, check: true, approve: true, cancel: true },
      instructions: [person("1", "Ada Obi", { status: "PENDING" })],
    });
    press("Approve payment");
    expect(acts.approve).not.toHaveBeenCalled();
    expect(
      inDialog().getByText("Your name goes on this approval."),
    ).toBeInTheDocument();
    fireEvent.click(
      inDialog().getByRole("button", { name: "Approve ₦500,000.50" }),
    );
    await waitFor(() => expect(acts.approve).toHaveBeenCalledWith("b1"));
  });

  it("has no way to approve a payment that does not add up", () => {
    draw({
      status: "DRAFT",
      approvedAt: null,
      can: { ...NOTHING, check: true, approve: true, cancel: true },
      check: {
        ok: false,
        instructionTotalKobo: 50_000_050,
        discrepancies: [
          {
            code: "total_does_not_match_run",
            severity: "BLOCKER",
            message: "The payroll run says ₦1.00 but this comes to ₦2.00.",
          },
        ],
      },
      instructions: [person("1", "Ada Obi", { status: "PENDING" })],
    });
    expect(button("Approve payment")).toBeNull();
    expect(button("Prepare it again")).toBeInTheDocument();
    expect(screen.getByText("Cannot be paid yet")).toBeInTheDocument();
  });

  it("lets somebody who only runs payroll send it for approval", async () => {
    state.permissions = new Set(["RUN_PAYROLL"]);
    draw({
      status: "DRAFT",
      approvedAt: null,
      can: { ...NOTHING, check: true, approve: true, cancel: true },
      instructions: [person("1", "Ada Obi", { status: "PENDING" })],
    });
    expect(button("Approve payment")).toBeNull();
    press("Send for approval");
    await waitFor(() => expect(acts.check).toHaveBeenCalledWith("b1"));
  });

  it("shows neither to an ordinary employee, and says so quietly", () => {
    state.permissions = new Set();
    draw(partPaid);
    expect(
      screen.getByText("Payments are not part of your access"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Ada Obi")).toBeNull();
  });

  it("stopping needs a reason, and keeps it", async () => {
    draw(approved);
    press("More for this payment");
    fireEvent.click(
      screen.getByRole("menuitem", { name: "Stop this payment" }),
    );
    const stop = inDialog().getByRole("button", { name: "Stop this payment" });
    expect(stop).toBeDisabled();
    fireEvent.change(inDialog().getByLabelText("Why are you stopping it?"), {
      target: { value: "Wrong month" },
    });
    fireEvent.click(stop);
    await waitFor(() =>
      expect(acts.cancel).toHaveBeenCalledWith("b1", "Wrong month"),
    );
  });
});

describe("sorting out a payment that failed", () => {
  const look = async () => {
    press("Sort out 1 payment");
    fireEvent.click(
      inDialog().getByRole("button", { name: "These are right" }),
    );
    await screen.findByRole("button", { name: /^(Send|Done)/ });
  };

  it("corrects their record, then sends only them again, naming the amount and the account", async () => {
    update.mockResolvedValue(undefined);
    acts.sendAgain.mockResolvedValue({
      id: "b1",
      reference: "PAY-202612-1",
      accepted: 1,
      refused: 0,
    });
    draw(partPaid);
    press("Sort out 1 payment");
    fireEvent.change(inDialog().getByLabelText("Account number"), {
      target: { value: "0123456789" },
    });
    fireEvent.click(
      inDialog().getByRole("button", { name: "Save and continue" }),
    );
    await waitFor(() =>
      expect(update).toHaveBeenCalledWith("e-2", {
        bankName: "Access Bank",
        bankAccount: "0123456789",
      }),
    );
    const send = await screen.findByRole("button", {
      name: "Send ₦500,000.50 again",
    });
    expect(
      screen.getByText(/leaves Guaranty Trust Bank \*+6789 for 1 person/),
    ).toBeInTheDocument();
    expect(acts.sendAgain).not.toHaveBeenCalled();
    fireEvent.click(send);
    expect(
      await screen.findByText("Sent again to 1 person"),
    ).toBeInTheDocument();
    expect(acts.sendAgain).toHaveBeenCalledTimes(1);
    expect(acts.sendAgain).toHaveBeenCalledWith("b1", ["2"]);
    expect(acts.cancel).not.toHaveBeenCalled();
    expect(acts.createBatch).not.toHaveBeenCalled();
  });

  it("does not send somebody the bank may already have paid", async () => {
    draw({ ...partPaid, canSendAgain: [] });
    await look();
    expect(
      screen.getByText(/The bank may already have paid Bola Ade/),
    ).toBeInTheDocument();
    expect(button(/^Send/)).toBeNull();
  });

  it("does not send somebody who was skipped", async () => {
    draw(partPaid);
    press("Sort out 1 payment");
    fireEvent.click(inDialog().getByRole("button", { name: "Skip" }));
    expect(await screen.findByText("Nothing changed")).toBeInTheDocument();
    expect(button(/^Send/)).toBeNull();
  });

  it("says so when the bank turns them down a second time", async () => {
    acts.sendAgain.mockResolvedValue({
      id: "b1",
      reference: "PAY-202612-1",
      accepted: 0,
      refused: 1,
    });
    draw(partPaid);
    await look();
    press(/^Send/);
    expect(await screen.findByText("Turned down again")).toBeInTheDocument();
    expect(screen.queryByText(/^Sent again/)).toBeNull();
  });

  it("says the server's own reason and leaves the button there", async () => {
    acts.sendAgain.mockRejectedValue(
      new ApiError(422, "unprocessable", "The wallet is short ₦500,000.50."),
    );
    draw(partPaid);
    await look();
    press(/^Send/);
    expect(
      await screen.findByText("The wallet is short ₦500,000.50."),
    ).toBeInTheDocument();
    expect(button(/^Send/)).toBeInTheDocument();
  });

  it("asks somebody who approves payroll, when this reader does not", async () => {
    state.permissions = new Set(["RUN_PAYROLL", "EDIT_RECORDS"]);
    draw(partPaid);
    await look();
    expect(
      screen.getByText(/Ask somebody who approves payroll to send this again/),
    ).toBeInTheDocument();
    expect(button(/^Send/)).toBeNull();
  });

  it("stops one nobody was paid from and prepares it again, in that order", async () => {
    acts.createBatch.mockResolvedValue("b2");
    draw({
      status: "FAILED",
      can: { ...NOTHING, cancel: true, downloadFile: true },
      instructions: [person("2", "Bola Ade", { status: "FAILED" })],
    });
    press("Sort out 1 payment");
    fireEvent.click(
      inDialog().getByRole("button", { name: "These are right" }),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Prepare it again" }),
    );
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith("/payroll/payments/b2"),
    );
    expect(update).not.toHaveBeenCalled();
    expect(acts.createBatch).toHaveBeenCalledWith("run1");
    expect(acts.cancel.mock.invocationCallOrder[0]!).toBeLessThan(
      acts.createBatch.mock.invocationCallOrder[0]!,
    );
  });

  it("is not offered to somebody who cannot change records", () => {
    state.permissions = new Set(["APPROVE_PAYROLL"]);
    draw(partPaid);
    expect(button(/Sort out/)).toBeNull();
    expect(
      screen.getByText(/has to correct their bank details/),
    ).toBeInTheDocument();
  });
});

describe("paying the rest from a bank", () => {
  const more = (name: string | RegExp) => {
    press("More for this payment");
    return screen.getByRole("menuitem", { name });
  };

  it("offers a file of only the unpaid, then marks only them as paid", async () => {
    acts.downloadFile.mockResolvedValue({ filename: "rest.csv", csv: "" });
    draw(partPaid);
    fireEvent.click(more("Payment file for 1 person"));
    await waitFor(() => expect(acts.downloadFile).toHaveBeenCalledWith("b1"));
    fireEvent.click(
      await screen.findByRole("button", { name: "Mark as paid" }),
    );
    expect(inDialog().getByText("₦500,000.50 to 1 person")).toBeInTheDocument();
  });

  it("cannot be marked as paid by somebody who only runs payroll", () => {
    state.permissions = new Set(["RUN_PAYROLL", "EDIT_RECORDS"]);
    draw(partPaid);
    press("More for this payment");
    expect(
      screen.queryByRole("menuitem", { name: "Mark the rest as paid" }),
    ).toBeNull();
  });
});

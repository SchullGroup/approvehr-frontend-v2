import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { ToastProvider } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import type { ApiLoanDetail, ApiRepayment } from "@/lib/api/loans";

/**
 * Recording a payment that is bigger than the month it is taken against.
 *
 * The dialog takes up to what the loan still owes from that month on, says which
 * months the money clears as it is typed (the same split the API makes), and
 * refuses more than the loan owes before anything is sent. When the server
 * disagrees, its own words still show. Nothing announces it afterwards: the
 * month it cleared says so on the page behind.
 *
 * The loan below is ₦50,000 over three months, the shape of the figure that
 * prompted this: ₦16,666.66, ₦16,666.66 and ₦16,666.68.
 */

const session = vi.hoisted(() => ({
  isConnected: true,
  timeZone: "Africa/Lagos",
}));

vi.mock("@/lib/store/session", async (original) => ({
  ...(await original<typeof import("@/lib/store/session")>()),
  useSession: () => ({
    employeeId: "e1",
    isConnected: session.isConnected,
    organization: { timezone: session.timeZone },
  }),
  useOrgTimezone: () => session.timeZone,
}));

const pay = vi.fn();
const undoPayment = vi.fn();
const loanOnScreen = vi.hoisted(() => ({ current: null as unknown }));

vi.mock("@/lib/store/loans", async (original) => ({
  ...(await original<typeof import("@/lib/store/loans")>()),
  useLoanActions: () => ({ pay, undoPayment }),
  useLoan: () => ({
    loan: loanOnScreen.current,
    loading: false,
    error: null,
  }),
}));

vi.mock("@/lib/store/pay-components", async (original) => ({
  ...(await original<typeof import("@/lib/store/pay-components")>()),
  usePayPreview: () => ({ data: null, available: false, loading: false }),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/payroll/loans/loan-3",
  useRouter: () => ({ push: vi.fn(), back: vi.fn() }),
}));

vi.mock("@/lib/permissions", async (original) => ({
  ...(await original<typeof import("@/lib/permissions")>()),
  usePermissions: () => ({ can: () => true }),
}));

const { PayInstalmentModal } =
  await import("@/app/(app)/payroll/loans/decisions");
const { LoanDetailScreen } =
  await import("@/app/(app)/payroll/loans/[id]/loan-detail-screen");

const row = (
  over: Partial<ApiRepayment> & { sequence: number },
): ApiRepayment => {
  const amountKobo = over.sequence === 3 ? 1_666_668 : 1_666_666;
  return {
    id: `r${over.sequence}`,
    dueDate: `2026-${String(9 + over.sequence).padStart(2, "0")}-01`,
    amountKobo,
    paidAmountKobo: 0,
    remainingKobo: amountKobo,
    status: "SCHEDULED",
    paidAt: null,
    payslipId: null,
    note: null,
    ...over,
  };
};

const loanWith = (schedule: ApiRepayment[]): ApiLoanDetail =>
  ({
    id: "loan-3",
    employeeId: "e2",
    employeeName: "Chidi Nwosu",
    employeeNo: "AHR-2",
    jobTitle: "Engineer",
    principalKobo: 5_000_000,
    interestRate: 0,
    interestKobo: 0,
    totalRepayableKobo: 5_000_000,
    termMonths: 3,
    monthlyRepaymentKobo: 1_666_666,
    outstandingKobo: schedule.reduce((t, r) => t + r.remainingKobo, 0),
    status: "ACTIVE",
    reason: null,
    startPeriod: "2026-10-01",
    decidedById: null,
    decidedByName: null,
    decidedAt: null,
    declinedReason: null,
    completedAt: null,
    createdAt: "2026-10-01T10:00:00.000Z",
    schedule,
    progress: {
      instalmentsTotal: schedule.length,
      instalmentsSettled: schedule.filter(
        (r) => r.status === "PAID" || r.status === "WAIVED",
      ).length,
      scheduledKobo: schedule.reduce((t, r) => t + r.amountKobo, 0),
      paidKobo: schedule.reduce((t, r) => t + r.paidAmountKobo, 0),
      waivedKobo: 0,
      remainingKobo: schedule.reduce((t, r) => t + r.remainingKobo, 0),
      nextDueDate: "2026-10-01",
      nextDueKobo: 1_666_666,
    },
  }) as ApiLoanDetail;

const fresh = () =>
  loanWith([row({ sequence: 1 }), row({ sequence: 2 }), row({ sequence: 3 })]);

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

beforeEach(() => {
  pay.mockReset();
  undoPayment.mockReset();
  session.isConnected = true;
});

function renderPay(loan: ApiLoanDetail, sequence: number) {
  const repayment = loan.schedule.find((r) => r.sequence === sequence)!;
  const onClose = vi.fn();
  const onDone = vi.fn();
  render(
    <ToastProvider>
      <PayInstalmentModal
        loan={loan}
        repayment={repayment}
        onClose={onClose}
        onDone={onDone}
      />
    </ToastProvider>,
  );
  return { onClose, onDone };
}

const amountField = () => screen.getByLabelText(/Amount paid/);
const typeAmount = (value: string) =>
  fireEvent.change(amountField(), { target: { value } });
const recordButton = () =>
  screen.getByRole("button", { name: "Record payment" });

describe("the record-a-payment dialog", () => {
  it("says what is due for the month and what is left in all, and fills in the month", () => {
    renderPay(fresh(), 1);
    expect(
      screen.getByText(
        "₦16,666.66 is due for October 2026. ₦50,000.00 left to pay in all.",
      ),
    ).toBeVisible();
    expect(amountField()).toHaveValue("16,666.66");
    expect(screen.queryByRole("status")).toBeNull();
    expect(recordButton()).toBeEnabled();
  });

  it("says which months the money clears once it is more than this one", () => {
    renderPay(fresh(), 1);
    typeAmount("20000");
    expect(screen.getByRole("status")).toHaveTextContent(
      "₦16,666.66 clears October 2026, ₦3,333.34 goes to November 2026.",
    );
    expect(recordButton()).toBeEnabled();

    /* Back under this month's balance, and the line goes. */
    typeAmount("5000");
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("counts only what is still owing: a paid month after this one is skipped", () => {
    const loan = loanWith([
      row({ sequence: 1 }),
      row({
        sequence: 2,
        status: "PAID",
        paidAmountKobo: 1_666_666,
        remainingKobo: 0,
      }),
      row({ sequence: 3 }),
    ]);
    renderPay(loan, 1);
    typeAmount("20000");
    expect(screen.getByRole("status")).toHaveTextContent(
      "₦16,666.66 clears October 2026, ₦3,333.34 goes to December 2026.",
    );
  });

  it("refuses more than is left, naming what is, and sends nothing", () => {
    renderPay(fresh(), 1);
    typeAmount("50000.01");

    expect(screen.getByText("Only ₦50,000.00 is left to pay.")).toBeVisible();
    expect(recordButton()).toBeDisabled();
    fireEvent.click(recordButton());
    expect(pay).not.toHaveBeenCalled();
    expect(screen.queryByRole("status")).toBeNull();

    /* Exactly the lot is fine. */
    typeAmount("50000");
    expect(recordButton()).toBeEnabled();
  });

  it("counts from the month chosen, not from the first", () => {
    renderPay(fresh(), 2);
    typeAmount("33333.35");
    expect(screen.getByText("Only ₦33,333.34 is left to pay.")).toBeVisible();
  });

  it("sends the amount as kobo, closes, and leaves the page to say it", async () => {
    pay.mockResolvedValue(fresh());
    const { onDone, onClose } = renderPay(fresh(), 1);
    typeAmount("20000");
    fireEvent.click(recordButton());

    await waitFor(() => expect(pay).toHaveBeenCalledOnce());
    /* Money they have already handed over, so payroll must not take it as well. */
    expect(pay).toHaveBeenCalledWith("loan-3", 1, {
      amountKobo: 2_000_000,
      outsidePayroll: true,
    });
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(onClose).toHaveBeenCalled();
    expect(screen.queryByText(/recorded/)).toBeNull();
  });

  it("still shows the server's own words when the server disagrees", async () => {
    pay.mockRejectedValue(
      new ApiError(422, "unprocessable", "Only ₦1.00 is left to pay."),
    );
    const { onClose } = renderPay(fresh(), 1);
    typeAmount("20000");
    fireEvent.click(recordButton());

    expect(await screen.findByText("Only ₦1.00 is left to pay.")).toBeVisible();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("a part-paid instalment on the loan screen", () => {
  /* The table moves a shortfall onto the month payroll will take it with, so
     which month it is matters. Only the clock is held: React keeps its own. */
  const onDay = (day: string) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(`${day}T09:00:00Z`));
  };
  afterEach(() => {
    vi.useRealTimers();
  });

  /** October's payroll could only take ₦10,000 of ₦16,666.66. */
  const shortOctober = () =>
    loanWith([
      row({
        sequence: 1,
        status: "PARTIAL",
        paidAmountKobo: 1_000_000,
        remainingKobo: 666_666,
        paidAt: "2026-10-25T09:00:00.000Z",
        payslipId: "slip-1",
      }),
      row({ sequence: 2 }),
      row({ sequence: 3 }),
    ]);

  it("moves a short month's remainder into the next month's amount", () => {
    onDay("2026-11-18");
    loanOnScreen.current = shortOctober();
    render(<LoanDetailScreen id="loan-3" />);

    const table = within(screen.getByRole("table"));
    expect(table.getByText("₦23,333.32")).toBeVisible();
    expect(table.getByText("incl. ₦6,666.66 from Oct")).toBeVisible();
    /* October is settled at what was taken. */
    expect(table.getAllByText("₦10,000.00").length).toBeGreaterThan(0);
    /* December is untouched. */
    expect(table.getByText("₦16,666.68")).toBeVisible();
    expect(
      table.getByRole("button", { name: /₦6,666\.66 short\./ }),
    ).toBeVisible();
  });

  it("no longer spells it out in a sentence", () => {
    onDay("2026-11-18");
    loanOnScreen.current = shortOctober();
    render(<LoanDetailScreen id="loan-3" />);

    expect(screen.queryByText(/could not carry the rest/)).toBeNull();
    expect(screen.queryByText(/carries to the next payroll/)).toBeNull();
    expect(screen.queryByText(/came out in/)).toBeNull();
    expect(screen.queryByText(/was paid outside payroll/)).toBeNull();
    expect(screen.queryByText(/is still owing/)).toBeNull();
  });

  it("keeps the schedule's total: the folded amounts still add up to the loan", () => {
    onDay("2026-11-18");
    loanOnScreen.current = shortOctober();
    render(<LoanDetailScreen id="loan-3" />);

    /* The month heads each row, so the amount is its first plain cell. */
    const amountCells = Array.from(
      screen.getByRole("table").querySelectorAll("tbody tr"),
    ).map((tr) => tr.querySelectorAll("td")[0]?.textContent ?? "");
    const kobo = amountCells.map((text) => {
      const figure = /₦([\d,]+\.\d\d)/.exec(text)?.[1];
      return figure ? Math.round(Number(figure.replaceAll(",", "")) * 100) : 0;
    });
    expect(amountCells).toHaveLength(3);
    expect(kobo.reduce((t, n) => t + n, 0)).toBe(5_000_000);
  });

  it("leaves a part-paid instalment in the current month as it is stored", () => {
    // Paid by hand before this month's payroll ran: its remainder comes off this month's pay.
    onDay("2026-10-20");
    loanOnScreen.current = shortOctober();
    render(<LoanDetailScreen id="loan-3" />);

    expect(screen.queryByText(/^incl\./)).toBeNull();
    expect(screen.queryByText("₦23,333.32")).toBeNull();
    expect(screen.getByText("₦6,666.66 left to pay")).toBeVisible();
    expect(screen.queryByRole("button", { name: /short\./ })).toBeNull();
  });

  it("says a part-paid instalment paid outside payroll has a remainder, in four words", () => {
    onDay("2026-11-18");
    loanOnScreen.current = loanWith([
      row({
        sequence: 1,
        status: "PAID",
        paidAmountKobo: 1_666_666,
        remainingKobo: 0,
        paidAt: "2026-10-05T09:00:00.000Z",
      }),
      row({
        sequence: 2,
        status: "PARTIAL",
        paidAmountKobo: 333_334,
        remainingKobo: 1_333_332,
        paidAt: "2026-10-05T09:00:00.000Z",
      }),
      row({ sequence: 3 }),
    ]);
    render(<LoanDetailScreen id="loan-3" />);

    expect(screen.getAllByText("paid outside payroll").length).toBeGreaterThan(
      0,
    );
    expect(screen.getByText("₦13,333.32 left to pay")).toBeVisible();
    expect(screen.queryByText(/The remaining/)).toBeNull();
  });

  it("says the payroll will take money recorded by hand, until that month's payroll is approved without it", () => {
    onDay("2026-11-18");
    const recorded = (payrollClosed: boolean) =>
      loanWith([
        row({
          sequence: 1,
          status: "PAID",
          paidAmountKobo: 1_666_666,
          remainingKobo: 0,
          paidAt: "2026-10-05T09:00:00.000Z",
          handRecordedFor: { period: "2026-10-01", payrollClosed },
        }),
        row({ sequence: 2 }),
        row({ sequence: 3 }),
      ]);

    loanOnScreen.current = recorded(false);
    const first = render(<LoanDetailScreen id="loan-3" />);
    expect(
      screen.getAllByText("comes off the Oct 2026 payslip").length,
    ).toBeGreaterThan(0);
    expect(screen.queryByText("paid outside payroll")).toBeNull();
    first.unmount();

    loanOnScreen.current = recorded(true);
    render(<LoanDetailScreen id="loan-3" />);
    expect(screen.getAllByText("paid outside payroll").length).toBeGreaterThan(
      0,
    );
  });

  it("carries a month nothing was taken in, and says so on that month's row", () => {
    onDay("2026-12-04");
    loanOnScreen.current = loanWith([
      row({
        sequence: 1,
        status: "PAID",
        paidAmountKobo: 1_666_666,
        remainingKobo: 0,
        paidAt: "2026-10-25T09:00:00.000Z",
        payslipId: "slip-1",
      }),
      row({ sequence: 2 }),
      row({ sequence: 3 }),
    ]);
    render(<LoanDetailScreen id="loan-3" />);

    expect(screen.getByText("Moved to Dec")).toBeVisible();
    /* Only December is next: November is not that. */
    expect(screen.getAllByText("Next")).toHaveLength(1);
    /* The table's row, and the figure at the top. */
    expect(screen.getByText("₦33,333.34")).toBeVisible();
    expect(document.body).toHaveTextContent(/₦33,333\.34Left to pay/);
    expect(screen.getByText("incl. ₦16,666.66 from Nov")).toBeVisible();
  });

  it("lets an administrator take a payment recorded by hand back out, with a reason, and never one payroll took", async () => {
    undoPayment.mockResolvedValue(fresh());
    onDay("2026-11-18");
    loanOnScreen.current = loanWith([
      row({
        sequence: 1,
        status: "PAID",
        paidAmountKobo: 1_666_666,
        remainingKobo: 0,
        paidAt: "2026-10-05T09:00:00.000Z",
      }),
      row({
        sequence: 2,
        status: "PAID",
        paidAmountKobo: 1_666_666,
        remainingKobo: 0,
        paidAt: "2026-10-06T09:00:00.000Z",
        payslipId: "slip-1",
      }),
      row({ sequence: 3 }),
    ]);
    render(<LoanDetailScreen id="loan-3" />);

    /* The one a payslip took has nothing to undo, so it has no menu. */
    expect(
      screen.queryByRole("button", { name: "More actions for November 2026" }),
    ).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "More actions for October 2026" }),
    );
    fireEvent.click(screen.getByRole("menuitem", { name: "Undo the payment" }));

    const dialog = await screen.findByRole("dialog");
    const confirm = within(dialog).getByRole("button", {
      name: "Undo the payment",
    });
    expect(confirm).toBeDisabled();
    fireEvent.change(within(dialog).getByRole("textbox"), {
      target: { value: "Recorded in two pieces" },
    });
    fireEvent.click(confirm);

    await waitFor(() =>
      expect(undoPayment).toHaveBeenCalledWith(
        "loan-3",
        1,
        "Recorded in two pieces",
      ),
    );
  });

  it("keeps a part-paid month's actions behind its dots", () => {
    onDay("2026-11-18");
    loanOnScreen.current = shortOctober();
    render(<LoanDetailScreen id="loan-3" />);

    fireEvent.click(
      screen.getByRole("button", { name: "More actions for October 2026" }),
    );
    expect(
      screen.getAllByRole("menuitem").map((item) => item.textContent),
    ).toEqual(["Record a payment", "Write off"]);
  });
});

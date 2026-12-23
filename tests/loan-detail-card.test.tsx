import { fireEvent, render, screen, within } from "@testing-library/react";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { ApiError } from "@/lib/api/client";
import type { ApiLoanDetail, ApiRepayment } from "@/lib/api/loans";
import { addMonths } from "@/lib/loans/schedule";

/**
 * One loan's page: a card that is the loan in its own state, one step beside its
 * name, the rare things behind the dots, and the months under it.
 *
 * The loan below is ₦720,000 over nine months, ₦80,000 a month, with the first
 * month taken.
 */

const session = vi.hoisted(() => ({
  isConnected: true,
  timeZone: "Africa/Lagos",
  employeeId: "e1",
}));

vi.mock("@/lib/store/session", async (original) => ({
  ...(await original<typeof import("@/lib/store/session")>()),
  useSession: () => ({
    employeeId: session.employeeId,
    isConnected: session.isConnected,
    organization: { timezone: session.timeZone },
  }),
  useOrgTimezone: () => session.timeZone,
}));

const loanOnScreen = vi.hoisted(() => ({ current: null as unknown }));
const cancelLoan = vi.hoisted(() => vi.fn());
const approveLoan = vi.hoisted(() => vi.fn());
const pay = vi.hoisted(() => ({ netKobo: null as number | null }));

vi.mock("@/lib/store/loans", async (original) => ({
  ...(await original<typeof import("@/lib/store/loans")>()),
  useLoanActions: () => ({
    approve: approveLoan,
    pay: vi.fn(),
    waive: vi.fn(),
    cancel: cancelLoan,
  }),
  useLoan: () => ({
    loan: loanOnScreen.current,
    loading: false,
    error: null,
    live: true,
  }),
}));

vi.mock("@/lib/store/pay-components", async (original) => ({
  ...(await original<typeof import("@/lib/store/pay-components")>()),
  usePayPreview: () => ({
    data: pay.netKobo === null ? null : { payslip: { netKobo: pay.netKobo } },
    available: pay.netKobo !== null,
    loading: false,
  }),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/payroll/loans/loan-7",
  useRouter: () => ({ push: vi.fn(), back: vi.fn() }),
}));

vi.mock("@/lib/permissions", async (original) => ({
  ...(await original<typeof import("@/lib/permissions")>()),
  usePermissions: () => ({ can: () => true }),
}));

const { LoanDetailScreen } =
  await import("@/app/(app)/payroll/loans/[id]/loan-detail-screen");

const INSTALMENT = 8_000_000;

const repayment = (
  sequence: number,
  over: Partial<ApiRepayment> = {},
): ApiRepayment => ({
  id: `r${sequence}`,
  sequence,
  dueDate: addMonths("2026-10-01", sequence - 1),
  amountKobo: INSTALMENT,
  paidAmountKobo: 0,
  remainingKobo: INSTALMENT,
  status: "SCHEDULED",
  paidAt: null,
  payslipId: null,
  note: null,
  ...over,
});

const firstPaid = repayment(1, {
  status: "PAID",
  paidAmountKobo: INSTALMENT,
  remainingKobo: 0,
  paidAt: "2026-10-25T09:00:00.000Z",
  payslipId: "slip-1",
});

const running = (over: Partial<ApiLoanDetail> = {}): ApiLoanDetail => {
  const schedule = [
    firstPaid,
    ...[2, 3, 4, 5, 6, 7, 8, 9].map((n) => repayment(n)),
  ];
  return {
    id: "loan-7",
    employeeId: "e2",
    employeeName: "Kenedy Obasi",
    employeeNo: "CRF-0042",
    jobTitle: "Driver",
    principalKobo: 72_000_000,
    interestRate: 0,
    interestKobo: 0,
    totalRepayableKobo: 72_000_000,
    termMonths: 9,
    monthlyRepaymentKobo: INSTALMENT,
    outstandingKobo: 64_000_000,
    status: "ACTIVE",
    reason: "HOUSE RENT",
    startPeriod: "2026-10-01",
    decidedById: "u1",
    decidedByName: "Folake Adeyemi",
    decidedAt: "2026-09-28T10:00:00.000Z",
    declinedReason: null,
    completedAt: null,
    createdAt: "2026-09-27T10:00:00.000Z",
    schedule,
    progress: {
      instalmentsTotal: 9,
      instalmentsSettled: 1,
      scheduledKobo: 72_000_000,
      paidKobo: INSTALMENT,
      waivedKobo: 0,
      remainingKobo: 64_000_000,
      nextDueDate: "2026-11-01",
      nextDueKobo: INSTALMENT,
    },
    ...over,
  } as ApiLoanDetail;
};

const pending = (over: Partial<ApiLoanDetail> = {}): ApiLoanDetail =>
  running({
    status: "PENDING",
    startPeriod: null,
    decidedById: null,
    decidedByName: null,
    decidedAt: null,
    outstandingKobo: 72_000_000,
    schedule: [],
    progress: {
      instalmentsTotal: 0,
      instalmentsSettled: 0,
      scheduledKobo: 0,
      paidKobo: 0,
      waivedKobo: 0,
      remainingKobo: 0,
      nextDueDate: null,
      nextDueKobo: 0,
    },
    ...over,
  });

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

beforeEach(() => {
  session.isConnected = true;
  session.employeeId = "e1";
  pay.netKobo = null;
  approveLoan.mockReset();
  cancelLoan.mockReset();
  /* Only the clock: React keeps its own scheduling. */
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-18T09:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

const card = (name: string) => within(screen.getByRole("region", { name }));
const show = (loan: ApiLoanDetail) => {
  loanOnScreen.current = loan;
  return render(<LoanDetailScreen id="loan-7" />);
};
const openMenu = (label = "More actions for this loan") => {
  fireEvent.click(screen.getByRole("button", { name: label }));
  return screen.getAllByRole("menuitem").map((item) => item.textContent);
};

describe("a loan being repaid", () => {
  it("says what is left, what comes off a month, when it ends and how far along", () => {
    show(running());
    const left = card("Left to pay");

    expect(left.getByText("₦640,000.00")).toBeVisible();
    expect(left.getByText("₦720,000.00 borrowed")).toBeVisible();
    expect(left.getByText("₦80,000.00 a month")).toBeVisible();
    expect(left.getByText("Ends June 2027")).toBeVisible();
    expect(left.getByText("₦80,000.00 of ₦720,000.00 paid")).toBeVisible();
    expect(left.getByRole("progressbar")).toHaveAttribute(
      "aria-valuenow",
      "11",
    );
    expect(left.getByText(/HOUSE RENT/)).toBeVisible();
  });

  it("names the person, and who approved it under the months", () => {
    show(running());

    expect(
      screen.getByRole("heading", { level: 1, name: "Kenedy Obasi" }),
    ).toBeVisible();
    expect(screen.getByText("CRF-0042 · Driver")).toBeVisible();
    expect(
      screen.getByText("Approved by Folake Adeyemi on 28 September 2026"),
    ).toBeVisible();
  });

  it("has one button, and the rare things behind the dots", () => {
    show(running());

    expect(
      screen.getAllByRole("button", { name: "Record a payment" }),
    ).toHaveLength(1);
    /* One month has been taken, so the first deduction cannot move any more. */
    expect(openMenu()).toEqual(["Spread over months", "Cancel loan"]);
  });

  it("offers to move the first deduction only while nothing has come off", () => {
    show(
      running({
        schedule: [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => repayment(n)),
      }),
    );

    expect(openMenu()).toContain("Change first deduction");
  });

  it("names interest, and anything written off, only when there is some", () => {
    const base = running();
    const { unmount } = show(
      running({
        interestRate: 0.05,
        interestKobo: 2_700_000,
        progress: { ...base.progress, waivedKobo: 500_000 },
      }),
    );
    expect(
      card("Left to pay").getByText("₦27,000.00 interest (5.00% a year)"),
    ).toBeVisible();
    expect(
      card("Left to pay").getByText("₦5,000.00 written off"),
    ).toBeVisible();
    unmount();

    show(running());
    expect(screen.queryByText(/interest/)).toBeNull();
    expect(screen.queryByText(/written off/)).toBeNull();
  });

  it("shows the person their own with nothing to press", () => {
    session.employeeId = "e2";
    show(running());

    expect(
      screen.getByRole("heading", { level: 1, name: "Your loan" }),
    ).toBeVisible();
    expect(screen.queryByRole("menuitem", { name: "Cancel loan" })).toBeNull();
  });
});

describe("the months", () => {
  it("are the month, the amount and where it stands, with no column that repeats another", () => {
    show(running());
    const table = within(screen.getByRole("table"));

    expect(
      table.getAllByRole("columnheader").map((h) => h.textContent),
    ).toEqual(["Month", "Amount", "Status", "Actions"]);
    const rows = table.getAllByRole("row").slice(1);
    expect(rows).toHaveLength(9);
    expect(rows[0]).toHaveTextContent("Oct 2026");
    expect(rows[0]).toHaveTextContent("Paid");
    expect(rows[1]).toHaveTextContent("Next");
    /* A later month says nothing: it is simply not yet. */
    expect(rows[2]!.textContent).toBe("Dec 2026₦80,000.00");
    expect(screen.queryByText("taken by payroll")).toBeNull();
  });

  it("show what was paid as well once a month was paid short", () => {
    show(
      running({
        schedule: [
          {
            ...firstPaid,
            status: "PARTIAL",
            paidAmountKobo: 5_000_000,
            remainingKobo: 3_000_000,
          },
          ...[2, 3].map((n) => repayment(n)),
        ],
      }),
    );

    expect(screen.getByRole("columnheader", { name: "Paid" })).toBeVisible();
  });
});

describe("the reason", () => {
  it("is on one line, with no control when it is short", () => {
    show(running());

    expect(screen.getByText(/HOUSE RENT/)).toHaveTextContent("For: HOUSE RENT");
    expect(screen.queryByRole("button", { name: /^(More|Less)$/ })).toBeNull();
  });

  it("is folded behind More when it is long, and opens in full", () => {
    show(
      running({
        reason:
          "Balance carried over from the September 2026 payslip (originally ₦800,000), agreed with the employee in writing and approved by the managing director.",
      }),
    );
    const text = screen.getByText(/Balance carried over/);
    expect(text).toHaveClass("line-clamp-1");

    fireEvent.click(screen.getByRole("button", { name: "More" }));
    expect(screen.getByRole("button", { name: "Less" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(text).not.toHaveClass("line-clamp-1");
  });

  it("is not there at all when there is none", () => {
    show(running({ reason: null }));
    expect(screen.queryByText(/^For:/)).toBeNull();
  });
});

describe("a request nobody has decided", () => {
  it("says what is asked for, what it takes a month and what that leaves", () => {
    pay.netKobo = 40_000_000;
    show(pending());
    const asked = card("Asked for");

    expect(asked.getByText("₦720,000.00")).toBeVisible();
    expect(asked.getByText("₦80,000.00 a month")).toBeVisible();
    expect(asked.getByText("November 2026 to July 2027")).toBeVisible();
    expect(
      asked.getByText("Take-home ₦400,000.00 becomes ₦320,000.00"),
    ).toBeVisible();
    expect(asked.queryByRole("progressbar")).toBeNull();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("starts in the month asked for, when that is still to come", () => {
    show(pending({ startPeriod: "2027-01-01" }));

    expect(
      card("Asked for").getByText("January 2027 to September 2027"),
    ).toBeVisible();
  });

  it("is approved in one press, and cannot be pressed twice", async () => {
    approveLoan.mockResolvedValue(running());
    show(pending());
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));

    expect(
      await screen.findByText("Kenedy Obasi's loan is approved"),
    ).toBeVisible();
    /* The page has not asked again yet: the loan on it is still the request. */
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    expect(screen.getByRole("region", { name: "Left to pay" })).toBeVisible();
  });

  it("says why under the buttons when it is refused", async () => {
    approveLoan.mockRejectedValue(
      new ApiError(409, "conflict", "That loan was already declined."),
    );
    show(pending());
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That loan was already declined.",
    );
  });

  it("keeps different terms behind the dots", () => {
    show(pending());

    expect(screen.getByRole("button", { name: "Decline" })).toBeVisible();
    expect(openMenu()).toEqual(["Change the terms"]);
  });

  it("can only be withdrawn by the person who asked", () => {
    session.employeeId = "e2";
    show(pending());

    expect(screen.getByRole("button", { name: "Withdraw" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
  });

  it("counts what they still owe into the monthly figure", () => {
    show(
      pending({
        termMonths: 2,
        principalKobo: 5_000_000,
        totalRepayableKobo: 5_000_000,
        combinesWith: { count: 1, owedKobo: 500_000 },
      }),
    );
    const asked = card("Asked for");

    /* ₦5,000 owed plus ₦50,000 new, over two months. */
    expect(asked.getByText("₦27,500.00 a month")).toBeVisible();
    expect(asked.getByText("Includes ₦5,000.00 they still owe")).toBeVisible();
    expect(screen.queryByText(/combin/i)).toBeNull();
  });
});

describe("a loan that is over", () => {
  it("repaid: says so, with what was borrowed", () => {
    show(
      running({ status: "SETTLED", completedAt: "2027-06-25T09:00:00.000Z" }),
    );
    const done = card("Fully repaid");

    expect(done.getByText("₦720,000.00")).toBeVisible();
    expect(done.getByText("Cleared 25 June 2027")).toBeVisible();
    expect(
      screen.queryByRole("button", { name: /Record a payment|More actions/ }),
    ).toBeNull();
  });

  it("declined: says why, and who said it", () => {
    show(
      running({
        status: "DECLINED",
        schedule: [],
        declinedReason: "Not this quarter.",
      }),
    );

    expect(card("Declined").getByText(/Not this quarter\./)).toHaveTextContent(
      "Not this quarter. Folake Adeyemi on 28 September 2026",
    );
  });

  it("cancelled: is history with its reason, and cannot be cancelled again", () => {
    show(
      running({
        status: "CANCELLED",
        outstandingKobo: 0,
        cancelledAt: "2026-11-26T09:00:00.000Z",
        cancelledReason: "Approved for the wrong person",
      }),
    );

    expect(
      card("Borrowed").getByText(/Approved for the wrong person/),
    ).toHaveTextContent("Cancelled 26 November 2026");
    expect(screen.queryByRole("button", { name: /More actions/ })).toBeNull();
  });

  it("moved into another: points at the one that took it, and never says combined", () => {
    show(
      running({
        status: "CONSOLIDATED",
        outstandingKobo: 0,
        consolidatedIntoId: "loan-9",
        consolidatedAt: "2026-11-20T09:00:00.000Z",
      }),
    );

    expect(
      screen.getByRole("link", { name: "their current loan" }),
    ).toHaveAttribute("href", "/payroll/loans/loan-9");
    expect(document.body.textContent).not.toMatch(/combin|consolidat/i);
  });
});

describe("one person, one loan", () => {
  it("shows a loan that took others in as one loan, with no word of what it was made from", () => {
    show(
      running({
        principalKobo: 5_500_000,
        carriedForwardKobo: 500_000,
        foldedLoans: [{ ...running(), id: "loan-3", reason: "School fees" }],
      }),
    );

    expect(card("Left to pay").getByText("₦55,000.00 borrowed")).toBeVisible();
    expect(document.body.textContent).not.toMatch(/combin|earlier loan/i);
    expect(screen.queryByText("School fees")).toBeNull();
  });
});

describe("cancelling", () => {
  it("needs a reason", async () => {
    cancelLoan.mockResolvedValue(running({ status: "CANCELLED" }));
    show(running());
    openMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: "Cancel loan" }));

    const confirm = screen.getByRole("button", { name: "Cancel the loan" });
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "Approved for the wrong person" },
    });
    fireEvent.click(confirm);

    await vi.waitFor(() =>
      expect(cancelLoan).toHaveBeenCalledWith(
        "loan-7",
        "Approved for the wrong person",
      ),
    );
  });
});

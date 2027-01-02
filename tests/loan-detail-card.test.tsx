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
import { ToastProvider } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import type { ApiLoanDetail, ApiRepayment } from "@/lib/api/loans";
import { addMonths } from "@/lib/loans/schedule";

/**
 * One loan's page: the figure for the state it is in, the few facts that explain
 * it, the months, what happens next down the side, and the rare things behind
 * the dots.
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

/** A fact in the strip, by its label. */
const fact = (label: string): string | null =>
  screen.queryAllByRole("term").find((term) => term.textContent === label)
    ?.nextElementSibling?.textContent ?? null;
/** The steps down the side, each as "label: state" and who or when. */
const steps = (name: string): string[] =>
  within(screen.getByRole("region", { name }))
    .getAllByRole("listitem")
    .map((item) => item.textContent ?? "");
const top = (figure: string, status: string) => {
  const heading = screen.getByRole("heading", { level: 1 });
  const header = heading.parentElement!.parentElement!;
  expect(header).toHaveTextContent(figure);
  expect(header).toHaveTextContent(status);
};
const show = (loan: ApiLoanDetail) => {
  loanOnScreen.current = loan;
  return render(
    <ToastProvider>
      <LoanDetailScreen id="loan-7" />
    </ToastProvider>,
  );
};
const openMenu = (label = "More actions for this loan") => {
  fireEvent.click(screen.getByRole("button", { name: label }));
  return screen.getAllByRole("menuitem").map((item) => item.textContent);
};

describe("a loan being repaid", () => {
  it("says what is left, what comes off a month, when it ends and how far along", () => {
    show(running());

    top("₦640,000.00", "Left to pay");
    expect(fact("Borrowed")).toBe("₦720,000.00");
    expect(fact("Comes off pay")).toBe("₦80,000.00");
    expect(fact("Ends")).toBe("June 2027");
    expect(screen.getByText("₦80,000.00 of ₦720,000.00 paid")).toBeVisible();
    expect(screen.getByRole("progressbar")).toHaveAttribute(
      "aria-valuenow",
      "11",
    );
    expect(screen.getByText(/HOUSE RENT/)).toBeVisible();
  });

  it("names the person, and who approved it", () => {
    show(running());

    expect(
      screen.getByRole("heading", { level: 1, name: "Kenedy Obasi's loan" }),
    ).toBeVisible();
    expect(screen.getByText("CRF-0042")).toBeVisible();
    expect(screen.getByText("Driver")).toBeVisible();
    expect(screen.getByText("Folake Adeyemi, 28 Sep 2026")).toBeVisible();
  });

  it("shows where it has got to", () => {
    show(running());

    expect(steps("Where this is")).toEqual([
      "Asked: Done27 Sep 2026",
      "Approved: DoneFolake Adeyemi, 28 Sep 2026",
      "First deduction: DoneOctober 2026",
      "Next deduction: NowNovember 2026 payroll",
      "Paid off: NextJune 2027",
    ]);
  });

  it("never calls a loan paid off with a month still to come", () => {
    show(
      running({
        schedule: [firstPaid, repayment(2)],
      }),
    );

    expect(steps("Where this is").slice(-2)).toEqual([
      "Last deduction: NowNovember 2026 payroll",
      "Paid off: Next",
    ]);
  });

  it("does not call money handed in a deduction", () => {
    show(
      running({
        schedule: [
          { ...firstPaid, payslipId: null },
          ...[2, 3].map((n) => repayment(n)),
        ],
      }),
    );

    expect(steps("Where this is")[2]).toBe("First payment: DoneOctober 2026");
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
    expect(fact("Interest, 5% a year")).toBe("₦27,000.00");
    expect(fact("Written off")).toBe("₦5,000.00");
    unmount();

    show(running());
    expect(screen.queryByText(/interest/i)).toBeNull();
    expect(screen.queryByText(/written off/i)).toBeNull();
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

    expect(screen.getByText(/HOUSE RENT/)).toHaveTextContent(
      "Reason HOUSE RENT",
    );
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
    expect(screen.queryByText("Reason")).toBeNull();
  });
});

describe("a request nobody has decided", () => {
  it("says what is asked for, what it takes a month and what that leaves", () => {
    pay.netKobo = 40_000_000;
    show(pending());

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Kenedy Obasi's loan request",
      }),
    ).toBeVisible();
    top("₦720,000.00", "Waiting on you");
    expect(fact("Comes off pay")).toBe("₦80,000.00");
    expect(fact("For")).toBe("Nov 2026 to Jul 2027");
    const takeHome = screen.getByRole("heading", { name: "Monthly take-home" })
      .parentElement!.parentElement!;
    expect(takeHome).toHaveTextContent(
      "Now₦400,000.00With this loan₦320,000.00",
    );
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("says so when it would take more than they are paid", () => {
    pay.netKobo = 5_000_000;
    show(pending());

    expect(
      screen.getByText("This takes more than the whole ₦50,000.00."),
    ).toBeVisible();
  });

  it("shows the months approving it would create, down to nothing left", () => {
    show(pending());
    const rows = within(screen.getByRole("table")).getAllByRole("row").slice(1);

    expect(rows).toHaveLength(9);
    expect(rows[0]).toHaveTextContent("₦80,000.00₦640,000.00");
    expect(rows[8]).toHaveTextContent("₦80,000.00₦0.00");
    expect(rows[8]).toHaveTextContent("Jul 2027");
  });

  it("folds a long run of months, and opens them all", () => {
    show(pending({ termMonths: 24, monthlyRepaymentKobo: 3_000_000 }));
    const months = () => screen.getAllByRole("row").length - 1;

    expect(months()).toBe(12);
    fireEvent.click(screen.getByRole("button", { name: "Show all 24 months" }));
    expect(months()).toBe(24);
  });

  it("says what approving it sets going, handing the money over included", () => {
    show(pending());

    expect(steps("What happens")).toEqual([
      "Asked: Done27 Sep 2026",
      "Approve: NowWaiting on you",
      "Pay Kenedy ₦720,000: NextStraight after approval",
      "First deduction: NextNovember 2026 payroll",
      "Paid off: NextJuly 2027",
    ]);
  });

  it("asks nobody to pay out a loan some of which came back already", () => {
    show(pending({ alreadyRepaidKobo: 8_000_000 }));

    expect(steps("What happens").join()).not.toMatch(/Pay Kenedy/);
    expect(fact("Already repaid")).toBe("₦80,000.00");
    expect(fact("To repay")).toBe("₦640,000.00");
  });

  it("starts in the month asked for, when that is still to come", () => {
    show(pending({ startPeriod: "2027-01-01" }));

    expect(fact("For")).toBe("January to September 2027");
  });

  it("is approved in one press, and cannot be pressed twice", async () => {
    approveLoan.mockResolvedValue(running());
    show(pending());
    fireEvent.click(screen.getByRole("button", { name: "Approve loan" }));

    expect(
      await screen.findByText("Kenedy Obasi's loan is approved"),
    ).toBeVisible();
    /* The page has not asked again yet: the loan on it is still the request. */
    expect(screen.queryByRole("button", { name: /Approve/ })).toBeNull();
    top("₦640,000.00", "Left to pay");
    expect(steps("Where this is")[1]).toMatch(/^Approved: Done/);
  });

  it("says why under the buttons when it is refused", async () => {
    approveLoan.mockRejectedValue(
      new ApiError(409, "conflict", "That loan was already declined."),
    );
    show(pending());
    fireEvent.click(screen.getByRole("button", { name: "Approve loan" }));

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
    expect(screen.queryByRole("button", { name: /Approve/ })).toBeNull();
    top("₦720,000.00", "Waiting for approval");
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

    /* ₦5,000 owed plus ₦50,000 new, over two months. */
    expect(fact("Comes off pay")).toBe("₦27,500.00");
    expect(fact("Still owes")).toBe("₦5,000.00");
    expect(fact("New total")).toBe("₦55,000.00");
    expect(screen.queryByText(/combin/i)).toBeNull();
  });
});

describe("a loan that is over", () => {
  it("repaid: says so, with what was borrowed", () => {
    show(
      running({ status: "SETTLED", completedAt: "2027-06-25T09:00:00.000Z" }),
    );

    top("₦720,000.00", "Fully repaid");
    expect(steps("What happened").at(-1)).toBe("Paid off: Done25 Jun 2027");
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

    top("₦720,000.00", "Declined");
    expect(screen.getByText("Not this quarter.")).toBeVisible();
    expect(steps("What happened").at(-1)).toBe(
      "Declined: DoneFolake Adeyemi, 28 Sep 2026",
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

    top("₦720,000.00", "Cancelled");
    expect(screen.getByText("Approved for the wrong person")).toBeVisible();
    expect(steps("What happened").at(-1)).toBe("Cancelled: Done26 Nov 2026");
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
  /* One loan at the top of the page, and what is in it at the foot (30 Dec 2026). From 26 Nov it said
     nothing at all, and nobody could explain a ₦590,000 loan with ₦30,000 of new money in it. */
  it("leads with a loan that took others in as one loan", () => {
    show(
      running({
        principalKobo: 5_500_000,
        carriedForwardKobo: 500_000,
        foldedLoans: [{ ...running(), id: "loan-3", reason: "School fees" }],
      }),
    );

    expect(fact("Borrowed")).toBe("₦55,000.00");
    expect(document.body.textContent).not.toMatch(/combin/i);
    const headings = screen
      .getAllByRole("heading", { level: 2 })
      .map((heading) => heading.textContent);
    expect(headings.at(-1)).toBe("Loans in this one");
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

describe("a loan that took another in", () => {
  const joined = () =>
    running({
      principalKobo: 59_000_000,
      carriedForwardKobo: 56_000_000,
      earlierRepaidKobo: 16_000_000,
      outstandingKobo: 51_000_000,
      reason: "Transport",
      startPeriod: "2026-12-01",
      foldedLoans: [
        {
          ...running(),
          id: "loan-3",
          status: "CONSOLIDATED",
          reason: "Rent",
          repaidKobo: 16_000_000,
        },
      ],
      progress: {
        ...running().progress,
        scheduledKobo: 59_000_000,
        paidKobo: 8_000_000,
        waivedKobo: 0,
        remainingKobo: 51_000_000,
      },
    });

  it("counts what was repaid before it was joined", () => {
    show(joined());
    expect(fact("Borrowed")).toBe("₦750,000.00");
    expect(screen.getByText("₦240,000.00 of ₦750,000.00 paid")).toBeVisible();
  });

  it("says what is inside it, with a way to each loan", () => {
    show(joined());
    const inside = screen.getByText("Loans in this one").closest("section")!;
    const link = within(inside).getByRole("link", { name: "Rent" });
    expect(link).toHaveAttribute("href", "/payroll/loans/loan-3");
    const rows = within(inside)
      .getAllByRole("row")
      .slice(1)
      .map((row) => row.textContent);
    expect(rows[0]).toContain("₦720,000.00");
    expect(rows[0]).toContain("₦160,000.00");
    expect(rows[1]).toContain("Transport");
    expect(rows[1]).toContain("₦30,000.00");
  });

  it("an ordinary loan has no such section", () => {
    show(running());
    expect(screen.queryByText("Loans in this one")).toBeNull();
  });
});

describe("the month a payroll takes next", () => {
  it("is not one whose payroll is already approved", () => {
    show(
      running({
        nextDueMonth: "2026-12-01",
        nextDueKobo: INSTALMENT,
      }),
    );
    const next = screen
      .getAllByRole("row")
      .find((row) => within(row).queryByText("Next"));
    expect(next).toHaveTextContent("Dec 2026");
  });

  it("explains an instalment that took less than it was for", () => {
    const short = repayment(1, {
      ...firstPaid,
      amountKobo: 5_000_000,
      paidAmountKobo: 5_000_000,
      note: "₦30,000.00 of this instalment moved to the end of the loan.",
    });
    show(running({ schedule: [short, repayment(2)] }));
    expect(
      screen.getByRole("button", { name: /moved to the end of the loan/ }),
    ).toBeVisible();
  });
});

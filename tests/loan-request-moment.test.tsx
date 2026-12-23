import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/client";
import type { ApiLoan, ApiLoanDetail } from "@/lib/api/loans";
import { ApprovedLoanCard } from "@/app/(app)/payroll/loans/approved-loan-card";

/**
 * Asking for a loan, and HR adding one.
 *
 * The store is replaced with a canned answer, so what is tested is what the
 * dialog does with the loan the API sent back: it says what was saved, it is not
 * closed until somebody says so, and the screen behind is told straight away.
 * Somebody who may approve loans adds one for a colleague in one step.
 */

const apply = vi.fn();
const approve = vi.fn();
const may = vi.hoisted(() => ({ approve: true }));
/* The loans the person already has. */
const has = vi.hoisted(() => ({ loans: [] as unknown[] }));

vi.mock("@/lib/store/loans", async (original) => ({
  ...(await original<typeof import("@/lib/store/loans")>()),
  useLoanActions: () => ({ apply, approve }),
  useLoanStartMonth: () => "2026-11-01",
  useLoans: () => ({
    loans: has.loans,
    total: has.loans.length,
    loading: false,
    error: null,
  }),
}));

vi.mock("@/lib/store/pay-components", async (original) => ({
  ...(await original<typeof import("@/lib/store/pay-components")>()),
  usePayPreview: () => ({ data: null, available: false, loading: false }),
}));

vi.mock("@/lib/permissions", async (original) => ({
  ...(await original<typeof import("@/lib/permissions")>()),
  usePermissions: () => ({ can: () => may.approve }),
}));

vi.mock("@/lib/store/employees-api", async (original) => ({
  ...(await original<typeof import("@/lib/store/employees-api")>()),
  useEmployeeSearch: () => ({
    options: [{ value: "e2", label: "Ngozi Eze", hint: "Accountant" }],
    pending: false,
    failed: false,
    more: false,
    search: vi.fn(),
    retry: vi.fn(),
  }),
}));

const { ApplyLoanModal } = await import("@/app/(app)/payroll/loans/apply-loan");

const saved = (over: Partial<ApiLoanDetail> = {}): ApiLoanDetail =>
  ({
    id: "loan-9",
    employeeId: "e1",
    employeeName: "Chidi Nwosu",
    employeeNo: "AHR-1",
    jobTitle: "Engineer",
    principalKobo: 30_000_000,
    interestRate: 0,
    interestKobo: 0,
    totalRepayableKobo: 30_000_000,
    termMonths: 6,
    monthlyRepaymentKobo: 5_000_000,
    outstandingKobo: 30_000_000,
    status: "PENDING",
    reason: null,
    startPeriod: null,
    decidedById: null,
    decidedByName: null,
    decidedAt: null,
    declinedReason: null,
    completedAt: null,
    createdAt: "2026-10-09T10:00:00.000Z",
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
  }) as ApiLoanDetail;

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

beforeEach(() => {
  apply.mockReset();
  approve.mockReset();
  may.approve = true;
  has.loans = [];
});

function renderModal() {
  const onClose = vi.fn();
  const onApplied = vi.fn();
  render(
    <ApplyLoanModal
      onClose={onClose}
      onApplied={onApplied}
      forEmployeeId="e1"
    />,
  );
  fireEvent.change(screen.getByPlaceholderText("500,000"), {
    target: { value: "300000" },
  });
  return { onClose, onApplied };
}

describe("asking for your own", () => {
  it("ends in what was sent, with a way to the loan", async () => {
    apply.mockResolvedValue(saved());
    const { onClose, onApplied } = renderModal();
    fireEvent.click(screen.getByRole("button", { name: "Send for approval" }));

    expect(
      await screen.findByRole("heading", { name: "Sent for approval" }),
    ).toBeInTheDocument();
    expect(screen.getByText("₦300,000.00")).toBeInTheDocument();
    expect(
      screen.getByText("₦50,000.00 a month from November 2026, for 6 months"),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See the loan" })).toHaveAttribute(
      "href",
      "/payroll/loans/loan-9",
    );
    /* Nobody approves their own, whatever else they may do. */
    expect(approve).not.toHaveBeenCalled();
    /* The page behind knows at once; the dialog waits to be closed. */
    expect(onApplied).toHaveBeenCalledWith(
      expect.objectContaining({ id: "loan-9" }),
    );
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("reads the figures from the loan the API sent back, not the form", async () => {
    apply.mockResolvedValue(
      saved({ principalKobo: 20_000_000, monthlyRepaymentKobo: 3_333_333 }),
    );
    renderModal();
    fireEvent.click(screen.getByRole("button", { name: "Send for approval" }));

    expect(await screen.findByText("₦200,000.00")).toBeInTheDocument();
    expect(
      screen.getByText("₦33,333.33 a month from November 2026, for 6 months"),
    ).toBeInTheDocument();
  });

  it("keeps the form when the API refuses", async () => {
    apply.mockRejectedValue(
      new ApiError(400, "bad_request", "Some fields are not valid."),
    );
    renderModal();
    fireEvent.click(screen.getByRole("button", { name: "Send for approval" }));

    expect(
      await screen.findByText("Some fields are not valid."),
    ).toBeInTheDocument();
    expect(screen.getByPlaceholderText("500,000")).toBeInTheDocument();
  });

  it("does not offer interest, or part of it already repaid: those are HR's", () => {
    renderModal();
    expect(screen.queryByText(/interest/i)).toBeNull();
    expect(screen.queryByText(/Who is it for/)).toBeNull();
  });

  it("puts the commas in once the amount is typed", () => {
    renderModal();
    const amount = screen.getByPlaceholderText("500,000");
    fireEvent.blur(amount);
    expect(amount).toHaveValue("300,000");
  });

  it("takes the monthly amount instead of the months", async () => {
    apply.mockResolvedValue(saved());
    renderModal();
    fireEvent.click(
      screen.getByRole("button", { name: "Set the monthly amount instead" }),
    );
    fireEvent.change(screen.getByLabelText(/Each month/), {
      target: { value: "75,000" },
    });
    expect(screen.getByLabelText("What it costs")).toHaveTextContent(
      "November 2026 to February 2027",
    );
    fireEvent.click(screen.getByRole("button", { name: "Send for approval" }));

    await waitFor(() => expect(apply).toHaveBeenCalledOnce());
    expect(apply.mock.calls[0]?.[0]).toMatchObject({ monthlyKobo: 7_500_000 });
    expect(apply.mock.calls[0]?.[0]).not.toHaveProperty("termMonths");
  });
});

describe("somebody who is still repaying one", () => {
  /* ₦337,500 left of an earlier loan, three months to go. */
  const earlier = () =>
    saved({
      id: "loan-1",
      status: "ACTIVE",
      startPeriod: "2026-10-01",
      termMonths: 4,
      outstandingKobo: 33_750_000,
    });
  const cost = () => screen.getByLabelText("What it costs");

  it("shows the whole monthly figure before anything is sent", () => {
    has.loans = [earlier()];
    renderModal();

    /* ₦300,000 new and ₦337,500 owed, over six months. */
    expect(cost()).toHaveTextContent("₦106,250.00 a month");
    expect(cost()).toHaveTextContent("Includes ₦337,500.00 you still owe");
    expect(cost()).not.toHaveTextContent("Nothing comes off");
  });

  it("says nothing comes off meanwhile when it is set to start later", () => {
    has.loans = [earlier()];
    renderModal();
    fireEvent.change(screen.getByLabelText(/First deduction/), {
      target: { value: "3" },
    });

    expect(cost()).toHaveTextContent(
      "Includes ₦337,500.00 you still owe. Nothing comes off before February 2027",
    );
  });

  it("keeps a chosen monthly amount and counts the extra months", () => {
    has.loans = [earlier()];
    renderModal();
    fireEvent.click(
      screen.getByRole("button", { name: "Set the monthly amount instead" }),
    );
    fireEvent.change(screen.getByLabelText(/Each month/), {
      target: { value: "75,000" },
    });

    expect(cost()).toHaveTextContent("₦75,000.00 a month");
    expect(cost()).toHaveTextContent("November 2026 to July 2027");
  });

  it("says nothing of it for somebody with none", () => {
    renderModal();
    expect(cost()).not.toHaveTextContent("still owe");
  });
});

describe("HR adding one for somebody", () => {
  const add = () => {
    render(<ApplyLoanModal onClose={vi.fn()} canApplyForOthers />);
    fireEvent.change(screen.getByPlaceholderText("500,000"), {
      target: { value: "300000" },
    });
  };
  const pick = () => {
    fireEvent.click(screen.getByRole("combobox", { name: /Who is it for/ }));
    fireEvent.click(screen.getByRole("option", { name: /Ngozi Eze/ }));
  };
  const theirs = (over: Partial<ApiLoanDetail> = {}) =>
    saved({ employeeId: "e2", employeeName: "Ngozi Eze", ...over });

  it("has nobody chosen, and cannot be sent until somebody is", () => {
    add();
    expect(screen.getByRole("combobox", { name: /Who is it for/ })).toHaveValue(
      "",
    );
    expect(screen.getByRole("button", { name: "Add loan" })).toBeDisabled();
    pick();
    expect(screen.getByRole("button", { name: "Add loan" })).toBeEnabled();
  });

  it("is one step for somebody who may approve loans", async () => {
    apply.mockResolvedValue(theirs());
    approve.mockResolvedValue(
      theirs({ status: "ACTIVE", startPeriod: "2026-11-01" }),
    );
    add();
    pick();
    fireEvent.click(screen.getByRole("button", { name: "Add loan" }));

    expect(
      await screen.findByRole("heading", { name: "Loan added for Ngozi Eze" }),
    ).toBeInTheDocument();
    expect(apply.mock.calls[0]?.[0]).toMatchObject({ employeeId: "e2" });
    expect(approve).toHaveBeenCalledWith("loan-9");
  });

  it("says it was only sent when the approval did not go through", async () => {
    apply.mockResolvedValue(theirs());
    approve.mockRejectedValue(new ApiError(409, "conflict", "No."));
    add();
    pick();
    fireEvent.click(screen.getByRole("button", { name: "Add loan" }));

    expect(
      await screen.findByRole("heading", {
        name: "Ngozi Eze's loan sent for approval",
      }),
    ).toBeInTheDocument();
  });

  it("is sent for approval by somebody who may not", async () => {
    may.approve = false;
    apply.mockResolvedValue(theirs());
    add();
    pick();
    fireEvent.click(screen.getByRole("button", { name: "Send for approval" }));

    expect(
      await screen.findByRole("heading", {
        name: "Ngozi Eze's loan sent for approval",
      }),
    ).toBeInTheDocument();
    expect(approve).not.toHaveBeenCalled();
  });
});

const loan: ApiLoan = {
  id: "loan-1",
  employeeId: "e1",
  employeeName: "Chidi Nwosu",
  employeeNo: "AHR-1",
  jobTitle: "Engineer",
  principalKobo: 30_000_000,
  interestRate: 0,
  interestKobo: 0,
  totalRepayableKobo: 30_000_000,
  termMonths: 6,
  monthlyRepaymentKobo: 5_000_000,
  outstandingKobo: 30_000_000,
  status: "ACTIVE",
  reason: null,
  startPeriod: "2026-11-01",
  decidedById: "d1",
  decidedByName: "Tunde Bakare",
  decidedAt: "2026-10-09T10:00:00.000Z",
  declinedReason: null,
  completedAt: null,
  createdAt: "2026-10-01T10:00:00.000Z",
};

describe("an approval card", () => {
  it("carries the words, and a way to the schedule", () => {
    render(<ApprovedLoanCard loan={loan} onDismiss={() => {}} />);

    expect(
      screen.getByRole("heading", { name: "Chidi Nwosu's loan is approved" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "₦300,000.00, ₦50,000.00 a month from November 2026, for 6 months",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See the loan" })).toHaveAttribute(
      "href",
      "/payroll/loans/loan-1",
    );
  });

  it("leaves the link out on the loan's own page", () => {
    render(
      <ApprovedLoanCard loan={loan} linkToLoan={false} onDismiss={() => {}} />,
    );
    expect(screen.queryByRole("link", { name: "See the loan" })).toBeNull();
  });
});

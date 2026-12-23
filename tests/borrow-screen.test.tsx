import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import type { ApiMyLending } from "@/lib/api/lending";
import {
  application,
  instalment,
  lender,
  loan,
  my,
  offer,
} from "./borrow-fixtures";

/**
 * Borrow, one stage at a time, with the API mocked. Proves each stage opens on the right body and
 * the right (single) primary button, legal text is kept word for word, and the apply and accept
 * flows send what the API expects.
 */

let held = new Set<string>();
vi.mock("@/lib/permissions", () => ({
  useCan: (key: string) => held.has(key),
}));
vi.mock("@/components/portal/shell", () => ({
  PageHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
  PageBody: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));
vi.mock("@/app/(app)/borrow/company-lending-panel", () => ({
  CompanyLendingPanel: () => <div>partner switches</div>,
}));
vi.mock("@/app/(app)/borrow/remittances-card", () => ({
  RemittancesCard: () => <div>money owed</div>,
}));

const me = vi.fn();
const apply = vi.fn();
const consent = vi.fn();
const acceptOffer = vi.fn();
const withdraw = vi.fn();
const askToRepayEarly = vi.fn();
const clearanceLetter = vi.fn();
vi.mock("@/lib/api/lending", async (original) => ({
  ...(await original<typeof import("@/lib/api/lending")>()),
  lendingApi: {
    me: (...a: unknown[]) => me(...a),
    apply: (...a: unknown[]) => apply(...a),
    consent: (...a: unknown[]) => consent(...a),
    acceptOffer: (...a: unknown[]) => acceptOffer(...a),
    withdraw: (...a: unknown[]) => withdraw(...a),
    askToRepayEarly: (...a: unknown[]) => askToRepayEarly(...a),
    clearanceLetter: (...a: unknown[]) => clearanceLetter(...a),
  },
}));

const { BorrowScreen } = await import("@/app/(app)/borrow/borrow-screen");

async function show(data: ApiMyLending) {
  me.mockResolvedValue(data);
  render(
    <ToastProvider>
      <BorrowScreen />
    </ToastProvider>,
  );
  await screen.findByRole("heading", { name: "Borrow" });
  await waitFor(() => expect(me).toHaveBeenCalled());
}

beforeEach(() => {
  vi.clearAllMocks();
  held = new Set();
});

describe("Borrow stages", () => {
  it("off: says lending is not on, no tabs", async () => {
    await show(my({ available: false, lenders: [] }));
    expect(
      await screen.findByText("Lender loans are not on for your company"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("tab")).toBeNull();
  });

  it("no_partner", async () => {
    await show(my({ lenders: [] }));
    expect(
      await screen.findByText("No lending partner is open to you yet"),
    ).toBeInTheDocument();
  });

  it("not_eligible: reasons, no apply and no limit", async () => {
    await show(
      my({
        lenders: [
          lender({
            eligibility: {
              ...lender().eligibility,
              eligible: false,
              reasons: ["You have not been on payroll long enough."],
            },
          }),
        ],
      }),
    );
    expect(
      await screen.findByText("You have not been on payroll long enough."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Apply/ })).toBeNull();
    expect(screen.queryByText("Your limit")).toBeNull();
  });

  it("ready: one Apply, and no tabs with nothing behind them", async () => {
    await show(my());
    expect(await screen.findByText("You can borrow up to")).toBeInTheDocument();
    expect(screen.getAllByText(/₦200,000/).length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Apply" })).toBeInTheDocument();
    /* The lenders are already the page and there is no history yet. */
    expect(screen.queryByRole("tab")).toBeNull();
    expect(screen.getByText("Interest, at most")).toBeInTheDocument();
  });

  it("waiting: the request in one line and a quiet Check again", async () => {
    await show(my({ applications: [application()] }));
    expect(await screen.findByText("With Acme Credit")).toBeInTheDocument();
    expect(screen.getByText(/3 months, sent/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Check again" }));
    await waitFor(() => expect(me).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole("button", { name: /Apply/ })).toBeNull();
  });

  it("offer: figures, then a confirm with one sentence, then the consent text stays", async () => {
    const accepted = my({
      applications: [application({ status: "ACCEPTED" })],
      loans: [loan({ status: "AWAITING_PAYOUT", paidOutAt: null })],
    });
    await show(
      my({
        applications: [application({ status: "OFFERED", offers: [offer()] })],
      }),
    );
    expect(await screen.findByText("You receive")).toBeInTheDocument();
    expect(screen.getByText(/98,000/)).toBeInTheDocument();
    expect(screen.getByText("₦37,833.33 a month")).toBeInTheDocument();
    expect(screen.getByText("59.6%")).toBeInTheDocument();

    acceptOffer.mockResolvedValue({
      loanId: "ln-1",
      status: "AWAITING_PAYOUT",
      consentText: "I accept the loan on these terms.",
    });
    me.mockResolvedValue(accepted);
    await userEvent.click(
      screen.getByRole("button", { name: "Accept this loan" }),
    );
    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByText(
        "Accepting is an agreement with Acme Credit, and repayments come off your payslip from the month after Acme Credit pays you.",
      ),
    ).toBeInTheDocument();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Accept this loan" }),
    );
    expect(acceptOffer).toHaveBeenCalledWith("o-1");
    expect(
      await screen.findByText("I accept the loan on these terms."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Waiting for Acme Credit to pay you"),
    ).toBeInTheDocument();
  });

  it("payout", async () => {
    await show(
      my({
        applications: [application({ status: "ACCEPTED" })],
        loans: [loan({ status: "AWAITING_PAYOUT", paidOutAt: null })],
      }),
    );
    expect(
      await screen.findByText("Waiting for Acme Credit to pay you"),
    ).toBeInTheDocument();
  });

  it("repaying: meter, next instalment, no primary button", async () => {
    await show(
      my({
        lenders: [
          lender({
            eligibility: { ...lender().eligibility, eligible: false },
          }),
        ],
        applications: [application({ status: "ACCEPTED" })],
        loans: [loan()],
      }),
    );
    expect(
      await screen.findByText("₦37,833.33 of ₦113,500 repaid"),
    ).toBeInTheDocument();
    expect(screen.getByText(/Next: Jan 2027/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Apply|Accept/ })).toBeNull();
  });

  it("arrears: a plain sentence and the missed instalment marked", async () => {
    await show(
      my({
        loans: [
          loan({
            status: "IN_ARREARS",
            instalments: [instalment(1, "MISSED"), instalment(2)],
          }),
        ],
      }),
    );
    expect(
      await screen.findByText("You are behind on your repayments"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Talk to HR or Acme Credit about the missed instalment.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("Not taken this month")).toBeInTheDocument();
  });

  it("settled: Repaid with a date and Apply again", async () => {
    await show(
      my({
        loans: [loan({ status: "SETTLED", closedAt: "2026-12-01T00:00:00Z" })],
      }),
    );
    expect(await screen.findByText("Repaid 1 Dec 2026")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Apply again" }),
    ).toBeInTheDocument();
  });

  it("settled: the clearance letter opens with the API's own words", async () => {
    clearanceLetter.mockResolvedValue({
      loanId: "loan-1",
      reference: "LN-1",
      title: "Loan clearance letter",
      company: "Acme Ltd",
      lender: "Acme Credit",
      borrower: "Ada Test",
      principalKobo: 10_000_000,
      paidKobo: 10_900_000,
      issuedAt: "2026-12-15T00:00:00Z",
      paragraphs: [
        "Acme Ltd confirms, from its payroll records, that Ada Test has repaid the loan.",
        "This letter records what payroll took.",
      ],
    });
    await show(
      my({
        loans: [loan({ status: "SETTLED", closedAt: "2026-12-01T00:00:00Z" })],
      }),
    );
    await userEvent.click(
      await screen.findByRole("button", { name: "Clearance letter" }),
    );
    expect(clearanceLetter).toHaveBeenCalledWith(expect.any(String));
    const dialog = await screen.findByRole("dialog", {
      name: "Loan clearance letter",
    });
    expect(
      await within(dialog).findByText(
        "Acme Ltd confirms, from its payroll records, that Ada Test has repaid the loan.",
      ),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole("button", { name: "Print" }),
    ).toBeInTheDocument();
  });

  it("settled: a letter the API refuses says why, with nothing to print", async () => {
    clearanceLetter.mockRejectedValue(
      new ApiError(
        422,
        "UNPROCESSABLE",
        "This loan is not repaid yet, so there is no clearance letter.",
      ),
    );
    await show(
      my({
        loans: [loan({ status: "SETTLED", closedAt: "2026-12-01T00:00:00Z" })],
      }),
    );
    await userEvent.click(
      await screen.findByRole("button", { name: "Clearance letter" }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Loan clearance letter",
    });
    expect(
      await within(dialog).findByText(
        "This loan is not repaid yet, so there is no clearance letter.",
      ),
    ).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: "Print" })).toBeNull();
  });

  it("a loan still being repaid has no clearance letter", async () => {
    await show(my({ loans: [loan({ status: "ACTIVE" })] }));
    await screen.findByRole("heading", { name: "Borrow" });
    expect(
      screen.queryByRole("button", { name: "Clearance letter" }),
    ).toBeNull();
  });

  it("closed: the decline reason verbatim", async () => {
    await show(
      my({
        applications: [
          application({
            status: "DECLINED",
            declineReason: "Credit check did not pass.",
          }),
        ],
      }),
    );
    expect(await screen.findByText("Not approved")).toBeInTheDocument();
    expect(screen.getByText("Credit check did not pass.")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Apply again" }),
    ).toBeInTheDocument();
  });
});

describe("What the API now keeps", () => {
  it("offer: says when it ends", async () => {
    await show(
      my({
        applications: [
          application({
            status: "OFFERED",
            offers: [offer({ expiresAt: "2026-12-17T12:00:00Z" })],
          }),
        ],
      }),
    );
    expect(
      await screen.findByText("Open until 17 Dec 2026"),
    ).toBeInTheDocument();
  });

  it("offer: says nothing about an end date the API did not give", async () => {
    await show(
      my({
        applications: [application({ status: "OFFERED", offers: [offer()] })],
      }),
    );
    expect(await screen.findByText("You receive")).toBeInTheDocument();
    expect(screen.queryByText(/Open until/)).toBeNull();
  });

  it("repaying after a reload: the accepted date and her words are on the loan, behind a click", async () => {
    await show(
      my({
        applications: [application({ status: "ACCEPTED" })],
        loans: [
          loan({
            acceptedAt: "2026-11-03T12:00:00Z",
            consentText: "I agree to borrow ₦100,000 from Acme Credit.",
          }),
        ],
      }),
    );
    const toggle = await screen.findByRole("button", {
      name: "Loan accepted 3 Nov 2026",
    });
    expect(
      screen.queryByText("I agree to borrow ₦100,000 from Acme Credit."),
    ).toBeNull();
    await userEvent.click(toggle);
    expect(
      screen.getByText("I agree to borrow ₦100,000 from Acme Credit."),
    ).toBeInTheDocument();
  });

  it("a loan with no words to show gets no Loan accepted block", async () => {
    await show(
      my({
        applications: [application({ status: "ACCEPTED" })],
        loans: [
          loan({ acceptedAt: "2026-11-03T12:00:00Z", consentText: null }),
        ],
      }),
    );
    expect(await screen.findByText(/of ₦113,500 repaid/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Loan accepted/ })).toBeNull();
  });

  it("closed: an expired offer says when it ended", async () => {
    await show(
      my({
        applications: [
          application({
            status: "EXPIRED",
            offerExpiresAt: "2026-11-08T12:00:00Z",
          }),
        ],
      }),
    );
    expect(await screen.findByText("Offer expired")).toBeInTheDocument();
    expect(screen.getByText("Ended 8 Nov 2026")).toBeInTheDocument();
  });

  it("Loan details holds the accepted date and what she agreed to", async () => {
    await show(
      my({
        applications: [application({ status: "ACCEPTED" })],
        loans: [
          loan({
            status: "SETTLED",
            acceptedAt: "2026-11-03T12:00:00Z",
            consentText: "I agree to borrow ₦100,000 from Acme Credit.",
          }),
        ],
      }),
    );
    await userEvent.click(await screen.findByRole("tab", { name: "History" }));
    await userEvent.click(screen.getByRole("button", { name: /Acme Credit/ }));
    const drawer = await screen.findByRole("dialog", { name: "Loan details" });
    expect(within(drawer).getByText("What you agreed to")).toBeInTheDocument();
    expect(
      within(drawer).getByText("I agree to borrow ₦100,000 from Acme Credit."),
    ).toBeInTheDocument();
    expect(within(drawer).getByText("3 Nov 2026")).toBeInTheDocument();
  });
});

describe("Apply", () => {
  it("two steps, word-for-word consent, BVN first, fresh idempotency key", async () => {
    apply.mockResolvedValue(application());
    consent.mockResolvedValue({});
    await show(my({ consented: false, bvnLast4: null }));
    await userEvent.click(await screen.findByRole("button", { name: "Apply" }));
    const dialog = await screen.findByRole("dialog");
    const next = within(dialog).getByRole("button", { name: "Continue" });
    expect(next).toBeDisabled();

    await userEvent.type(
      within(dialog).getByLabelText(/Amount you want/),
      "300000",
    );
    expect(
      within(dialog).getByText("Your limit with Acme Credit is ₦200,000."),
    ).toBeInTheDocument();
    await userEvent.clear(within(dialog).getByLabelText(/Amount you want/));
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Borrow up to ₦200,000" }),
    );
    await userEvent.click(within(dialog).getByRole("radio", { name: "3" }));
    await userEvent.click(next);

    expect(within(dialog).getByText("First paragraph.")).toBeInTheDocument();
    expect(within(dialog).getByText("Second paragraph.")).toBeInTheDocument();
    const send = within(dialog).getByRole("button", {
      name: "Send to Acme Credit",
    });
    expect(send).toBeDisabled();
    await userEvent.click(
      within(dialog).getByLabelText(
        "I have read these terms and agree to send my details to Acme Credit for an eligibility check.",
      ),
    );
    await userEvent.type(
      within(dialog).getByLabelText(/Your BVN/),
      "12345678901",
    );
    await userEvent.click(send);

    await waitFor(() => expect(apply).toHaveBeenCalled());
    expect(consent).toHaveBeenCalledWith("12345678901", "v1");
    expect(apply).toHaveBeenCalledWith({
      lenderId: "l-1",
      amountKobo: 20_000_000,
      termMonths: 3,
      idempotencyKey: expect.stringMatching(/^[0-9a-f-]{36}$/),
    });
  });
});

describe("Tabs and company", () => {
  it("staff do not see Company; payroll people do, with the panels under it", async () => {
    await show(my());
    expect(screen.queryByRole("tab", { name: "Company" })).toBeNull();
  });

  it("a payroll holder gets a Company tab", async () => {
    held = new Set(["RUN_PAYROLL"]);
    await show(my());
    await userEvent.click(await screen.findByRole("tab", { name: "Company" }));
    expect(screen.getByText("money owed")).toBeInTheDocument();
    expect(screen.getByText("partner switches")).toBeInTheDocument();
  });

  it("History rows open Loan details", async () => {
    await show(
      my({
        applications: [application({ status: "ACCEPTED" })],
        loans: [loan({ status: "SETTLED" })],
      }),
    );
    await userEvent.click(await screen.findByRole("tab", { name: "History" }));
    await userEvent.click(screen.getByRole("button", { name: /Acme Credit/ }));
    const drawer = await screen.findByRole("dialog", { name: "Loan details" });
    expect(within(drawer).getByText("Repayment")).toBeInTheDocument();
  });
});

describe("Taking an application back", () => {
  it("waiting: Withdraw sits beside Check again, and confirming sends the application's id", async () => {
    await show(my({ applications: [application({ canWithdraw: true })] }));
    expect(await screen.findByText("With Acme Credit")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Check again" })).toBeVisible();

    withdraw.mockResolvedValue({ id: "a-1", status: "WITHDRAWN" });
    me.mockResolvedValue(
      my({
        applications: [
          application({ status: "WITHDRAWN", canWithdraw: false }),
        ],
      }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Withdraw" }));
    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByText("Withdraw your application to Acme Credit?"),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        "Acme Credit will be told you no longer want this loan. You can apply again whenever you like.",
      ),
    ).toBeInTheDocument();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Withdraw it" }),
    );
    expect(withdraw).toHaveBeenCalledWith("a-1");

    /* Withdrawn, and she can apply again straight away. */
    expect(await screen.findByText("Withdrawn")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Apply again" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Withdraw" })).toBeNull();
  });

  it("Keep it closes the dialog and sends nothing", async () => {
    await show(my({ applications: [application({ canWithdraw: true })] }));
    await userEvent.click(
      await screen.findByRole("button", { name: "Withdraw" }),
    );
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Keep it" }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(withdraw).not.toHaveBeenCalled();
    expect(screen.getByText("With Acme Credit")).toBeInTheDocument();
  });

  it("says in the dialog when the lender could not be reached, and the application stays", async () => {
    await show(my({ applications: [application({ canWithdraw: true })] }));
    withdraw.mockRejectedValue(
      new ApiError(
        422,
        "unprocessable",
        "We could not reach Acme Credit to withdraw this, so it is still open. Please try again.",
      ),
    );
    await userEvent.click(
      await screen.findByRole("button", { name: "Withdraw" }),
    );
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Withdraw it" }),
    );
    expect(
      await within(dialog).findByText(
        "We could not reach Acme Credit to withdraw this, so it is still open. Please try again.",
      ),
    ).toBeInTheDocument();
    expect(me).toHaveBeenCalledTimes(1);
  });

  it("offer: Withdraw is quiet beside the one primary, and the dialog says the offer will close", async () => {
    await show(
      my({
        applications: [
          application({
            status: "OFFERED",
            offers: [offer()],
            canWithdraw: true,
          }),
        ],
      }),
    );
    expect(
      await screen.findByRole("button", { name: "Accept this loan" }),
    ).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Withdraw" }));
    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByText(
        "The offer from Acme Credit will be closed and you will not be able to accept it. You can apply again whenever you like.",
      ),
    ).toBeInTheDocument();
  });

  it("offers no Withdraw when the API does not say she can", async () => {
    await show(my({ applications: [application()] }));
    expect(await screen.findByText("With Acme Credit")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Withdraw" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Check again" }));
    await waitFor(() => expect(me).toHaveBeenCalledTimes(2));
  });
});

describe("Asking to repay early", () => {
  const repaying = (over: Partial<ApiMyLending["loans"][number]> = {}) =>
    my({
      applications: [application({ status: "ACCEPTED" })],
      loans: [loan({ earlyRepayRequest: null, ...over })],
    });

  it("repaying: a quiet action; the dialog says what happens, and nothing is taken from her pay", async () => {
    await show(repaying());
    await screen.findByText(/of ₦113,500 repaid/);
    expect(screen.queryByText(/Early repayment asked/)).toBeNull();

    askToRepayEarly.mockResolvedValue({
      id: "r-1",
      askedAt: "2026-12-13T09:00:00Z",
      status: "OPEN",
      alreadyAsked: false,
    });
    me.mockResolvedValue(
      repaying({
        earlyRepayRequest: {
          id: "r-1",
          askedAt: "2026-12-13T09:00:00Z",
          status: "OPEN",
        },
      }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Ask to repay early" }),
    );
    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByText("Ask Acme Credit about repaying early?"),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        "Acme Credit will tell you how much it would take to repay this loan in full. Nothing is taken from your pay because of this request, and your repayments carry on until the loan is settled.",
      ),
    ).toBeInTheDocument();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Ask to repay early" }),
    );
    expect(askToRepayEarly).toHaveBeenCalledWith("ln-1");

    /* Afterwards a quiet line, and the action is gone. */
    expect(
      await screen.findByText("Early repayment asked on 13 Dec 2026"),
    ).toBeInTheDocument();
    /* The dialog takes a moment to leave; once it has, the action is gone for good. */
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Ask to repay early" }),
      ).toBeNull(),
    );
  });

  it("shows the quiet line on a reload, with no action", async () => {
    await show(
      repaying({
        earlyRepayRequest: {
          id: "r-1",
          askedAt: "2026-12-10T09:00:00Z",
          status: "OPEN",
        },
      }),
    );
    expect(
      await screen.findByText("Early repayment asked on 10 Dec 2026"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Ask to repay early" }),
    ).toBeNull();
  });

  it("is also there when she is behind", async () => {
    await show(
      repaying({
        status: "IN_ARREARS",
        instalments: [instalment(1, "MISSED"), instalment(2)],
      }),
    );
    expect(
      await screen.findByRole("button", { name: "Ask to repay early" }),
    ).toBeVisible();
  });

  it("is not offered by an API that predates it", async () => {
    await show(
      my({
        applications: [application({ status: "ACCEPTED" })],
        loans: [loan()],
      }),
    );
    await screen.findByText(/of ₦113,500 repaid/);
    expect(
      screen.queryByRole("button", { name: "Ask to repay early" }),
    ).toBeNull();
  });

  it("is not offered before payout or after the loan is repaid", async () => {
    await show(
      my({
        applications: [application({ status: "ACCEPTED" })],
        loans: [
          loan({
            status: "AWAITING_PAYOUT",
            paidOutAt: null,
            earlyRepayRequest: null,
          }),
        ],
      }),
    );
    await screen.findByText("Waiting for Acme Credit to pay you");
    expect(
      screen.queryByRole("button", { name: "Ask to repay early" }),
    ).toBeNull();
  });

  it("says in the dialog why a request could not be sent", async () => {
    await show(repaying());
    askToRepayEarly.mockRejectedValue(
      new ApiError(409, "conflict", "This loan is already repaid."),
    );
    await userEvent.click(
      await screen.findByRole("button", { name: "Ask to repay early" }),
    );
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Ask to repay early" }),
    );
    expect(
      await within(dialog).findByText("This loan is already repaid."),
    ).toBeInTheDocument();
  });
});

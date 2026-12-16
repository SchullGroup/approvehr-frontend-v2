import type {
  ApiApplication,
  ApiInstalment,
  ApiLenderOption,
  ApiLoan,
  ApiMyLending,
  ApiOffer,
} from "@/lib/api/lending";

export const lender = (
  over: Partial<ApiLenderOption> = {},
): ApiLenderOption => ({
  lenderId: "l-1",
  name: "Acme Credit",
  terms: {
    minAmountKobo: 5_000_000,
    maxAmountKobo: 50_000_000,
    minTermMonths: 1,
    maxTermMonths: 6,
    maxMonthlyRateBp: 450,
    maxLoanFeeBp: 200,
  },
  eligibility: {
    eligible: true,
    reasons: [],
    monthsOnPayroll: 12,
    netPayKobo: 40_000_000,
    existingMonthlyDeductionsKobo: 0,
    openLoans: 0,
    limit: { limitKobo: 20_000_000, bindingRule: "none", roomUnderCapKobo: 0 },
  },
  borrowerTerms: "First paragraph.\n\nSecond paragraph.",
  ...over,
});

export const offer = (over: Partial<ApiOffer> = {}): ApiOffer => ({
  id: "o-1",
  principalKobo: 10_000_000,
  termMonths: 3,
  monthlyRateBp: 450,
  loanFeeKobo: 200_000,
  netPayoutKobo: 9_800_000,
  totalRepayableKobo: 11_350_000,
  apr: 0.5964,
  schedule: [1, 2, 3].map((n) => ({
    sequence: n,
    amountKobo: 3_783_333,
    monthOffset: n,
    interestKobo: 450_000,
    principalKobo: 3_333_333,
  })),
  ...over,
});

export const application = (
  over: Partial<ApiApplication> = {},
): ApiApplication => ({
  id: "a-1",
  lender: "Acme Credit",
  requestedAmountKobo: 10_000_000,
  termMonths: 3,
  status: "WITH_LENDER",
  declineReason: null,
  appliedAt: "2026-11-01T09:00:00Z",
  salaryUsed: {
    netPayKobo: 40_000_000,
    existingMonthlyDeductionsKobo: 0,
    limitKobo: 20_000_000,
    monthsOnPayroll: 12,
  },
  offers: [],
  ...over,
});

export const instalment = (
  sequence: number,
  status: ApiInstalment["status"] = "SCHEDULED",
): ApiInstalment => ({
  sequence,
  dueDate:
    ["2026-12-25", "2027-01-25", "2027-02-25"][sequence - 1] ?? "2027-03-25",
  amountKobo: 3_783_333,
  deductedKobo: status === "DEDUCTED" ? 3_783_333 : 0,
  deductedAt: status === "DEDUCTED" ? "2026-12-25T00:00:00Z" : null,
  status,
});

export const loan = (over: Partial<ApiLoan> = {}): ApiLoan => ({
  id: "ln-1",
  applicationId: "a-1",
  lender: "Acme Credit",
  status: "ACTIVE",
  principalKobo: 10_000_000,
  netPayoutKobo: 9_800_000,
  totalRepayableKobo: 11_350_000,
  outstandingKobo: 7_566_667,
  paidKobo: 3_783_333,
  paidOutAt: "2026-11-10T00:00:00Z",
  closedAt: null,
  instalments: [instalment(1, "DEDUCTED"), instalment(2), instalment(3)],
  ...over,
});

export const my = (over: Partial<ApiMyLending> = {}): ApiMyLending => ({
  available: true,
  consented: true,
  bvnLast4: "1234",
  consentVersion: "v1",
  lenders: [lender()],
  applications: [],
  loans: [],
  ...over,
});

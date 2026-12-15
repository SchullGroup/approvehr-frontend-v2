"use client";

import { request } from "@/lib/api/client";

/**
 * Staff lending: a loan from a third-party lender, repaid from payslips.
 * Routes under `/api/v1/lending`, served by `approvehr-api`'s `modules/lending`.
 *
 * ## Money stays in kobo here
 *
 * Every amount is an integer number of kobo, as the API sends it. Only the
 * screen turns it into naira, at the point it is shown (`formatMoney(kobo / 100)`).
 *
 * ## Null and absent are not zero
 *
 * `limit.limitKobo` is zero when the lender cannot lend, and that is a fact. A
 * field the API leaves out is shown as "not set", never as a zero.
 *
 * ## The lender decides
 *
 * Eligibility and the limit here are what ApproveHR can check before asking.
 * Credit is the lender's decision: an offer arrives later and is shown only after
 * ApproveHR has recomputed its figures.
 */

export type ApiBindingRule = "none" | "lender_max" | "share_of_pay" | "cap";

export type ApiLenderTerms = {
  minAmountKobo: number;
  maxAmountKobo: number;
  minTermMonths: number;
  maxTermMonths: number;
  maxMonthlyRateBp: number;
  maxLoanFeeBp: number;
};

export type ApiEligibility = {
  eligible: boolean;
  reasons: string[];
  monthsOnPayroll: number;
  netPayKobo: number;
  existingMonthlyDeductionsKobo: number;
  openLoans: number;
  limit: {
    limitKobo: number;
    bindingRule: ApiBindingRule;
    roomUnderCapKobo: number;
  };
};

export type ApiLenderOption = {
  lenderId: string;
  name: string;
  terms: ApiLenderTerms;
  eligibility: ApiEligibility;
  /** Written by the platform admin per lender. Null until published. */
  borrowerTerms: string | null;
};

export type ApiOfferSlot = {
  sequence: number;
  amountKobo: number;
  monthOffset: number;
  interestKobo: number;
  principalKobo: number;
};

export type ApiOffer = {
  id: string;
  principalKobo: number;
  termMonths: number;
  monthlyRateBp: number;
  loanFeeKobo: number;
  netPayoutKobo: number;
  totalRepayableKobo: number;
  /** A fraction: 0.5964 is 59.64%. */
  apr: number;
  schedule: ApiOfferSlot[];
  /** The last moment she can accept it. */
  expiresAt?: string;
};

export type ApiApplicationStatus =
  | "SUBMITTED"
  | "IN_REVIEW"
  | "WITH_LENDER"
  | "OFFERED"
  | "ACCEPTED"
  | "DECLINED"
  | "WITHDRAWN"
  | "EXPIRED"
  | "FAILED";

export type ApiApplication = {
  id: string;
  lender: string;
  requestedAmountKobo: number;
  termMonths: number;
  status: ApiApplicationStatus;
  declineReason: string | null;
  appliedAt: string;
  /** The pay the limit was worked out from, as it stood when they applied. */
  salaryUsed: {
    netPayKobo: number;
    existingMonthlyDeductionsKobo: number;
    limitKobo: number;
    monthsOnPayroll: number;
  } | null;
  /** When the lender's offer ends, or ended. Null before there is one. */
  offerExpiresAt?: string | null;
  /** Offers she can still accept: a lapsed or accepted one is not in here. */
  offers: ApiOffer[];
  /**
   * Whether she can take it back now: true until it is paid out. Absent from an API that predates
   * withdrawing, so the screen offers nothing it cannot do.
   */
  canWithdraw?: boolean;
};

export type ApiLoanStatus =
  | "AWAITING_PAYOUT"
  | "ACTIVE"
  | "SETTLED"
  | "IN_ARREARS"
  | "OFF_PAYROLL"
  | "WRITTEN_OFF"
  | "CANCELLED";

/** The letter for a repaid loan. The words are written by the API; the screen only lays them out. */
export type ApiClearanceLetter = {
  loanId: string;
  reference: string;
  title: string;
  company: string;
  lender: string;
  borrower: string;
  principalKobo: number;
  paidKobo: number;
  issuedAt: string;
  paragraphs: string[];
};

/** Her request to repay a loan early. It asks the lender for a figure and moves no money. */
export type ApiEarlyRepayRequest = {
  id: string;
  askedAt: string;
  status: "OPEN" | "CLOSED";
};

export type ApiInstalment = {
  sequence: number;
  dueDate: string;
  amountKobo: number;
  deductedKobo: number;
  /** The day payroll took it, or null while it is still to come. */
  deductedAt: string | null;
  status:
    "SCHEDULED" | "DEDUCTED" | "REMITTED" | "PARTIAL" | "MISSED" | "WAIVED";
};

export type ApiLoan = {
  id: string;
  applicationId: string;
  lender: string;
  status: ApiLoanStatus;
  principalKobo: number;
  netPayoutKobo: number;
  totalRepayableKobo: number;
  outstandingKobo: number;
  /** What payroll has taken so far, in kobo. */
  paidKobo: number;
  paidOutAt: string | null;
  closedAt: string | null;
  /** The day she accepted the offer. */
  acceptedAt?: string | null;
  /** The words she agreed to. Null when they cannot be shown exactly as they were. */
  consentText?: string | null;
  /**
   * Her request to repay early. Null if she has not asked; absent from an API that predates it,
   * which is how the screen knows not to offer it.
   */
  earlyRepayRequest?: ApiEarlyRepayRequest | null;
  instalments: ApiInstalment[];
};

export type ApiMyLending = {
  available: boolean;
  consented: boolean;
  bvnLast4: string | null;
  consentVersion: string;
  lenders: ApiLenderOption[];
  applications: ApiApplication[];
  loans: ApiLoan[];
};

export type ApiLendingPolicy = {
  enabled: boolean;
  minMonthsOnPayroll: number;
  maxPercentOfNetBp: number;
  capBp: number;
  maxOpenLoans: number;
  pilotReview: boolean;
};

export type ApiEnrolment = {
  enrolmentId: string;
  lenderId: string;
  name: string;
  status: string;
  lenderStatus: string;
  agreementVersion: string;
  acceptedAt: string;
};

export type ApiCompanyLending = {
  available: boolean;
  policy: ApiLendingPolicy | null;
  lenders: ApiEnrolment[];
  agreementVersion: string;
};

export type ApiLenderOpen = {
  lenderId: string;
  name: string;
  lenderStatus: "SANDBOX" | "LIVE";
  terms: ApiLenderTerms;
  /** The company has accepted this lender's agreement. */
  enrolled: boolean;
  /** Switched on for staff to apply to. Only meaningful once `enrolled`. */
  available: boolean;
};

export type ApiLendersOpen = {
  agreementVersion: string;
  lenders: ApiLenderOpen[];
};

export type ApiRemittance = {
  id: string;
  reference: string;
  lender: string;
  period: string;
  dueDate: string;
  expectedKobo: number;
  receivedKobo: number;
  status: "EXPECTED" | "PART_RECEIVED" | "RECEIVED" | "SETTLED" | "DISPUTED";
  late: boolean;
};

export type ApiAcceptedOffer = {
  loanId: string;
  status: ApiLoanStatus;
  consentText: string;
};

export type ApiWithdrawn = { id: string; status: ApiApplicationStatus };

export type ApiAskedToRepayEarly = ApiEarlyRepayRequest & {
  /** True when she had already asked: the earlier request comes back and nobody is told again. */
  alreadyAsked: boolean;
};

export const APPLICATION_LABELS: Record<ApiApplicationStatus, string> = {
  SUBMITTED: "Sent to the lender",
  IN_REVIEW: "With the lender",
  WITH_LENDER: "With the lender",
  OFFERED: "Offer ready to read",
  ACCEPTED: "Accepted",
  DECLINED: "Not approved",
  WITHDRAWN: "Withdrawn",
  EXPIRED: "Offer expired",
  FAILED: "Could not be sent",
};

export const LOAN_LABELS: Record<ApiLoanStatus, string> = {
  AWAITING_PAYOUT: "Waiting for the lender to pay you",
  ACTIVE: "Paid out, repaying from your payslip",
  SETTLED: "Repaid",
  IN_ARREARS: "Behind on repayments",
  OFF_PAYROLL: "No longer repaid from payroll",
  WRITTEN_OFF: "Written off",
  CANCELLED: "Cancelled",
};

export const lendingApi = {
  me: () => request<ApiMyLending>("/lending/me"),

  consent: (bvn: string, consentVersion: string) =>
    request<{
      consented: boolean;
      bvnLast4: string | null;
      consentVersion: string;
    }>("/lending/me/consent", {
      method: "POST",
      body: { bvn, consentVersion },
    }),

  apply: (body: {
    lenderId: string;
    amountKobo: number;
    termMonths: number;
    idempotencyKey: string;
  }) =>
    request<ApiApplication>("/lending/applications", { method: "POST", body }),

  acceptOffer: (offerId: string) =>
    request<ApiAcceptedOffer>(`/lending/offers/${offerId}/accept`, {
      method: "POST",
      body: {},
    }),

  /** Takes an application back, until it is paid out. Repeating it is harmless. */
  withdraw: (applicationId: string) =>
    request<ApiWithdrawn>(`/lending/applications/${applicationId}/withdraw`, {
      method: "POST",
      body: {},
    }),

  /** Asks the lender what repaying in full would cost. Takes nothing from her pay. */
  askToRepayEarly: (loanId: string, note?: string) =>
    request<ApiAskedToRepayEarly>(
      `/lending/loans/${loanId}/early-repay-request`,
      { method: "POST", body: note ? { note } : {} },
    ),

  /** The clearance letter for a loan that has been repaid. Refused for one that has not. */
  clearanceLetter: (loanId: string) =>
    request<ApiClearanceLetter>(`/lending/loans/${loanId}/clearance-letter`),

  lenders: () => request<ApiLendersOpen>("/lending/lenders"),

  remittances: () => request<ApiRemittance[]>("/lending/remittances"),

  setAvailability: (lenderId: string, available: boolean) =>
    request<{ lenderId: string; available: boolean }>(
      `/lending/enrolments/${lenderId}/availability`,
      { method: "PATCH", body: { available } },
    ),

  company: () => request<ApiCompanyLending>("/lending/policy"),

  acceptAgreement: (lenderId: string, agreementVersion: string) =>
    request<ApiCompanyLending>(`/lending/enrolments/${lenderId}/accept`, {
      method: "POST",
      body: { agreementVersion },
    }),

  savePolicy: (body: Partial<ApiLendingPolicy>) =>
    request<ApiCompanyLending>("/lending/policy", { method: "PATCH", body }),
};

/** Kobo to the naira figure a screen shows. Kept here so the division happens once. */
export function nairaOf(kobo: number): number {
  return kobo / 100;
}

/** APR as a percentage with one decimal, from the API's fraction. */
export function aprPercent(apr: number): string {
  return `${(apr * 100).toFixed(1)}%`;
}

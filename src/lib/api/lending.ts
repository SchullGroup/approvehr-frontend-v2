"use client";

import { request } from "@/lib/api/client";
import { fetchFile, type FileDownload } from "@/lib/api/download";

/**
 * Lender loans — `/api/v1/lending`.
 *
 * Staff borrow from a licensed lender and repay from the payslip. ApproveHR is
 * the platform and the collector; it never lends.
 *
 * ## Money is whole kobo, and the lender's offer is ours
 *
 * Every amount here is an integer in kobo. An offer's figures are rebuilt and
 * compared by the API before it is stored, so what a screen shows is what the
 * API computed, and the yearly rate (`apr`) is the API's, not the lender's.
 *
 * ## The words somebody agrees to
 *
 * `OfferView.consentText` is the exact sentence the API hashes on acceptance.
 * Show it as it is. Rewording it on the screen would make the record on file
 * say something the person did not read.
 *
 * ## What a screen must never show
 *
 * HR and payroll see a deduction and a lender's name. They never see an
 * application, an offer, or a lender's reason for a decision. Those come back
 * only from the person's own `me()`; there is no endpoint that lists them for
 * anybody else, and the web must not grow one.
 */

export type ApiRateCard = {
  minAmountKobo?: number;
  maxAmountKobo?: number;
  minTermMonths?: number;
  maxTermMonths?: number;
  minMonthlyRateBp?: number;
  maxMonthlyRateBp?: number;
  maxLoanFeeBp?: number;
};

export type ApiLimit = {
  /** Whole kobo; 0 when they cannot borrow. */
  limitKobo: number;
  bindingRule: "share_of_pay" | "deduction_cap" | "lender_max" | "none";
  roomUnderCapKobo: number;
};

export type ApiEligibility = {
  eligible: boolean;
  /** Plain sentences a person can act on. Empty when eligible. */
  reasons: string[];
  monthsOnPayroll: number;
  netPayKobo: number;
  existingMonthlyDeductionsKobo: number;
  openLoans: number;
  limit: ApiLimit;
};

export type ApiScheduleLine = { sequence: number; amountKobo: number };

export type ApiOffer = {
  id: string;
  principalKobo: number;
  termMonths: number;
  monthlyRateBp: number;
  loanFeeKobo: number;
  netPayoutKobo: number;
  totalRepayableKobo: number;
  /** A fraction: 0.597 is 59.7% a year. */
  apr: number;
  schedule: ApiScheduleLine[];
  expiresAt: string;
  /** What they agree to by accepting. Shown as it is. */
  consentText: string;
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
  /** A sentence for the borrower. Only ever returned to the borrower. */
  declineReason: string | null;
  submittedAt?: string | null;
  offers: ApiOffer[];
};

export type ApiLoanStatus =
  | "AWAITING_PAYOUT"
  | "ACTIVE"
  | "IN_ARREARS"
  | "OFF_PAYROLL"
  | "SETTLED"
  | "WRITTEN_OFF"
  | "CANCELLED";

export type ApiInstalmentStatus =
  "SCHEDULED" | "DEDUCTED" | "REMITTED" | "PARTIAL" | "MISSED" | "WAIVED";

export type ApiLoan = {
  id: string;
  lender: string;
  status: ApiLoanStatus;
  principalKobo: number;
  netPayoutKobo: number;
  totalRepayableKobo: number;
  outstandingKobo: number;
  paidOutAt: string | null;
  instalments: {
    sequence: number;
    /** `YYYY-MM-DD`. */
    dueDate: string;
    amountKobo: number;
    deductedKobo: number;
    status: ApiInstalmentStatus;
  }[];
};

export type ApiMyLending = {
  /** The company has lending on, and a policy that is switched on. */
  available: boolean;
  consented: boolean;
  bvnLast4: string | null;
  lenders: {
    lenderId: string;
    name: string;
    eligibility: ApiEligibility;
    terms: ApiRateCard;
  }[];
  applications: ApiApplication[];
  loans: ApiLoan[];
  /** The notice version to send back with the consent. */
  consentVersion: string;
};

export type ApiLendingPolicy = {
  enabled: boolean;
  minMonthsOnPayroll: number;
  /** Basis points: 5000 is half of net pay. */
  maxPercentOfNetBp: number;
  /** Basis points: 3333 is one third of net pay, all deductions together. */
  capBp: number;
  maxOpenLoans: number;
  pilotReview: boolean;
};

export type ApiEnrolment = {
  enrolmentId: string;
  lenderId: string;
  name: string;
  status: "PENDING" | "ACTIVE" | "SUSPENDED" | "ENDED";
  lenderStatus: "DRAFT" | "SANDBOX" | "LIVE" | "SUSPENDED";
  agreementVersion: string | null;
  acceptedAt: string | null;
  employerGuarantee: boolean;
  terms: ApiRateCard;
};

export type ApiCompanyLending = {
  /** ApproveHR allows lender loans for this company. */
  available: boolean;
  /** Null until the company has saved anything. */
  policy: ApiLendingPolicy | null;
  lenders: ApiEnrolment[];
  /** The version of the employer agreement a lender is accepted against. */
  agreementVersion: string;
};

export type ApiReviewItem = {
  id: string;
  employee: string;
  employeeNo: string;
  amountKobo: number;
  termMonths: number;
  netPayKobo: number | null;
  existingMonthlyDeductionsKobo: number | null;
  limitKobo: number | null;
  monthsOnPayroll: number | null;
  submittedAt: string | null;
};

export type ApiRemittanceStatus =
  "EXPECTED" | "PART_RECEIVED" | "RECEIVED" | "SETTLED" | "DISPUTED";

export type ApiRemittance = {
  id: string;
  reference: string;
  lender: string;
  /** `YYYY-MM-DD`. */
  period: string;
  dueDate: string;
  expectedKobo: number;
  receivedKobo: number;
  status: ApiRemittanceStatus;
  /** Past its due date and not in full. */
  late: boolean;
};

export type ApiRemittanceDetail = Omit<ApiRemittance, "late"> & {
  payTo: {
    bank: string | null;
    accountName: string | null;
    accountNumber: string | null;
  };
  note: string | null;
  lines: {
    employee: string;
    employeeNo: string;
    lenderLoanRef: string;
    /** `1 of 3`. */
    instalment: string;
    expectedKobo: number;
    receivedKobo: number;
  }[];
};

const signalOf = (signal?: AbortSignal) => (signal ? { signal } : {});

export const lendingApi = {
  // --- staff ---------------------------------------------------------------
  me: (signal?: AbortSignal) =>
    request<ApiMyLending>("/lending/me", signalOf(signal)),

  consent: (body: { bvn: string; consentVersion: string }) =>
    request<{ consented: true; bvnLast4: string; consentVersion: string }>(
      "/lending/me/consent",
      { method: "POST", body },
    ),

  apply: (body: {
    lenderId?: string;
    amountKobo: number;
    termMonths: number;
    idempotencyKey: string;
  }) =>
    request<Omit<ApiApplication, "submittedAt">>("/lending/applications", {
      method: "POST",
      body,
    }),

  acceptOffer: (offerId: string) =>
    request<{ loanId: string; status: ApiLoanStatus; consentText: string }>(
      `/lending/offers/${offerId}/accept`,
      { method: "POST" },
    ),

  // --- the company ---------------------------------------------------------
  company: (signal?: AbortSignal) =>
    request<ApiCompanyLending>("/lending/policy", signalOf(signal)),

  setPolicy: (body: Partial<ApiLendingPolicy>) =>
    request<ApiCompanyLending>("/lending/policy", { method: "PATCH", body }),

  acceptAgreement: (
    lenderId: string,
    body: { agreementVersion: string; employerGuarantee?: boolean },
  ) =>
    request<ApiCompanyLending>(`/lending/enrolments/${lenderId}/accept`, {
      method: "POST",
      body,
    }),

  // --- the pilot reviewer --------------------------------------------------
  reviewQueue: (signal?: AbortSignal) =>
    request<ApiReviewItem[]>("/lending/review", signalOf(signal)),

  review: (
    id: string,
    body: { decision: "approve" | "decline"; note?: string },
  ) => request<unknown>(`/lending/review/${id}`, { method: "POST", body }),

  // --- payroll -------------------------------------------------------------
  remittances: (signal?: AbortSignal) =>
    request<ApiRemittance[]>("/lending/remittances", signalOf(signal)),

  remittance: (id: string, signal?: AbortSignal) =>
    request<ApiRemittanceDetail>(
      `/lending/remittances/${id}`,
      signalOf(signal),
    ),

  adviceCsv: (id: string): Promise<FileDownload> =>
    fetchFile(
      `/lending/remittances/${id}/advice.csv`,
      "remittance-advice",
      undefined,
      "The advice could not be made.",
    ),
};

"use client";

import { request, requestPaged, type Paged } from "@/lib/api/client";
import type { ApiHistoryEvent } from "@/lib/api/application-history";
import type { ApiCvLink } from "@/lib/api/careers";
import type { ApiScoreStatus } from "@/lib/api/screening";
import type { StageType } from "@/lib/hiring/pipeline/stage-types";
import type { ApiNotified } from "@/lib/api/interviews";
import type {
  ApiCandidateEmail,
  ApiPanelist,
  ApiQueuedEmail,
  ApiRetentionNote,
  ApiScoreSummary,
} from "@/lib/api/candidate-email";

/**
 * The internal recruitment pipeline — requisitions, candidates, interviews,
 * scorecards and offers. `/api/v1/recruitment/*`.
 *
 * Downstream of `careers.ts`: a `JobApplication` becomes a `Candidate` plus a
 * pipeline `Application` via `careersApi.advance()`. Everything here is what
 * happens to that pair afterwards — stage moves, interviews, scorecards,
 * offers. Same money convention as `careers.ts`: `naira()`/`kobo()` at the
 * bottom, every wire field carrying an amount named with a `Kobo` suffix.
 *
 * Unlike `endpoints.ts` and `careers.ts`, there is no local/demo fallback for
 * any of this — the module never existed in the frontend before, so there is
 * no store to fall back to. Every hook in `store/recruitment.ts` is honest
 * about that rather than inventing one.
 */

export type RequisitionStatus =
  "DRAFT" | "PENDING_APPROVAL" | "OPEN" | "ON_HOLD" | "FILLED" | "CANCELLED";

export type EmploymentType =
  "FULL_TIME" | "PART_TIME" | "CONTRACT" | "INTERN" | "NYSC";

export const EMPLOYMENT_TYPE_LABEL: Record<EmploymentType, string> = {
  FULL_TIME: "Full time",
  PART_TIME: "Part time",
  CONTRACT: "Contract",
  INTERN: "Intern",
  NYSC: "NYSC",
};

export type ApplicationOutcome =
  "IN_PROGRESS" | "OFFER_MADE" | "HIRED" | "REJECTED" | "WITHDRAWN";

export type InterviewKind = "SCREEN" | "TECHNICAL" | "PANEL" | "FINAL";
export const INTERVIEW_KIND_LABEL: Record<InterviewKind, string> = {
  SCREEN: "Screen",
  TECHNICAL: "Technical",
  PANEL: "Panel",
  FINAL: "Final",
};

export type InterviewStatus =
  "SCHEDULED" | "COMPLETED" | "CANCELLED" | "NO_SHOW";

export type ScorecardRecommendation = "STRONG_YES" | "YES" | "NO" | "STRONG_NO";
export const RECOMMENDATION_LABEL: Record<ScorecardRecommendation, string> = {
  STRONG_YES: "Strong yes",
  YES: "Yes",
  NO: "No",
  STRONG_NO: "Strong no",
};

export type OfferStatus =
  "DRAFT" | "PENDING_APPROVAL" | "SENT" | "ACCEPTED" | "DECLINED" | "WITHDRAWN";

/* -------------------------------------------------------------------- shapes */

export type ApiRequisition = {
  id: string;
  reference: string;
  jobTitle: string;
  departmentId: string | null;
  departmentName: string | null;
  headcount: number;
  employmentType: EmploymentType;
  location: string | null;
  bandMinKobo: number | null;
  bandMaxKobo: number | null;
  description: string | null;
  status: RequisitionStatus;
  hiringManagerId: string | null;
  hiringManagerName: string | null;
  approvedById: string | null;
  approvedByName: string | null;
  approvedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ApiStage = {
  id: string;
  requisitionId: string;
  name: string;
  order: number;
  requiresScorecards: boolean;
  /**
   * What the stage is for. Absent from an API that predates stage types, which a
   * screen must treat as "not said", not as a type of its own.
   */
  type?: StageType;
  /**
   * The email sent to somebody a person moves into this stage, if any. Absent from
   * an API that predates candidate emails: "not said", not "none".
   */
  emailTemplateId?: string | null;
};

export type ApiRequisitionDetail = ApiRequisition & {
  stages: (ApiStage & { currentCount: number })[];
  applications: {
    inProgress: number;
    offerMade: number;
    hired: number;
    rejected: number;
    withdrawn: number;
  };
};

export type ApiApplication = {
  id: string;
  requisitionId: string;
  candidateId: string;
  candidateName: string;
  candidateEmail: string;
  stageId: string | null;
  stageName: string | null;
  outcome: ApplicationOutcome;
  stageEnteredAt: string;
  rejectionReason: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ApiOffer = {
  id: string;
  applicationId: string;
  grossMonthlyKobo: number;
  /** `YYYY-MM-DD`. */
  startDate: string;
  status: OfferStatus;
  outsideBand: boolean;
  approvedById: string | null;
  approvedAt: string | null;
  sentAt: string | null;
  respondedAt: string | null;
  employeeId: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ApiInterviewScorecardRef = {
  id: string;
  interviewerId: string;
  submitted: boolean;
};

export type ApiInterviewSummary = {
  id: string;
  kind: InterviewKind;
  scheduledFor: string;
  durationMins: number;
  status: InterviewStatus;
  location: string | null;
  scorecards: ApiInterviewScorecardRef[];
  /** The stage it was booked in. Absent from an API that predates panels. */
  stageId?: string | null;
  stageName?: string | null;
  /** Who was invited to score it, and whose scorecard is in. */
  panelists?: ApiPanelist[];
  /** An https link to join, when a person pasted one. Absent from an API that predates it. */
  joinUrl?: string | null;
  /** The calendar sequence. Absent from an API that predates calendar files. */
  calendarSequence?: number;
  /** The zone its time is written in. Absent or `null`: the company's own. */
  timeZone?: string | null;
  /** Whether reminders to the candidate are on. Absent from an API that predates reminders. */
  candidateReminders?: boolean;
};

export type ApiCandidate = {
  id: string;
  firstName: string;
  lastName: string;
  name: string;
  email: string;
  phone: string | null;
  cvStorageKey: string | null;
  source: string | null;
  noticeDays: number | null;
  currentSalaryKobo: number | null;
  expectedSalaryKobo: number | null;
  rightToWork: boolean | null;
  /** Kept on file for another role. Absent from an API that predates the pool. */
  talentPool?: boolean;
  talentPoolSince?: string | null;
  talentPoolNote?: string | null;
  /** The company's tags on this person. Absent from an API that predates them. */
  tags?: { id: string; name: string; color: string | null }[];
  createdAt: string;
  updatedAt: string;
};

export type ApiCandidateApplication = {
  id: string;
  requisitionId: string;
  requisitionReference: string;
  requisitionJobTitle: string;
  outcome: ApplicationOutcome;
  appliedAt: string;
};

export type ApiCandidateDetail = ApiCandidate & {
  applications: ApiCandidateApplication[];
  retention?: ApiRetentionNote;
};

export type ApiApplicationDetail = ApiApplication & {
  requisitionReference: string;
  requisitionJobTitle: string;
  candidate: ApiCandidate;
  /**
   * Every move this application has made — and the events on the public
   * application it came from — oldest first. Empty for one that has not moved
   * since the API began keeping it: there is no backfill. Absent altogether from
   * an API that predates it, which a screen must treat as "unknown", not as
   * "nothing happened".
   */
  history?: ApiHistoryEvent[];
  interviews: ApiInterviewSummary[];
  offer: ApiOffer | null;
  /**
   * Every email this application has had or is owed, oldest first, and why any was
   * not sent. Absent from an API that predates candidate emails.
   */
  emails?: ApiCandidateEmail[];
  /** The interview score and how it was reached. */
  scores?: ApiScoreSummary;
  /** When this person is scheduled to be deleted, or why there is no date. */
  retention?: ApiRetentionNote;
  /**
   * What the public application this person came through says: the answers with the
   * flagged ones marked, the fit score, the assessment result and where they stand
   * against the pass mark. `null` for somebody added by hand, who has none; absent
   * from an API that predates screening.
   */
  screening?: ApiPipelineScreening | null;
};

export type ApiPipelineScreening = {
  /** The public application this record came from. */
  jobApplicationId: string;
  /** Where the full record is, relative to the API. */
  applicationPath: string;
  reference: string | null;
  score: number | null;
  scoreStatus: ApiScoreStatus;
  assessment: { percent: number } | null;
  knockoutCount: number;
  belowCutoff: boolean;
  cutoffReasons: ("SCORE" | "ASSESSMENT" | "KNOCKOUT")[];
  keptInRunning: boolean;
  answers: {
    id: string;
    question: string;
    kind: string;
    display: string;
    flagged: boolean;
    flagReason: string | null;
  }[];
};

export type ApiScorecardRating = {
  competency: string;
  score: number;
  weight: number;
  comment: string | null;
};

/** Note: `interviewerName` is always `null` on this backend today. See below. */
export type ApiScorecard = {
  id: string;
  interviewId: string;
  interviewerId: string;
  interviewerName: string | null;
  recommendation: ScorecardRecommendation | null;
  notes: string | null;
  submitted: boolean;
  submittedAt: string | null;
  ratings: ApiScorecardRating[];
  /** The weighted mean of its ratings, 1 to 5. `null` until it is submitted, or when it rated nothing. */
  composite?: number | null;
};

export type ApiInterview = {
  id: string;
  applicationId: string;
  requisitionId: string;
  requisitionReference: string;
  candidateName: string;
  kind: InterviewKind;
  scheduledFor: string;
  durationMins: number;
  status: InterviewStatus;
  location: string | null;
  scorecardsSubmitted: number;
  /** An https link to join. Absent from an API that predates it. */
  joinUrl?: string | null;
  /** The calendar sequence. Absent from an API that predates calendar files. */
  calendarSequence?: number;
  /** The zone its time is written in: always a real zone name when it is sent. */
  timeZone?: string;
  /**
   * Whether reminders to the candidate are on for this interview (`false` is the
   * per-interview switch). Absent from an API that predates reminders.
   */
  candidateReminders?: boolean;
  /** The zone as people read it, with its offset on the day: `Africa/Lagos (GMT+1)`. */
  timeZoneLabel?: string;
  /** When it ends, in UTC. */
  endsAt?: string;
};

/**
 * What booking, changing, cancelling or sending an interview answers: the interview, and
 * what became of each message the person asked for. `notified` is absent from an API that
 * predates interview invitations, which sent only the candidate's own, as `email`.
 */
export type ApiInterviewMutation = ApiInterviewDetail & {
  email?: ApiQueuedEmail;
  notified?: ApiNotified;
};

export type ApiInterviewDetail = ApiInterview & {
  scorecards: ApiScorecard[];
  /** The stage it was booked in, and who was invited to score it. Absent from an API that predates panels. */
  stageId?: string | null;
  stageName?: string | null;
  panelists?: ApiPanelist[];
};

export type ApiAnalytics = {
  totals: {
    requisitionsOpen: number;
    requisitionsTotal: number;
    applications: number;
    applicationsInProgress: number;
    applicationsHired: number;
    applicationsRejected: number;
    applicationsWithdrawn: number;
    offersSent: number;
    offersAccepted: number;
    offersDeclined: number;
    offerAcceptanceRate: number | null;
    averageTimeToHireDays: number | null;
  };
  perRequisition: {
    requisitionId: string;
    reference: string;
    jobTitle: string;
    status: RequisitionStatus;
    applications: number;
    byStage: { stageId: string; name: string; currentCount: number }[];
  }[];
};

/* -------------------------------------------------------------------- input */

export type RequisitionListParams = {
  page?: number;
  pageSize?: number;
  q?: string;
  sort?: string;
  order?: "asc" | "desc";
  status?: RequisitionStatus;
  departmentId?: string;
};

export type CreateRequisitionBody = {
  jobTitle: string;
  departmentId?: string | null;
  headcount?: number;
  employmentType?: EmploymentType;
  location?: string | null;
  bandMinKobo?: number | null;
  bandMaxKobo?: number | null;
  description?: string | null;
  hiringManagerId?: string | null;
  reference?: string;
  /**
   * A confidential search from the start: restricted in this same request, with the
   * person who made it put on the list so they do not lose what they just made.
   */
  restricted?: boolean;
  /**
   * The wizard's screening questions: yes or no, and whether a wrong answer flags
   * the application for a person to look at. Kept on the requisition, and copied
   * onto the form of any advert made for it. `knockout` flags a "No"; it never
   * rejects anyone.
   */
  screeningQuestions?: { id?: string; question: string; knockout: boolean }[];
  /**
   * The pipeline template the role copies its stages from: a template's id, or
   * `"default"` for the company's. The stages are copied, so the role owns them
   * from then on. Absent, no stages are made.
   */
  pipelineTemplateId?: string;
};

export type UpdateRequisitionBody = Partial<
  Omit<CreateRequisitionBody, "reference">
>;

export type CreateStageBody = {
  name: string;
  requiresScorecards?: boolean;
  order?: number;
  type?: StageType;
  emailTemplateId?: string | null;
};
export type UpdateStageBody = {
  name?: string;
  requiresScorecards?: boolean;
  type?: StageType;
  /** `null` takes the message off the stage. */
  emailTemplateId?: string | null;
};

export type ApplicationListParams = {
  page?: number;
  pageSize?: number;
  outcome?: ApplicationOutcome;
  stageId?: string;
  /** Where the candidate came from, exactly as recorded. */
  source?: string;
  /** Every word has to match the candidate's name or email. */
  q?: string;
  /** `YYYY-MM-DD`, inclusive: the day they entered the pipeline. */
  from?: string;
  to?: string;
  sort?: string;
  /**
   * **Oldest first is the API's default for this list**, as it always was.
   * Every screen that shows it sends `desc`, because a recruiter wants the
   * newest applicant, not the first one ever received — and a page of the
   * oldest two hundred is what the board showed for a company with more.
   */
  order?: "asc" | "desc";
  /** The `meta.nextCursor` of the page before. Opaque. */
  cursor?: string;
};

/** What a keyset-paged list adds to the usual envelope. */
export type CursorMeta = {
  /** `null` on the last page. */
  nextCursor: string | null;
};

export type CandidateListParams = {
  page?: number;
  pageSize?: number;
  q?: string;
  /** `createdAt` or `lastName`. */
  sort?: string;
  order?: "asc" | "desc";
};

/**
 * Correcting what a screener recorded.
 *
 * **Absent leaves the fact alone; `null` takes it back.** The four screening
 * answers are nullable for that reason — a salary expectation typed against
 * somebody who never gave one used to be permanent, on the figure an offer gets
 * measured against. Same rule the work-location geofence states.
 *
 * `noticeDays` keeps nought and null apart: nought days is "they can start
 * immediately", null is "nobody asked". Sending `0` for an unasked question
 * would make every unscreened candidate look available now.
 *
 * `phone`, `cvStorageKey` and `source` stay set-or-omit, matching the API,
 * which refuses a null on each with a 400. The key is the only handle on a file
 * that may exist and clearing it is not a correction.
 */
export type UpdateCandidateBody = {
  phone?: string;
  cvStorageKey?: string;
  source?: string;
  noticeDays?: number | null;
  currentSalaryKobo?: number | null;
  expectedSalaryKobo?: number | null;
  rightToWork?: boolean | null;
};

export type InterviewListParams = {
  page?: number;
  pageSize?: number;
  status?: InterviewStatus;
  requisitionId?: string;
  from?: string;
  to?: string;
  /** `scheduledFor` or `createdAt`. */
  sort?: string;
  order?: "asc" | "desc";
};

export type ScheduleInterviewBody = {
  kind: InterviewKind;
  /** Full ISO timestamp. */
  scheduledFor: string;
  durationMins?: number;
  location?: string;
  /** Absent: the stage the application is in now. */
  stageId?: string;
  /**
   * Employees invited to score it. Absent: the stage's panel as it is now. `[]` is
   * nobody: the old kind of interview, scored by anybody who manages hiring.
   */
  panelistIds?: string[];
  /**
   * Invited accounts on the job's access list who may score it too: the only kind of
   * panelist a company without Core HR has. Naming either list is naming the panel.
   */
  panelistUserIds?: string[];
  /** Where to join an online interview: an https address, or absent. */
  joinUrl?: string | null;
  /** The zone the time was typed in. Absent: the company's own. */
  timeZone?: string;
  /** Only ever true when a person chose to send it. */
  sendInvite?: boolean;
  inviteTemplateId?: string;
  /** `false` turns reminders to the candidate off for this interview. Absent: on. */
  candidateReminders?: boolean;
};

export type RescheduleInterviewBody = {
  kind?: InterviewKind;
  scheduledFor?: string;
  durationMins?: number;
  location?: string | null;
  /** `null` clears it. */
  joinUrl?: string | null;
  /** Only ever true when a person chose to send an updated invitation. */
  sendUpdate?: boolean;
  /** `false` turns reminders to the candidate off for this interview; `true` turns them back on. */
  candidateReminders?: boolean;
};

export type CancelInterviewBody = {
  /** Only ever true when a person chose to send a cancellation. */
  sendCancellation?: boolean;
};

export type SubmitScorecardBody = {
  recommendation?: ScorecardRecommendation | null;
  notes?: string;
  ratings: {
    competency: string;
    score: number;
    weight?: number;
    comment?: string;
  }[];
};

export type OfferListParams = {
  page?: number;
  pageSize?: number;
  status?: OfferStatus;
  requisitionId?: string;
};

export type CreateOfferBody = { grossMonthlyKobo: number; startDate: string };
export type UpdateOfferBody = Partial<CreateOfferBody>;
/** An offer the API took back because its job has nobody left to hire. */
export type WithdrawnOffer = {
  id: string;
  candidateName: string;
  /** They already had it in hand, and the API tells nobody. */
  wasSent: boolean;
};
export type ApiAcceptOfferResult = ApiOffer & {
  /** Zero until the role fills: others are rejected only with the last hire. */
  rejectedOthers: number;
  /** Other offers taken back with the last hire. Absent from an API that leaves them open. */
  withdrawnOffers?: WithdrawnOffer[];
  /** Absent from an API that predates headcount-aware acceptance. */
  hiresSoFar?: number;
  headcount?: number;
  requisitionFilled?: boolean;
  /**
   * Whether this acceptance made an employee record: the API says so outright. Absent
   * from an API that predates the Hired list, where `employeeId` was the whole answer.
   */
  employeeCreated?: boolean;
  /** The person's place on the Hired list. */
  hire?: { id: string; state: "HIRED" | "EMPLOYEE_CREATED" | "DID_NOT_JOIN" };
  /**
   * What the company's setting asked for and what was done. They differ when the
   * company chose to make an employee and has lost Core HR since: `note` says why.
   */
  onOfferAccepted?: {
    setting: "HIRED_LIST_ONLY" | "CREATE_EMPLOYEE";
    applied: "HIRED_LIST_ONLY" | "CREATE_EMPLOYEE";
    note: string | null;
  };
};

/* -------------------------------------------------------------------- calls */

export const recruitmentApi = {
  listRequisitions: (
    params: RequisitionListParams = {},
    signal?: AbortSignal,
  ) =>
    requestPaged<ApiRequisition>("/recruitment/requisitions", {
      query: { ...params },
      ...(signal ? { signal } : {}),
    }),
  createRequisition: (body: CreateRequisitionBody) =>
    request<ApiRequisitionDetail>("/recruitment/requisitions", {
      method: "POST",
      body,
    }),
  getRequisition: (id: string, signal?: AbortSignal) =>
    request<ApiRequisitionDetail>(`/recruitment/requisitions/${id}`, {
      ...(signal ? { signal } : {}),
    }),
  updateRequisition: (id: string, body: UpdateRequisitionBody) =>
    request<ApiRequisitionDetail>(`/recruitment/requisitions/${id}`, {
      method: "PATCH",
      body,
    }),
  submitRequisition: (id: string) =>
    request<ApiRequisitionDetail>(`/recruitment/requisitions/${id}/submit`, {
      method: "POST",
    }),
  approveRequisition: (id: string) =>
    request<ApiRequisitionDetail>(`/recruitment/requisitions/${id}/approve`, {
      method: "POST",
    }),
  holdRequisition: (id: string, reason?: string) =>
    request<ApiRequisitionDetail>(`/recruitment/requisitions/${id}/hold`, {
      method: "POST",
      body: reason ? { reason } : {},
    }),
  reopenRequisition: (id: string) =>
    request<ApiRequisitionDetail>(`/recruitment/requisitions/${id}/reopen`, {
      method: "POST",
    }),
  fillRequisition: (id: string) =>
    request<ApiRequisitionDetail & { withdrawnOffers?: WithdrawnOffer[] }>(
      `/recruitment/requisitions/${id}/fill`,
      {
        method: "POST",
      },
    ),
  cancelRequisition: (id: string, reason?: string) =>
    request<ApiRequisitionDetail>(`/recruitment/requisitions/${id}/cancel`, {
      method: "POST",
      body: reason ? { reason } : {},
    }),

  listStages: (requisitionId: string, signal?: AbortSignal) =>
    request<ApiStage[]>(`/recruitment/requisitions/${requisitionId}/stages`, {
      ...(signal ? { signal } : {}),
    }),
  createStage: (requisitionId: string, body: CreateStageBody) =>
    request<ApiStage>(`/recruitment/requisitions/${requisitionId}/stages`, {
      method: "POST",
      body,
    }),
  updateStage: (
    requisitionId: string,
    stageId: string,
    body: UpdateStageBody,
  ) =>
    request<ApiStage>(
      `/recruitment/requisitions/${requisitionId}/stages/${stageId}`,
      {
        method: "PATCH",
        body,
      },
    ),
  deleteStage: (requisitionId: string, stageId: string) =>
    request<{ id: string; deleted: true }>(
      `/recruitment/requisitions/${requisitionId}/stages/${stageId}`,
      { method: "DELETE" },
    ),
  reorderStages: (requisitionId: string, stageIds: string[]) =>
    request<ApiStage[]>(
      `/recruitment/requisitions/${requisitionId}/stages/reorder`,
      {
        method: "POST",
        body: { stageIds },
      },
    ),

  listApplications: (
    requisitionId: string,
    params: ApplicationListParams = {},
    signal?: AbortSignal,
  ) =>
    requestPaged<ApiApplication, CursorMeta>(
      `/recruitment/requisitions/${requisitionId}/applications`,
      {
        query: { ...params },
        ...(signal ? { signal } : {}),
      },
    ),
  getApplication: (id: string, signal?: AbortSignal) =>
    request<ApiApplicationDetail>(`/recruitment/applications/${id}`, {
      ...(signal ? { signal } : {}),
    }),
  /**
   * `sendEmail` is always sent. The API sends a stage's message unless told not to,
   * so a caller that left it out would be emailing somebody it did not mean to.
   */
  moveApplication: (id: string, stageId: string, sendEmail: boolean) =>
    request<ApiApplicationDetail & { email?: ApiQueuedEmail }>(
      `/recruitment/applications/${id}/move`,
      {
        method: "POST",
        body: { stageId, sendEmail },
      },
    ),
  rejectApplication: (id: string, reason?: string) =>
    request<ApiApplicationDetail>(`/recruitment/applications/${id}/reject`, {
      method: "POST",
      body: reason ? { reason } : {},
    }),
  withdrawApplication: (id: string, reason?: string) =>
    request<ApiApplicationDetail>(`/recruitment/applications/${id}/withdraw`, {
      method: "POST",
      body: reason ? { reason } : {},
    }),

  listCandidates: (params: CandidateListParams = {}, signal?: AbortSignal) =>
    requestPaged<ApiCandidate>("/recruitment/candidates", {
      query: { ...params },
      ...(signal ? { signal } : {}),
    }),
  getCandidate: (id: string, signal?: AbortSignal) =>
    request<ApiCandidateDetail>(`/recruitment/candidates/${id}`, {
      ...(signal ? { signal } : {}),
    }),
  /**
   * The audited way to read a candidate's CV — the twin of
   * `careersApi.openCv` for a person who has a pipeline record. Same answer, same
   * permissions, same audit trail.
   */
  openCandidateCv: (id: string, signal?: AbortSignal) =>
    request<ApiCvLink>(`/recruitment/candidates/${id}/cv`, {
      ...(signal ? { signal } : {}),
    }),
  updateCandidate: (id: string, body: UpdateCandidateBody) =>
    request<ApiCandidate>(`/recruitment/candidates/${id}`, {
      method: "PATCH",
      body,
    }),

  listInterviews: (params: InterviewListParams = {}, signal?: AbortSignal) =>
    requestPaged<ApiInterview>("/recruitment/interviews", {
      query: { ...params },
      ...(signal ? { signal } : {}),
    }),
  getInterview: (id: string, signal?: AbortSignal) =>
    request<ApiInterviewDetail>(`/recruitment/interviews/${id}`, {
      ...(signal ? { signal } : {}),
    }),
  scheduleInterview: (applicationId: string, body: ScheduleInterviewBody) =>
    request<ApiInterviewMutation>(
      `/recruitment/applications/${applicationId}/interviews`,
      {
        method: "POST",
        body,
      },
    ),
  rescheduleInterview: (id: string, body: RescheduleInterviewBody) =>
    request<ApiInterviewMutation>(`/recruitment/interviews/${id}`, {
      method: "PATCH",
      body,
    }),
  cancelInterview: (id: string, body: CancelInterviewBody = {}) =>
    request<ApiInterviewMutation>(`/recruitment/interviews/${id}/cancel`, {
      method: "POST",
      body,
    }),
  /** "Tell them now": the invitation, for an interview booked without one. */
  notifyInterview: (id: string) =>
    request<ApiInterviewMutation>(`/recruitment/interviews/${id}/notify`, {
      method: "POST",
      body: {},
    }),
  completeInterview: (id: string) =>
    request<ApiInterviewDetail>(`/recruitment/interviews/${id}/complete`, {
      method: "POST",
    }),
  noShowInterview: (id: string) =>
    request<ApiInterviewDetail>(`/recruitment/interviews/${id}/no-show`, {
      method: "POST",
    }),
  submitScorecard: (interviewId: string, body: SubmitScorecardBody) =>
    request<ApiInterviewDetail>(
      `/recruitment/interviews/${interviewId}/scorecards`,
      {
        method: "POST",
        body,
      },
    ),

  listOffers: (params: OfferListParams = {}, signal?: AbortSignal) =>
    requestPaged<ApiOffer>("/recruitment/offers", {
      query: { ...params },
      ...(signal ? { signal } : {}),
    }),
  getOffer: (id: string, signal?: AbortSignal) =>
    request<ApiOffer>(`/recruitment/offers/${id}`, {
      ...(signal ? { signal } : {}),
    }),
  createOffer: (applicationId: string, body: CreateOfferBody) =>
    request<ApiOffer>(`/recruitment/applications/${applicationId}/offers`, {
      method: "POST",
      body,
    }),
  updateOffer: (id: string, body: UpdateOfferBody) =>
    request<ApiOffer>(`/recruitment/offers/${id}`, { method: "PATCH", body }),
  submitOffer: (id: string) =>
    request<ApiOffer>(`/recruitment/offers/${id}/submit`, { method: "POST" }),
  approveOffer: (id: string) =>
    request<ApiOffer>(`/recruitment/offers/${id}/approve`, { method: "POST" }),
  sendOffer: (
    id: string,
    body: { sendEmail?: boolean; emailTemplateId?: string } = {},
  ) =>
    request<ApiOffer & { email?: ApiQueuedEmail }>(
      `/recruitment/offers/${id}/send`,
      {
        method: "POST",
        body,
      },
    ),
  acceptOffer: (id: string) =>
    request<ApiAcceptOfferResult>(`/recruitment/offers/${id}/accept`, {
      method: "POST",
    }),
  declineOffer: (id: string, reason?: string) =>
    request<ApiOffer>(`/recruitment/offers/${id}/decline`, {
      method: "POST",
      body: reason ? { reason } : {},
    }),
  withdrawOffer: (id: string, reason?: string) =>
    request<ApiOffer>(`/recruitment/offers/${id}/withdraw`, {
      method: "POST",
      body: reason ? { reason } : {},
    }),
  redoOffer: (id: string, body: CreateOfferBody) =>
    request<ApiOffer>(`/recruitment/offers/${id}/redo`, {
      method: "POST",
      body,
    }),

  analytics: (signal?: AbortSignal) =>
    request<ApiAnalytics>("/recruitment/analytics", {
      ...(signal ? { signal } : {}),
    }),
};

export type PagedRequisitions = Paged<ApiRequisition>;
export type PagedApplications = Paged<ApiApplication, CursorMeta>;
export type PagedInterviews = Paged<ApiInterview>;
export type PagedOffers = Paged<ApiOffer>;
export type PagedCandidates = Paged<ApiCandidate>;

/* ---------------------------------------------------------------- the money */

export const naira = (amount: number): number => Math.round(amount) / 100;
export const kobo = (amount: number): number => Math.round(amount * 100);

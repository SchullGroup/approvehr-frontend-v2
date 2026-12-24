"use client";

import { request } from "@/lib/api/client";

/**
 * Setup and feature flags — `/api/v1/setup`.
 *
 * Typed wrappers only, in the same hand-written style as `endpoints.ts`. Nothing
 * here converts money, because nothing here carries any.
 *
 * ## The questions are not in this file
 *
 * `GET /setup/wizard` returns the wizard: the questions, their help text, their
 * options, and **the exact flags each option writes** (`sets`). That is
 * deliberate on the API's side and it has to be respected here — wording, order
 * and the mapping from answer to capability can then change without shipping a
 * frontend. So there is no question list in this file and no copy of the rules.
 * A screen renders what it is served.
 *
 * The one place a question set exists on this side is the demo fallback in
 * `lib/store/features.ts`, which only runs when there is no API to ask.
 */

/* ------------------------------------------------------------------- shapes */

export type HeadcountBand =
  "UNDER_10" | "FROM_10_TO_50" | "FROM_50_TO_250" | "OVER_250";

/**
 * The capabilities that decide which **screens** exist. Set by the wizard.
 *
 * `headcountBand` is an answer, not a switch, so it is not in here.
 */
export const MODULE_FEATURE_KEYS = [
  "departments",
  /* Ask everybody the same questions and report what came back. Off by
     default, like every module: a five-person business has no use for an
     engagement survey and should not be shown one. */
  "surveys",
  "grades",
  "shifts",
  "loans",
  "expenses",
  "appraisals",
  "hiring",
  "attendance",
  /* Projects, issues, sprints and a board. Off by default like every module: a
     five-person business has no use for a tracker and should not be shown one. */
  "projects",
  /* Break reminders, water and steps, challenges and kudos. Off by default like
     every module, and the API refuses every route while it is off. */
  "wellness",
] as const;

/**
 * The three statutory field groups on an employee record.
 *
 * These hide **fields on a form**, not screens, which is why they are a separate
 * list rather than seven items that happen to include three of a different kind.
 * The setup wizard's summary shows modules and would be worse for listing
 * "Bank account" beside "Hiring"; the Settings page shows both, in two groups.
 *
 * There is no wizard question for them either, on purpose: asking a shop owner
 * about RSA PINs before they have added anybody is the opposite of what those
 * five questions are for. The groups are collapsed and opt-in on the form
 * already, and these flags are for the company that never wants to see them.
 */
export const RECORD_FIELD_KEYS = [
  "taxSetup",
  "pensionSetup",
  "bankDetails",
] as const;

/**
 * Depth inside a module that is already on. A third kind of switch.
 *
 * `multiAppraiser` does not add a screen and does not hide a field — it changes
 * how much of an existing module a company is asked to think about. Off, a
 * person has one manager who appraises them and the word "matrix" appears
 * nowhere in the product. On, appraisals grow a mapping surface with roles and
 * weights.
 *
 * It is deliberately **not** a wizard question. The wizard's five questions are
 * the argument for this product against an incumbent that shows a five-person
 * business a hundred and twenty routes; asking that business about matrix
 * management during sign-up would be losing the argument on the second screen.
 * A company reaches this on the Settings page, once it has a reason to.
 *
 * The API refuses turning it on while `appraisals` is off, and turns it off with
 * appraisals. Nothing is deleted either way.
 */
export const ADVANCED_FEATURE_KEYS = [
  "multiAppraiser",
  "twoFactor",
  /* One mark per person per day that the app was opened, so HR can see how many
     of the team use it each week. Off by default; see `lib/api/me.ts`. */
  "appOpenTracking",
  /* A birthday email from the company and a greeting in the app, for the person
     whose birthday it is and nobody else. Off by default; see `lib/api/me.ts`. */
  "birthdayGreetings",
] as const;

/**
 * How a module's own workflow is configured. A fourth kind of switch.
 *
 * `leaveTwoStepApproval` is not a module, does not hide a field, and is not
 * "depth" the way `multiAppraiser` is — it changes **who decides** a leave
 * request. The feedback asks for it by location, twice: *"configurable from
 * the Settings → Approval Workflows section"*, and again *"Under Settings →
 * Approval Workflows → Leave, the Owner/Admin should be able to configure the
 * approval process."*
 *
 * So it is deliberately **not** rendered on `/settings/features`, which shows
 * the other three lists. It lives on `/settings/leave`, beside the leave types
 * and the entitlements — which is where somebody deciding whether a
 * departmental lead approves first already is, and the only place they have
 * the context to decide it. Two places to change one field is how they come to
 * disagree.
 *
 * It is here rather than invented at the call site because the API already
 * accepts it on `PATCH /setup/features`, and a flag the store does not know
 * about is a flag the store silently drops — which is exactly why the whole
 * two-step workflow shipped with no way to turn it on.
 *
 * `probationTracking` is the second member and belongs to the same family: it
 * decides **whether a new hire gets a probation end date at all**, and whether
 * anybody is reminded as one approaches. It is off by default, matching the
 * schema, because a flag that arrived switched on would start dating every new
 * employee's probation for companies that have never run one.
 *
 * It is deliberately not on `/settings/features` either, and — the part worth
 * not undoing — **the probation screen itself is not gated on it.** The list of
 * people on a probation nobody dated exists whether the flag is on or off: it
 * is populated by `modules/imports/employees.ts` mapping a spreadsheet's
 * "probation" onto `ONBOARDING`, and by anybody created while tracking was off.
 * A company with the flag off is precisely the company with probations nobody
 * is reminded about, so hiding the screen behind the flag would hide it from
 * the only people who need it. Same shape as the performance module's
 * no-appraiser exception, which is behind no flag while its mapping interface
 * is behind `multiAppraiser`.
 */
export const WORKFLOW_FEATURE_KEYS = [
  "leaveTwoStepApproval",
  "probationTracking",
  /* The weekly text message digest. Same family and same placement: it is not
     rendered on `/settings/features`, its switch is on `/settings/sms` beside
     the people who have opted in and whether anything can be sent at all. A
     company switching it on is changing nothing for anybody until an employee
     opts in, which is the sentence that screen leads with. */
  "smsDigest",
  /* Queries: the employer's written letter to one person and their one written reply. Off for
     every company, and not rendered on `/settings/features` because its switch asks first and
     says what it does: it is on `/settings/queries`, beside the rules around it. The server
     refuses every query route while it is off and deletes nothing when it is turned off. */
  "queries",
  /* What the company lets us send to an AI provider, one switch for each kind of thing sent.
     Off for every company. Rendered on `/settings/ai`, where each says what it sends. The
     server reads them before anything leaves, so a screen that forgets cannot leak. */
  "aiSuggestions",
  "aiAssistant",
  "aiAppraisals",
] as const;

/** The acts a company can put a code in front of. Mirrors `StepUpAction`. */
export const STEP_UP_ACTIONS = [
  "PAYROLL_APPROVE",
  "PAYMENT_SUBMIT",
  "ROLE_CHANGE",
  "BANK_DETAILS",
] as const;

export type StepUpAction = (typeof STEP_UP_ACTIONS)[number];

/** Everything switchable, in the order the Settings page shows it. */
export const FEATURE_KEYS = [
  ...MODULE_FEATURE_KEYS,
  ...RECORD_FIELD_KEYS,
  ...ADVANCED_FEATURE_KEYS,
  ...WORKFLOW_FEATURE_KEYS,
] as const;

export type ModuleFeatureKey = (typeof MODULE_FEATURE_KEYS)[number];
export type RecordFieldKey = (typeof RECORD_FIELD_KEYS)[number];
export type AdvancedFeatureKey = (typeof ADVANCED_FEATURE_KEYS)[number];
export type WorkflowFeatureKey = (typeof WORKFLOW_FEATURE_KEYS)[number];
export type FeatureKey = (typeof FEATURE_KEYS)[number];

/** What a PATCH sends, and what a wizard option's `sets` looks like. */
export type FeaturePatch = {
  /**
   * `stepUpActions` is the one member that is not a boolean.
   *
   * Declared explicitly rather than widening the mapped type, so every other
   * key keeps its `boolean` and a caller cannot pass an array where a flag
   * belongs. It is sent as the **whole set** — "these and only these" — because
   * a removal cannot be expressed as a partial list.
   */
  stepUpActions?: StepUpAction[];
  /**
   * How long a probation runs here, in months. The second non-boolean.
   *
   * Declared beside `stepUpActions` for the same reason and refused the same
   * way by the compiler. It is a **default**, not a rule: it decides the date
   * put on somebody the day they are created, and moving it never reaches
   * anybody already on a probation — their date is a column on their record
   * from then on. The API clamps it to 1–24.
   */
  probationMonths?: number;
  /**
   * Whether an appraisal ends with an overall mark.
   *
   * A boolean, but deliberately not a member of `FEATURE_KEYS`: it hides no
   * screen and no field of the product's own, it is a choice about one form, and
   * its switch is rendered in Appraisal scoring rather than on
   * `/settings/features`. The store carries it as `overallMark: boolean | null`
   * for the reason `ApiFeatures.overallMark` gives.
   */
  overallMark?: boolean;
  /**
   * How long the work behind a final rating is kept, in months, 1 to 120; **`null`
   * stops keeping it**, and leaving the key out leaves the setting alone. A
   * period is the company's to choose and nothing here picks one. It changes only
   * ratings made final afterwards. Its card is in Appraisal scoring, under Records.
   */
  workEvidenceRetentionMonths?: number | null;
  /**
   * Whether people may use their own finished project work in their review answers: pin it to
   * an answer with a note, flag an item of theirs as wrong, and see the colleagues who shared a
   * project listed first when feedback is asked for. **Off for every company**, and turning it
   * off keeps everything already written. A boolean that is deliberately not a member of
   * `FEATURE_KEYS`: it hides no screen, and its switch is in Appraisal scoring, under Records.
   * The store carries it as `workInAnswers: boolean | null` for the reason
   * `ApiFeatures.workInAnswers` gives.
   */
  workInAnswers?: boolean;
  /**
   * Whether the two assists are offered: closing a finished task as won't do or accepting it, the
   * linked-work hint beside Confirm on a done-or-not measure, and the weekly-line pre-fill. **Off for
   * every company**, and turning it off deletes nothing, because the assists store nothing and the
   * two marks on a task are recordings that stay. A boolean that is deliberately not a member of
   * `FEATURE_KEYS`, for the reason `workInAnswers` is not: it hides no screen, and its switch is in
   * Appraisal scoring, under Records. The store carries it as `workAssists: boolean | null`.
   */
  workAssists?: boolean;
  /**
   * How many times HR may send one manager review to the person it is about for a response, per review.
   * A real number from 1 to 5, two for every company that has chosen nothing. Its card is in Appraisal
   * scoring, under Records. The store carries it as `reviewRoundLimit: number | null`.
   */
  reviewRoundLimit?: number;
  /**
   * Whether the company uses subsections under its sections at all. A boolean that is deliberately
   * not a member of `FEATURE_KEYS`: it hides no screen, it is a choice about how the appraisal is
   * set out, and its switch is in Appraisal scoring, under Sections. The store carries it as
   * `useSubsections: boolean | null` for the reason `ApiFeatures.useSubsections` gives. Turning it
   * off deletes nothing: every subsection and every rating stays.
   */
  useSubsections?: boolean;
  /**
   * Whether each subsection has its own weight inside its section, instead of counting equally. A
   * boolean that is deliberately not a member of `FEATURE_KEYS`, for the reason `useSubsections`
   * is not. Only meaningful while `useSubsections` is on. The store carries it as
   * `weightSubsections: boolean | null`.
   */
  weightSubsections?: boolean;
  /**
   * What a person who changes department during a period is scored on, where departments have
   * weights of their own: on, the weights of the department they started the period in; off, the
   * weights of the department they are in now. On for every company, and a boolean that is
   * deliberately not a member of `FEATURE_KEYS`, for the reason `useSubsections` is not. The store
   * carries it as `keepStartingDepartmentWeights: boolean | null`.
   */
  keepStartingDepartmentWeights?: boolean;
  /**
   * Whether a sub-department that has no department weights of its own is scored on those of the
   * department above it: on, the nearest one that has some (the company's if none does); off, the
   * company's. Off for every company, and a boolean that is deliberately not a member of
   * `FEATURE_KEYS`, for the reason `useSubsections` is not. The store carries it as
   * `subDepartmentsFollowParent: boolean | null`.
   */
  subDepartmentsFollowParent?: boolean;
} & {
  [K in FeatureKey]?: boolean;
} & { headcountBand?: HeadcountBand };

export type ApiFeatures = {
  headcountBand: HeadcountBand;
  shifts: boolean;
  loans: boolean;
  expenses: boolean;
  appraisals: boolean;
  departments: boolean;
  hiring: boolean;
  grades: boolean;
  /** A clock-in button, today's roster, and a calendar of who came in. */
  attendance: boolean;
  /** Ask everybody the same questions and report what came back. */
  surveys: boolean;
  /**
   * Projects and issues. Optional because an API one deploy behind does not send
   * it, and a missing answer reads as off rather than as a type error.
   */
  projects?: boolean;
  /**
   * Wellness. Optional for the same reason as `projects`: an API one deploy
   * behind does not send it, and a missing answer reads as off.
   */
  wellness?: boolean;
  /** PAYE state, TIN and the annual rent declaration. */
  taxSetup: boolean;
  /** RSA PIN, pension fund administrator, NHF number. */
  pensionSetup: boolean;
  /** Bank name and NUBAN. */
  bankDetails: boolean;
  /** Several appraisers per person, with roles and weights. Needs `appraisals`. */
  multiAppraiser: boolean;
  /** The departmental lead approves before HR. See `WORKFLOW_FEATURE_KEYS`. */
  leaveTwoStepApproval: boolean;
  /** New hires get a probation end date, and it is chased. Off by default. */
  probationTracking: boolean;
  /**
   * Whether an appraisal form ends with an overall mark. Off by default, and the
   * switch lives in Appraisal scoring, under Names of marks. It decides what a
   * form offers and not whether Self-assessment has anything to count: that part
   * reads from the mark when there is one and from the answers when there is not.
   *
   * Optional because an API one deploy behind does not send it, and **absent is
   * not off**: a server that has no such setting is a server on which the switch
   * cannot be offered, which is a different thing from a company that chose no.
   */
  overallMark?: boolean;
  /**
   * How long the work behind a final rating is kept, in months, or **`null` when
   * the company has not chosen a period, which keeps nothing** and is every
   * company until it does. The product picks no figure.
   *
   * Optional because an API one deploy behind does not send it, and **absent is
   * not `null`**: absent means this server has no such setting, so no control is
   * offered; `null` is a company's own state, "keep nothing".
   */
  workEvidenceRetentionMonths?: number | null;
  /**
   * Whether people may use their own finished project work in their review answers (pins, flags
   * and shared-project suggestions). Off by default, and the switch lives in Appraisal scoring,
   * under Records. It only does anything while Projects is on.
   *
   * Optional because an API one deploy behind does not send it, and **absent is not off**: a
   * server that has no such setting is a server on which the switch cannot be offered, which is a
   * different thing from a company that chose no.
   */
  workInAnswers?: boolean;
  /**
   * Whether the two assists are offered (won't do and acceptance on a finished task, the milestone
   * hint, the weekly-line pre-fill). Off by default, and the switch lives in Appraisal scoring,
   * under Records. It only does anything while Projects is on.
   *
   * Optional because an API one deploy behind does not send it, and **absent is not off**, for the
   * reason `workInAnswers` gives: a server with no such setting is one on which the switch cannot
   * be offered, which is a different thing from a company that chose no.
   */
  workAssists?: boolean;
  /**
   * How many times HR may send one manager review to the person it is about for a response, per review.
   * A real number, two for every company that has chosen nothing.
   *
   * Optional because an API one deploy behind does not send it, and **absent is not two**: a server
   * that has no such setting is one on which the control cannot be offered. The store keeps it as
   * `null` for that.
   */
  reviewRoundLimit?: number;
  /**
   * Whether the company uses subsections under its sections. Off for a new company, on for one that
   * already had a live subsection when this arrived, so that nothing disappears on a deploy. The
   * switch lives in Appraisal scoring, under Sections.
   *
   * Optional because an API one deploy behind does not send it, and **absent is not off**, for the
   * reason `workInAnswers` gives: a server with no such setting is one on which the switch cannot
   * be offered, which is a different thing from a company that chose no.
   */
  useSubsections?: boolean;
  /**
   * Whether each subsection has its own weight inside its section. Off for every company, and
   * the server turns it off when Use subsections goes off. Optional because an API one deploy
   * behind does not send it, and **absent is not off**, for the reason `useSubsections` gives.
   */
  weightSubsections?: boolean;
  /**
   * What a person who changes department during a period is scored on, where departments have
   * weights of their own: on, the weights of the department they started the period in; off, the
   * weights of the department they are in now. On for every company. Optional because an API one
   * deploy behind does not send it, and **absent is not off**, for the reason `useSubsections` gives.
   */
  keepStartingDepartmentWeights?: boolean;
  /**
   * Whether a sub-department with no department weights of its own is scored on those of the department
   * above it. Off for every company. Optional because an API one deploy behind does not send it, and
   * **absent is not off**, for the reason `useSubsections` gives.
   */
  subDepartmentsFollowParent?: boolean;
  /**
   * The weekly text message digest. Off by default.
   *
   * Optional because an API one deploy behind does not send it, and a company
   * that was never asked is a company without it.
   */
  smsDigest?: boolean;
  /**
   * Birthday greetings: an email from the company and a line in the app on each
   * person's birthday. Off by default, for every company.
   *
   * Optional because an API one deploy behind does not send it, and a company
   * that was never asked is a company without it.
   */
  birthdayGreetings?: boolean;
  /**
   * Queries. Off by default.
   *
   * Optional because an API one deploy behind does not send it, and **absent is not off**: a
   * server that has no such switch is one on which `/settings/queries` cannot offer one. The
   * store reads whether the server said (`queriesSaid`) apart from the flag.
   */
  queries?: boolean;
  /**
   * What may be sent to an AI provider. Each off by default, for every company.
   *
   * Optional because an API one deploy behind does not send them. Whether that server
   * *has* the switches is read from `GET /ai/status` (`uses`), not from their absence here.
   */
  aiSuggestions?: boolean;
  aiAssistant?: boolean;
  aiAppraisals?: boolean;
  /** The default length, in months. Only read when tracking is on. */
  probationMonths: number;
  /**
   * Whether ApproveHR lets this company offer early pay. Read-only: only the
   * admin dashboard moves it, and `PATCH /setup/features` ignores it. Optional
   * because an API one deploy behind does not send it.
   */
  earlyPay?: boolean;
  /**
   * Whether the company has switched on drawing pay early. Read-only here: it
   * is the pay-early policy's own switch, set from the Pay early screen.
   * Optional because only `GET /setup/features` sends it, and an API one deploy
   * behind sends it nowhere.
   */
  earnedWage?: boolean;
  /** Whether anybody could be paid early as things stand: on, with money to pay it from. */
  earnedWageOffered?: boolean;
  /**
   * Whether ApproveHR lets this company offer lender loans. Read-only: only
   * the admin console moves it, and `PATCH /setup/features` refuses it. Optional
   * because an API one deploy behind does not send it, and absent is off.
   */
  lending?: boolean;
  /** Whether the company has switched lender loans on. Read-only here: it is the lending policy's own switch. */
  lendingOn?: boolean;
  /** Whether a second factor is asked for at all. Off by default. */
  twoFactor: boolean;
  /**
   * Whether opening the app is recorded, one mark per person per day. Off by
   * default. Optional because an API one deploy behind does not send it, and a
   * missing answer reads as off.
   */
  appOpenTracking?: boolean;
  /** Which acts need a code, when `twoFactor` is on. Empty means sign-in only. */
  stepUpActions: StepUpAction[];
  setupStep: number;
  totalSteps: number;
  setupCompletedAt: string | null;
  /** Computed by the API so nothing on this side re-derives it. */
  setupRequired: boolean;
};

/**
 * The three statutory deductions a company can switch off.
 *
 * A different table from `FeaturePatch` and a different question. `taxSetup` and
 * `pensionSetup` above decide whether the employee form **asks for** a TIN or an
 * RSA PIN; these decide whether the payroll engine **computes** the deduction.
 * A company whose staff file their own returns still has staff with TINs, so the
 * two are never one answer.
 */
export const PAYROLL_DEDUCTION_KEYS = [
  "payeEnabled",
  "pensionEnabled",
  "nhfEnabled",
] as const;

export type PayrollDeductions = Record<
  (typeof PAYROLL_DEDUCTION_KEYS)[number],
  boolean
>;

export type ApiWizardOption = {
  value: string;
  label: string;
  /** Exactly what choosing this writes. Rendered, never recomputed. */
  sets: FeaturePatch;
  /** Payroll deduction switches this answer writes. See `PayrollDeductions`. */
  payroll?: Partial<PayrollDeductions>;
  /**
   * What choosing this actually means, in plain words, from the API.
   *
   * Present only on answers that switch a statutory deduction off. Rendered
   * verbatim and never paraphrased: it names the Act, and a locally reworded
   * version of a legal consequence is how the two stop agreeing.
   */
  consequence?: string;
};

export type ApiWizardQuestion = {
  id: string;
  /** 1-based. `step` reaching this number means this question is answered. */
  step: number;
  question: string;
  help: string;
  options: ApiWizardOption[];
};

export type ApiWizard = {
  totalSteps: number;
  /** Answered up to here, so a half-finished wizard resumes. */
  step: number;
  setupCompletedAt: string | null;
  questions: ApiWizardQuestion[];
  /**
   * What this company deducts today, so an option can be marked "Now".
   *
   * **Null means it has no payroll settings row yet** — it has not finished
   * setup, so it has not chosen. Absent is not "everything on": marking "Yes"
   * from a default would tell somebody they had answered a question nobody
   * asked them.
   */
  payroll: PayrollDeductions | null;
};

export type ApiSetupStatus = {
  setupRequired: boolean;
  step: number;
  totalSteps: number;
};

export type ApiAnswerResult = ApiFeatures & {
  nextQuestionId: string | null;
  /** What the company deducts after this answer. Null before the row exists. */
  payroll: PayrollDeductions | null;
};

/** What finishing seeded. Both counts are "created just now", so both can be 0. */
export type ApiSeeded = { leaveTypes: number; payrollSettings: boolean };

export type ApiCompleteResult = ApiFeatures & { seeded: ApiSeeded };

/**
 * What is still not set up, as facts.
 *
 * One request rather than nine hooks, and **facts rather than prose** — the
 * opposite choice from `GET /setup/wizard`, which sends its own wording. The
 * reasoning is in the header of `approvehr-api/src/modules/setup/checklist.ts`
 * and is worth knowing before adding a field: the API decides what is *true*
 * about a company, and the Settings hub decides what is worth nagging somebody
 * about. Copy lives beside the link it sits next to.
 *
 * Nothing here is a figure about a person. The closest is a headcount.
 */
export type ApiSetupChecklist = {
  /** Null until the five setup questions have been finished. */
  setupCompletedAt: string | null;
  company: {
    /** Whether a logo has been uploaded. See the note on the API's own copy. */
    logo: boolean;
    rcNumber: boolean;
    tin: boolean;
    addressLine: boolean;
    /** The PAYE state an employee record inherits when it does not say. */
    taxState: boolean;
    entities: number;
  };
  locations: {
    total: number;
    withGeofence: number;
    /** Fenced **and** not open to clocking in from anywhere. */
    enforcing: number;
  };
  recordFields: {
    taxSetup: boolean;
    pensionSetup: boolean;
    bankDetails: boolean;
  };
  leave: {
    types: number;
    /** The largest annual entitlement on file. See the API's own note. */
    biggestEntitlement: number | null;
    year: number;
    holidays: number;
    awaitingProclamation: number;
  };
  pay: {
    settings: boolean;
    components: number;
    grades: number;
    bankAccounts: number;
    /** A payment batch cannot be built without one. */
    hasPrimaryBankAccount: boolean;
  };
  access: {
    roles: number;
    users: number;
    /** Accounts that can sign in and would see nothing. */
    usersWithoutRole: number;
    /** One is a single point of failure, which is why it is a number. */
    canApprovePayroll: number;
    /** Real sign-ins with no personnel record — see `/settings/roles`. */
    unlinkedAccounts: number;
  };
  /**
   * What would stop a payroll today — the same two conditions the run raises as
   * a BLOCKER and a WARNING, read against the same settings switches.
   */
  payrollChecks: {
    employees: number;
    requireBankAccount: boolean;
    requirePensionPin: boolean;
    missingBankAccount: number;
    missingPensionPin: number;
  };
};

/* ----------------------------------------------------------------- requests */

export const setup = {
  /**
   * Two columns, no write. Built for a layout that calls it on every page load.
   *
   * The app does not currently use it: the sidebar reads `useFeatures()` on
   * every page anyway, so the full features row is already in memory and a
   * second request for a subset of it would be waste. Kept because the moment
   * something needs "is setup required" *without* needing the flags, this is
   * the cheap way to ask.
   */
  status: (signal?: AbortSignal) =>
    request<ApiSetupStatus>("/setup/status", {
      ...(signal ? { signal } : {}),
    }),

  /**
   * The setup checklist. Any authenticated user may read it.
   *
   * `year` is what the holiday counts cover; the API defaults it to its own
   * clock rather than trusting a browser's, so omit it unless a screen has a
   * year control.
   */
  checklist: (year?: number, signal?: AbortSignal) =>
    request<ApiSetupChecklist>("/setup/checklist", {
      query: year === undefined ? {} : { year },
      ...(signal ? { signal } : {}),
    }),

  /** Never 404s: a company that exists has features. */
  features: (signal?: AbortSignal) =>
    request<ApiFeatures>("/setup/features", {
      ...(signal ? { signal } : {}),
    }),

  /**
   * Turn capabilities on and off. Needs `MANAGE_SETTINGS`.
   *
   * Partial body. Absent means "leave it alone", which is not the same as
   * `false`. Naming `headcountBand: UNDER_10` switches departments and grades
   * off unless the same request names them explicitly — so a caller that means
   * to keep them sends them.
   */
  updateFeatures: (body: FeaturePatch) =>
    request<ApiFeatures>("/setup/features", { method: "PATCH", body }),

  wizard: (signal?: AbortSignal) =>
    request<ApiWizard>("/setup/wizard", {
      ...(signal ? { signal } : {}),
    }),

  answer: (questionId: string, value: string) =>
    request<ApiAnswerResult>("/setup/wizard/answer", {
      method: "POST",
      body: { questionId, value },
    }),

  /** Sets the go-live date once, then seeds the Nigerian SME defaults. */
  complete: () =>
    request<ApiCompleteResult>("/setup/wizard/complete", { method: "POST" }),
};

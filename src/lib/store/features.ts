"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { ApiError } from "@/lib/api/client";
import {
  type StepUpAction,
  FEATURE_KEYS,
  RECORD_FIELD_KEYS,
  setup,
  type ApiFeatures,
  type ApiSeeded,
  type ApiWizardQuestion,
  type FeatureKey,
  type FeaturePatch,
  type HeadcountBand,
  type PayrollDeductions,
} from "@/lib/api/setup";
import { EMPLOYEES } from "@/lib/mock/people";
import { PROJECTS_FEATURE_LINE } from "@/lib/projects/terms";
import { showsSubsections } from "@/lib/performance/subsections-wording";
import { useSession } from "./session";
import { useRevalidation } from "@/lib/revalidate";

/**
 * Which parts of the product this company sees.
 *
 * This is Rule 2 of `PARITY.md` on the frontend: a five-person business sees
 * six nav items instead of thirty, because it answered a few questions once.
 * Nothing is deleted when a flag is off — `/settings/features` turns it back on
 * and the data is still there.
 *
 * ## One store, one request
 *
 * The sidebar reads `useFeatures()` on **every** page, so this is a module-level
 * singleton rather than a per-hook `useState`: twenty components asking for the
 * flags is one request, not twenty. Everything that changes a flag writes back
 * into the same cache, so the nav, the wizard and the settings page cannot
 * disagree about what is on.
 *
 * ## Why not `createPersistedState`
 *
 * `lib/store/persisted.ts` models a value whose home is localStorage. This
 * store's home is the API; localStorage is only the demo branch, and what it
 * holds is the answers, not the state. So the factory's shape does not fit —
 * but its **hydration rule does and is obeyed**: the snapshot starts at
 * `LOADING`, storage is read after mount, and the server snapshot is a stable
 * constant. See that file for why reading storage in `getSnapshot` breaks.
 *
 * ## Demo mode
 *
 * Answered questions persist to this browser and drive the same nav filtering.
 * The demo needs its own copy of the question set (`DEMO_QUESTIONS` below) for
 * the obvious reason that there is no server to ask. That copy is a demo prop:
 * the connected path never touches it, and if the two ever disagree the served
 * one is right.
 */

/* -------------------------------------------------------------------- shape */

export type FeatureFlags = Record<FeatureKey, boolean>;

type Source = "loading" | "api" | "demo";

type State = {
  flags: FeatureFlags;
  /**
   * Which acts need a second factor.
   *
   * Not on `FeatureFlags`, which is booleans by construction and is what the
   * nav filters on. This is a list, it gates no screen, and folding it in would
   * mean every `Record<FeatureKey, boolean>` in this file stopped typechecking
   * for a value none of them can use.
   */
  stepUpActions: StepUpAction[];
  /**
   * How long a probation runs here, in months. Not a flag, same as above.
   *
   * Only meaningful while `flags.probationTracking` is on, and kept separately
   * from it rather than folded into one nullable number: "we do not track
   * probation" and "we track it and the length is nothing" are different
   * claims, and a screen showing the second where the first is true would be
   * inventing a policy.
   */
  probationMonths: number;
  /**
   * Whether an appraisal form ends with an overall mark. **Null when the server
   * has not said**: an API one deploy behind, or demo mode, which has no company
   * setting to carry. Null is not "off", because a switch is offered only for a
   * setting the server actually has, and "this server cannot say" is not a
   * company's answer.
   *
   * Not in `flags`, which is booleans by construction and what the nav filters
   * on: this hides no screen, it is a choice about one form, and its switch is in
   * Appraisal scoring.
   */
  overallMark: boolean | null;
  /**
   * How long the work behind a final rating is kept, in months. **Three states, and
   * `null` is not "the server did not say"**: a number is the period the company
   * chose; `null` is the company's own state, none chosen, which keeps nothing and is
   * every company until it chooses; `undefined` is a server that has no such setting
   * (one deploy behind) or demo mode, where no control is offered because a period
   * kept in a browser would describe no record anywhere.
   *
   * Not in `flags`: it hides no screen, it is a choice about what is kept with a
   * rating, and its card is in Appraisal scoring, under Records.
   */
  workEvidenceMonths: number | null | undefined;
  /**
   * Whether people may use their own finished project work in their review answers: pins, flags
   * and colleagues who shared a project listed first. **Null when the server has not said**: an
   * API one deploy behind, or demo mode, which has no company setting to carry. Null is not
   * "off", because a switch is offered only for a setting the server actually has.
   *
   * Not in `flags`, which is booleans by construction and what the nav filters on: it hides no
   * screen, and its switch is in Appraisal scoring, under Records. It is the first of the
   * "work in reviews" switches; `workAssists` is the second, beside it.
   */
  workInAnswers: boolean | null;
  /**
   * Whether the two assists are offered: closing a finished task as won't do or accepting it, the
   * linked-work hint beside Confirm on a done-or-not measure, and the weekly-line pre-fill. **Null
   * when the server has not said**, for the reason `workInAnswers` gives: an API one deploy behind,
   * or demo mode, which has nothing to carry. Null is not "off", because a switch is offered only for
   * a setting the server actually has.
   *
   * Not in `flags`: it hides no screen, and its switch is in Appraisal scoring, under Records.
   */
  workAssists: boolean | null;
  /**
   * How many times HR may send one manager review to the person it is about for a response. A real
   * number, two for every company that has chosen nothing, so there is no "none chosen": **null means
   * the server has not said** (an API one deploy behind, or demo mode, which has nowhere to send a
   * review to a person). Null is not two, because a control is offered only for a setting the server
   * actually has.
   *
   * Not in `flags`: it hides no screen, and its control is in Appraisal scoring, under Records.
   */
  reviewRoundLimit: number | null;
  /**
   * Whether the company uses subsections under its sections. **Null when the server has not said**,
   * for the reason `workInAnswers` gives: an API one deploy behind, or demo mode, which has no company
   * setting to carry. Null is not "off", because a switch is offered only for a setting the server
   * actually has, and a screen must not hide subsections on the strength of a server that cannot say.
   *
   * Not in `flags`: it hides no screen, it is a choice about how the appraisal is set out, and its
   * switch is in Appraisal scoring, under Sections.
   */
  useSubsections: boolean | null;
  /**
   * Whether the company gives each subsection its own weight inside its section. **Null when the
   * server has not said**, for the reason `useSubsections` gives: an API one deploy behind (one
   * that has no such setting), or demo mode. Null is not "off", because a switch is offered only
   * for a setting the server actually has. It is only meaningful while `useSubsections` is on; the
   * server turns it off with that switch and keeps the weights that were typed.
   *
   * Not in `flags`, for the reason `useSubsections` is not: it hides no screen, and its switch is in
   * Appraisal scoring, under Sections.
   */
  weightSubsections: boolean | null;
  /**
   * What a person who changes department during a period is scored on, where departments have
   * weights of their own: on, the weights of the department they started the period in; off, the
   * weights of the department they are in now. **Three states, and null is not "off"**: `null` is
   * "the server did not say" (an API one deploy behind, or demo mode, which has no department
   * weights to carry), so no switch is offered for it. The owner decided it is on for every company.
   *
   * Not in `flags`: it hides no screen, and its switch is in Appraisal scoring, under Departments.
   */
  keepStartingDepartmentWeights: boolean | null;
  /**
   * Whether a sub-department with no department weights of its own is scored on those of the department
   * above it: on, the nearest one that has some; off (every company until it chooses), the company's.
   * **Three states, and null is not "off"**: `null` is "the server did not say" (an API one deploy
   * behind, or demo mode, which has no department weights), so no switch is offered for it.
   *
   * Not in `flags`: it hides no screen, and its switch is in Appraisal scoring, under Departments.
   */
  subDepartmentsFollowParent: boolean | null;
  /**
   * Whether the server said anything about the queries switch. **Absent is not off**: an API one
   * deploy behind, or demo mode, has no such setting, so `/settings/queries` offers no switch for
   * it. `flags.queries` is what the sidebar reads and is false in both cases.
   */
  queriesSaid: boolean;
  /**
   * Whether ApproveHR lets this company offer early pay. Not in `flags`: the
   * company cannot set it, so it must not turn up as a toggle. The sidebar
   * reads it through `NavFacts.earlyPay`.
   */
  earlyPay: boolean;
  /**
   * Whether the company has switched on drawing pay early. Null until the
   * server has said, which the nav reads as "show it": a menu that hides a row
   * on a guess is worse than one that shows it a moment early.
   */
  earnedWage: boolean | null;
  /** On, and there is a wallet to pay it from. Null until the server has said. */
  earnedWageOffered: boolean | null;
  /**
   * Whether ApproveHR lets this company offer lender loans. Like `earlyPay`, not a
   * company setting: it follows a switch only we move, so it is not in `flags`.
   * False until the server says; a row that appears late beats one that vanishes.
   */
  lending: boolean;
  /** Whether the company has switched lender loans on. See `lending`. */
  lendingOn: boolean;
  headcountBand: HeadcountBand;
  setupStep: number;
  totalSteps: number;
  setupCompletedAt: string | null;
  setupRequired: boolean;
  loading: boolean;
  /** A message ready to show. `null` when the last load worked. */
  /**
   * The failure itself, not its sentence.
   *
   * This used to be `string | null` — `error.message` pulled off an `ApiError`
   * and the class thrown away. `LoadFailure` chooses its advice from the class,
   * so every screen reading this fell to the general branch: no "sign in
   * again" for a 401, no "wait a moment" for a 429, and no Try again button,
   * since offering one depends on knowing the failure could pass. Keeping the
   * caught value costs nothing and lets the one component that renders it do
   * its job.
   */
  error: unknown;
  source: Source;
  /**
   * What the **demo** company deducts, from the two payroll setup questions.
   *
   * Null on the API path, and that is not a gap: connected, the authority is
   * `GET /payroll/settings`, because those switches live on the payroll settings
   * row and are what the engine reads. `GET /setup/features` does not carry
   * them, so claiming a value here would be inventing one.
   *
   * It exists at all so the demo cannot contradict itself. The wizard's answer
   * persists locally, and without this the settings screen and the demo payroll
   * run would both keep saying PAYE was deducted after somebody answered that it
   * is not — two screens disagreeing about a money fact, in the mode people open
   * first.
   */
  deductions: PayrollDeductions | null;
};

/**
 * What a brand-new company sees: the smallest product that still pays people
 * correctly. These mirror the schema defaults on `OrgFeatures`, and they are
 * what renders for the half-second before the real row arrives — so getting
 * them wrong would flash nav items that then vanish.
 */
const BASE_FLAGS: FeatureFlags = {
  departments: false,
  /* Off, like every module. */
  surveys: false,
  /* Off, like every module: a company that has not asked for a tracker keeps a
     sidebar without one. */
  projects: false,
  /* Off, like every module. The screens hold private records, so nothing about
     them is shown to a company that has not asked for them. */
  wellness: false,
  grades: false,
  shifts: false,
  loans: false,
  expenses: false,
  appraisals: false,
  hiring: true,
  /* On, like hiring: the schema default matches, and a company that has
     answered nothing still sees the everyday clock-in button rather than
     losing it until the wizard says otherwise. */
  attendance: true,
  /* The three field groups start **on**, unlike every module above, and the
     schema default matches. Every company that existed before these columns did
     was shown the tax, pension and bank fields, and a flag that arrived
     switched off would have quietly stopped asking for somebody's pension PIN.
     A new company turns them off in Settings in one click; the form collapses
     them either way, which is what makes the minute-long add possible without
     touching a setting at all. */
  taxSetup: true,
  pensionSetup: true,
  bankDetails: true,
  /* Off, like every module. A company with one manager per person must never be
     shown a weighting table it did not ask for. */
  multiAppraiser: false,
  /* Off, matching the API's own default: a company that has not asked for a
     second approver keeps the one-step flow it already had. */
  leaveTwoStepApproval: false,
  /* Off, matching the schema. On, every new hire is given a probation end date
     the moment they are created and somebody is reminded before it lands. A
     flag that arrived switched on would start dating probations for companies
     that have never run one — and the screen it belongs to is deliberately not
     gated on this, so nothing is hidden by the default. */
  probationTracking: false,
  /* Off, matching the schema. A company that has not switched the text digest on
     is texting nobody, and nobody has been asked. */
  smsDigest: false,
  /* Off for every company until it is asked. */
  aiSuggestions: false,
  aiAssistant: false,
  aiAppraisals: false,
  /* Off, matching the schema: nobody finds queries in a sidebar they have not asked for. */
  queries: false,
  twoFactor: false,
  /* Off, matching the schema. Nothing is recorded about anybody opening the app
     until a company turns this on, and the app does not even send the event
     while it is off. */
  appOpenTracking: false,
  /* Off, matching the schema. Switching it on emails every employee once a year,
     which is the company's decision and nobody else's. */
  birthdayGreetings: false,
};

/** The schema's own default, and what renders before the real row arrives. */
const PROBATION_MONTHS_FALLBACK = 6;

const TOTAL_STEPS_FALLBACK = 5;

const LOADING: State = {
  flags: BASE_FLAGS,
  headcountBand: "UNDER_10",
  setupStep: 0,
  totalSteps: TOTAL_STEPS_FALLBACK,
  setupCompletedAt: null,
  /* Not "true" until something says so. A nav that renders during a load must
     not decide the customer needs setting up. */
  setupRequired: false,
  /* Empty until the server says otherwise. An absent list is not "no acts are
     protected" — it is "we have not been told yet" — but the two render the
     same and nothing is gated on it, so an empty default is safe here. */
  stepUpActions: [],
  probationMonths: PROBATION_MONTHS_FALLBACK,
  overallMark: null,
  workEvidenceMonths: undefined,
  workInAnswers: null,
  workAssists: null,
  reviewRoundLimit: null,
  useSubsections: null,
  weightSubsections: null,
  keepStartingDepartmentWeights: null,
  subDepartmentsFollowParent: null,
  queriesSaid: false,
  /* Hidden until the server answers: a row that appears late is better than
     one that vanishes under somebody's pointer. */
  earlyPay: false,
  earnedWage: null,
  earnedWageOffered: null,
  lending: false,
  lendingOn: false,
  loading: true,
  error: null,
  source: "loading",
  /* Unknown until something says so, in both modes. */
  deductions: null,
};

/* ------------------------------------------------------------------- labels */

/**
 * One plain line per capability, shared by the settings page and the wizard's
 * summary so the two describe the same thing the same way.
 *
 * Each line says what it *is*, in words a shop owner uses. None of them explain
 * why the product wants it — the switch beside them is the argument.
 */
export const FEATURE_COPY: Record<
  FeatureKey,
  {
    label: string;
    line: string;
    /**
     * What somebody who cannot switch it on is told on its page, where the plain
     * "is switched off for your company" would be a riddle to them: they came to
     * ask for something, and the answer is that it is not on offer.
     */
    notOffered?: string;
    /**
     * The module has a flag and a nav item and is not built yet.
     *
     * Kept here rather than in the nav alone, because three surfaces read this
     * record and only one of them knew: the sidebar said "Coming soon" while
     * Settings and the wizard's summary counted the module among what a
     * company has and described it in the present tense. Same meaning as
     * `soon` in `nav.tsx`.
     */
    soon?: boolean;
  }
> = {
  surveys: {
    label: "Surveys",
    line: "Ask everybody the same questions and see what came back. Results are held back until enough people have answered that a small group cannot be identified from them.",
  },
  departments: {
    label: "Departments and teams",
    line: "Group people into departments, and see what each one costs a month.",
  },
  grades: {
    label: "Salary grades",
    line: "Put people on a band, then raise a whole band at once. Off, grades are not shown anywhere.",
  },
  shifts: {
    label: "Shifts and nights",
    line: "Rotas, night duty and weekend cover instead of one working pattern.",
  },
  loans: {
    label: "Staff loans and advances",
    line: "Track repayments straight out of payroll.",
    notOffered: "Your company does not offer staff loans.",
  },
  expenses: {
    label: "Expense claims",
    line: "Staff claim money back, you approve it and pay it.",
    notOffered: "Your company does not take expense claims here.",
  },
  appraisals: {
    label: "Appraisals",
    line: "Scored reviews inside an appraisal period, on top of shared goals.",
  },
  projects: {
    label: "Projects",
    line: PROJECTS_FEATURE_LINE,
  },
  wellness: {
    label: "Wellness",
    line: "Break reminders, private water and steps logs, challenges and kudos. You see totals only, never a person\u2019s own figures.",
  },
  hiring: {
    label: "Hiring",
    line: "Post a role, track candidates through a pipeline, send an offer.",
  },
  attendance: {
    label: "Attendance",
    line: "A clock-in button, today's roster, and a calendar of who came in.",
  },
  /* The three below hide fields on an employee record rather than screens, and
     their lines say what you lose rather than what they are — because that is
     the question somebody switching one off is actually asking. */
  taxSetup: {
    label: "Tax details",
    line: "Ask for a PAYE state, a TIN and declared rent. Off only stops asking: PAYE is set under Payroll settings.",
  },
  pensionSetup: {
    label: "Pension and NHF",
    line: "Ask for an RSA PIN, a pension provider and an NHF number. Off only stops asking: pension and NHF are set under Payroll settings.",
  },
  bankDetails: {
    label: "Bank accounts",
    line: "Ask for a bank and an account number. Off means you pay people some other way.",
  },
  /* Depth inside appraisals rather than a screen of its own. The line names the
     situation rather than the mechanism: nobody searches for "matrix
     management", and everybody recognises "two managers judging one person". */
  multiAppraiser: {
    label: "More than one appraiser per person",
    line: "For people judged by a project lead or another department's manager as well as their own. Each appraiser's share decides how much their overall rating weighs.",
  },
  /* Named for what it does rather than what it is called. "Two-factor
     authentication" is a phrase people have learnt to skip past; "a code from
     your email" is the thing that will actually happen to them. */
  twoFactor: {
    label: "Ask for a code before important actions",
    line: "Anybody who turns two-factor on is asked for a code at sign-in either way. This decides whether chosen actions, such as approving payroll, also need one.",
  },
  /* Says what is kept and, in the same breath, what is not: a switch that
     records when people use a tool is read first as surveillance, and the
     accurate answer is that it keeps a day and nothing finer. */
  appOpenTracking: {
    label: "Count days people open the app",
    line: "Keeps one mark per person per day, with no time or device. HR sees team totals only, never one person's days.",
  },
  /* Says who is told and who is not, because the first thing a person asks of a
     switch that emails everyone is whether their manager sees their date of
     birth. They do not: nothing about a birthday goes to anybody but the person.
     It also says there is no opt-out yet, since that is true and a company
     deciding should know it. */
  birthdayGreetings: {
    label: "Birthday greetings",
    line: "On each person's birthday, they get an email from the company and a greeting in ApproveHR. Nobody else is told. It is off until you switch it on. Everyone with a date of birth and a work email is included, and nobody can opt out yet.",
  },
  /* Rendered on `/settings/leave` rather than `/settings/features` — see
     `WORKFLOW_FEATURE_KEYS`. The copy lives here anyway so the label and the
     consequence are written once, wherever the switch is placed. */
  leaveTwoStepApproval: {
    label: "The departmental lead approves leave first",
    line: "A request goes to the person who heads their department, and to HR only once that is approved. A decline at either step is final and the employee hears once.",
  },
  /* Rendered on `/people/probation`, which is the module's only screen and
     therefore its settings page — the same relationship `/settings/leave` has
     with the switch above. */
  probationTracking: {
    label: "Put a probation end date on new hires",
    line: "Somebody joining is given an end date from the day they start, and it appears here as it approaches. Nobody already on a probation is given one, their record is what it is.",
  },
  /* Rendered on `/settings/sms`, which is where the people who have opted in,
     and whether anything can be sent at all, are on the same screen as the
     switch. */
  smsDigest: {
    label: "Weekly text message",
    line: "A weekly text of counts and a link, for the people who opt in.",
  },
  /* Rendered on `/settings/queries`, where turning it on asks first. */
  queries: {
    label: "Queries",
    line: "Write to one person asking them to explain something by a stated time, and keep their one written reply and the outcome on the same record. A query changes no pay, no employment record and no exit.",
  },
  /* Rendered on `/settings/ai`. Each line says what it does and what it sends, because what
     it sends is the decision. */
  aiSuggestions: {
    label: "Writing suggestions",
    line: "Drafts objectives, progress notes and work plans. Sends goals and what you type, not names or pay.",
  },
  aiAssistant: {
    label: "Assistant",
    line: "Answers questions about your records. Sends the names and pay an answer needs, and only what the person asking may see.",
  },
  aiAppraisals: {
    label: "Appraisal help",
    line: "Sums up appraisal results, explains scores that do not match the evidence and suggests development areas. Sends appraisal comments with names hidden.",
  },
};

/** Every band, with the wording the wizard uses, for the settings page select. */
export const HEADCOUNT_LABELS: Record<HeadcountBand, string> = {
  UNDER_10: "Fewer than 10",
  FROM_10_TO_50: "10 to 50",
  FROM_50_TO_250: "50 to 250",
  OVER_250: "More than 250",
};

/* --------------------------------------------------------- the demo fallback */

/**
 * A mirror of the served question set, for demonstrations with no database.
 *
 * The wording, order and flag mappings are the API's to change. This exists so
 * the wizard — the second thing a customer sees, and our clearest usability
 * argument — can be shown on a laptop in a room with no backend. It is read
 * only when `useSession().isConnected` is false.
 */
const DEMO_QUESTIONS: ApiWizardQuestion[] = DEMO_ENABLED
  ? [
      {
        id: "headcount",
        step: 1,
        question: "How many people do you pay?",
        help: "Everyone on the payroll, full-time or not.",
        options: [
          {
            value: "UNDER_10",
            label: "Fewer than 10",
            sets: {
              headcountBand: "UNDER_10",
              departments: false,
              grades: false,
            },
          },
          {
            value: "FROM_10_TO_50",
            label: "10 to 50",
            sets: {
              headcountBand: "FROM_10_TO_50",
              departments: true,
              grades: false,
            },
          },
          {
            value: "FROM_50_TO_250",
            label: "50 to 250",
            sets: {
              headcountBand: "FROM_50_TO_250",
              departments: true,
              grades: true,
            },
          },
          {
            value: "OVER_250",
            label: "More than 250",
            sets: {
              headcountBand: "OVER_250",
              departments: true,
              grades: true,
            },
          },
        ],
      },
      {
        id: "shifts",
        step: 2,
        question: "Does anyone work shifts or nights?",
        help: "A rota, night duty, or weekend cover.",
        options: [
          { value: "yes", label: "Yes", sets: { shifts: true } },
          { value: "no", label: "No", sets: { shifts: false } },
        ],
      },
      {
        id: "loans",
        step: 3,
        question: "Do you give staff loans or salary advances?",
        help: "Money you recover from their salary later.",
        options: [
          { value: "yes", label: "Yes", sets: { loans: true } },
          { value: "no", label: "No", sets: { loans: false } },
        ],
      },
      {
        id: "expenses",
        step: 4,
        question: "Do staff claim money back from you?",
        help: "Transport, airtime, anything they paid for and you refund.",
        options: [
          { value: "yes", label: "Yes", sets: { expenses: true } },
          { value: "no", label: "No", sets: { expenses: false } },
        ],
      },
      {
        id: "appraisals",
        step: 5,
        question: "Do you run formal appraisals?",
        help: "Scored reviews inside an appraisal period, not just shared goals.",
        options: [
          { value: "yes", label: "Yes", sets: { appraisals: true } },
          { value: "no", label: "No", sets: { appraisals: false } },
        ],
      },
      /* The last two write the payroll engine's settings rather than a feature flag,
     so their options carry `payroll` and their "No" carries the consequence. See
     `PayrollDeductions` in `lib/api/setup.ts` for why that is a second patch. */
      {
        id: "paye",
        step: 6,
        question: "Do you deduct PAYE from your staff\u2019s pay?",
        help: "Income tax you take off salaries and pay to the state tax office.",
        options: [
          {
            value: "yes",
            label: "Yes",
            sets: {},
            payroll: { payeEnabled: true },
          },
          {
            value: "no",
            label: "No \u2014 staff handle their own tax",
            sets: {},
            payroll: { payeEnabled: false },
            consequence:
              "No tax comes off anybody\u2019s pay, payslips show no PAYE at all and " +
              "there is no monthly schedule to file. Under the Personal Income Tax " +
              "Act it is the employer who has to deduct and remit, so keep your " +
              "staff\u2019s own evidence of filing. You can switch this on later.",
          },
        ],
      },
      {
        id: "pension",
        step: 7,
        question: "Do you run a pension scheme for your staff?",
        help: "Contributions to a PFA \u2014 8% from them, 10% from you, or more.",
        options: [
          {
            value: "yes",
            label: "Yes",
            sets: {},
            payroll: { pensionEnabled: true },
          },
          {
            value: "no",
            label: "No (we have no scheme)",
            sets: {},
            payroll: { pensionEnabled: false },
            consequence:
              "Nothing is deducted for pension, nothing is added on top, and there " +
              "is no schedule for a fund administrator. The Pension Reform Act 2014 " +
              "requires a scheme once you employ 15 or more people. You can switch " +
              "this on later.",
          },
        ],
      },
      {
        id: "attendance",
        step: 8,
        question: "Do you want staff to check in and out on ApproveHR?",
        help: "A clock-in button, today's roster, and a calendar of who came in.",
        options: [
          { value: "yes", label: "Yes", sets: { attendance: true } },
          {
            value: "no",
            label: "No, we do not track attendance",
            sets: { attendance: false },
            consequence:
              "Nobody sees a check-in button, and there is no roster or attendance " +
              "calendar. Payroll already does not deduct for unattended days at a " +
              "company that has never used this, so switching it off changes what " +
              "staff see, not what they are paid. You can switch this on later.",
          },
        ],
      },
      {
        id: "roles",
        step: 9,
        question: "Any other roles this company needs?",
        help:
          "Owner, Administrator, HR manager, Payroll analyst, Payroll officer, " +
          "Finance approver, Line manager and Employee are already set up.",
        options: [{ value: "continue", label: "Continue", sets: {} }],
      },
      /* Appended last, matching the API's own question — see its header in
     `setup/service.ts`. `nhfEnabled` defaults to `false` now, deliberately
     unlike `payeEnabled`/`pensionEnabled`: deductions are sensitive, and this
     one needs a "yes" rather than inheriting an "on" nobody agreed to. */
      {
        id: "nhf",
        step: 10,
        question: "Do you deduct a National Housing Fund contribution?",
        help: "2.5% of basic salary, remitted to the Federal Mortgage Bank of Nigeria.",
        options: [
          {
            value: "yes",
            label: "Yes",
            sets: {},
            payroll: { nhfEnabled: true },
          },
          {
            value: "no",
            label: "No (we do not run this)",
            sets: {},
            payroll: { nhfEnabled: false },
          },
        ],
      },
    ]
  : [];

const DEMO_KEY = "approvehr.features.demo";
/* 2: `deductions` arrived with the two payroll questions. A version 1 payload is
   dropped rather than left to render `undefined.payeEnabled`. */
const DEMO_VERSION = 2;

type DemoState = {
  flags: FeatureFlags;
  headcountBand: HeadcountBand;
  setupStep: number;
  setupCompletedAt: string | null;
  /**
   * What the demo company deducts.
   *
   * A demo answer to the two payroll questions has to persist, or the wizard
   * cannot mark the option the company is already on and "Skip this one" stops
   * being honest. It moves no figure anywhere else: the demo payslips are fixed
   * illustrative rows generated by the API's engine, so a local switch does not
   * and must not change them — `/settings/payroll` says so in those words.
   */
  deductions: PayrollDeductions;
};

/** The band the seed company is actually in. Ten people is ten people. */
function seedBand(): HeadcountBand {
  const size = EMPLOYEES.length;
  if (size < 10) return "UNDER_10";
  if (size <= 50) return "FROM_10_TO_50";
  if (size <= 250) return "FROM_50_TO_250";
  return "OVER_250";
}

function optionFor(questionId: string, value: string) {
  return DEMO_QUESTIONS.find((q) => q.id === questionId)?.options.find(
    (option) => option.value === value,
  );
}

function applySets(state: DemoState, sets: FeaturePatch): DemoState {
  const flags = { ...state.flags };
  for (const key of FEATURE_KEYS) {
    const value = sets[key];
    if (value !== undefined) flags[key] = value;
  }
  return {
    ...state,
    flags,
    headcountBand: sets.headcountBand ?? state.headcountBand,
  };
}

/**
 * Applying a patch the way the server does it, without a second copy of the
 * rule: a named band applies that band's own option first, then the explicit
 * patch lands on top. So `{ headcountBand: "UNDER_10" }` switches departments
 * and grades off, and `{ headcountBand: "UNDER_10", departments: true }` keeps
 * departments — because the caller said so.
 */
function demoApply(state: DemoState, patch: FeaturePatch): DemoState {
  let next = state;
  if (patch.headcountBand) {
    const option = optionFor("headcount", patch.headcountBand);
    if (option) next = applySets(next, option.sets);
  }
  next = applySets(next, patch);

  /* The one dependency the server enforces, mirrored so the demo does not teach
     a shape the connected product refuses. Appraisals off takes the mapping off
     with it; the *refusal* half (turning the mapping on while appraisals are
     off) is the API's and is not re-implemented, because the settings page
     cannot offer that switch while appraisals are off in the first place. */
  if (!next.flags.appraisals && next.flags.multiAppraiser) {
    next = { ...next, flags: { ...next.flags, multiAppraiser: false } };
  }
  return next;
}

/**
 * The demo's starting point: the seed company's real size, run through the same
 * question the wizard asks. Derived rather than declared, so the demo cannot
 * claim a shape its own data contradicts.
 */
function demoDefaults(): DemoState {
  const base: DemoState = {
    /* Projects is on in the demo, unlike every other module: a demonstration is
       the one place where "off until you ask" would mean nobody ever sees it,
       and the sample project it opens with is the point. Settings → Features
       still turns it off, which is how the switched-off screen is shown. */
    flags: { ...BASE_FLAGS, projects: true },
    headcountBand: "UNDER_10",
    setupStep: 0,
    /* `null` for the self-serve demo — a genuinely new company should meet the
       wizard, the same as the real thing. The standalone sales build cannot
       afford it: a prospect opening the link on a fresh laptop or in a fresh
       incognito window would land on setup rather than the product, with
       nobody there to explain. So `SALES_SCRIPT_ENABLED` starts the seeded
       company already through it — see `lib/sales-script.ts`.

       The **only** field that flag changes about `DemoState`. Everything else
       a prospect sees is the same demo everybody else gets, which is what
       keeps this a different door rather than a different product. */
    setupCompletedAt: SALES_SCRIPT_ENABLED ? "2026-01-01T00:00:00.000Z" : null,
    /* PAYE and pension on, matching the API's own defaults — a company that
       has answered nothing deducts what the law already expected of it. NHF
       off, also matching the API: there is no equivalent history for NHF,
       so a company that has answered nothing gets nothing deducted for it
       until it says yes. */
    deductions: { payeEnabled: true, pensionEnabled: true, nhfEnabled: false },
  };
  return demoApply(base, { headcountBand: seedBand() });
}

function readDemo(): DemoState {
  const defaults = demoDefaults();
  try {
    const raw = window.localStorage.getItem(DEMO_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as { v?: number; data?: Partial<DemoState> };
    if (parsed.v !== DEMO_VERSION || !parsed.data) return defaults;
    return {
      ...defaults,
      ...parsed.data,
      flags: { ...defaults.flags, ...parsed.data.flags },
      deductions: { ...defaults.deductions, ...parsed.data.deductions },
    };
  } catch {
    return defaults;
  }
}

function writeDemo(state: DemoState): DemoState {
  try {
    window.localStorage.setItem(
      DEMO_KEY,
      JSON.stringify({ v: DEMO_VERSION, data: state }),
    );
  } catch {
    /* Private browsing, or storage full. The in-memory cache still holds for
       this session, so the demo stays consistent — it just will not survive a
       reload. There is nothing useful to tell the user about that mid-wizard. */
  }
  return state;
}

/* ------------------------------------------------------------ the singleton */

let cache: State = LOADING;
/** Which session this cache belongs to. A different org must not inherit it. */
let loadedFor: string | null = null;
let inflight: Promise<void> | null = null;
const listeners = new Set<() => void>();

function set(next: State) {
  cache = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function fromApi(features: ApiFeatures): State {
  return {
    /* The payroll settings row is the authority connected — see the field. */
    deductions: null,
    stepUpActions: features.stepUpActions,
    probationMonths: features.probationMonths,
    /* Absent from an API one deploy behind, and kept as null rather than read as
       off: that server has no such setting, so no switch is offered for it. */
    overallMark: features.overallMark ?? null,
    /* Kept as the server sent it: a number, `null` (the company chose none) or
       absent (a server one deploy behind, with no such setting). The three are
       different, and `??` here would collapse the last two. */
    workEvidenceMonths: features.workEvidenceRetentionMonths,
    /* Absent from an API one deploy behind, and kept as null rather than read as
       off, as `overallMark` is: that server has no such setting, so no switch is
       offered for it. */
    workInAnswers: features.workInAnswers ?? null,
    /* Absent from an API one deploy behind, and kept as null rather than read as off, for the same
       reason: that server has no such setting, so no switch is offered for it. */
    workAssists: features.workAssists ?? null,
    /* Absent from an API one deploy behind, and kept as null rather than read as two, for the same
       reason: that server has no such setting, so no control is offered for it. */
    reviewRoundLimit: features.reviewRoundLimit ?? null,
    /* Absent from an API one deploy behind, and kept as null rather than read as off, as
       `overallMark` is: that server has no such setting, so no switch is offered for it, and
       subsections are not hidden on the strength of a server that cannot say. */
    useSubsections: features.useSubsections ?? null,
    /* Absent from an API one deploy behind, and kept as null rather than read as off, for the same
       reason: that server has no such setting, so no switch is offered for it. */
    weightSubsections: features.weightSubsections ?? null,
    /* Absent from an API one deploy behind, and kept as null rather than read as off, for the same
       reason: that server has no department weights, so no switch is offered for it. */
    keepStartingDepartmentWeights:
      features.keepStartingDepartmentWeights ?? null,
    /* Absent from an API one deploy behind, and kept as null rather than read as off: that server has no
       such setting, so no switch is offered for it. */
    subDepartmentsFollowParent: features.subDepartmentsFollowParent ?? null,
    /* An API one deploy behind does not send it, and that API has no switch
       to have turned anybody off. */
    earlyPay: features.earlyPay ?? true,
    /* Only the read carries it; a save's answer must not erase what was known. */
    earnedWage: features.earnedWage ?? cache.earnedWage,
    earnedWageOffered: features.earnedWageOffered ?? cache.earnedWageOffered,
    /* Only the read carries them, for the same reason. */
    lending: features.lending ?? cache.lending,
    lendingOn: features.lendingOn ?? cache.lendingOn,
    flags: {
      departments: features.departments,
      surveys: features.surveys,
      /* Optional on the wire, and a company that was never asked is a company
         without it. */
      projects: features.projects ?? false,
      wellness: features.wellness ?? false,
      twoFactor: features.twoFactor,
      grades: features.grades,
      shifts: features.shifts,
      loans: features.loans,
      expenses: features.expenses,
      appraisals: features.appraisals,
      hiring: features.hiring,
      attendance: features.attendance,
      taxSetup: features.taxSetup,
      pensionSetup: features.pensionSetup,
      bankDetails: features.bankDetails,
      multiAppraiser: features.multiAppraiser,
      leaveTwoStepApproval: features.leaveTwoStepApproval,
      probationTracking: features.probationTracking,
      /* Optional on the wire; a company that was never asked is not tracking. */
      appOpenTracking: features.appOpenTracking ?? false,
      /* Optional on the wire, and a company that was never asked is a company
         without it. */
      smsDigest: features.smsDigest ?? false,
      /* Optional on the wire, and a company that was never asked is a company
         without it. */
      birthdayGreetings: features.birthdayGreetings ?? false,
      /* Optional on the wire, and a company that was never asked is a company without it. */
      queries: features.queries ?? false,
      aiSuggestions: features.aiSuggestions ?? false,
      aiAssistant: features.aiAssistant ?? false,
      aiAppraisals: features.aiAppraisals ?? false,
    },
    /* Whether the server said. Absent is not off: that server has no such switch, so none is
       offered for it. */
    queriesSaid: features.queries !== undefined,
    headcountBand: features.headcountBand,
    setupStep: features.setupStep,
    totalSteps: features.totalSteps,
    setupCompletedAt: features.setupCompletedAt,
    setupRequired: features.setupRequired,
    loading: false,
    error: null,
    source: "api",
  };
}

function fromDemo(demo: DemoState): State {
  return {
    deductions: demo.deductions,
    flags: demo.flags,
    /* Demo mode never asks for a code: there is no real account to protect and
       no email to send one to. Empty rather than absent, because nothing here
       is waiting on a server. */
    stepUpActions: [],
    /* The schema's default, shown rather than persisted. Demo mode refuses the
       probation switch — see `DEMO_PROBATION_REFUSAL` — so there is no local
       answer to carry, and a number somebody had "set" here would describe a
       policy no employee record in this browser was created under. */
    probationMonths: PROBATION_MONTHS_FALLBACK,
    /* No company setting to carry in this browser, for the reason the probation
       switch gives above: a demo company with the mark "on" would read as asking
       for one while no form drawn here ever did. */
    overallMark: null,
    /* No record is kept in a browser, so no period is chosen here either. */
    workEvidenceMonths: undefined,
    /* Nothing is pinned, flagged or suggested in a browser: those need the
       server, and a switch for them would describe no record anywhere. */
    workInAnswers: null,
    /* Nothing is closed as won't do, accepted, hinted or pre-filled in a browser: those need the
       server, and a switch for them would describe no record anywhere. */
    workAssists: null,
    /* Nothing is sent to a person in a browser, so there is no limit on how often to send it. */
    reviewRoundLimit: null,
    /* The demo has no sections to set out or ask of anybody, for the reason the overall mark
       gives: a switch for it would describe no appraisal anywhere. */
    useSubsections: null,
    /* Subsections are not weighted in a browser either: there are none to weight. */
    weightSubsections: null,
    /* No department has weights in a browser, so there is no rule to switch. */
    keepStartingDepartmentWeights: null,
    subDepartmentsFollowParent: null,
    /* No letters are kept in a browser, so no switch is offered for them. */
    queriesSaid: false,
    /* Nobody switches a demo company off. */
    earlyPay: true,
    earnedWage: null,
    earnedWageOffered: null,
    /* There is no lender in a demo, and a demo that offered one would be
       offering somebody money that does not exist. */
    lending: false,
    lendingOn: false,
    headcountBand: demo.headcountBand,
    setupStep: demo.setupStep,
    totalSteps: DEMO_QUESTIONS.length,
    setupCompletedAt: demo.setupCompletedAt,
    setupRequired: demo.setupCompletedAt === null,
    loading: false,
    error: null,
    source: "demo",
  };
}

/**
 * Load once per session key.
 *
 * The key is `api:<organizationId>` or `demo`, so signing out of one company
 * and into another reloads rather than showing the previous company's nav.
 */
async function ensure(key: string, force = false): Promise<void> {
  if (!force && loadedFor === key) return;
  if (inflight) return inflight;

  loadedFor = key;
  if (!cache.loading) set({ ...cache, loading: true, error: null });

  inflight = (async () => {
    try {
      if (key === "demo") {
        set(fromDemo(readDemo()));
        return;
      }
      set(fromApi(await setup.features()));
    } catch (error) {
      /* A failed load must not invent flags. The last known state stays, with a
         message beside it — a nav that guesses is worse than one that is stale. */
      set({
        ...cache,
        loading: false,
        error,
      });
    } finally {
      inflight = null;
    }
  })();

  return inflight;
}

/** Writes straight into the cache, so every screen sees it at once. */
function commit(features: ApiFeatures) {
  set(fromApi(features));
}

/* --------------------------------------------------------------------- hooks */

function useLoadedState(): State {
  const { isConnected, isLoading, user } = useSession();
  const state = useSyncExternalStore(
    subscribe,
    () => cache,
    () => LOADING,
  );

  const key = isConnected ? `api:${user?.organizationId ?? "self"}` : "demo";

  /* Re-ask when somebody comes back to the window. Not in the key below,
     so the answer is replaced without the screen flashing a skeleton. */
  const revalidation = useRevalidation();
  useEffect(() => {
    /* Nothing to load until the session knows whether it is signed in — loading
       demo first and API second would flash a different nav. */
    if (isLoading) return;
    void ensure(key);
  }, [key, isLoading, revalidation]);

  return state;
}

/**
 * The flags, flat.
 *
 * `const features = useFeatures(); features.loans` — that shape is the point:
 * the sidebar filters items with it, and a filter should not have to reach
 * through a wrapper. `headcountBand` rides along because "how many people do
 * you pay" is the answer that decides two of the flags, and screens legitimately
 * want to know it.
 *
 * Safe to call anywhere, including during the first render on the server: it
 * returns the smallest-product defaults with `loading: true` and never throws.
 */
export function useFeatures(): FeatureFlags & {
  headcountBand: HeadcountBand;
  /** See `State.earlyPay`. */
  earlyPay: boolean;
  setupRequired: boolean;
  setupStep: number;
  totalSteps: number;
  setupCompletedAt: string | null;
  /** See `State.earnedWage`. */
  earnedWage: boolean | null;
  /** See `State.earnedWageOffered`. */
  earnedWageOffered: boolean | null;
  /** See `State.lending`. */
  lending: boolean;
  /** See `State.lendingOn`. */
  lendingOn: boolean;
  loading: boolean;
  /**
   * The failure itself, not its sentence.
   *
   * This used to be `string | null` — `error.message` pulled off an `ApiError`
   * and the class thrown away. `LoadFailure` chooses its advice from the class,
   * so every screen reading this fell to the general branch: no "sign in
   * again" for a 401, no "wait a moment" for a 429, and no Try again button,
   * since offering one depends on knowing the failure could pass. Keeping the
   * caught value costs nothing and lets the one component that renders it do
   * its job.
   */
  error: unknown;
  /** `"api"` or `"demo"` once loaded. Screens that say which mode they are in. */
  source: Source;
  reload: () => void;
} {
  const state = useLoadedState();
  const { isConnected, user } = useSession();

  const reload = useCallback(() => {
    void ensure(
      isConnected ? `api:${user?.organizationId ?? "self"}` : "demo",
      true,
    );
  }, [isConnected, user?.organizationId]);

  return {
    ...state.flags,
    headcountBand: state.headcountBand,
    earlyPay: state.earlyPay,
    setupRequired: state.setupRequired,
    setupStep: state.setupStep,
    totalSteps: state.totalSteps,
    setupCompletedAt: state.setupCompletedAt,
    earnedWage: state.earnedWage,
    earnedWageOffered: state.earnedWageOffered,
    lending: state.lending,
    lendingOn: state.lendingOn,
    loading: state.loading,
    error: state.error,
    source: state.source,
    reload,
  };
}

/**
 * The settings page's hook: the same state, plus the write.
 *
 * `editable` is false when the API is connected and this account has no
 * `MANAGE_SETTINGS` — the reads are open to everybody because the nav is built
 * from them, but reshaping the product for the whole company is not.
 */
export function useFeatureSettings() {
  const state = useLoadedState();
  const { isConnected, can } = useSession();
  const [saving, setSaving] = useState<
    | FeatureKey
    | "headcountBand"
    | "overallMark"
    | "workEvidenceRetentionMonths"
    | "workInAnswers"
    | "workAssists"
    | "reviewRoundLimit"
    | "useSubsections"
    | "weightSubsections"
    | "keepStartingDepartmentWeights"
    | "subDepartmentsFollowParent"
    | null
  >(null);

  const editable = !isConnected || can("MANAGE_SETTINGS");

  const save = useCallback(
    async (
      patch: FeaturePatch,
      field:
        | FeatureKey
        | "headcountBand"
        | "overallMark"
        | "workEvidenceRetentionMonths"
        | "workInAnswers"
        | "workAssists"
        | "reviewRoundLimit"
        | "useSubsections"
        | "weightSubsections"
        | "keepStartingDepartmentWeights"
        | "subDepartmentsFollowParent",
    ): Promise<FeatureFlags & { headcountBand: HeadcountBand }> => {
      setSaving(field);
      try {
        if (!isConnected) {
          const next = writeDemo(demoApply(readDemo(), patch));
          set(fromDemo(next));
          return { ...next.flags, headcountBand: next.headcountBand };
        }
        const features = await setup.updateFeatures(patch);
        commit(features);
        return {
          departments: features.departments,
          surveys: features.surveys,
          projects: features.projects ?? false,
          wellness: features.wellness ?? false,
          twoFactor: features.twoFactor,
          grades: features.grades,
          shifts: features.shifts,
          loans: features.loans,
          expenses: features.expenses,
          appraisals: features.appraisals,
          hiring: features.hiring,
          attendance: features.attendance,
          taxSetup: features.taxSetup,
          pensionSetup: features.pensionSetup,
          bankDetails: features.bankDetails,
          multiAppraiser: features.multiAppraiser,
          leaveTwoStepApproval: features.leaveTwoStepApproval,
          probationTracking: features.probationTracking,
          appOpenTracking: features.appOpenTracking ?? false,
          smsDigest: features.smsDigest ?? false,
          birthdayGreetings: features.birthdayGreetings ?? false,
          queries: features.queries ?? false,
          aiSuggestions: features.aiSuggestions ?? false,
          aiAssistant: features.aiAssistant ?? false,
          aiAppraisals: features.aiAppraisals ?? false,
          headcountBand: features.headcountBand,
        };
      } finally {
        setSaving(null);
      }
    },
    [isConnected],
  );

  return {
    flags: state.flags,
    headcountBand: state.headcountBand,
    loading: state.loading,
    error: state.error,
    source: state.source,
    setupRequired: state.setupRequired,
    editable,
    saving,
    /** Returns the state the server settled on, which may not be what was sent. */
    setFeature: useCallback(
      (key: FeatureKey, value: boolean) => {
        const patch: FeaturePatch = {};
        patch[key] = value;
        return save(patch, key);
      },
      [save],
    ),
    setHeadcountBand: useCallback(
      (headcountBand: HeadcountBand) =>
        save({ headcountBand }, "headcountBand"),
      [save],
    ),
    /**
     * Which acts need a code. **The whole set, not a patch.**
     *
     * The API takes the list as "these and only these", because a removal
     * cannot be expressed as a partial one — same reasoning as the appraiser
     * weights, where the set is the fact and half a set is not a smaller fact.
     * So the caller sends the array it wants to end up with.
     */
    setStepUpActions: useCallback(
      (stepUpActions: StepUpAction[]) => save({ stepUpActions }, "twoFactor"),
      [save],
    ),
    stepUpActions: state.stepUpActions,
    /**
     * How long a probation runs, in months.
     *
     * Changing it moves **nobody already on one**. Their end date is a column
     * on their own record from the day they were created, and re-dating it
     * from a setting would move a decision somebody is owed notice of. The
     * screen says this beside the field rather than leaving it to be found out.
     */
    setProbationMonths: useCallback(
      (probationMonths: number) =>
        save({ probationMonths }, "probationTracking"),
      [save],
    ),
    probationMonths: state.probationMonths,
    /** See `State.overallMark`. */
    overallMark: state.overallMark,
    /**
     * Whether appraisal forms end with an overall mark. Takes effect on the next
     * form anybody opens; a mark already given is never touched.
     */
    setOverallMark: useCallback(
      (overallMark: boolean) => save({ overallMark }, "overallMark"),
      [save],
    ),
    /** See `State.workEvidenceMonths`. */
    workEvidenceMonths: state.workEvidenceMonths,
    /**
     * How long the work behind a final rating is kept, in months; `null` stops
     * keeping it. It changes only ratings made final afterwards: a record already
     * kept keeps the date it was given.
     */
    setWorkEvidenceMonths: useCallback(
      (workEvidenceRetentionMonths: number | null) =>
        save({ workEvidenceRetentionMonths }, "workEvidenceRetentionMonths"),
      [save],
    ),
    /** See `State.workInAnswers`. */
    workInAnswers: state.workInAnswers,
    /**
     * Whether people may use their own finished project work in their review answers. Turning it
     * off keeps everything already written and stops anything new; it takes effect for the next
     * thing anybody does, and nothing already sent is touched.
     */
    setWorkInAnswers: useCallback(
      (workInAnswers: boolean) => save({ workInAnswers }, "workInAnswers"),
      [save],
    ),
    /** See `State.workAssists`. */
    workAssists: state.workAssists,
    /**
     * Whether the assists are offered. Turning it off deletes nothing, because they store nothing and
     * the two marks on a task are recordings that stay; it takes effect for the next thing anybody
     * does.
     */
    setWorkAssists: useCallback(
      (workAssists: boolean) => save({ workAssists }, "workAssists"),
      [save],
    ),
    /** See `State.reviewRoundLimit`. */
    reviewRoundLimit: state.reviewRoundLimit,
    /**
     * How many times HR may send one manager review to the person it is about for a response. It moves
     * no round already sent.
     */
    setReviewRoundLimit: useCallback(
      (reviewRoundLimit: number) =>
        save({ reviewRoundLimit }, "reviewRoundLimit"),
      [save],
    ),
    /** See `State.useSubsections`. */
    useSubsections: state.useSubsections,
    /**
     * Whether the company uses subsections under its sections. Turning it off deletes nothing:
     * every subsection and every rating stays, and the screens that file or group by subsection
     * stop offering it. It takes effect for the next thing anybody does.
     */
    setUseSubsections: useCallback(
      (useSubsections: boolean) => save({ useSubsections }, "useSubsections"),
      [save],
    ),
    /** See `State.weightSubsections`. */
    weightSubsections: state.weightSubsections,
    /**
     * Whether each subsection has its own weight inside its section. The server turns it off by
     * itself when Use subsections goes off, and keeps what was typed, so a later switch back on
     * finds the weights where they were.
     */
    setWeightSubsections: useCallback(
      (weightSubsections: boolean) =>
        save({ weightSubsections }, "weightSubsections"),
      [save],
    ),
    /** See `State.keepStartingDepartmentWeights`. */
    keepStartingDepartmentWeights: state.keepStartingDepartmentWeights,
    /**
     * Which department's weights a person who changes department during a period is scored on. It is
     * fixed for each period when the period starts, so it moves no score in one that has started.
     */
    setKeepStartingDepartmentWeights: useCallback(
      (keepStartingDepartmentWeights: boolean) =>
        save(
          { keepStartingDepartmentWeights },
          "keepStartingDepartmentWeights",
        ),
      [save],
    ),
    /** See `State.subDepartmentsFollowParent`. */
    subDepartmentsFollowParent: state.subDepartmentsFollowParent,
    /**
     * Whether a sub-department with no weights of its own is scored on those of the department above it.
     * Fixed for each period when the period starts, so it moves no score in one that has started.
     */
    setSubDepartmentsFollowParent: useCallback(
      (subDepartmentsFollowParent: boolean) =>
        save({ subDepartmentsFollowParent }, "subDepartmentsFollowParent"),
      [save],
    ),
    /** See `State.queriesSaid`. */
    queriesSaid: state.queriesSaid,
  };
}

/* -------------------------------------------------------------- the wizard */

type WizardState = {
  questions: ApiWizardQuestion[];
  /** Answered up to here. `0` means nothing answered. */
  step: number;
  setupCompletedAt: string | null;
  /**
   * What this company deducts, so an option can be marked "Now".
   *
   * **Null means unknown, not "everything on".** A company with no settings row
   * has not answered, and marking "Yes" from a default would tell somebody they
   * had answered a question nobody asked them.
   */
  deductions: PayrollDeductions | null;
  loading: boolean;
  /**
   * The failure itself, not its sentence.
   *
   * This used to be `string | null` — `error.message` pulled off an `ApiError`
   * and the class thrown away. `LoadFailure` chooses its advice from the class,
   * so every screen reading this fell to the general branch: no "sign in
   * again" for a 401, no "wait a moment" for a 429, and no Try again button,
   * since offering one depends on knowing the failure could pass. Keeping the
   * caught value costs nothing and lets the one component that renders it do
   * its job.
   */
  error: unknown;
};

/**
 * What the demo company deducts, or null.
 *
 * Null connected — `useDeductionSwitches` reads the real thing from
 * `GET /payroll/settings` there — and null while the store is still loading.
 * Every caller has to treat null as "no local answer applies", never as "all
 * three off": an absence and a zero are different claims, and on this one they
 * are the difference between a payslip with tax on it and one without.
 */
export function useDemoDeductions(): PayrollDeductions | null {
  return useLoadedState().deductions;
}

/**
 * The wizard, fetched.
 *
 * Only mounted on `/setup`, so this one is a plain hook rather than a singleton:
 * one screen, one request. The questions are the server's — see the note at the
 * top of `lib/api/setup.ts` for why none of them are written here.
 */
export function useWizard() {
  const { isConnected, isLoading, can } = useSession();
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<WizardState>({
    questions: [],
    step: 0,
    setupCompletedAt: null,
    deductions: null,
    loading: true,
    error: null,
  });

  /* Re-ask when somebody comes back to the window. Not in the key below,
     so the answer is replaced without the screen flashing a skeleton. */
  const revalidation = useRevalidation();
  useEffect(() => {
    if (isLoading) return;
    let cancelled = false;

    void (async () => {
      if (!isConnected) {
        const demo = readDemo();
        if (cancelled) return;
        setState({
          questions: DEMO_QUESTIONS,
          step: demo.setupStep,
          setupCompletedAt: demo.setupCompletedAt,
          deductions: demo.deductions,
          loading: false,
          error: null,
        });
        return;
      }
      try {
        const wizard = await setup.wizard();
        if (cancelled) return;
        setState({
          questions: wizard.questions,
          step: wizard.step,
          setupCompletedAt: wizard.setupCompletedAt,
          deductions: wizard.payroll,
          loading: false,
          error: null,
        });
      } catch (error) {
        if (cancelled) return;
        setState((current) => ({
          ...current,
          loading: false,
          error,
        }));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isConnected, isLoading, attempt, revalidation]);

  const answer = useCallback(
    async (questionId: string, value: string): Promise<void> => {
      if (!isConnected) {
        const option = optionFor(questionId, value);
        const question = DEMO_QUESTIONS.find((q) => q.id === questionId);
        if (!option || !question) return;
        const current = readDemo();
        const next = writeDemo({
          ...demoApply(current, option.sets),
          /* The two payroll questions write here rather than into `flags`. Same
             split as the API, so the demo cannot answer a question the connected
             product answers differently. */
          deductions: { ...current.deductions, ...option.payroll },
          setupStep: Math.max(current.setupStep, question.step),
        });
        set(fromDemo(next));
        setState((s) => ({
          ...s,
          step: next.setupStep,
          deductions: next.deductions,
        }));
        return;
      }
      const result = await setup.answer(questionId, value);
      commit(result);
      setState((s) => ({
        ...s,
        step: result.setupStep,
        deductions: result.payroll,
      }));
    },
    [isConnected],
  );

  /**
   * Finish.
   *
   * Returns what was seeded when the API did the seeding, and `null` in demo
   * mode — where nothing was created, and saying otherwise would be a lie about
   * the one part of setup that does real work.
   */
  const complete = useCallback(async (): Promise<ApiSeeded | null> => {
    if (!isConnected) {
      const current = readDemo();
      const next = writeDemo({
        ...current,
        setupStep: DEMO_QUESTIONS.length,
        setupCompletedAt: current.setupCompletedAt ?? new Date().toISOString(),
      });
      set(fromDemo(next));
      setState((s) => ({ ...s, setupCompletedAt: next.setupCompletedAt }));
      return null;
    }
    const result = await setup.complete();
    commit(result);
    setState((s) => ({ ...s, setupCompletedAt: result.setupCompletedAt }));
    return result.seeded;
  }, [isConnected]);

  const reload = useCallback(() => {
    setState((s) => ({ ...s, loading: true, error: null }));
    setAttempt((n) => n + 1);
  }, []);

  return {
    ...state,
    /** False when this account may read the questions but not answer them. */
    canAnswer: !isConnected || can("MANAGE_SETTINGS"),
    answer,
    complete,
    reload,
  };
}

/**
 * Whether a screen may offer or list subsections: the company's **Use subsections** switch, read the
 * way every screen reads it. `null` (the server has not said, or there is no server) is read as
 * **on**, never off, because hiding what a server that cannot say has would change what somebody is
 * shown for nothing; see `showsSubsections`. Turning the switch off deletes nothing.
 */
export function useShowsSubsections(): boolean {
  /* The loaded state alone, not `useFeatureSettings`: reading a flag asks nothing of who is signed in,
     and the settings hook does (it works out whether the reader may change it). */
  return showsSubsections(useLoadedState().useSubsections);
}

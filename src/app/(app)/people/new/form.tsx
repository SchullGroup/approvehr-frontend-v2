"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { FileUp, Lock, Save } from "lucide-react";
import {
  ApprovalMark,
  Button,
  ButtonLink,
  Disclosure,
  EmptyState,
  Fact,
  Facts,
  Field,
  Input,
  LedgerColumns,
  LedgerSection,
  Modal,
  Money,
  Picker,
  RowActions,
  Select,
  StepRail,
  SuccessMoment,
  useStepper,
  useToast,
  type Step,
} from "@/components/ui";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { AccountVerificationHint } from "@/components/payments/account-verification";
import { ApiError } from "@/lib/api/client";
import { koboFromDecimal } from "@/lib/api/payroll";
import type { RecordFieldKey } from "@/lib/api/setup";
import { sourceNote } from "@/lib/demo";
import { useCan } from "@/lib/permissions";
import { NIGERIAN_BANKS } from "@/lib/reference/banks";
import {
  NIGERIAN_STATES,
  PENSION_PROVIDER_OTHER,
  PENSION_PROVIDERS,
  isOtherPensionProvider,
} from "@/lib/reference/lists";
import { useWorkLocations } from "@/lib/store/attendance";
import { useOrgTaxState } from "@/lib/store/company";
import { NO_DEPARTMENT } from "@/lib/store/demo-structure";
import { useDepartments } from "@/lib/store/departments";
import {
  BLANK_DRAFT,
  savedAgo,
  useEmployeeDraft,
  type EmployeeDraft,
} from "@/lib/store/employee-draft";
import {
  nextIdentity,
  useEmployeeStore,
  validateEmployee,
} from "@/lib/store/employees";
import {
  useEmployeeDirectory,
  useEmployeeMutations,
} from "@/lib/store/employees-api";
import { useFeatures } from "@/lib/store/features";
import { useJobRoles } from "@/lib/store/job-roles";
import { useRoles } from "@/lib/store/permissions";
import { formatDay } from "@/lib/time";
import {
  fullName,
  payrollGapsFor,
  type Employee,
  type EmploymentType,
} from "@/lib/types";
import { leaveThen, useUnsavedGuard } from "@/lib/use-unsaved-guard";
import { PayField, type PaidPer } from "@/components/people/pay";
import { FirstPayslip } from "./first-payslip";
import { inviteWarningFrom } from "./invite-outcome";
import { titleForRole } from "./job-role";

/*
 * Adding a starter, in three short steps and a check.
 *
 * The person we are selling to is not an HR manager: it is somebody with five
 * staff who has never heard the phrase "pension PIN". So:
 *
 * 1. A name, a job title and a start date are all `POST /employees` needs
 *    (`approvehr-api/tests/employees.test.ts`). Pay can wait until it is agreed;
 *    payroll names anybody with none set.
 * 2. Bank, tax and pension are one step that can be skipped. A company can turn
 *    any of the three off for good in Settings, which hides it here and deletes
 *    nothing.
 * 3. The record saves incomplete, and the end says the one thing payroll would
 *    hold them back for, with the way to add it.
 *
 * Connected, `POST /employees`, which needs `EDIT_RECORDS`, so the form is not
 * offered without it. Demo, the localStorage store, and the page says so.
 *
 * Departments, locations and managers are sent as ids: a name is stripped by the
 * API rather than refused, so it would look saved and quietly not be.
 */

/* The capital used to be "Abuja" here and "FCT" on the company form, and PAYE is
   sent to a state revenue service, so the two never joined up. One list each. */
const TAX_STATES = NIGERIAN_STATES;
const PFAS = PENSION_PROVIDERS;

const HOME = [
  { href: "/people", label: "Employees" },
  { href: "/people/new", label: "Add employee" },
];

/** Digits and one decimal point. What a money input is allowed to become. */
const money = (value: string) => value.replace(/[^\d.]/g, "");

/** `money`, keeping a leading minus: gross pay may be any figure HR enters. */
const signedMoney = (value: string) => {
  const digits = money(value);
  return digits && value.trim().startsWith("-") ? `-${digits}` : digits;
};

/** A message against one field, by the draft's own name for it. */
type FormError = { field: string; message: string };

/**
 * Puts the caret on the field a message belongs to. By a `data-` attribute and
 * not an `id`: `Field` makes the id its label points at.
 */
function focusField(field: string) {
  document
    .querySelector<HTMLElement>(`[data-employee-field="${field}"]`)
    ?.focus();
}

/** Which step owns each field, for jumping back to an error from the review. */
const OWNER: Record<string, string> = {
  firstName: "who",
  lastName: "who",
  middleName: "who",
  gender: "who",
  email: "who",
  phone: "who",
  dateOfBirth: "who",
  addressLine: "who",
  nin: "who",
  stateOfOrigin: "who",
  lgaOfOrigin: "who",
  religion: "who",
  jobTitle: "job",
  startDate: "job",
  grossMonthly: "job",
  taxState: "extras",
  tin: "extras",
  annualRent: "extras",
  pensionPin: "extras",
  nhfNumber: "extras",
  bankAccount: "extras",
};

/** The first step's fields kept under "More about them". */
const UNDER_MORE = [
  "middleName",
  "dateOfBirth",
  "gender",
  "addressLine",
  "nin",
  "stateOfOrigin",
  "lgaOfOrigin",
  "religion",
] as const;

/** Everything the skippable step asks for. */
const EXTRAS = [
  "bankName",
  "bankAccount",
  "tin",
  "taxState",
  "annualRent",
  "pensionPin",
  "pensionProvider",
  "nhfNumber",
] as const;

export function NewEmployeeForm() {
  const router = useRouter();
  const toast = useToast();
  /* The local store stays for demo mode only — `nextIdentity` and `create` mint
     and store a `p-NN` record, which is the honest answer with no API and the
     wrong one with one. */
  const local = useEmployeeStore();
  const mutations = useEmployeeMutations();
  const connected = mutations.connected;
  const canCreate = useCan("EDIT_RECORDS");
  const canImport = useCan("IMPORT_DATA");
  /* Creating a department or a location is `MANAGE_SETTINGS` on the API, so the
     "create a new" choice is only there for somebody it would not refuse. */
  const canManageStructure = useCan("MANAGE_SETTINGS");
  /* Both modes, so the manager picker offers real colleagues either way. */
  const directory = useEmployeeDirectory({ pageSize: 200 });
  const departments = useDepartments();
  /* The Job roles catalogue, offered as a choice beside the free-text title
     (U47). Live ones only: an archived role is not one to hire into. */
  const jobRoles = useJobRoles();
  const liveJobRoles = jobRoles.roles.filter((role) => !role.archived);
  const accessRoles = useRoles();
  const locations = useWorkLocations();

  /** Which "create a new" dialog is open, so nobody leaves a half-filled form. */
  const [creating, setCreating] = useState<null | "department" | "location">(
    null,
  );
  const [newName, setNewName] = useState("");
  const [creatingBusy, setCreatingBusy] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  async function commitCreate() {
    const name = newName.trim();
    if (name === "" || creating === null) return;
    setCreatingBusy(true);
    setCreateError(null);
    try {
      if (creating === "department") {
        const made = await departments.create({ name });
        /* Selected immediately. Making somebody create a thing and then hunt for
           it in the list they were already looking at is a small insult. */
        set("departmentId", made.id);
      } else {
        const made = await locations.create({ name });
        set("workLocationId", made.id);
      }
      setCreating(null);
      setNewName("");
    } catch (failure) {
      /* The API's own words: it names a clash by the name that clashed, and says
         when the thing exists but is switched off — which is a different fix. */
      setCreateError(
        failure instanceof Error
          ? failure.message
          : "That could not be created.",
      );
    } finally {
      setCreatingBusy(false);
    }
  }
  const features = useFeatures();
  const drafts = useEmployeeDraft();
  const orgTax = useOrgTaxState();
  const [savingOrgTax, setSavingOrgTax] = useState(false);
  const [orgTaxError, setOrgTaxError] = useState<string | null>(null);

  async function commitOrgTaxState() {
    setSavingOrgTax(true);
    setOrgTaxError(null);
    const ok = await orgTax.setTaxState(draft.taxState);
    setSavingOrgTax(false);
    if (!ok) setOrgTaxError("That was not saved. Try again.");
  }

  const [draft, setDraft] = useState<EmployeeDraft>(BLANK_DRAFT);
  /* What is typed, as it was last blank, saved or resumed: leaving with anything else
     in the form asks first. */
  const [kept, setKept] = useState<EmployeeDraft>(BLANK_DRAFT);
  useUnsavedGuard(
    (Object.keys(draft) as (keyof EmployeeDraft)[]).some(
      (field) => draft[field] !== kept[field],
    ),
  );
  const [more, setMore] = useState(false);
  const [errors, setErrors] = useState<FormError[]>([]);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  /* After resuming, discarding or saving, offering to resume is offering them
     their own typing. */
  const [resumeHidden, setResumeHidden] = useState(false);
  /* Whether the pension-provider field is showing its free-text fallback.
     Kept apart from `isOtherPensionProvider(draft.pensionProvider)`: picking
     "Other (specify)" clears the field ready for typing, and if that were the
     only signal the field would read as unset the instant it was chosen and
     the select would flip straight back to itself. */
  const [providerOtherChosen, setProviderOtherChosen] = useState(false);
  const [added, setAdded] = useState<{
    id: string;
    name: string;
    /** Where the invitation went, when one was sent. */
    invited: string | null;
    /** A missing bank account: the one thing payroll holds them back for. */
    needsBank: boolean;
    /** See `inviteWarningFrom`. Null in demo mode, where nothing is ever sent. */
    inviteWarning: string | null;
  } | null>(null);

  const set = <K extends keyof EmployeeDraft>(
    key: K,
    value: EmployeeDraft[K],
  ) => {
    setDraft((d) => ({ ...d, [key]: value }));
    setErrors((x) => x.filter((e) => e.field !== key));
  };

  const errorFor = (field: string) =>
    errors.find((e) => e.field === field)?.message;

  /* Which groups this company has switched on. Read into a plain record rather
     than memoised: `useFeatures()` hands back a fresh object every render, so a
     memo over it would either never settle or need the whole object as a
     dependency — and filtering three keys costs nothing. */
  const enabled: Record<RecordFieldKey, boolean> = {
    taxSetup: features.taxSetup,
    pensionSetup: features.pensionSetup,
    bankDetails: features.bankDetails,
  };
  const hasExtras = Object.values(enabled).some(Boolean);

  /* Read by step id and never by index: the flags arrive late, and the list
     shrinking under somebody must land them on a real step. */
  const steps = useMemo<Step[]>(
    () => [
      { id: "who", label: "Who they are" },
      { id: "job", label: "Job and pay" },
      ...(hasExtras
        ? [{ id: "extras", label: "Bank, tax and pension", optional: true }]
        : []),
      { id: "review", label: "Check" },
    ],
    [hasExtras],
  );

  const stepper = useStepper(steps);
  const stepId = stepper.current?.id ?? "who";
  const stepAt = (id: string) => steps.findIndex((step) => step.id === id);

  /**
   * The typed figure, or **null** when nothing was typed.
   *
   * Not `|| 0`, which is what it used to be: zero would be sent as a salary and
   * the person would be created on ₦0 a month. Null means nobody has agreed
   * one, the column stays empty, and payroll raises `missing_pay` naming them.
   */
  const [paidPer, setPaidPer] = useState<PaidPer>("month");
  const typedGross = Number(signedMoney(draft.grossMonthly));
  const gross =
    signedMoney(draft.grossMonthly) !== "" && Number.isFinite(typedGross)
      ? typedGross
      : null;

  /* Whole kobo, from the string the user typed rather than from `gross`. A float
     multiply is how a figure ends up a kobo out; `koboFromDecimal` splits on the
     point and works in integers instead. */
  const grossKobo = koboFromDecimal(signedMoney(draft.grossMonthly) || "0");

  /* Empty is undeclared, and undeclared is not zero — see the field's own help
     text, and `Employee.annualRentKobo`. */
  const rentDeclared = money(draft.annualRent).trim() !== "";
  const annualRentKobo = rentDeclared
    ? koboFromDecimal(money(draft.annualRent))
    : null;

  /* The names behind the two ids, for the local store and for nothing else.
     Looked up rather than kept in state so they cannot fall out of step with the
     id that was actually chosen. */
  const departmentName =
    departments.flat.find((d) => d.id === draft.departmentId)?.name ?? null;
  const locationName =
    locations.locations.find((l) => l.id === draft.workLocationId)?.name ??
    null;

  /* Connected, only what the database's own list holds. */
  const types = connected
    ? [
        { value: "full_time", label: "Full time" },
        { value: "part_time", label: "Part time" },
        { value: "contract", label: "Contract" },
        { value: "intern", label: "Internship" },
        { value: "nysc", label: "NYSC" },
      ]
    : [
        { value: "full_time", label: "Full time" },
        { value: "contract", label: "Contract" },
        { value: "internship", label: "Internship" },
      ];

  const needsBank = payrollGapsFor({
    bankAccount: draft.bankAccount || null,
    pensionPin: draft.pensionPin || null,
    tin: draft.tin || null,
  }).some((gap) => gap.blocking);
  const skipping = EXTRAS.every((field) => draft[field].trim() === "");

  /* ---------------------------------------------------------- validation */

  /**
   * Format checks for the fields "Who they are" owns, run only on ones
   * somebody actually filled in.
   *
   * Kept apart from `formatErrors` below: these three render on the "who"
   * step, not "extras", and validating them there — as one function used to —
   * meant a bad phone number typed on step one silently blocked the Continue
   * button two steps later, with no field on screen to show the error on.
   */
  function identityFormatErrors(): FormError[] {
    return validateEmployee({
      ...(draft.email ? { email: draft.email } : {}),
      ...(draft.phone ? { phone: draft.phone } : {}),
      ...(draft.dateOfBirth ? { dateOfBirth: draft.dateOfBirth } : {}),
    });
  }

  /** Format checks for the fields Extras owns, run only on ones somebody
      actually filled in. */
  function formatErrors(): FormError[] {
    return validateEmployee({
      ...(draft.tin ? { tin: draft.tin } : {}),
      ...(draft.pensionPin ? { pensionPin: draft.pensionPin } : {}),
    });
  }

  /**
   * What is wrong with one step.
   *
   * Required fields are checked on the step that asks for them, and only on it —
   * so somebody on step one is never told about a salary they have not been
   * shown a field for yet. The review step checks everything, because it is the
   * one that submits.
   */
  function problemsWith(id: string): FormError[] {
    const found: FormError[] = [];
    const identity = () => {
      if (!draft.firstName.trim())
        found.push({ field: "firstName", message: "First name is required." });
      if (!draft.lastName.trim())
        found.push({ field: "lastName", message: "Last name is required." });
      found.push(...identityFormatErrors());
    };
    const job = () => {
      if (!draft.jobTitle.trim())
        found.push({ field: "jobTitle", message: "Job title is required." });
      if (!draft.startDate)
        found.push({ field: "startDate", message: "Start date is required." });
      /* Pay is not required to add somebody, and any figure HR types is
         taken as it is, zero and negative included: the product owner's
         instruction. Payroll names anybody with none set. */
    };
    const optional = () => {
      const bank = draft.bankAccount.replace(/\s/g, "");
      if (bank && !/^\d{10}$/.test(bank)) {
        found.push({
          field: "bankAccount",
          message: "A NUBAN account number is 10 digits.",
        });
      }
      if (rentDeclared && !Number.isFinite(Number(money(draft.annualRent)))) {
        found.push({
          field: "annualRent",
          message: "Enter the yearly rent as a number, or leave it blank.",
        });
      }
      found.push(...formatErrors());
    };

    if (id === "who") identity();
    if (id === "job") job();
    if (id === "extras") optional();
    if (id === "review") {
      identity();
      job();
      optional();
    }
    return found;
  }

  /* -------------------------------------------------------------- actions */

  function raise(found: FormError[]) {
    setErrors(found);
    const first = found[0];
    if (!first) return;
    if ((UNDER_MORE as readonly string[]).includes(first.field)) setMore(true);
    /* One frame so a step or a part that just opened has its field to focus. */
    requestAnimationFrame(() => focusField(first.field));
  }

  /** Continue. Validates the step in hand, then moves. */
  function forward() {
    const found = problemsWith(stepId);
    if (found.length > 0) {
      raise(found);
      return;
    }
    setErrors([]);
    stepper.next();
    window.scrollTo({ top: 0 });
  }

  function saveDraft() {
    drafts.save(draft, stepper.index);
    setKept(draft);
    setResumeHidden(true);
    toast.push({ title: "Draft saved in this browser", tone: "success" });
  }

  function resumeDraft() {
    const saved = drafts.saved;
    setResumeHidden(true);
    if (!saved) return;
    setDraft(saved.draft);
    setKept(saved.draft);
    setMore(UNDER_MORE.some((field) => saved.draft[field] !== ""));
    setErrors([]);
    /* Recomputed from the resumed value, not carried over from whatever this
       session's toggle happened to be — `isOtherPensionProvider` picks the
       free-text view back up on its own if the resumed provider is custom. */
    setProviderOtherChosen(false);
    stepper.goTo(saved.step);
  }

  function discardDraft() {
    drafts.discard();
    setResumeHidden(true);
  }

  /** Back to a blank first step, for the next person. */
  function blank() {
    setAdded(null);
    setProviderOtherChosen(false);
    stepper.reset();
  }

  async function submit() {
    const found = problemsWith("review");
    if (found.length > 0) {
      /* The offending field can be two steps back, so go there before focusing
         it — an error message on a step nobody is looking at is not a message. */
      const index = stepAt(OWNER[found[0].field] ?? "who");
      if (index >= 0) stepper.goTo(index);
      raise(found);
      return;
    }

    const name = `${draft.firstName.trim()} ${draft.lastName.trim()}`;
    setRefused(null);
    setBusy(true);
    try {
      const { id, invited, inviteWarning } = connected
        ? await createOnApi()
        : { id: createLocally(), invited: false, inviteWarning: null };

      setAdded({
        id,
        name,
        invited: invited ? draft.email.trim() : null,
        needsBank,
        inviteWarning,
      });
      setDraft(BLANK_DRAFT);
      setKept(BLANK_DRAFT);
      setMore(false);
      setErrors([]);
      /* A draft that has become a real record is not a draft. */
      drafts.discard();
      setResumeHidden(true);
      window.scrollTo({ top: 0 });
    } catch (error) {
      /* The API names the field and says what is wrong, so it goes on the input.
         Its names match this form's except money, which it reports in kobo. */
      const fieldErrors: FormError[] =
        error instanceof ApiError
          ? error.fieldErrors.map((d) => ({
              field:
                d.field === "annualRentKobo"
                  ? "annualRent"
                  : d.field === "grossMonthlyKobo" ||
                      d.field === "dailyRateKobo"
                    ? "grossMonthly"
                    : d.field,
              message: d.message,
            }))
          : [];
      /* A message with no input to sit on would be shown nowhere, so anything
         else the API named is said beside the button. */
      const onAnInput = fieldErrors.filter(
        (e) => stepAt(OWNER[e.field] ?? "") >= 0,
      );
      const first = onAnInput[0];

      if (first) {
        stepper.goTo(stepAt(OWNER[first.field] ?? ""));
        raise(onAnInput);
      } else {
        setRefused(
          fieldErrors[0]?.message ??
            (error instanceof ApiError
              ? error.message
              : "They were not added. Try again."),
        );
      }
    } finally {
      setBusy(false);
    }
  }

  /** Returns the new record's id, which is a uuid the server chose. */
  async function createOnApi(): Promise<{
    id: string;
    /** Only what the server says it sent: no word from it is not a yes. */
    invited: boolean;
    inviteWarning: string | null;
  }> {
    const created = await mutations.create({
      firstName: draft.firstName.trim(),
      lastName: draft.lastName.trim(),
      jobTitle: draft.jobTitle.trim(),
      ...(draft.jobRoleId ? { jobRoleId: draft.jobRoleId } : {}),
      startDate: draft.startDate,
      /* Omitted, not zeroed, when nobody has agreed a figure. */
      ...(gross === null
        ? {}
        : paidPer === "day"
          ? { dailyRate: gross }
          : { grossMonthly: gross }),
      /* No field on this form asks for login access directly — granting one is
         the invite flow's decision (the record page, or `/people/attendance`'s
         bulk setup), not this form's. So it is implied by whether an email was
         given, matching what the API actually requires: `canLogin` defaults
         `true`, which demands an email, and most staff being added here have
         no work email and were never going to sign in anywhere. A driver added
         with no email would otherwise fail on that refusal with no field on
         screen to explain it. */
      canLogin: draft.email.trim() !== "",
      /* And send them the invitation, when there is somewhere to send it.
         ------------------------------------------------------------------
         Recording a work address on a staff form is the intent to give
         somebody a login — there is no other reason to type one here — so
         this stops making somebody ask twice, once on this form and again
         from the directory.

         Sent as an instruction rather than inferred by the API, which is why
         there is a flag at all: `POST /employees` must not send mail as a side
         effect for every other caller. The consequence is stated on the form
         beside the email field, so it is a decision somebody can see and undo
         before the click rather than find in a sent folder. */
      invite: draft.email.trim() !== "",
      /* Which access role that invitation carries.
         ------------------------------------------------------------------
         The feedback's flow in its own words: *"Create Employee → Assign
         Employee ID → Assign Department lead/line Manager → Assign Role →
         Configure Access → Save → Automatic Invitation Sent"* — one form,
         rather than a create followed by two more screens.

         Omitted when nobody chose, and omitted is not "no access": the API
         falls back to the Employee role, which is what every invitation has
         always carried. `assertCanGrant` on the server refuses a role whose
         permissions the person filling this in does not hold themselves, so a
         field here cannot mint an administrator. */
      ...(draft.accessRoleId && draft.email.trim()
        ? { accessRoleId: draft.accessRoleId }
        : {}),
      status: draft.status,
      employmentType: draft.employmentType,
      /* Omitted rather than defaulted: the API falls back to the company's own
         PAYE state, which beats this form guessing Lagos. */
      ...(draft.taxState ? { taxState: draft.taxState } : {}),
      ...(draft.email.trim() ? { email: draft.email.trim() } : {}),
      ...(draft.phone.trim() ? { phone: draft.phone.trim() } : {}),
      ...(draft.dateOfBirth ? { dateOfBirth: draft.dateOfBirth } : {}),
      ...(draft.gender ? { gender: draft.gender } : {}),
      ...(draft.middleName.trim()
        ? { middleName: draft.middleName.trim() }
        : {}),
      ...(draft.departmentId ? { departmentId: draft.departmentId } : {}),
      ...(draft.workLocationId ? { workLocationId: draft.workLocationId } : {}),
      ...(draft.managerId ? { managerId: draft.managerId } : {}),
      ...(draft.bankName ? { bankName: draft.bankName } : {}),
      ...(draft.bankAccount.trim()
        ? { bankAccount: draft.bankAccount.trim() }
        : {}),
      ...(draft.pensionPin.trim()
        ? { pensionPin: draft.pensionPin.trim() }
        : {}),
      ...(draft.pensionProvider
        ? { pensionProvider: draft.pensionProvider }
        : {}),
      ...(draft.tin.trim() ? { tin: draft.tin.trim() } : {}),
      ...(draft.nhfNumber.trim() ? { nhfNumber: draft.nhfNumber.trim() } : {}),
      /* Omitted rather than sent empty: the API's schemas treat an absent field
         as "leave it alone" and an empty string as a value. */
      ...(draft.addressLine.trim()
        ? { addressLine: draft.addressLine.trim() }
        : {}),
      ...(draft.nin.trim() ? { nin: draft.nin.trim() } : {}),
      ...(draft.stateOfOrigin ? { stateOfOrigin: draft.stateOfOrigin } : {}),
      ...(draft.lgaOfOrigin.trim()
        ? { lgaOfOrigin: draft.lgaOfOrigin.trim() }
        : {}),
      ...(draft.religion.trim() ? { religion: draft.religion.trim() } : {}),
      ...(annualRentKobo === null ? {} : { annualRentKobo }),
    });
    return {
      id: created.id,
      invited: (created.invited?.sent ?? 0) > 0,
      inviteWarning: inviteWarningFrom(created.invited),
    };
  }

  /** Demo mode. A `p-NN` id in this browser, and the screen says so. */
  function createLocally(): string {
    const { id, employeeNo } = nextIdentity(local.all);
    const employee: Employee = {
      id,
      employeeNo,
      firstName: draft.firstName.trim(),
      lastName: draft.lastName.trim(),
      middleName: draft.middleName.trim() || null,
      email: draft.email.trim() || null,
      phone: draft.phone.trim() || null,
      dateOfBirth: draft.dateOfBirth || null,
      ...(draft.gender ? { gender: draft.gender } : {}),
      jobTitle: draft.jobTitle.trim(),
      /* The local store holds display names, so the id picked above is turned
         back into the name it belongs to. */
      /* The shared placeholder, not the literal "Unassigned" this used to write.
         One string has to mean "nobody assigned one" or the departments screen
         counts a person as being in a department called Unassigned — see
         `isUnassigned` in `lib/store/demo-structure.ts`. */
      department: departmentName ?? NO_DEPARTMENT,
      managerId: draft.managerId || null,
      location: locationName ?? "Not set",
      employmentType: draft.employmentType,
      startDate: draft.startDate,
      status: draft.status,
      grossMonthly: paidPer === "day" ? null : gross,
      bankName: draft.bankName || null,
      bankAccount: draft.bankAccount.trim() || null,
      pensionPin: draft.pensionPin.trim() || null,
      pensionProvider: draft.pensionProvider || null,
      /* The local store has no company row to fall back to, so the demo keeps
         the old default here and the field says what it is for. */
      taxState: draft.taxState || "Lagos",
      tin: draft.tin.trim() || null,
      nhfNumber: draft.nhfNumber.trim() || null,
      addressLine: draft.addressLine.trim() || null,
      nin: draft.nin.trim() || null,
      stateOfOrigin: draft.stateOfOrigin || null,
      lgaOfOrigin: draft.lgaOfOrigin.trim() || null,
      religion: draft.religion.trim() || null,
      annualRentKobo,
      rentDeclaredAt: annualRentKobo === null ? null : new Date().toISOString(),
      nextOfKin: null,
    };
    local.create(employee);
    return employee.id;
  }

  function startCreating(what: "department" | "location") {
    setNewName("");
    setCreateError(null);
    setCreating(what);
  }

  const fullNameTyped =
    `${draft.firstName.trim()} ${draft.lastName.trim()}`.trim();
  const payslip =
    /* A day rate has no month to preview until the days are known. */
    paidPer === "month" && gross !== null && gross > 0 ? (
      <FirstPayslip grossKobo={grossKobo} annualRentKobo={annualRentKobo} />
    ) : null;

  /* --------------------------------------------------------------- render */

  if (connected && !canCreate) {
    return (
      <>
        <PageHeader title="Add an employee" breadcrumb={HOME} />
        <PageBody>
          <EmptyState
            plain
            icon={<Lock aria-hidden="true" />}
            title="You cannot add an employee"
            description="Ask whoever manages access."
            action={
              <ButtonLink href="/people" variant="outline" size="sm">
                Back to employees
              </ButtonLink>
            }
          />
        </PageBody>
      </>
    );
  }

  if (added) {
    const first = added.name.split(" ")[0];
    const record = `/people/${added.id}`;
    return (
      <>
        <PageHeader title="Add an employee" breadcrumb={HOME} />
        <PageBody>
          <div className="py-10">
            <SuccessMoment
              align="center"
              focusHeading
              art={<ApprovalMark state="done" size={112} />}
              title={`${added.name} is added`}
              {...(added.invited
                ? {
                    lead: `Their invitation is on its way to ${added.invited}.`,
                  }
                : added.inviteWarning
                  ? { lead: added.inviteWarning }
                  : {})}
              actions={
                <>
                  {added.needsBank ? (
                    <ButtonLink
                      href={`${record}?tab=pay&field=bankAccount`}
                      variant="accent"
                    >
                      Add their bank account
                    </ButtonLink>
                  ) : (
                    <ButtonLink href={record} variant="accent">
                      Open {first}&rsquo;s record
                    </ButtonLink>
                  )}
                  <Button type="button" variant="outline" onClick={blank}>
                    Add another
                  </Button>
                </>
              }
            />
          </div>
        </PageBody>
      </>
    );
  }

  const showResume = Boolean(drafts.saved) && !resumeHidden;
  const manager = directory.employees.find((e) => e.id === draft.managerId);
  const invites = draft.email.trim() !== "";
  const text = (
    field: Exclude<keyof EmployeeDraft, "employmentType" | "status" | "gender">,
  ) => ({
    "data-employee-field": field,
    value: draft[field],
    onChange: (event: React.ChangeEvent<HTMLInputElement>) =>
      set(field, event.target.value),
  });

  return (
    <>
      <PageHeader
        title="Add an employee"
        breadcrumb={HOME}
        meta={
          sourceNote(connected) ? (
            <span className="text-meta text-muted">
              {sourceNote(connected)}
            </span>
          ) : undefined
        }
        action={
          <RowActions
            label="More for adding people"
            items={[
              {
                label: "Save as a draft",
                icon: <Save aria-hidden="true" />,
                onSelect: saveDraft,
                disabled: busy,
              },
              {
                label: "Add several from a spreadsheet",
                icon: <FileUp aria-hidden="true" />,
                href: "/people/import",
                available: canImport,
              },
            ]}
          />
        }
      />
      <PageBody>
        <LedgerColumns
          rail={
            <StepRail
              title="Adding them"
              steps={steps.map((step, i) => ({
                label: step.label,
                ...(step.id === "extras" ? { detail: "Can wait" } : {}),
                state:
                  i === stepper.index
                    ? ("now" as const)
                    : i < stepper.index
                      ? ("done" as const)
                      : ("next" as const),
                ...(i < stepper.index && !busy
                  ? { onSelect: () => stepper.goTo(i) }
                  : {}),
              }))}
            />
          }
        >
          {showResume && drafts.saved && (
            <div className="mb-8 flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line pb-4">
              <p className="mr-auto text-body-sm text-ink">
                You started adding{" "}
                {drafts.saved.draft.firstName.trim() || "somebody"}{" "}
                {savedAgo(drafts.saved.savedAt)}.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={resumeDraft}
              >
                Carry on
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={discardDraft}
              >
                Discard
              </Button>
            </div>
          )}

          <form
            noValidate
            /* A real form, so Enter moves on. Every other button is
               type="button", because a button in a form submits by default. */
            onSubmit={(event) => {
              event.preventDefault();
              if (stepId === "review") void submit();
              else forward();
            }}
            className="flex max-w-[40rem] flex-col gap-10"
          >
            {stepId === "who" && (
              <LedgerSection title="Who they are">
                <div className="grid gap-5 pt-5 sm:grid-cols-2">
                  <Field
                    label="First name"
                    required
                    error={errorFor("firstName")}
                  >
                    <Input {...text("firstName")} autoFocus />
                  </Field>
                  <Field
                    label="Last name"
                    required
                    error={errorFor("lastName")}
                  >
                    <Input {...text("lastName")} />
                  </Field>
                  <Field label="Work email" optional error={errorFor("email")}>
                    <Input
                      {...text("email")}
                      type="email"
                      placeholder="e.g. name@yourcompany.com"
                    />
                  </Field>
                  <Field label="Phone" optional error={errorFor("phone")}>
                    <Input
                      {...text("phone")}
                      type="tel"
                      placeholder="e.g. +234 803 000 0000"
                    />
                  </Field>
                  {/* An address sends an invitation on save, so it is said before
                      the press and not found in a sent folder. The role is only
                      asked for with one: the server refuses a role the person
                      filling this in does not hold themselves. */}
                  {invites && (
                    <>
                      <p className="text-body-sm text-ink sm:col-span-2">
                        We will email them an invitation to sign in when you add
                        them.
                      </p>
                      <Field
                        label="What they can do when they sign in"
                        help="You can only give out a role you hold yourself."
                        className="sm:col-span-2"
                      >
                        <Picker
                          value={draft.accessRoleId}
                          onChange={(v) => set("accessRoleId", v)}
                          placeholder="Employee (their own record)"
                          loading={accessRoles.loading}
                          options={[
                            { value: "", label: "Employee (their own record)" },
                            ...accessRoles.roles.map((role) => ({
                              value: role.id,
                              label: role.name,
                            })),
                          ]}
                        />
                      </Field>
                    </>
                  )}
                </div>

                <Disclosure
                  className="mt-6"
                  title="More about them"
                  open={more}
                  onToggle={() => setMore((was) => !was)}
                  keepMounted
                  region={false}
                >
                  <div className="grid gap-5 pt-1 sm:grid-cols-2">
                    <Field
                      label="Middle name"
                      optional
                      error={errorFor("middleName")}
                    >
                      <Input {...text("middleName")} />
                    </Field>
                    <Field
                      label="Date of birth"
                      optional
                      error={errorFor("dateOfBirth")}
                    >
                      <Input {...text("dateOfBirth")} type="date" />
                    </Field>
                    {/* Decides which leave they are offered (U55). */}
                    <Field label="Gender" optional error={errorFor("gender")}>
                      <Select
                        data-employee-field="gender"
                        value={draft.gender}
                        onChange={(e) =>
                          set(
                            "gender",
                            e.target.value as EmployeeDraft["gender"],
                          )
                        }
                      >
                        <option value="">Not said</option>
                        <option value="female">Female</option>
                        <option value="male">Male</option>
                        <option value="other">Other</option>
                      </Select>
                    </Field>
                    <Field
                      label="Home address"
                      optional
                      error={errorFor("addressLine")}
                    >
                      <Input {...text("addressLine")} />
                    </Field>
                    <Field label="NIN" optional error={errorFor("nin")}>
                      <Input
                        {...text("nin")}
                        inputMode="numeric"
                        digits={11}
                        placeholder="11 digits"
                      />
                    </Field>
                    <Field
                      label="State of origin"
                      optional
                      error={errorFor("stateOfOrigin")}
                    >
                      <Picker
                        data-employee-field="stateOfOrigin"
                        value={draft.stateOfOrigin}
                        onChange={(value) => set("stateOfOrigin", value)}
                        placeholder="Choose a state"
                        options={NIGERIAN_STATES.map((state) => ({
                          value: state,
                          label: state,
                        }))}
                      />
                    </Field>
                    <Field
                      label="Local government area"
                      optional
                      error={errorFor("lgaOfOrigin")}
                    >
                      <Input {...text("lgaOfOrigin")} />
                    </Field>
                    <Field
                      label="Religion"
                      optional
                      error={errorFor("religion")}
                    >
                      <Input {...text("religion")} />
                    </Field>
                  </div>
                </Disclosure>
              </LedgerSection>
            )}

            {stepId === "job" && (
              <>
                <LedgerSection title="Job and pay">
                  <div className="grid gap-5 pt-5 sm:grid-cols-2">
                    {connected && liveJobRoles.length > 0 && (
                      <Field
                        label="Job role"
                        optional
                        className="sm:col-span-2"
                      >
                        <Select
                          data-employee-field="jobRoleId"
                          value={draft.jobRoleId}
                          onChange={(e) => {
                            const nextId = e.target.value;
                            const title = (id: string) =>
                              liveJobRoles.find((role) => role.id === id)
                                ?.title ?? "";
                            setDraft((d) => ({
                              ...d,
                              jobRoleId: nextId,
                              jobTitle: nextId
                                ? titleForRole(
                                    d.jobTitle,
                                    title(d.jobRoleId),
                                    title(nextId),
                                  )
                                : d.jobTitle,
                            }));
                          }}
                        >
                          <option value="">None</option>
                          {liveJobRoles.map((role) => (
                            <option key={role.id} value={role.id}>
                              {role.title}
                            </option>
                          ))}
                        </Select>
                      </Field>
                    )}
                    <Field
                      label="Job title"
                      required
                      error={errorFor("jobTitle")}
                    >
                      <Input
                        {...text("jobTitle")}
                        placeholder="e.g. Software Engineer"
                        autoFocus
                      />
                    </Field>
                    <Field
                      label="Start date"
                      required
                      error={errorFor("startDate")}
                    >
                      <Input {...text("startDate")} type="date" />
                    </Field>
                    <PayField
                      {...text("grossMonthly")}
                      per={paidPer}
                      onPer={setPaidPer}
                      optional
                      error={errorFor("grossMonthly")}
                      help="Before tax and pension. Leave it blank until it is agreed."
                      placeholder={
                        paidPer === "day" ? "e.g. 15,000" : "e.g. 850,000"
                      }
                    />
                    <Field
                      label="Employment type"
                      help="Contract staff are taxed under withholding tax, not PAYE."
                    >
                      <Select
                        value={draft.employmentType}
                        onChange={(e) =>
                          set(
                            "employmentType",
                            e.target.value as EmploymentType,
                          )
                        }
                      >
                        {types.map((t) => (
                          <option key={t.value} value={t.value}>
                            {t.label}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Field
                      label="Department"
                      optional
                      {...(departments.error
                        ? { help: departments.error.message }
                        : {})}
                    >
                      <Picker
                        value={draft.departmentId}
                        onChange={(v) => set("departmentId", v)}
                        placeholder="Not assigned"
                        loading={departments.loading}
                        options={[
                          { value: "", label: "Not assigned" },
                          ...departments.flat.map((d) => ({
                            value: d.id,
                            label: d.name,
                          })),
                        ]}
                        {...(canManageStructure
                          ? {
                              onCreate: {
                                label: "Create a new department",
                                onSelect: () => startCreating("department"),
                              },
                            }
                          : {})}
                      />
                    </Field>
                    <Field label="Reports to" optional>
                      <Picker
                        value={draft.managerId}
                        onChange={(v) => set("managerId", v)}
                        placeholder="Nobody"
                        loading={directory.loading}
                        options={[
                          { value: "", label: "Nobody" },
                          ...directory.employees.map((e) => ({
                            value: e.id,
                            label: fullName(e),
                            hint: e.jobTitle,
                          })),
                        ]}
                      />
                    </Field>
                    <Field
                      label="Work location"
                      optional
                      {...(locations.error
                        ? { help: locations.error.message }
                        : {})}
                    >
                      <Picker
                        value={draft.workLocationId}
                        onChange={(v) => set("workLocationId", v)}
                        placeholder="Not set"
                        loading={locations.loading}
                        options={[
                          { value: "", label: "Not set" },
                          ...locations.locations.map((l) => ({
                            value: l.id,
                            label: l.name,
                            ...(l.addressLine ? { hint: l.addressLine } : {}),
                          })),
                        ]}
                        {...(canManageStructure
                          ? {
                              onCreate: {
                                label: "Create a new work location",
                                onSelect: () => startCreating("location"),
                              },
                            }
                          : {})}
                      />
                    </Field>
                  </div>
                </LedgerSection>
                {payslip}
              </>
            )}

            {stepId === "extras" && (
              <>
                {enabled.bankDetails && (
                  <LedgerSection title="Bank account">
                    <div className="grid gap-5 pt-5 sm:grid-cols-2">
                      <Field label="Bank" optional>
                        <Picker
                          value={draft.bankName}
                          onChange={(v) => set("bankName", v)}
                          placeholder="Choose a bank"
                          options={[
                            { value: "", label: "Not known yet" },
                            ...NIGERIAN_BANKS.map((b) => ({
                              value: b.label,
                              label: b.label,
                            })),
                          ]}
                        />
                      </Field>
                      <Field
                        label="Account number"
                        optional
                        error={errorFor("bankAccount")}
                      >
                        <Input
                          {...text("bankAccount")}
                          digits={10}
                          placeholder="10 digits"
                        />
                      </Field>
                      <div className="empty:hidden sm:col-span-2">
                        <AccountVerificationHint
                          bankName={draft.bankName}
                          accountNumber={draft.bankAccount}
                        />
                      </div>
                    </div>
                  </LedgerSection>
                )}

                {enabled.taxSetup && (
                  <LedgerSection title="Tax">
                    <div className="grid gap-5 pt-5 sm:grid-cols-2">
                      <Field label="TIN" optional error={errorFor("tin")}>
                        <Input
                          {...text("tin")}
                          digits={10}
                          placeholder="10 digits"
                        />
                      </Field>
                      <Field
                        label="Tax state"
                        error={errorFor("taxState")}
                        help="Where their PAYE is sent. Left alone, it is your company's own state."
                      >
                        <Select
                          data-employee-field="taxState"
                          value={draft.taxState}
                          onChange={(e) => set("taxState", e.target.value)}
                        >
                          <option value="">
                            {orgTax.loading || orgTax.taxState
                              ? "The company’s state"
                              : "Choose a state"}
                          </option>
                          {TAX_STATES.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </Select>
                      </Field>
                      {/* A company with no state of its own can take this one,
                          so nobody has to choose it for the next person. */}
                      {!orgTax.loading &&
                        !orgTax.taxState &&
                        draft.taxState !== "" && (
                          <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              loading={savingOrgTax}
                              onClick={() => void commitOrgTaxState()}
                            >
                              Use {draft.taxState} for the whole company
                            </Button>
                            {orgTaxError && (
                              <p role="alert" className="text-body-sm text-ink">
                                {orgTaxError}
                              </p>
                            )}
                          </div>
                        )}
                      <Field
                        label="Rent they pay a year"
                        optional
                        error={errorFor("annualRent")}
                        help="Tax relief is 20% of the rent they declare, up to ₦500,000 a year. With none declared they get no relief and pay more tax."
                      >
                        <Input
                          {...text("annualRent")}
                          inputMode="numeric"
                          placeholder="e.g. 1,800,000"
                        />
                      </Field>
                    </div>
                  </LedgerSection>
                )}

                {enabled.pensionSetup && (
                  <LedgerSection title="Pension and NHF">
                    <div className="grid gap-5 pt-5 sm:grid-cols-2">
                      <Field
                        label="Pension PIN"
                        optional
                        error={errorFor("pensionPin")}
                        help="Their RSA PIN, from their pension provider."
                      >
                        <Input
                          {...text("pensionPin")}
                          placeholder="PEN and 12 digits"
                        />
                      </Field>
                      <Field label="Pension provider" optional>
                        {providerOtherChosen ||
                        isOtherPensionProvider(draft.pensionProvider) ? (
                          <div className="flex flex-col gap-1.5">
                            <Input
                              value={draft.pensionProvider}
                              onChange={(e) =>
                                set("pensionProvider", e.target.value)
                              }
                              placeholder="Type their pension provider's name"
                            />
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="self-start"
                              onClick={() => {
                                setProviderOtherChosen(false);
                                set("pensionProvider", "");
                              }}
                            >
                              Choose from the list instead
                            </Button>
                          </div>
                        ) : (
                          <Select
                            value={draft.pensionProvider}
                            onChange={(e) => {
                              const v = e.target.value;
                              if (v === PENSION_PROVIDER_OTHER) {
                                setProviderOtherChosen(true);
                                set("pensionProvider", "");
                              } else {
                                set("pensionProvider", v);
                              }
                            }}
                          >
                            <option value="">Not known yet</option>
                            {PFAS.map((p) => (
                              <option key={p} value={p}>
                                {p}
                              </option>
                            ))}
                            <option value={PENSION_PROVIDER_OTHER}>
                              Other (specify)
                            </option>
                          </Select>
                        )}
                      </Field>
                      <Field
                        label="NHF number"
                        optional
                        error={errorFor("nhfNumber")}
                      >
                        <Input {...text("nhfNumber")} />
                      </Field>
                    </div>
                  </LedgerSection>
                )}
                {payslip}
              </>
            )}

            {stepId === "review" && (
              <>
                <Answers
                  title="Who they are"
                  onEdit={() => stepper.goTo(stepAt("who"))}
                  rows={[
                    ["Name", fullNameTyped],
                    ["Work email", draft.email.trim()],
                    /* An access decision, and the one thing here somebody could
                       get wrong without noticing. */
                    [
                      "Sign-in",
                      invites
                        ? `Invited as ${
                            accessRoles.roles.find(
                              (role) => role.id === draft.accessRoleId,
                            )?.name ?? "Employee"
                          }`
                        : "None",
                    ],
                    ["Phone", draft.phone.trim()],
                    [
                      "Date of birth",
                      draft.dateOfBirth ? formatDay(draft.dateOfBirth) : "",
                    ],
                  ]}
                />
                <Answers
                  title="Job and pay"
                  onEdit={() => stepper.goTo(stepAt("job"))}
                  rows={[
                    ["Job title", draft.jobTitle.trim()],
                    ["Start date", formatDay(draft.startDate)],
                    [
                      "Gross pay a month",
                      gross === null ? null : (
                        <Money key="gross" amount={gross} />
                      ),
                    ],
                    [
                      "Employment type",
                      types.find((t) => t.value === draft.employmentType)
                        ?.label,
                    ],
                    ["Department", departmentName],
                    ["Reports to", manager ? fullName(manager) : null],
                    ["Work location", locationName],
                  ]}
                />
                {hasExtras && !skipping && (
                  <Answers
                    title="Bank, tax and pension"
                    onEdit={() => stepper.goTo(stepAt("extras"))}
                    rows={[
                      [
                        "Bank account",
                        [draft.bankName, draft.bankAccount.trim()]
                          .filter(Boolean)
                          .join(", "),
                      ],
                      ["TIN", draft.tin.trim()],
                      ["Tax state", draft.taxState],
                      [
                        "Rent a year",
                        rentDeclared ? (
                          <Money
                            key="rent"
                            amount={Number(money(draft.annualRent))}
                          />
                        ) : null,
                      ],
                      ["Pension PIN", draft.pensionPin.trim()],
                      ["Pension provider", draft.pensionProvider.trim()],
                      ["NHF number", draft.nhfNumber.trim()],
                    ]}
                  />
                )}
              </>
            )}

            <div className="sticky bottom-0 z-10 -mx-1 flex flex-wrap items-center gap-3 border-t border-line bg-surface px-1 py-4">
              {stepId === "review" ? (
                <Button type="submit" variant="accent" loading={busy}>
                  {invites ? "Add and invite" : "Add employee"}
                </Button>
              ) : (
                <Button type="submit" variant="accent">
                  {stepId === "extras" && skipping
                    ? "Skip for now"
                    : "Continue"}
                </Button>
              )}
              {stepper.isFirst ? (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => leaveThen(() => router.push("/people"))}
                >
                  Cancel
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="ghost"
                  disabled={busy}
                  onClick={stepper.back}
                >
                  Back
                </Button>
              )}
              {refused && (
                <p role="alert" className="text-body-sm text-ink">
                  {refused}
                </p>
              )}
            </div>
          </form>
        </LedgerColumns>
      </PageBody>

      <Modal
        open={creating !== null}
        onClose={() => setCreating(null)}
        size="sm"
        title={
          creating === "department" ? "New department" : "New work location"
        }
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setCreating(null)}>
              Cancel
            </Button>
            <Button
              variant="accent"
              loading={creatingBusy}
              onClick={() => void commitCreate()}
            >
              Create and use it
            </Button>
          </div>
        }
      >
        <Field
          label={
            creating === "department" ? "Department name" : "Location name"
          }
          required
          {...(createError ? { error: createError } : {})}
        >
          <Input
            autoFocus
            value={newName}
            onChange={(e) => {
              setNewName(e.target.value);
              setCreateError(null);
            }}
            /* Enter submits. A one-field dialog that needs a mouse to finish is
               slower than the Settings trip it exists to avoid. */
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void commitCreate();
              }
            }}
            placeholder={creating === "department" ? "Finance" : "Head office"}
          />
        </Field>
      </Modal>
    </>
  );
}

type Answer = [string, React.ReactNode];

/** One step's answers to read over. What was left blank is not listed. */
function Answers({
  title,
  rows,
  onEdit,
}: {
  title: string;
  rows: Answer[];
  onEdit: () => void;
}) {
  return (
    <LedgerSection
      title={title}
      action={
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label={`Edit ${title.toLowerCase()}`}
          onClick={onEdit}
        >
          Edit
        </Button>
      }
    >
      <Facts>
        {rows
          .filter(
            ([, value]) =>
              value !== null && value !== undefined && value !== "",
          )
          .map(([label, value]) => (
            <Fact key={label} label={label}>
              {value}
            </Fact>
          ))}
      </Facts>
    </LedgerSection>
  );
}

"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/cn";
import {
  Avatar,
  Button,
  Money,
  Skeleton,
  Switch,
  Tabs,
  TBody,
  TD,
  TDPrimary,
  TextLink,
  TH,
  THead,
  TR,
  TableWrap,
} from "@/components/ui";
import {
  Fact,
  Facts,
  LEDGER_TABLE,
  LedgerSection,
  StatusLine,
  type StatusTone,
} from "@/components/ui/ledger";
import {
  ProposeChangeDialog,
  type Kind as ChangeKind,
} from "@/app/(app)/people/changes/propose-dialog";
import { PayComponentsPanel } from "@/app/(app)/payroll/pay-setup/pay-components-panel";
import { RecordHistory } from "@/app/(app)/settings/audit/record-history";
import { naira } from "@/lib/api/pay-components";
import { koboFromDecimal, wasDeducted } from "@/lib/api/payroll";
import { payslipFiguresFor } from "@/lib/mock/demo-payslips";
import { banksIncluding } from "@/lib/reference/banks";
import {
  canonicalTaxState,
  pensionProviderOptions,
  taxStateOptions,
} from "@/lib/reference/lists";
import type { LeaveBalanceRow, LeaveRow } from "@/lib/api/leave";
import { useCan } from "@/lib/permissions";
import { useDepartments } from "@/lib/store/departments";
import { useWorkLocations } from "@/lib/store/work-locations";
import { useGrades } from "@/lib/store/grades";
import { BandPosition } from "@/app/(app)/payroll/pay-setup/band-position";
import type { EmployeePatch } from "@/lib/store/employees-api";
import { usePayPreview } from "@/lib/store/pay-components";
import { PayrollStatusCard } from "@/components/people/payroll-status-card";
import { fullName, genderWord, type Employee } from "@/lib/types";
import { leaveThen } from "@/lib/use-unsaved-guard";
import { formatDay } from "@/lib/time";
import { EditableSection } from "@/components/people/editable-section";
import { AccountVerificationHint } from "@/components/payments/account-verification";
import { NIGERIAN_STATES } from "@/lib/reference/lists";
import { ConductPanel } from "./conduct";
import { EmploymentHistoryPanel } from "./employment-history";

/**
 * Employment status, as a dot and a word.
 *
 * Keyed by string rather than by `EmploymentStatus`, and read through
 * `statusOf`, because the two sources do not offer the same set. The frontend
 * union has six; the database enum has five, and two of them — `SUSPENDED` and
 * `EXITED` — are not in the union at all. A `Record<EmploymentStatus, …>` lookup
 * on a connected record therefore returns `undefined` and the page crashes on
 * `.tone`. TypeScript cannot see it: `toEmployee` casts the lower-cased string
 * into the union on the way in.
 */
const STATUS: Record<string, { tone: StatusTone; label: string }> = {
  active: { tone: "good", label: "Active" },
  onboarding: { tone: "moving", label: "Onboarding" },
  probation: { tone: "moving", label: "On probation" },
  on_leave: { tone: "moving", label: "On leave" },
  offboarding: { tone: "waiting", label: "Leaving" },
  suspended: { tone: "waiting", label: "Suspended" },
  inactive: { tone: "quiet", label: "Inactive" },
  exited: { tone: "quiet", label: "Left the company" },
};

/** Anything unrecognised still reads as a sentence rather than as a key. */
export function statusOf(status: string): { tone: StatusTone; label: string } {
  return (
    STATUS[status.toLowerCase()] ?? {
      tone: "quiet",
      label: status.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()),
    }
  );
}

/**
 * Which statuses and employment types may be *set*.
 *
 * Connected, the answer is the database's enum — offering "Probation" would
 * send a value `PATCH /employees/:id` refuses, and the person would get a 422
 * for picking something the interface offered them. Offline the local set is
 * the honest one, because localStorage will hold whatever it is given.
 */
/*
 * Onboarding is parked and therefore not offered here either.
 *
 * The tab is out of the nav and the create form no longer asks, so the only
 * remaining way into that state would be this dropdown — putting somebody
 * somewhere with no screen to see them on. `EmploymentStatus` still carries the
 * value and the API still accepts it, so an existing ONBOARDING record renders
 * its badge correctly (`STATUS_TONE` above is keyed by string for exactly this)
 * and can be moved to Active from here. It just cannot be moved *into* any more.
 *
 * The rest stay, and deliberately: `on_leave` is what the leave module produces,
 * `exited` is what an offboarding writes, and `suspended` is a disciplinary
 * outcome. Those are set by their own flows and read here; removing them would
 * hide states the product still creates.
 */
const API_STATUSES = [
  { value: "active", label: "Active" },
  // { value: "onboarding", label: "Onboarding" },
  { value: "on_leave", label: "On leave" },
  { value: "suspended", label: "Suspended" },
  { value: "exited", label: "Left the company" },
];

const LOCAL_STATUSES = [
  { value: "active", label: "Active" },
  // { value: "onboarding", label: "Onboarding" },
  // { value: "probation", label: "Probation" },
  { value: "on_leave", label: "On leave" },
  { value: "offboarding", label: "Offboarding" },
  // { value: "inactive", label: "Inactive" },
];

const API_TYPES = [
  { value: "full_time", label: "Full time" },
  { value: "part_time", label: "Part time" },
  { value: "contract", label: "Contract" },
  { value: "intern", label: "Internship" },
  { value: "nysc", label: "NYSC" },
];

const LOCAL_TYPES = [
  { value: "full_time", label: "Full time" },
  { value: "contract", label: "Contract" },
  { value: "internship", label: "Internship" },
];

/** Exported for `profile/profile-screen.tsx`'s read-only Employment card — the
 * same enum, the same mis-cased value arriving from the same `Employee` type,
 * so it needs the same lookup rather than a second copy of it. */
export const TYPE_LABELS: Record<string, string> = Object.fromEntries(
  [...API_TYPES, ...LOCAL_TYPES].map((t) => [t.value, t.label]),
);

/**
 * The two enums arrive in different cases and only one is normalised.
 *
 * `toEmployee` lower-cases `status` on the way in and leaves `employmentType`
 * alone, so a connected record carries `active` beside `FULL_TIME`. Found on
 * screen: the type read as "FULL_TIME" and the picker preselected the wrong
 * option because none of its values matched. Everything on this page goes
 * through here rather than trusting either case.
 */
export const enumKey = (value: string) => value.toLowerCase();

/*
 * All three used to be declared here, and all three were wrong in the same way
 * the wizard's copies were before `lib/reference/` existed.
 *
 * `BANKS` offered seven institutions with no codes, so anybody banking anywhere
 * else could not be recorded and the Bank Code column of every payment file
 * shipped empty. `PFAS` offered four of the eighteen licensed administrators.
 * `TAX_STATES` offered five of the thirty-seven and called the capital "Abuja",
 * where `/settings/company` called the same place "FCT" — PAYE is remitted to a
 * state revenue service, so a company filed under one and staff taxed under the
 * other never joined up.
 *
 * One source each now, shared with `/people/new`. The bank list is 255
 * institutions with their real NIBSS/CBN codes; read the header of
 * `lib/reference/banks.ts` for why those codes are fetched rather than typed.
 *
 * All three are read through an accessor that takes the record's **current**
 * value, because a shared list is longer than the old one and still not a
 * superset of it. The seed's "Stanbic IBTC Pensions" is not in
 * `PENSION_PROVIDERS`, which calls the same company "Stanbic IBTC Pension
 * Managers" — so before this the select showed "Not known yet" over a PFA that
 * was on file. Same rule for the bank, and `canonicalTaxState` for the state.
 */

/** Which tab a field is edited on, for a link that names the field. */
const TAB_FOR_FIELD: Record<string, string> = {
  email: "personal",
  phone: "personal",
  dateOfBirth: "personal",
  grossMonthly: "employment",
  dailyRate: "employment",
};

/**
 * What payroll and the statutory filings still need from this record, in the
 * order it matters. Somebody who is not paid through payroll is asked for
 * nothing payroll wants, and somebody outside the pension scheme for no PIN.
 */
export function missingDetails(
  employee: Employee,
): { field: string; label: string }[] {
  const paid = employee.notOnPayroll !== true;
  return [
    paid &&
      !employee.bankAccount && { field: "bankAccount", label: "bank account" },
    paid &&
      employee.pensionExempt !== true &&
      !employee.pensionPin && { field: "pensionPin", label: "pension PIN" },
    paid && !employee.tin && { field: "tin", label: "TIN" },
    !employee.email && { field: "email", label: "work email" },
    !employee.phone && { field: "phone", label: "phone number" },
    !employee.dateOfBirth && { field: "dateOfBirth", label: "date of birth" },
  ].filter((item) => item !== false);
}

/** "bank account, pension PIN and TIN". */
const inWords = (items: readonly string[]) =>
  items.length < 2
    ? (items[0] ?? "")
    : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]!}`;

/**
 * The employee record, under the page's own header.
 *
 * Nothing here fetches the record. The page above owns the read and passes the
 * record and the mode down, so this renders the same way whether the data came
 * from Postgres or from this browser. The page also owns every act on the whole
 * person (message, invite, documents, exit, archive): they are one menu in its
 * header.
 */
export function EmployeeRecord({
  employee,
  connected,
  manager,
  managerName,
  reports,
  companyDirectory,
  balances,
  leaveRequests,
  leaveLoading = false,
  onStartExit,
  onSave: saveRecord,
}: {
  employee: Employee;
  connected: boolean;
  manager: Employee | null;
  /** The manager's name even when their record is outside the page's slice. */
  managerName: string | null;
  reports: Employee[];
  /**
   * Who the "reports to" picker offers.
   *
   * The same slice `record-page.tsx` already reads to resolve `manager` and
   * `reports`: the first 200 employees, connected. No fetch of its own: a
   * second read of the same list would be one more thing for this page and
   * that one to disagree about.
   */
  companyDirectory: Employee[];
  /** Every leave type, with the API's own remaining figure when connected. */
  balances: LeaveBalanceRow[];
  /** This employee's own requests. Live in both modes. */
  leaveRequests: LeaveRow[];
  /** The leave reads are their own requests and can still be in flight. */
  leaveLoading?: boolean;
  /** Opens "Record their exit". Absent where this reader may not. */
  onStartExit?: (() => void) | undefined;
  onSave: (patch: EmployeePatch) => Promise<unknown>;
}) {
  /**
   * The tab, and a field to open editing on, both from the URL.
   *
   * So a payroll exception's "Add account number" can land on Pay with the
   * account field already focused, instead of on Personal with nothing in edit
   * mode. Read as initial state rather than in an effect: the right tab has to
   * be the first paint, not a correction after it. An unknown `?tab=` falls
   * back to Personal rather than rendering a blank body.
   */
  const params = useSearchParams();
  const wanted = params.get("tab");
  const [tab, setTab] = useState(
    wanted && TAB_IDS.includes(wanted) ? wanted : "personal",
  );
  /* The field being asked for, and how many times one has been: the section is
     keyed by the count, so asking again on the tab already open still opens
     it. Choosing a tab by hand asks for nothing. */
  const [focus, setFocus] = useState<{ field?: string; asked: number }>(() => ({
    ...(params.get("field") ? { field: params.get("field")! } : {}),
    asked: 0,
  }));
  const openTab = (id: string) =>
    leaveThen(() => {
      setTab(id);
      setFocus((was) => ({ asked: was.asked }));
    });
  /* The page reads the record again after a save, and this comes back from
     scratch. So the address keeps the tab, and forgets the field a link named:
     it would open again, over what was just saved. */
  const onSave = async (patch: EmployeePatch) => {
    const saved = await saveRecord(patch);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", tab);
    url.searchParams.delete("field");
    window.history.replaceState(window.history.state, "", url);
    return saved;
  };
  const editing = {
    key: `${tab}-${String(focus.asked)}`,
    ...(focus.field ? { openOnField: focus.field } : {}),
  };
  /**
   * Pay, job title and department are changed by proposal, not typed over
   * (U14). Editing them straight onto the record skipped the approval a
   * promotion or a rise needs. A field that is still empty can be filled in
   * directly: that is completing the record, not changing it. Connected only,
   * because a proposal needs the API.
   */
  const [proposing, setProposing] = useState<ChangeKind | null>(null);
  const proposeLink = (kind: ChangeKind) =>
    connected ? (
      <button
        type="button"
        className="text-body-sm font-medium text-accent-text underline-offset-2 hover:underline"
        onClick={() => setProposing(kind)}
      >
        Propose a change
      </button>
    ) : undefined;
  const departments = useDepartments();
  const locations = useWorkLocations();
  const grades = useGrades({ pageSize: 100 });
  const canEditRecords = useCan("EDIT_RECORDS");

  /**
   * Who may unmask a bank account, a pension PIN, a TIN or an NHF number: the
   * rule `GET /employees/:id` enforces. Connected it is a second lock on a door
   * already locked, since nobody without it can load this page; it earns its
   * place in demo mode, with a role previewed. The masking itself works for
   * everybody, and is the point: ten digits left on a monitor in an open-plan
   * office are what `SENSITIVE_EMPLOYEE_FIELDS` keeps out of the audit log.
   */
  const canReveal = useCan("VIEW_SALARIES");

  /* The department picker sends an id, and the id it should show as selected is
     the one whose name matches the record: `Employee` carries the name only.
     Works in both modes: offline `flat` is derived from the seed. */
  const currentDepartment = departments.flat.find(
    (d) => d.name === employee.department,
  );

  /* The same for the office: `Employee` carries its name, not its id. */
  const currentLocation = locations.locations.find(
    (l) => l.name === employee.location,
  );

  /* The grade select needs the row it is showing, for its mid-point: the same
     lookup `BandPosition` does internally for the meter, done here too because
     the "set pay to the mid-point" action needs the figure before any fetch
     that component makes. */
  const currentGrade = grades.rows.find((g) => g.id === employee.salaryGradeId);

  const missing =
    enumKey(employee.status) === "exited" ? [] : missingDetails(employee);

  return (
    <div className="flex min-w-0 flex-col gap-8">
      <div className="flex flex-col gap-4">
        <Tabs
          value={tab}
          onChange={openTab}
          items={[
            { id: "personal", label: "Personal" },
            { id: "employment", label: "Employment" },
            { id: "pay", label: "Pay" },
            { id: "leave", label: "Leave" },
            { id: "conduct", label: "Conduct" },
            { id: "history", label: "History" },
          ]}
        />

        {/* One line for the whole record, and the way to finish it. */}
        {canEditRecords && missing.length > 0 && !focus.field && (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-body-sm text-body">
            <StatusLine tone="quiet" className="whitespace-normal">
              Still to add: {inWords(missing.map((item) => item.label))}
            </StatusLine>
            <button
              type="button"
              className="font-medium text-accent-text underline-offset-4 hover:underline"
              onClick={() =>
                leaveThen(() => {
                  const field = missing[0]!.field;
                  setTab(TAB_FOR_FIELD[field] ?? "pay");
                  setFocus((was) => ({ field, asked: was.asked + 1 }));
                })
              }
            >
              Add {missing.length === 1 ? "it" : "them"}
            </button>
          </p>
        )}
      </div>

      {tab === "personal" && (
        <div className="flex flex-col gap-10">
          <EditableSection
            {...editing}
            key={editing.key}
            title="Personal details"
            groups={[
              { id: "identity", title: "Identity and address" },
              { id: "origin", title: "Origin" },
            ]}
            employee={employee}
            onSave={onSave}
            fields={[
              { key: "firstName", label: "First name", required: true },
              { key: "lastName", label: "Last name", required: true },
              {
                key: "middleName",
                label: "Middle name",
                optional: true,
                emptyLabel: "Not recorded",
              },
              {
                key: "email",
                label: "Work email",
                type: "email",
                emptyLabel: "Not recorded",
              },
              /* Their own address (U16): a hire from recruitment arrives
                   with this and no work email. Only where the API sends it,
                   so an older server shows no field it cannot save. */
              ...(employee.personalEmail === undefined
                ? []
                : [
                    {
                      key: "personalEmail" as const,
                      label: "Personal email",
                      type: "email" as const,
                      optional: true,
                      emptyLabel: "Not recorded",
                    },
                  ]),
              { key: "phone", label: "Phone", type: "tel" },
              {
                key: "dateOfBirth",
                label: "Date of birth",
                type: "date",
                group: "identity",
              },
              {
                key: "gender",
                /* Stored as "female", "Male" or "male" depending on where
                     it came from: shown and chosen as one word (L19). */
                value: employee.gender?.toLowerCase() ?? "",
                format: (v) => genderWord(String(v)) ?? String(v),
                /* "Prefer not to say" is `value: ""`, and the API takes
                     `z.enum([...]).nullable().optional()` — so `null` is how a
                     person returns to undeclared and `""` is still refused.
                     Until approvehr-backend#33 the field was not nullable and
                     this choice could not be saved at all: a gender could be
                     recorded and never removed. */
                clearsToNull: true,
                group: "identity",
                label: "Gender",
                optional: true,
                type: "select",
                options: [
                  { value: "", label: "Prefer not to say" },
                  { value: "female", label: "Female" },
                  { value: "male", label: "Male" },
                  { value: "other", label: "Other" },
                ],
              },
              {
                key: "addressLine",
                group: "identity",
                label: "Home address",
                optional: true,
                emptyLabel: "Not recorded",
              },
              {
                key: "nin",
                group: "identity",
                label: "NIN",
                optional: true,
                digits: 11,
                emptyLabel: "Not recorded",
              },
              {
                key: "stateOfOrigin",
                group: "origin",
                label: "State of origin",
                optional: true,
                type: "select",
                emptyLabel: "Not recorded",
                /* Not the tax state. Origin is where somebody is from; the
                     tax state on Pay & statutory is which revenue service
                     their PAYE goes to, and they are frequently different. */

                options: [
                  { value: "", label: "Not recorded" },
                  ...NIGERIAN_STATES.map((state) => ({
                    value: state,
                    label: state,
                  })),
                ],
              },
              {
                key: "lgaOfOrigin",
                group: "origin",
                label: "Local government area",
                optional: true,
                emptyLabel: "Not recorded",
              },
              {
                key: "religion",
                group: "origin",
                label: "Religion",
                optional: true,
                emptyLabel: "Not recorded",
              },
            ]}
          />

          <LedgerSection title="Next of kin">
            {employee.nextOfKin ? (
              <Facts>
                <Fact label="Name">{employee.nextOfKin.name}</Fact>
                <Fact label="Relationship">
                  {employee.nextOfKin.relationship}
                </Fact>
                <Fact label="Phone">{employee.nextOfKin.phone}</Fact>
              </Facts>
            ) : (
              <p className="text-body-sm text-muted">
                Not recorded. They add it from their own profile.
              </p>
            )}
          </LedgerSection>
        </div>
      )}

      {tab === "employment" && (
        <div className="flex flex-col gap-10">
          <EditableSection
            {...editing}
            key={editing.key}
            title="Job"
            employee={employee}
            onSave={onSave}
            fields={[
              /* Admin and HR correct a staff number here; the section only
                   opens for EDIT_RECORDS, and the API refuses one somebody
                   else already holds, naming them. */
              {
                key: "employeeNo",
                label: "Employee ID",
                required: true,
              },
              {
                key: "jobTitle",
                label: "Job title",
                required: true,
                ...(connected && employee.jobTitle
                  ? { locked: proposeLink("PROMOTION") }
                  : {}),
              },
              {
                key: "departmentId",
                ...(connected && currentDepartment
                  ? { locked: proposeLink("TRANSFER") }
                  : {}),
                clearsToNull: true,
                label: "Department",
                type: "select",
                value: currentDepartment?.id ?? "",
                format: () => employee.department,
                options: [
                  { value: "", label: "Not assigned" },
                  ...departments.flat.map((d) => ({
                    value: d.id,
                    label: d.name,
                  })),
                ],
              },
              {
                key: "employmentType",
                label: "Employment type",
                type: "select",

                value: enumKey(employee.employmentType),
                format: (v) => TYPE_LABELS[enumKey(String(v))] ?? String(v),
                options: connected ? API_TYPES : LOCAL_TYPES,
              },
              { key: "startDate", label: "Start date", type: "date" },
              {
                key: "status",
                label: "Status",
                type: "select",
                value: enumKey(employee.status),
                format: (v) => statusOf(String(v)).label,
                options: connected ? API_STATUSES : LOCAL_STATUSES,
              },
              /*
               * A range, not a figure. Picking a grade never sets or moves
               * `grossMonthly` below — the two are independent, so two
               * people on the same grade can be paid differently, which is
               * the whole point of a band rather than a fixed number.
               *
               * Connected only, for the same reason `workLocationId` below
               * is: `useGrades()` is read-only offline, and demo mode
               * already *derives* a grade from `grossMonthly` (nearest
               * mid-point — see `lib/store/grades.ts`) rather than storing
               * one. Offering a picker that saves onto a field the demo
               * band meter would then ignore is worse than not offering it.
               */
              ...(connected && grades.on
                ? [
                    {
                      key: "salaryGradeId" as const,
                      clearsToNull: true,
                      label: "Salary grade",
                      type: "select" as const,
                      placeholder: "Not on a grade",
                      value: employee.salaryGradeId ?? "",
                      format: () =>
                        currentGrade
                          ? `${currentGrade.code} ${currentGrade.name}`
                          : "Not on a grade",
                      options: [
                        { value: "", label: "Not on a grade" },
                        ...grades.rows.map((g) => ({
                          value: g.id,
                          label: `${g.code} ${g.name}`,
                        })),
                      ],
                    },
                  ]
                : []),
              /* One of the two. Both boxes only while neither is set. */
              ...(connected &&
              (employee.dailyRate != null || employee.grossMonthly === null)
                ? [
                    {
                      key: "dailyRate" as const,
                      label: "Day rate",
                      ...(employee.dailyRate != null
                        ? { locked: proposeLink("PAY_CHANGE") }
                        : {}),
                      optional: true,
                      type: "number" as const,
                      clearsToNull: true,
                      help: "For somebody paid by the day. You enter their days on each payroll.",
                      format: (v: unknown) => (
                        <Money amount={v ? Number(v) : null} decimals />
                      ),
                    },
                  ]
                : []),
              ...(employee.dailyRate != null
                ? []
                : [
                    {
                      key: "grossMonthly" as const,
                      label: "Gross monthly",
                      ...(connected && employee.grossMonthly !== null
                        ? { locked: proposeLink("PAY_CHANGE") }
                        : {}),
                      optional: true,
                      type: "number" as const,
                      /* Emptied is "not agreed", which is null. Zero and negative
                     figures are kept as typed. */
                      clearsToNull: true,
                      help: "Changes their next payslip.",
                      /* Two decimals, never abbreviated: this is a figure somebody
                     reconciles against a bank statement. Absent, never zero:
                     `Money` renders "Not set yet" rather than ₦0.00. */
                      format: (v: unknown) => (
                        <Money
                          amount={v === null ? null : Number(v)}
                          decimals
                        />
                      ),
                    },
                  ]),
              /*
               * Settable at creation (`/people/new`'s Picker) and, until now,
               * only ever read back here as plain text in the identity rail.
               * Same picker, same reason it beats a `<select>`: a company
               * with a dozen branches is a list worth filtering rather than
               * scrolling.
               *
               * Offered in both modes now. This used to be connected-only,
               * because `useEmployeeMutations().update` dropped
               * `workLocationId` offline — `Employee.location` there is a
               * display name with no id behind it — so a picker would have
               * saved silently onto nothing. Dropping the control was the
               * right call while that was true; `demoWorkLocationName` in
               * `store/work-locations.ts` is the seam that makes it untrue,
               * and it is the counterpart to `demoDepartmentName` on the
               * field directly above.
               *
               * `locations.locations` is the demo list offline and the API's
               * list connected, so one options array serves both.
               */
              {
                key: "workLocationId" as const,
                clearsToNull: true,
                label: "Work location",
                type: "picker" as const,
                placeholder: "Not set",
                /* Said only when it is true, and it is true in both modes.
                     `Employee.location` is free text and a work location is a
                     row with an address and a geofence, so a record can carry
                     "Lagos, NG" while every office is called something like
                     "Lagos HQ" — which is exactly what the demo seed does. The
                     picker then reads "Not set" beside a record that plainly
                     says Lagos, and without a sentence that looks like a bug
                     rather than two different facts. */
                ...(employee.location && !currentLocation
                  ? {
                      help: `This record says “${employee.location}”, which is not one of the offices below. Choosing one replaces it.`,
                    }
                  : {}),
                value: currentLocation?.id ?? "",
                format: () => employee.location,
                options: [
                  { value: "", label: "Not set" },
                  ...locations.locations.map((l) => ({
                    value: l.id,
                    label: l.name,
                    ...(l.addressLine ? { hint: l.addressLine } : {}),
                  })),
                ],
              },
              {
                key: "managerId",
                clearsToNull: true,
                label: "Reports to",
                type: "picker",
                placeholder: "No manager",
                value: employee.managerId ?? "",
                emptyLabel: "No manager",
                format: () =>
                  manager ? (
                    <Link
                      href={`/people/${manager.id}`}
                      className="underline-offset-4 hover:underline"
                    >
                      {fullName(manager)}
                    </Link>
                  ) : (
                    (managerName ?? "—")
                  ),
                options: [
                  { value: "", label: "No manager" },
                  /* Belt and braces: the picker's options come from the first
                       200 employees, connected. A company past that size could
                       have a manager sitting outside the slice, and without
                       this the picker would render as though nobody were
                       chosen for a field that plainly has somebody. */
                  ...(employee.managerId &&
                  !companyDirectory.some((e) => e.id === employee.managerId)
                    ? [
                        {
                          value: employee.managerId,
                          label: manager
                            ? fullName(manager)
                            : (managerName ?? "Current manager"),
                        },
                      ]
                    : []),
                  ...companyDirectory
                    .filter((e) => e.id !== employee.id)
                    .map((e) => ({
                      value: e.id,
                      label: fullName(e),
                      hint: e.jobTitle,
                    })),
                ],
              },
            ]}
          />

          {grades.on && employee.salaryGradeId && (
            <LedgerSection title="Place in the pay band">
              <div className="max-w-xl">
                <BandPosition
                  key={employee.salaryGradeId}
                  employeeId={employee.id}
                  action={
                    employee.grossMonthly === null &&
                    employee.dailyRate == null &&
                    currentGrade ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="self-start"
                        onClick={() =>
                          void onSave({
                            grossMonthly: naira(currentGrade.midGrossKobo),
                          })
                        }
                      >
                        Set pay to the mid-point,{" "}
                        <Money
                          amount={naira(currentGrade.midGrossKobo)}
                          decimals
                        />
                      </Button>
                    ) : undefined
                  }
                />
              </div>
            </LedgerSection>
          )}

          {reports.length > 0 && (
            <LedgerSection title="Who reports to them">
              <ul className="border-t border-line">
                {reports.map((r) => (
                  <li key={r.id} className="border-b border-line">
                    <Link
                      href={`/people/${r.id}`}
                      className="group flex items-center gap-3 py-2.5"
                    >
                      <Avatar name={fullName(r)} employeeId={r.id} size="sm" />
                      <span className="min-w-0 flex-1 truncate text-body-sm font-medium text-ink underline-offset-4 group-hover:underline">
                        {fullName(r)}
                      </span>
                      <span className="min-w-0 truncate text-body-sm text-muted">
                        {r.jobTitle}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </LedgerSection>
          )}
        </div>
      )}

      {tab === "pay" && (
        <div className="flex flex-col gap-10">
          <Compensation employee={employee} connected={connected} />

          {/* What they get on top of salary belongs on their record, not on a
              separate setup screen. The panel owns its own loading, errors and
              demo-mode caveats. */}
          <PayComponentsPanel employeeId={employee.id} />

          <EditableSection
            {...editing}
            key={editing.key}
            title="Bank and statutory numbers"
            groups={[
              { id: "bank", title: "Where the salary is paid" },
              { id: "pension", title: "Pension" },
              { id: "tax", title: "Tax" },
              { id: "hmo", title: "HMO" },
            ]}
            employee={employee}
            onSave={onSave}
            fields={[
              /*
               * A Picker rather than a `<select>`, for the same reason the
               * wizard uses one: 255 options is a wheel to scroll, and the
               * Picker turns on its filter past eight. The code is the hint
               * because that is what a bank's own portal asks for, and
               * somebody checking this against a statement needs both.
               */
              {
                key: "bankName",
                group: "bank",
                label: "Bank",
                type: "picker",
                placeholder: "Not known yet",
                options: [
                  { value: "", label: "Not known yet" },
                  ...banksIncluding(employee.bankName).map((b) => ({
                    value: b.label,
                    label: b.label,
                    /* No code means this name is not in the NIBSS register, and
                         that is worth saying rather than leaving blank: it is the
                         column a payment file cannot fill. */
                    /* "No code on file" stays — a bank we do not have a
                         code for is a real gap somebody may need to close. The
                         code itself goes: it is not stored on the employee. */
                    ...(b.code === null ? { hint: "No code on file" } : {}),
                  })),
                ],
              },
              {
                key: "bankAccount",
                group: "bank",
                label: "Account",
                emptyLabel: "Not on file",
                help: "Ten digits.",
                digits: 10,
                format: (v) => (
                  <Guarded value={String(v)} canReveal={canReveal} />
                ),
                /* BE-10: confirms the account once both bank fields have a
                     value, off the in-progress draft rather than the saved
                     record — the point is catching a typo before Save. */
                extraWhileEditing: (draft) => (
                  <AccountVerificationHint
                    bankName={String(draft.bankName ?? "")}
                    accountNumber={String(draft.bankAccount ?? "")}
                  />
                ),
              },
              {
                key: "pensionPin",
                group: "pension",
                label: "Pension PIN",
                emptyLabel: "Not on file",
                help: "PEN followed by 9 to 12 digits.",
                format: (v) => (
                  <Guarded value={String(v)} canReveal={canReveal} />
                ),
              },
              {
                key: "pensionProvider",
                group: "pension",
                label: "Pension provider",
                type: "select",
                /* A starting point a company edits, not the PenCom register
                     — see `PENSION_PROVIDERS`'s own doc comment. "Other
                     (specify)" is what actually lets them: a newly licensed
                     PFA, or a merger this list has not caught up with, is no
                     longer stuck without a way onto the record. */
                allowOther: true,
                options: [
                  { value: "", label: "Not known yet" },
                  ...pensionProviderOptions(employee.pensionProvider).map(
                    (p) => ({ value: p, label: p }),
                  ),
                ],
              },
              /*
               * `canonicalTaxState` on the way in, so a record holding the old
               * "Abuja" is preselected as "FCT" — the same place, under the
               * name the FCT-IRS files under. Without it the select matches no
               * option, shows blank, and the next save writes whichever state
               * happens to be first in the list.
               *
               * No blank option, deliberately: `updateEmployeeSchema` refuses
               * an empty `taxState`, and offering a choice the API answers 422
               * to is a control that cannot work. Their state is inherited from
               * the company at creation and can be changed here, not cleared.
               */
              {
                key: "taxState",
                group: "tax",
                label: "Tax state",
                type: "select",

                value: employee.taxState
                  ? canonicalTaxState(employee.taxState)
                  : "",
                options: taxStateOptions(employee.taxState).map((s) => ({
                  value: s,
                  label: s,
                })),
              },
              {
                key: "tin",
                group: "tax",
                label: "TIN",
                emptyLabel: "Not on file",
                help: "Ten digits.",
                digits: 10,
                format: (v) => (
                  <Guarded value={String(v)} canReveal={canReveal} />
                ),
              },
              {
                key: "nhfNumber",
                group: "tax",
                label: "NHF number",
                format: (v) => (
                  <Guarded value={String(v)} canReveal={canReveal} />
                ),
              },
              /**
               * Declared rent, and the only place the record can answer the
               * payroll run's `rent_relief_unclaimed` warning.
               *
               * `type: "money"` so the field reads and writes **kobo** while
               * showing naira — `annualRentKobo` is the one money field on
               * `Employee` that is already in kobo, and `EditableSection`
               * would otherwise write the naira figure straight into it and
               * under-declare by a factor of a hundred.
               *
               * `emptyLabel` is not styled as a blocker, because it is not
               * one: payroll runs perfectly well without it. It costs the
               * *employee* money rather than stopping the company paying
               * them, which is a different sentence.
               */
              {
                key: "annualRentKobo",
                group: "tax",
                label: "Yearly rent declared",
                type: "money",
                emptyLabel: "Nothing declared",
                help: "Lowers their tax: relief is 20% of this, up to ₦500,000 a year.",
              },
              /**
               * The number on their HMO card. Optional all the way down:
               * nothing in payroll, the readiness list or the completeness
               * count above reads it, so an empty one is not a gap and is not
               * styled as one. Staff see it on their own profile.
               *
               * No `digits` and no format: HMOs number their members in no
               * common shape (`HYG/123456/0`), and a pattern would refuse
               * somebody's real card. Shown plainly rather than behind
               * `Guarded`, which is for the numbers a payment or a filing is
               * made against.
               */
              {
                key: "hmoNumber",
                group: "hmo",
                label: "HMO member ID",
                optional: true,
                emptyLabel: "Not on file",
              },
            ]}
          />

          {/* Whether payroll reads this person at all, and whether pension is
              taken from them: the two exceptions one person can have. */}
          <PayrollStatusCard employee={employee} onSave={onSave}>
            <Switch
              label="In the pension scheme"
              description="Off means nothing is deducted or paid in for them."
              checked={employee.pensionExempt !== true}
              disabled={!canEditRecords}
              onChange={(event) =>
                void onSave({ pensionExempt: !event.target.checked })
              }
            />
          </PayrollStatusCard>
        </div>
      )}

      {tab === "leave" && (
        <div className="flex flex-col gap-10">
          <LedgerSection title="Leave left this year">
            {leaveLoading && balances.length === 0 ? (
              <div className="flex flex-col gap-2">
                <Skeleton className="h-5 w-full" />
                <Skeleton className="h-5 w-full" />
                <span className="sr-only">Loading their leave balances</span>
              </div>
            ) : balances.length === 0 ? (
              <p className="text-body-sm text-muted">
                No leave types are set up yet.
              </p>
            ) : (
              <>
                <div className="hidden sm:block">
                  <TableWrap className={LEDGER_TABLE}>
                    <THead>
                      <TH>Type</TH>
                      <TH align="right">Entitled</TH>
                      <TH align="right">Taken</TH>
                      <TH align="right">Asked for</TH>
                      <TH align="right">Left</TH>
                    </THead>
                    <TBody>
                      {balances.map((b) => (
                        <TR key={`${b.leaveType}-${b.year}`}>
                          <TDPrimary
                            title={b.leaveType}
                            {...(b.carriedIn > 0
                              ? {
                                  subtitle: `includes ${b.carriedIn} carried in`,
                                }
                              : {})}
                          />
                          <TD align="right" className="tabular">
                            {b.entitled}
                          </TD>
                          <TD align="right" className="tabular text-muted">
                            {b.taken || "—"}
                          </TD>
                          <TD align="right" className="tabular text-muted">
                            {b.pending || "—"}
                          </TD>
                          {/* The source's own figure, never re-derived here.
                              Pending is held back on purpose: a day already
                              asked for is not a day still available. */}
                          <TD
                            align="right"
                            className="tabular font-semibold text-ink"
                          >
                            {b.remaining}
                          </TD>
                        </TR>
                      ))}
                    </TBody>
                  </TableWrap>
                </div>

                <ul className="border-t border-line sm:hidden">
                  {balances.map((b) => (
                    <li
                      key={`${b.leaveType}-${b.year}`}
                      className="flex items-baseline justify-between gap-3 border-b border-line py-3 text-body-sm"
                    >
                      <span className="min-w-0">
                        <span className="block font-medium text-ink">
                          {b.leaveType}
                        </span>
                        <span className="tabular block text-meta text-muted">
                          {b.taken} of {b.entitled} taken
                          {b.pending > 0 && `, ${String(b.pending)} asked for`}
                          {b.carriedIn > 0 &&
                            `, ${String(b.carriedIn)} carried in`}
                        </span>
                      </span>
                      <span className="tabular shrink-0 font-semibold text-ink">
                        {b.remaining} left
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </LedgerSection>

          <LedgerSection title="Requests">
            {leaveRequests.length === 0 ? (
              <p className="text-body-sm text-muted">No leave requested yet.</p>
            ) : (
              <ul className="border-t border-line">
                {[...leaveRequests]
                  .sort((a, b) => b.from.localeCompare(a.from))
                  .map((r) => (
                    <li
                      key={r.id}
                      className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b border-line py-3 text-body-sm"
                    >
                      <span className="min-w-0 flex-1 basis-60">
                        <span className="block font-medium text-ink">
                          {r.leaveType}
                        </span>
                        <span className="tabular block text-muted">
                          {r.from === r.to
                            ? formatDay(r.from)
                            : `${formatDay(r.from)} to ${formatDay(r.to)}`}
                          {`, ${String(r.days)} ${r.days === 1 ? "day" : "days"}`}
                        </span>
                        {(r.reason ?? r.decisionNote) && (
                          <span className="mt-0.5 block text-muted">
                            {r.reason ?? r.decisionNote}
                          </span>
                        )}
                      </span>
                      <StatusLine tone={leaveDot(r.status)}>
                        {r.status[0].toUpperCase() + r.status.slice(1)}
                        {r.decidedAt && ` ${formatDay(r.decidedAt)}`}
                      </StatusLine>
                    </li>
                  ))}
              </ul>
            )}
          </LedgerSection>
        </div>
      )}

      {/* Behind a tab on purpose. Every read of a person's warnings writes an
          audit event before it answers, so opening this has to be something
          somebody chose to do. */}
      {tab === "conduct" && (
        <ConductPanel employeeId={employee.id} onStartExit={onStartExit} />
      )}

      {/* Employment says what is true now and offers to change it; this says how
          it came to be true and offers nothing, which is why a dispute is read
          here. */}
      {tab === "history" && (
        <div className="flex flex-col gap-8">
          <EmploymentHistoryPanel employeeId={employee.id} />
          {/* Renders nothing at all without VIEW_AUDIT, by design. */}
          <RecordHistory
            entityType="employees"
            entityId={employee.id}
            title="Every edit to this record"
          />
        </div>
      )}

      {proposing && (
        <ProposeChangeDialog
          onClose={() => setProposing(null)}
          person={{
            id: employee.id,
            name: `${employee.firstName} ${employee.lastName}`,
          }}
          kind={proposing}
        />
      )}
    </div>
  );
}

/** The record's tabs. One list, so URL validation and the tab strip agree. */
const TAB_IDS = [
  "personal",
  "employment",
  "pay",
  "leave",
  "conduct",
  "history",
];

/** Declined is an answer, not an alarm: only a request waiting on somebody is
 *  marked as one. */
function leaveDot(status: string): StatusTone {
  return status === "approved"
    ? "good"
    : status === "pending"
      ? "waiting"
      : "quiet";
}

/* -------------------------------------------------------------------------- */

/**
 * Where the salary goes, and what comes off it.
 *
 * Connected, every figure is the server's — the same engine the payroll run
 * uses, read from `GET /pay-components/preview/:employeeId`. That matters more
 * than saving a request: the allowances panel directly below this card gets its
 * take-home figure from that endpoint, and two nets on one screen that disagree
 * because one was computed in the browser is exactly the defect this product is
 * sold against.
 *
 * ## Offline it shows the demo's illustrative figures, or nothing
 *
 * It used to fall back to a copy of the payroll engine that lived in the
 * browser, which had been left on the 2011 PAYE bands after the Nigeria Tax Act
 * 2025 went into the API. That copy is deleted.
 *
 * With no API there is no authoritative arithmetic, so demo mode reads the same
 * fixed figures the demo payroll run reads — generated by the API's own engine
 * for the demo directory's salaries, labelled illustrative here and there. A
 * salary edited in demo mode has no row, and then the card shows no figures
 * rather than a guess: this card and the demo payslip for the same person must
 * never disagree, and the only way to guarantee that is one source.
 */
function Compensation({
  employee,
  connected,
}: {
  employee: Employee;
  connected: boolean;
}) {
  const preview = usePayPreview(employee.id);
  /* Reading your own pay and being able to change what the company deducts are
     different acts, and this card used to offer the second to anybody who could
     do the first. `MANAGE_PAY_STRUCTURE` is what `PATCH /payroll/settings`
     demands — see `settings/payroll/form.tsx` — so without it the link goes
     rather than landing somebody on a form that is read-only for them. */
  const canManagePay = useCan("MANAGE_PAY_STRUCTURE");

  const live = preview.data?.payslip ?? null;
  /**
   * A deduction this employer does not operate is ABSENT, not ₦0.00 — see
   * `wasDeducted`'s own comment. Read off `live` specifically, not the merged
   * `figures` below: the illustrative demo fixture has no not-operated
   * concept at all (`wasDeducted(undefined, …)` already reads that as
   * "shown", which is the right default for it).
   */
  const payeShown = wasDeducted(live?.operates, "paye");
  const pensionShown = wasDeducted(live?.operates, "pension");
  const nhfShown = wasDeducted(live?.operates, "nhf");
  /* Only offline, and only for a salary the fixture actually covers. */
  const illustrative =
    connected || employee.grossMonthly === null
      ? null
      : payslipFiguresFor(koboFromDecimal(employee.grossMonthly));

  const source = live ?? illustrative;
  const figures = source
    ? {
        gross: naira(source.grossKobo),
        basic: naira(source.basicKobo),
        housing: naira(source.housingKobo),
        transport: naira(source.transportKobo),
        pensionEmployee: naira(source.pensionEmployeeKobo),
        nhf: naira(source.nhfKobo),
        paye: naira(source.payeKobo),
        net: naira(source.netKobo),
        pensionEmployer: naira(source.pensionEmployerKobo),
      }
    : null;

  const notTaken = live
    ? [
        !pensionShown && "pension",
        !nhfShown && "NHF",
        !payeShown && "PAYE",
      ].filter((item) => item !== false)
    : [];

  return (
    <LedgerSection
      title="Monthly pay"
      action={
        canManagePay ? (
          <TextLink href="/settings/payroll" className="text-body-sm">
            Payroll settings
          </TextLink>
        ) : undefined
      }
    >
      {connected && preview.loading && !live ? (
        <div className="flex flex-col gap-2">
          <Skeleton className="h-5 w-full" />
          <Skeleton className="h-5 w-full" />
          <Skeleton className="h-5 w-2/3" />
          <span className="sr-only">Working out this month’s figures</span>
        </div>
      ) : figures === null ? (
        <p className="text-body-sm text-muted">
          {connected && preview.error
            ? preview.error.message
            : "No figures for this salary in the demo."}
        </p>
      ) : (
        <div className="@container">
          <div className="grid gap-x-12 @3xl:grid-cols-2">
            <Facts>
              <PayLine label="Gross" value={figures.gross} strong />
              <PayLine label="Basic" value={figures.basic} />
              {figures.housing > 0 && (
                <PayLine label="Housing" value={figures.housing} />
              )}
              {figures.transport > 0 && (
                <PayLine label="Transport" value={figures.transport} />
              )}
            </Facts>
            {/* Under the first list these are one list; beside it, a second. */}
            <dl className="[&>div]:border-b [&>div]:border-line @3xl:border-t @3xl:border-line">
              {pensionShown && (
                <PayLine label="Pension" value={-figures.pensionEmployee} />
              )}
              {nhfShown && <PayLine label="NHF" value={-figures.nhf} />}
              {payeShown && <PayLine label="PAYE" value={-figures.paye} />}
              <PayLine label="Take-home" value={figures.net} strong />
            </dl>
          </div>
          {(pensionShown || notTaken.length > 0) && (
            <p className="mt-3 text-body-sm text-muted">
              {pensionShown && (
                <>
                  The company adds{" "}
                  <Money
                    amount={figures.pensionEmployer}
                    decimals
                    className="inline-flex"
                  />{" "}
                  of pension on top.{" "}
                </>
              )}
              {notTaken.length > 0 && `Not deducted: ${inWords(notTaken)}.`}
            </p>
          )}
        </div>
      )}
    </LedgerSection>
  );
}

/**
 * A bank account, a pension PIN, a TIN, an NHF number.
 *
 * Masked until somebody asks for it. The API redacts exactly these four fields
 * by name in the audit trail — `SENSITIVE_EMPLOYEE_FIELDS` in
 * `approvehr-api/src/lib/audit.ts` records that an account number *changed* and
 * never what it changed to, so the log does not become a second copy of the
 * data. A record page that prints them permanently on a monitor in an open
 * office undoes that at the one place it matters.
 *
 * The last four digits are enough to confirm you have the right account. The
 * rest is one click away for whoever has to read it out to a bank.
 *
 * Without the permission there is no button, rather than a disabled one or a
 * sentence explaining the refusal — the same choice `RecordHistory` makes for
 * the audit panel. A control that cannot work is worse present than absent, and
 * the masked value still answers the question somebody usually has, which is
 * "is this the right account".
 */
function Guarded({
  value,
  canReveal,
}: {
  value: string;
  /** `VIEW_SALARIES`, or their own record. See `canReveal` above. */
  canReveal: boolean;
}) {
  const [shown, setShown] = useState(false);
  const masked =
    value.length > 4 ? `•••• ${value.slice(-4)}` : "•".repeat(value.length);
  const revealed = shown && canReveal;

  return (
    <span className="inline-flex items-center gap-2">
      <span className="tabular">{revealed ? value : masked}</span>
      {!revealed && (
        <span className="sr-only">
          , hidden. Only the last four characters are shown.
        </span>
      )}
      {canReveal && (
        <button
          type="button"
          onClick={() => setShown((s) => !s)}
          className="inline-flex items-center gap-1 rounded-xs text-meta font-medium text-accent-text hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text"
        >
          {shown ? (
            <EyeOff aria-hidden="true" className="size-3" />
          ) : (
            <Eye aria-hidden="true" className="size-3" />
          )}
          {shown ? "Hide" : "Show"}
        </button>
      )}
    </span>
  );
}

function PayLine({
  label,
  value,
  strong = false,
}: {
  label: string;
  value: number;
  strong?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-6 py-2.5 text-body-sm">
      <dt className={strong ? "font-semibold text-ink" : "text-muted"}>
        {label}
      </dt>
      <dd
        className={cn(
          "tabular",
          strong ? "font-semibold text-ink" : "text-ink",
        )}
      >
        <Money amount={value} decimals />
      </dd>
    </div>
  );
}

"use client";

import { useMemo, useState } from "react";
import { Button, Field, Input, Select, formatMoney } from "@/components/ui";
import { LedgerSection, StatusLine } from "@/components/ui/ledger";
import { LoadFailure } from "@/components/portal/load-failure";
import { Guarded } from "@/components/people/guarded";
import { AccountVerificationHint } from "@/components/payments/account-verification";
import { koboFromDecimal, naira } from "@/lib/api/payroll";
import { NIGERIAN_STATES } from "@/lib/reference/lists";
import { banksIncluding } from "@/lib/reference/banks";
import {
  SELF_SERVICE_OFFLINE,
  useMyPendingChanges,
  useMyRecordMutations,
  useMyRequiredDetails,
} from "@/lib/store/my-record";
import { profileSaved } from "@/lib/store/my-profile-task";
import { useOrgTimezone } from "@/lib/store/session";
import { formatDay, todayIn } from "@/lib/time";
import type { Employee } from "@/lib/types";

/**
 * Your own details, to read, with one section open for changes at a time.
 *
 * Every value is on the page, because most visits are to look something up.
 * Anything pay is worked out from goes to payroll first, and date of birth and
 * gender go to HR; the section says so while it is open, before anybody types.
 *
 * The API is still the gate. `self-service.ts` decides which is which and this
 * mirrors it for the reader; a field moved there and not here comes back as a
 * refusal naming who can change it.
 */

/** Mirrors `SELF_IMMEDIATE` on the API. Changing one means changing both. */
type Draft = {
  middleName: string;
  personalEmail: string;
  phone: string;
  addressLine: string;
  stateOfOrigin: string;
  lgaOfOrigin: string;
  maritalStatus: string;
  religion: string;
  dateOfBirth: string;
  gender: string;
  nextOfKinName: string;
  nextOfKinRelationship: string;
  nextOfKinPhone: string;
  bankName: string;
  bankAccount: string;
  pensionProvider: string;
  pensionPin: string;
  tin: string;
  nhfNumber: string;
  nin: string;
  /** Naira as typed. Kobo on the record and on the wire. */
  annualRentKobo: string;
};

const EMPTY: Draft = {
  middleName: "",
  personalEmail: "",
  phone: "",
  addressLine: "",
  stateOfOrigin: "",
  lgaOfOrigin: "",
  maritalStatus: "",
  religion: "",
  dateOfBirth: "",
  gender: "",
  nextOfKinName: "",
  nextOfKinRelationship: "",
  nextOfKinPhone: "",
  bankName: "",
  bankAccount: "",
  pensionProvider: "",
  pensionPin: "",
  tin: "",
  nhfNumber: "",
  nin: "",
  annualRentKobo: "",
};

type Tab = "immediate" | "approval";

type Group = {
  id: string;
  title: string;
  /** Which tab it is on: what your pay is worked out from, or the rest. */
  tab: Tab;
  /** One line shown while it is open, for a section somebody checks first. */
  note?: string;
  fields: (keyof Draft)[];
};

const PAYROLL_CHECKS = "Payroll checks this before it changes.";

const GROUPS: Group[] = [
  {
    id: "contact",
    title: "Contact",
    tab: "immediate",
    /* The work email is what they sign in with, so it stays HR's and is not here. */
    fields: ["phone", "personalEmail", "addressLine"],
  },
  {
    id: "about",
    title: "About you",
    tab: "immediate",
    fields: [
      "middleName",
      "dateOfBirth",
      "gender",
      "maritalStatus",
      "religion",
      "stateOfOrigin",
      "lgaOfOrigin",
    ],
  },
  {
    id: "kin",
    title: "Next of kin",
    tab: "immediate",
    fields: ["nextOfKinName", "nextOfKinRelationship", "nextOfKinPhone"],
  },
  {
    id: "bank",
    title: "Where your salary is paid",
    tab: "approval",
    note: PAYROLL_CHECKS,
    fields: ["bankName", "bankAccount"],
  },
  {
    id: "pension",
    title: "Pension",
    tab: "approval",
    note: PAYROLL_CHECKS,
    fields: ["pensionProvider", "pensionPin"],
  },
  {
    id: "statutory",
    title: "Tax and identity numbers",
    tab: "approval",
    note: PAYROLL_CHECKS,
    fields: ["tin", "nhfNumber", "nin"],
  },
  {
    /* Its own section: it is the one thing here that lowers somebody's tax, and it is
       theirs to say. */
    id: "rent",
    title: "Rent relief",
    tab: "approval",
    note: PAYROLL_CHECKS,
    fields: ["annualRentKobo"],
  },
];

const LABEL: Record<keyof Draft, string> = {
  middleName: "Middle name",
  personalEmail: "Personal email",
  phone: "Phone",
  addressLine: "Address",
  stateOfOrigin: "State of origin",
  lgaOfOrigin: "LGA of origin",
  maritalStatus: "Marital status",
  religion: "Religion",
  dateOfBirth: "Date of birth",
  gender: "Gender",
  nextOfKinName: "Name",
  nextOfKinRelationship: "Relationship",
  nextOfKinPhone: "Phone",
  bankName: "Bank",
  bankAccount: "Account number",
  pensionProvider: "Pension provider",
  pensionPin: "Pension PIN",
  tin: "TIN",
  nhfNumber: "NHF number",
  nin: "NIN",
  annualRentKobo: "Yearly rent",
};

const HELP: Partial<Record<keyof Draft, string>> = {
  dateOfBirth: "HR checks this before it changes.",
  gender: "HR checks this before it changes.",
  annualRentKobo:
    "What you pay in a year. A fifth of it, up to ₦500,000, is taken off the pay you are taxed on.",
};

/**
 * Checked by HR rather than payroll. Gender decides whether maternity or
 * paternity leave is on somebody's balance, and date of birth is what pension
 * and retirement are worked out from. Mirrors `SELF_NEEDS_APPROVAL` on the API.
 */
const HR_CHECKS = new Set<string>(["dateOfBirth", "gender"]);

/** The fixed answers, in the API's words. Mirrors `employeeFields` there. */
type ChoiceField = "maritalStatus" | "gender" | "religion";
const CHOICES: Record<ChoiceField, readonly (readonly [string, string])[]> = {
  maritalStatus: [
    ["single", "Single"],
    ["married", "Married"],
    ["divorced", "Divorced"],
    ["separated", "Separated"],
    ["widowed", "Widowed"],
  ],
  gender: [
    ["female", "Female"],
    ["male", "Male"],
    ["other", "Other"],
  ],
  /* Free text on the API (HR may have typed something else before this list
     existed), so a stored value that is not here is offered as itself. */
  religion: [
    ["Christianity", "Christianity"],
    ["Islam", "Islam"],
    ["Traditional", "Traditional"],
    ["None", "None"],
    ["Other", "Other"],
  ],
};

/**
 * Shown masked, with the control that shows them, as HR sees them on the record:
 * this page is open on an office monitor as often as that one is.
 */
const NUMBERS = new Set<string>([
  "bankAccount",
  "pensionPin",
  "tin",
  "nhfNumber",
  "nin",
]);

const NEEDED = "Your company needs this.";

/** A blank string for anything not on the record. */
function draftFrom(me: Employee | null): Draft {
  if (!me) return EMPTY;
  const flat = me as unknown as Record<string, unknown>;
  /* The record carries next of kin as one object, so by their own names the three
     were always empty here: somebody who had filled them in was shown "Not added". */
  const kin = (flat["nextOfKin"] ?? {}) as Record<string, unknown>;
  const row: Record<string, unknown> = {
    ...flat,
    nextOfKinName: kin["name"] ?? flat["nextOfKinName"],
    nextOfKinRelationship: kin["relationship"] ?? flat["nextOfKinRelationship"],
    nextOfKinPhone: kin["phone"] ?? flat["nextOfKinPhone"],
  };
  return Object.fromEntries(
    (Object.keys(EMPTY) as (keyof Draft)[]).map((key) => [
      key,
      typeof row[key] === "string"
        ? row[key]
        : key === "annualRentKobo" && typeof row[key] === "number"
          ? String(naira(row[key]))
          : "",
    ]),
  ) as Draft;
}

/** What a saved value reads as. */
function shown(key: keyof Draft, value: string): string {
  if (value === "") return "";
  if (key === "dateOfBirth") return formatDay(value);
  if (key === "annualRentKobo") return formatMoney(Number(value));
  if (key in CHOICES) {
    return (
      CHOICES[key as ChoiceField].find(([one]) => one === value)?.[1] ?? value
    );
  }
  return value;
}

/** A typed amount without its commas and naira sign, or null if it is not one. */
const amountIn = (typed: string): string | null => {
  const digits = typed.replace(/[₦,\s]/g, "");
  return /^\d*(\.\d{0,2})?$/.test(digits) ? digits : null;
};

/** What a box sends: null clears it. */
function sent(key: keyof Draft, typed: string): string | number | null {
  const value = typed.trim();
  if (key !== "annualRentKobo") return value || null;
  const amount = amountIn(value);
  return amount ? koboFromDecimal(amount) : null;
}

export function MyDetails({
  me,
  only,
  openOn,
}: {
  me: Employee | null;
  /**
   * Which half to show. The profile has a Details tab and a Pay tab, and the
   * account number does not belong on the one people open to fix a phone number.
   */
  only: Tab;
  /** The section to start open, for arriving from a button that names it. */
  openOn?: string | undefined;
}) {
  const pending = useMyPendingChanges();
  const { save, editable } = useMyRecordMutations();
  const required = useMyRequiredDetails();

  const [open, setOpen] = useState<string | null>(openOn ?? null);
  /* Saved on this visit, ahead of the record being read again. */
  const [saved, setSaved] = useState<Partial<Draft>>({});
  const record = useMemo(() => ({ ...draftFrom(me), ...saved }), [me, saved]);

  if (!me) return null;

  const waiting = new Map(
    pending.changes.map((change) => [change.field, change]),
  );
  /* HR chose what must be filled in. One already sent for checking counts. */
  const isBlank = (key: keyof Draft) =>
    required.required.has(key) &&
    record[key].trim() === "" &&
    !waiting.has(key);

  const groups = GROUPS.filter((group) => group.tab === only);
  const needing = groups.filter((group) => group.fields.some(isBlank));

  return (
    <div className="flex flex-col gap-10">
      <LoadFailure
        subject="what you have waiting"
        error={pending.error}
        onRetry={pending.reload}
      />

      {!editable && (
        <StatusLine tone="quiet" className="whitespace-normal">
          {SELF_SERVICE_OFFLINE}
        </StatusLine>
      )}

      {groups.map((group) =>
        open === group.id && editable ? (
          <EditGroup
            key={group.id}
            group={group}
            record={record}
            isRequired={(key) => required.required.has(key)}
            waiting={waiting}
            onSave={save}
            onCancel={() => setOpen(null)}
            onSaved={(applied) => {
              setSaved((was) => ({ ...was, ...applied }));
              pending.reload();
              required.reload();
              profileSaved();
              /* On to the next section the company is waiting for, if any. */
              const next = needing.find((one) => one.id !== group.id);
              setOpen(next?.id ?? null);
            }}
          />
        ) : (
          <LedgerSection
            key={group.id}
            title={group.title}
            {...(editable
              ? {
                  action: (
                    <Button
                      size="sm"
                      variant={needing[0] === group ? "accent" : "outline"}
                      aria-label={`${needing.includes(group) ? "Fill in" : "Edit"} ${group.title.toLowerCase()}`}
                      onClick={() => setOpen(group.id)}
                    >
                      {needing.includes(group) ? "Fill in" : "Edit"}
                    </Button>
                  ),
                }
              : {})}
          >
            <dl className="grid border-t border-line lg:grid-cols-2 lg:gap-x-12">
              {group.fields.map((key) => {
                const value = shown(key, record[key]);
                const change = waiting.get(key);
                return (
                  <div
                    key={key}
                    className="flex min-w-0 items-baseline gap-4 border-b border-line py-2.5 text-body-sm"
                  >
                    <dt className="w-32 shrink-0 text-muted sm:w-40">
                      {LABEL[key]}
                    </dt>
                    <dd className="min-w-0 break-words text-ink">
                      {value && NUMBERS.has(key) ? (
                        <Guarded value={value} canReveal />
                      ) : (
                        value || (
                          <span className="text-muted">
                            {isBlank(key)
                              ? "Your company needs this"
                              : "Not added"}
                          </span>
                        )
                      )}
                      {/* The API's own masked summary: "••••4471 → ••••5566". */}
                      {change && (
                        <StatusLine
                          tone="moving"
                          className="mt-1 flex whitespace-normal"
                        >
                          With {HR_CHECKS.has(key) ? "HR" : "payroll"}:{" "}
                          {change.summary}
                        </StatusLine>
                      )}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </LedgerSection>
        ),
      )}
    </div>
  );
}

type Waiting = ReadonlyMap<string, { summary: string }>;

/** One section, open for changes. Only what moved is sent. */
function EditGroup({
  group,
  record,
  isRequired,
  waiting,
  onSave,
  onSaved,
  onCancel,
}: {
  group: Group;
  record: Draft;
  isRequired: (key: keyof Draft) => boolean;
  waiting: Waiting;
  onSave: ReturnType<typeof useMyRecordMutations>["save"];
  onSaved: (applied: Partial<Draft>) => void;
  onCancel: () => void;
}) {
  const timeZone = useOrgTimezone();
  const [draft, setDraft] = useState(record);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [refused, setRefused] = useState<string | null>(null);

  const set = (key: keyof Draft, value: string) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setErrors((current) =>
      Object.fromEntries(
        Object.entries(current).filter(([one]) => one !== key),
      ),
    );
  };

  async function submit() {
    const blank = group.fields.filter(
      (key) => isRequired(key) && draft[key].trim() === "" && !waiting.has(key),
    );
    if (blank.length > 0) {
      setErrors(Object.fromEntries(blank.map((key) => [key, NEEDED])));
      return;
    }
    /* Only what moved. Sending the section whole would raise a check for every
       field in it each time somebody corrected one. */
    const changed = group.fields.filter((key) => draft[key] !== record[key]);
    if (changed.length === 0) {
      onCancel();
      return;
    }

    if (
      changed.includes("annualRentKobo") &&
      amountIn(draft.annualRentKobo) === null
    ) {
      setErrors({ annualRentKobo: "Type the amount in naira, like 600,000." });
      return;
    }

    setBusy(true);
    setRefused(null);
    const result = await onSave(
      Object.fromEntries(changed.map((key) => [key, sent(key, draft[key])])),
    );
    setBusy(false);

    if (!result.ok) {
      const onFields = Object.fromEntries(
        (result.error?.fieldErrors ?? []).map((one) => [
          one.field,
          one.message,
        ]),
      );
      setErrors(onFields);
      if (Object.keys(onFields).length === 0) {
        setRefused(result.error?.message ?? SELF_SERVICE_OFFLINE);
      }
      return;
    }

    const { applied, refused: turnedDown } = result.outcome;
    /* A detail the API will not take, said under the box it is about. The rest of
       the section went through, so it stays open only to say so. */
    if (turnedDown.length > 0) {
      setErrors(
        Object.fromEntries(turnedDown.map((one) => [one.field, one.reason])),
      );
      return;
    }
    onSaved(
      Object.fromEntries(
        changed
          .filter((key) => applied.includes(key))
          .map((key) => [key, draft[key].trim()]),
      ),
    );
  }

  const control = (key: keyof Draft) => {
    const value = draft[key];
    const pick = (event: { target: { value: string } }) =>
      set(key, event.target.value);

    if (key in CHOICES) {
      const choices = CHOICES[key as ChoiceField];
      return (
        <Select value={value} onChange={pick}>
          {/* Blank sends null, which clears it. Somebody who would rather not
              say must be able to take a value back off their record. */}
          <option value="">
            {isRequired(key) ? "Choose one" : "Prefer not to say"}
          </option>
          {/* Typed by HR before this list existed: offered as itself. */}
          {record[key] !== "" &&
            !choices.some(([one]) => one === record[key]) && (
              <option value={record[key]}>{record[key]}</option>
            )}
          {choices.map(([one, label]) => (
            <option key={one} value={one}>
              {label}
            </option>
          ))}
        </Select>
      );
    }
    if (key === "stateOfOrigin" || key === "bankName") {
      const options =
        key === "bankName"
          ? banksIncluding(record.bankName).map((bank) => bank.label)
          : [...NIGERIAN_STATES];
      return (
        <Select value={value} onChange={pick}>
          <option value="">Choose one</option>
          {options.map((one) => (
            <option key={one} value={one}>
              {one}
            </option>
          ))}
        </Select>
      );
    }
    return (
      <Input
        value={value}
        onChange={pick}
        {...(key === "dateOfBirth"
          ? { type: "date", max: todayIn(timeZone) }
          : key === "annualRentKobo"
            ? { inputMode: "decimal", placeholder: "In naira" }
            : key === "personalEmail"
              ? { type: "email", autoComplete: "email" }
              : {})}
      />
    );
  };

  return (
    <LedgerSection title={group.title}>
      <form
        className="border-y border-line py-5"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <div className="grid max-w-3xl gap-x-6 gap-y-4 sm:grid-cols-2">
          {group.fields.map((key) => (
            <Field
              key={key}
              label={LABEL[key]}
              required={isRequired(key)}
              error={errors[key]}
              {...(HELP[key] ? { help: HELP[key] } : {})}
            >
              {control(key)}
            </Field>
          ))}
          {group.id === "bank" && (
            <div className="empty:hidden sm:col-span-2">
              <AccountVerificationHint
                bankName={draft.bankName}
                accountNumber={draft.bankAccount}
              />
            </div>
          )}
        </div>

        {refused && (
          <p role="alert" className="mt-4 text-body-sm text-ink">
            {refused}
          </p>
        )}
        <div className="mt-5 flex flex-wrap items-center gap-2">
          <Button type="submit" size="sm" variant="accent" loading={busy}>
            Save
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={onCancel}
          >
            Cancel
          </Button>
          {group.note && (
            <span className="text-body-sm text-muted">{group.note}</span>
          )}
        </div>
      </form>
    </LedgerSection>
  );
}

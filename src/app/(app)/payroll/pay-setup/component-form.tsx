"use client";

import { useState } from "react";
import {
  Button,
  Callout,
  Disclosure,
  Field,
  Input,
  Modal,
  SegmentedControl,
  Switch,
} from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import {
  rateFraction,
  ratePercent,
  type ApiPayComponent,
  type CreatePayComponentBody,
  type PayComponentApplyMode,
  type PayComponentBasis,
  type PayComponentKind,
  type UpdatePayComponentBody,
} from "@/lib/api/pay-components";
import {
  basisOf,
  pensionChip,
  pensionSwitch,
  preTaxChip,
  preTaxSwitch,
  taxableChip,
  taxableSwitch,
} from "@/lib/pay/flags";
import {
  draftFromSchedule,
  isScheduled,
  sameSchedule,
  type ScheduleDraft,
} from "@/lib/pay/schedule";
import { amountFrom, amountText, koboFrom } from "@/lib/payroll/line-types";
import { ScheduleFields, useScheduleForm } from "./schedule-fields";

export type Rates = { employeeRate: number; employerRate: number };

const failure = (caught: unknown) =>
  caught instanceof ApiError
    ? caught.message
    : "Something went wrong. Try again.";

type Draft = {
  name: string;
  basis: PayComponentBasis;
  /** Naira, as typed. Empty means "it differs by person". */
  amount: string;
  /** Percentage, as typed. 7.5 means 7.5%. */
  rate: string;
  taxable: boolean;
  pensionable: boolean;
  preTax: boolean;
  applyMode: PayComponentApplyMode;
  /** Who it is paid to. Only the HMO premium shows the box; blank means none. */
  provider: string;
  /** When it falls due. Allowances only; a deduction never reads it. */
  schedule: ScheduleDraft;
};

/**
 * The system HMO premium, by its code. The code and not the name: a company may
 * rename the label, and the code is what payslips and imports reference.
 */
export const HMO_CODE = "HMO";

const BASIS_OPTIONS: { value: PayComponentBasis; label: string }[] = [
  { value: "FIXED", label: "An amount" },
  { value: "PERCENT_OF_GROSS", label: "% of monthly pay" },
  { value: "PERCENT_OF_BASIC", label: "% of basic" },
];

/** What the form holds when it opens: the component's own values, or a blank form. */
function draftFor(component: ApiPayComponent | null): Draft {
  return {
    name: component?.name ?? "",
    basis: component?.basis ?? "FIXED",
    amount:
      component?.defaultAmountKobo != null
        ? amountFrom(component.defaultAmountKobo)
        : "",
    rate:
      component?.defaultRate != null
        ? String(ratePercent(component.defaultRate))
        : "",
    taxable: component?.taxable ?? true,
    pensionable: component?.pensionable ?? false,
    preTax: component?.preTax ?? false,
    applyMode: component?.applyMode ?? "OPTIONAL",
    provider: component?.provider ?? "",
    schedule: draftFromSchedule(component?.schedule),
  };
}

/**
 * Add or edit one allowance or deduction.
 *
 * What it is called, how much, and who gets it are the form. How it is taxed
 * and when it falls due have an answer that is right for most companies, so
 * each is one line saying what it is set to, and opens to change it.
 *
 * Leaving the amount blank is a real choice: most allowances differ by person.
 */
export function ComponentDialog({
  open,
  kind,
  component,
  rates,
  onClose,
  onCreate,
  onUpdate,
}: {
  open: boolean;
  kind: PayComponentKind;
  /** Null to add one. */
  component: ApiPayComponent | null;
  rates: Rates;
  onClose: () => void;
  onCreate: (body: CreatePayComponentBody) => Promise<void>;
  onUpdate: (id: string, body: UpdatePayComponentBody) => Promise<void>;
}) {
  const allowance = kind === "ALLOWANCE";
  const isHmo = component?.code === HMO_CODE;
  const [draft, setDraft] = useState(() => draftFor(component));
  const [saving, setSaving] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const [showSchedule, setShowSchedule] = useState<boolean | null>(null);

  const set = <K extends keyof Draft>(field: K, value: Draft[K]) =>
    setDraft((current) => ({ ...current, [field]: value }));

  const fixed = draft.basis === "FIXED";
  const amountKobo = koboFrom(draft.amount);
  const rate =
    draft.rate.trim() === "" ? null : rateFraction(Number(draft.rate));

  const nameError =
    draft.name.trim().length === 1 ? "Use at least two characters." : undefined;
  const amountError =
    fixed && draft.amount.trim() !== "" && amountKobo === null
      ? "Enter an amount above zero, or leave it blank."
      : undefined;
  const rateError =
    !fixed && draft.rate.trim() !== "" && !(Number(draft.rate) > 0)
      ? "Enter a percentage above zero, or leave it blank."
      : undefined;

  /* The schedule is an allowance's. `blocked` is true only once the form or the
     API has said the schedule would be refused, so Save is not offered for a
     thing that is known to fail, and not withheld while nothing has answered. */
  const scheduleForm = useScheduleForm(
    draft.schedule,
    draft.applyMode,
    allowance && open,
  );
  const scheduled = allowance && isScheduled(scheduleForm.schedule);
  const scheduleOpen = showSchedule ?? scheduleForm.blocked;

  const valid =
    draft.name.trim().length >= 2 &&
    !amountError &&
    !rateError &&
    !scheduleForm.blocked;

  const flags = allowance
    ? { taxable: draft.taxable, pensionable: draft.pensionable }
    : { preTax: draft.preTax };

  const submit = async () => {
    if (!valid || saving) return;
    setSaving(true);
    setRefused(null);
    try {
      if (component) {
        /* The unused half is nulled explicitly rather than left behind: a row
           that changed from a fixed amount to a percentage still holds the old
           amount, and the API would rather refuse the pair than guess. */
        await onUpdate(component.id, {
          name: draft.name.trim(),
          basis: draft.basis,
          defaultAmountKobo: fixed ? amountKobo : null,
          defaultRate: fixed ? null : rate,
          applyMode: draft.applyMode,
          /* `null` takes it off: an emptied box means the company no longer says. */
          ...(isHmo
            ? {
                provider:
                  draft.provider.trim() === "" ? null : draft.provider.trim(),
              }
            : {}),
          ...flags,
          /* The whole schedule, all six fields, whenever it has changed: on
             update it replaces the stored one, so a part would reset the rest. */
          ...(allowance &&
          scheduleForm.schedule &&
          !sameSchedule(scheduleForm.schedule, component.schedule)
            ? { schedule: scheduleForm.schedule }
            : {}),
        });
      } else {
        await onCreate({
          name: draft.name.trim(),
          kind,
          basis: draft.basis,
          /* Omitted, never null: the create schema takes a number or nothing. */
          ...(fixed && amountKobo !== null
            ? { defaultAmountKobo: amountKobo }
            : {}),
          ...(!fixed && rate !== null ? { defaultRate: rate } : {}),
          applyMode: draft.applyMode,
          ...flags,
          ...(allowance && scheduleForm.schedule
            ? { schedule: scheduleForm.schedule }
            : {}),
        });
      }
    } catch (caught) {
      setRefused(failure(caught));
    } finally {
      setSaving(false);
    }
  };

  const taxable = taxableSwitch(draft.taxable);
  const pension = pensionSwitch(draft.pensionable, rates);
  const preTax = preTaxSwitch(draft.preTax);

  const taxLine = allowance
    ? `${taxableChip(draft.taxable).label}, ${pensionChip(draft.pensionable, rates).label.toLowerCase()}`
    : preTaxChip(draft.preTax).label;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        component
          ? `Edit ${component.name}`
          : allowance
            ? "Add an allowance"
            : "Add a deduction"
      }
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            variant="accent"
            loading={saving}
            disabled={!valid}
            onClick={() => void submit()}
          >
            {component ? "Save" : allowance ? "Add allowance" : "Add deduction"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {refused && <Callout tone="danger">{refused}</Callout>}
        <Field
          label="Name on the payslip"
          required
          {...(nameError ? { error: nameError } : {})}
        >
          <Input
            value={draft.name}
            maxLength={60}
            placeholder={allowance ? "Car allowance" : "Cooperative"}
            onChange={(event) => set("name", event.target.value)}
          />
        </Field>

        {isHmo && (
          <Field optional label="HMO provider">
            <Input
              value={draft.provider}
              maxLength={120}
              placeholder="Name of the HMO"
              onChange={(event) => set("provider", event.target.value)}
            />
          </Field>
        )}

        <div className="flex flex-col gap-3">
          <SegmentedControl
            label="How it is worked out"
            className="self-start"
            options={BASIS_OPTIONS}
            value={draft.basis}
            onChange={(value) => set("basis", value)}
          />
          {fixed ? (
            <Field
              label={scheduled ? "Amount per payment" : "Amount each month"}
              {...(amountError ? { error: amountError } : {})}
            >
              <Input
                inputMode="decimal"
                autoComplete="off"
                className="tabular"
                placeholder="Different for each person"
                value={draft.amount}
                onChange={(event) =>
                  set("amount", amountText(event.target.value))
                }
              />
            </Field>
          ) : (
            <Field
              label={`Percentage of ${basisOf(draft.basis)}`}
              {...(rateError ? { error: rateError } : {})}
            >
              <Input
                inputMode="decimal"
                autoComplete="off"
                className="tabular"
                placeholder="Different for each person"
                suffix="%"
                value={draft.rate}
                onChange={(event) =>
                  set("rate", event.target.value.replace(/[^\d.]/g, ""))
                }
              />
            </Field>
          )}
        </div>

        <div className="flex flex-col items-start gap-1.5">
          <p className="text-body-sm font-medium text-ink">
            {allowance ? "Who gets it" : "Who pays it"}
          </p>
          <SegmentedControl
            label={allowance ? "Who gets it" : "Who pays it"}
            options={[
              { value: "OPTIONAL", label: "People I choose" },
              { value: "PERMANENT", label: "Everyone" },
            ]}
            value={draft.applyMode}
            onChange={(value) => set("applyMode", value)}
          />
        </div>

        <div className="divide-y divide-line border-y border-line">
          <More title={allowance ? "Tax and pension" : "Tax"} line={taxLine}>
            {allowance ? (
              <>
                <Switch
                  label={taxable.label}
                  description={taxable.why}
                  checked={draft.taxable}
                  onChange={(event) => set("taxable", event.target.checked)}
                />
                <Switch
                  label={pension.label}
                  description={pension.why}
                  checked={draft.pensionable}
                  onChange={(event) => set("pensionable", event.target.checked)}
                />
              </>
            ) : (
              <Switch
                label={preTax.label}
                description={preTax.why}
                checked={draft.preTax}
                onChange={(event) => set("preTax", event.target.checked)}
              />
            )}
          </More>
          {allowance && (
            <More
              title="When it is paid"
              line={
                scheduled
                  ? (scheduleForm.preview.data?.schedule.summary ??
                    "On its own schedule")
                  : "Every month"
              }
              open={scheduleOpen}
              onToggle={() => setShowSchedule(!scheduleOpen)}
            >
              <ScheduleFields
                draft={draft.schedule}
                onChange={(next) => set("schedule", next)}
                form={scheduleForm}
                applyMode={draft.applyMode}
                editing={component !== null}
                assignmentCount={component?.assignmentCount ?? 0}
              />
            </More>
          )}
        </div>
      </div>
    </Modal>
  );
}

/** One line of the form that says what it is set to, and opens to change it. */
function More({
  title,
  line,
  open,
  onToggle,
  children,
}: {
  title: string;
  line: string;
  open?: boolean;
  onToggle?: () => void;
  children: React.ReactNode;
}) {
  return (
    <Disclosure
      title={title}
      meta={<span className="text-body-sm text-muted">{line}</span>}
      region={false}
      {...(open === undefined ? {} : { open })}
      {...(onToggle ? { onToggle } : {})}
      className="rounded-none border-0"
      buttonClassName="rounded-none px-0"
      panelClassName="flex flex-col gap-5 border-t-0 px-0 pt-1 pb-5"
    >
      {children}
    </Disclosure>
  );
}

/**
 * The one thing about an allowance that moves *when* it is paid, on its own.
 *
 * It saves the whole schedule and nothing else, through the same call as the
 * form, so the API's answer names the open payrolls the change will reach.
 */
export function ScheduleDialog({
  open,
  component,
  onClose,
  onSave,
}: {
  open: boolean;
  component: ApiPayComponent;
  onClose: () => void;
  onSave: (id: string, body: UpdatePayComponentBody) => Promise<void>;
}) {
  const [draft, setDraft] = useState(() =>
    draftFromSchedule(component.schedule),
  );
  const [saving, setSaving] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const form = useScheduleForm(draft, component.applyMode, open);
  const changed =
    form.schedule !== null && !sameSchedule(form.schedule, component.schedule);

  const submit = async () => {
    if (!form.schedule || !changed || saving) return;
    setSaving(true);
    setRefused(null);
    try {
      await onSave(component.id, { schedule: form.schedule });
    } catch (caught) {
      setRefused(failure(caught));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`When ${component.name} is paid`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            variant="accent"
            loading={saving}
            disabled={!changed || form.blocked}
            onClick={() => void submit()}
          >
            Save
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {refused && <Callout tone="danger">{refused}</Callout>}
        <ScheduleFields
          draft={draft}
          onChange={setDraft}
          form={form}
          applyMode={component.applyMode}
          editing
          assignmentCount={component.assignmentCount}
        />
      </div>
    </Modal>
  );
}

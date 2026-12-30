"use client";

import { useState } from "react";
import { Button, Field, Modal, Money, Select } from "@/components/ui";
import { Refusal, reasonOf } from "@/components/settings/setting-rows";
import { multiplierWords, naira, spokenHours } from "@/lib/api/overtime";
import {
  POLICY_LIMITS,
  amountKoboFor,
  hourlyRateKobo,
  type OvertimePolicy,
} from "@/lib/overtime/derive";

/** When a change reaches anybody's pay. Said wherever something here is saved. */
export const APPLIES =
  "Applies the next time a month is worked out. Days already worked out keep the rate they were valued at. Work a month out again to apply this to it.";

/** ₦1,000,000. Round, obviously an example, and easy to scale by eye. */
export const EXAMPLE_MONTHLY_KOBO = 100_000_000;

const GRACE_CHOICES = [0, 5, 10, 15, 20, 30, 45, 60, 90];
const CAP_CHOICES = [120, 180, 240, 300, 360, 480, 600, 720, 960];
const RATE_CHOICES = [1, 1.25, 1.5, 1.75, 2, 2.5, 3];
const HOURS_CHOICES = [6, 7, 8, 9, 10, 12];

/** Keeps a stored value visible even when this list has not heard of it. */
function withCurrent(choices: readonly number[], current: number): number[] {
  return choices.includes(current)
    ? [...choices]
    : [...choices, current].sort((a, b) => a - b);
}

type Save = (patch: Partial<OvertimePolicy>) => Promise<unknown>;

/** The frame both share: Save sends only what changed, and says when it applies. */
function EditDialog({
  title,
  from,
  to,
  open,
  onClose,
  save,
  children,
}: {
  title: string;
  from: OvertimePolicy;
  to: Partial<OvertimePolicy>;
  open: boolean;
  onClose: () => void;
  save: Save;
  children: React.ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const patch: Partial<OvertimePolicy> = {};
  for (const key of Object.keys(to) as (keyof OvertimePolicy)[]) {
    if (to[key] !== from[key]) Object.assign(patch, { [key]: to[key] });
  }

  const submit = async () => {
    setBusy(true);
    setRefused(null);
    try {
      await save(patch);
      onClose();
    } catch (caught) {
      setRefused(reasonOf(caught));
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title={title}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="accent"
            disabled={Object.keys(patch).length === 0}
            loading={busy}
            onClick={() => void submit()}
          >
            Save
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {children}
        <p className="text-body-sm text-muted">{APPLIES}</p>
        <Refusal>{refused}</Refusal>
      </div>
    </Modal>
  );
}

/** What an hour pays, with what each rate comes to as it is chosen. */
export function EditRates({
  policy,
  workingDaysPerMonth,
  open,
  onClose,
  save,
}: {
  policy: OvertimePolicy;
  workingDaysPerMonth: number;
  open: boolean;
  onClose: () => void;
  save: Save;
}) {
  const [weekdayRate, setWeekday] = useState(policy.weekdayRate);
  const [weekendRate, setWeekend] = useState(policy.weekendRate);
  const [holidayRate, setHoliday] = useState(policy.holidayRate);
  const [hoursPerDay, setHours] = useState(policy.hoursPerDay);
  const hourly = hourlyRateKobo(
    EXAMPLE_MONTHLY_KOBO,
    workingDaysPerMonth,
    hoursPerDay,
    policy.hourlyBasis,
  );

  return (
    <EditDialog
      title="What an hour of overtime pays"
      from={policy}
      to={{ weekdayRate, weekendRate, holidayRate, hoursPerDay }}
      open={open}
      onClose={onClose}
      save={save}
    >
      <Rate
        label="On a weekday"
        value={weekdayRate}
        onPick={setWeekday}
        hourly={hourly}
      />
      <Rate
        label="On a weekend or day off"
        value={weekendRate}
        onPick={setWeekend}
        hourly={hourly}
      />
      <Rate
        label="On a public holiday"
        value={holidayRate}
        onPick={setHoliday}
        hourly={hourly}
      />
      <Field
        label="Hours in a normal day"
        help="One hour is worth monthly pay ÷ working days ÷ hours in a day."
      >
        <Select
          value={String(hoursPerDay)}
          onChange={(event) => setHours(Number(event.target.value))}
        >
          {withCurrent(HOURS_CHOICES, policy.hoursPerDay).map((hours) => (
            <option key={hours} value={hours}>
              {hours} hours
            </option>
          ))}
        </Select>
      </Field>
      <p className="text-body-sm text-muted">
        The amounts are for somebody on ₦1,000,000 a month.
      </p>
    </EditDialog>
  );
}

function Rate({
  label,
  value,
  onPick,
  hourly,
}: {
  label: string;
  value: number;
  onPick: (next: number) => void;
  hourly: number;
}) {
  const choices = withCurrent(RATE_CHOICES, value).filter(
    (rate) => rate >= POLICY_LIMITS.rate.min && rate <= POLICY_LIMITS.rate.max,
  );
  return (
    <div className="flex items-end gap-4">
      <Field label={label} className="min-w-0 flex-1">
        <Select
          value={String(value)}
          onChange={(event) => onPick(Number(event.target.value))}
        >
          {choices.map((rate) => (
            <option key={rate} value={rate}>
              {rate}&times;, {multiplierWords(rate)} normal
            </option>
          ))}
        </Select>
      </Field>
      <span className="flex h-10 w-24 shrink-0 items-center justify-end text-body-sm text-ink">
        <Money amount={naira(amountKoboFor(hourly, 60, value))} decimals />
      </span>
    </div>
  );
}

/** Which minutes past the end of a shift are paid. Only the clock asks this. */
export function EditWhatCounts({
  policy,
  open,
  onClose,
  save,
}: {
  policy: OvertimePolicy;
  open: boolean;
  onClose: () => void;
  save: Save;
}) {
  const [graceMinutes, setGrace] = useState(policy.graceMinutes);
  const [dailyCapMinutes, setCap] = useState(policy.dailyCapMinutes);
  const over = graceMinutes + 25;

  return (
    <EditDialog
      title="What counts as overtime"
      from={policy}
      to={{ graceMinutes, dailyCapMinutes }}
      open={open}
      onClose={onClose}
      save={save}
    >
      <div>
        <Field label="Counts once somebody stays">
          <Select
            value={String(graceMinutes)}
            onChange={(event) => setGrace(Number(event.target.value))}
          >
            {withCurrent(GRACE_CHOICES, policy.graceMinutes).map((minutes) => (
              <option key={minutes} value={minutes}>
                {minutes === 0
                  ? "Past the end of the shift"
                  : `More than ${String(minutes)} minutes past the end`}
              </option>
            ))}
          </Select>
        </Field>
        <p className="mt-2 text-body-sm text-muted">
          {graceMinutes === 0
            ? "Every minute past the end of the shift is paid."
            : `After that the whole time is paid: ${String(over)} minutes pays ${String(over)}, not 25.`}
        </p>
      </div>
      <Field
        label="Most one day can pay"
        help="However late the clock-out. Somebody who forgot to clock out is held here instead of paid for the night."
      >
        <Select
          value={String(dailyCapMinutes)}
          onChange={(event) => setCap(Number(event.target.value))}
        >
          {withCurrent(CAP_CHOICES, policy.dailyCapMinutes).map((minutes) => (
            <option key={minutes} value={minutes}>
              {spokenHours(minutes)}
            </option>
          ))}
        </Select>
      </Field>
    </EditDialog>
  );
}

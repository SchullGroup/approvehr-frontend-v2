"use client";

import { useState } from "react";
import {
  Button,
  Checkbox,
  Field,
  FieldRow,
  Input,
  LedgerHead,
  Modal,
  Select,
} from "@/components/ui";
import {
  Refusal,
  SettingRow,
  SettingRows,
  SettingSwitchRow,
  reasonOf,
} from "@/components/settings/setting-rows";
import type { ApiAttendancePolicy, PolicyBody } from "@/lib/api/attendance";
import { WEEKDAYS, minutesOf } from "@/lib/work-schedules";
import { DayFigure } from "../../people/attendance/day-people";

const GRACE_CHOICES = [0, 5, 10, 15, 20, 30, 45, 60, 90];

/** Keeps a stored value visible even when this list has not heard of it. */
function withCurrent(choices: readonly number[], current: number): number[] {
  return choices.includes(current)
    ? [...choices]
    : [...choices, current].sort((a, b) => a - b);
}

const listed = (parts: readonly string[]): string =>
  parts.length < 2
    ? (parts[0] ?? "")
    : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1) ?? ""}`;

/** "Monday to Friday", "Monday to Thursday and Saturday". ISO weekdays. */
export function weekInWords(days: readonly number[]): string {
  const set = new Set(days);
  const runs: string[][] = [];
  let open = false;
  for (const day of WEEKDAYS) {
    if (set.has(day.iso)) {
      if (open) runs.at(-1)?.push(day.long);
      else runs.push([day.long]);
    }
    open = set.has(day.iso);
  }
  if (runs.length === 0) return "No working days";
  if (set.size === 7) return "Every day";
  return listed(
    runs.flatMap((run) =>
      run.length > 2 ? [`${run[0] ?? ""} to ${run.at(-1) ?? ""}`] : run,
    ),
  );
}

/** "Late after 08:15": the start with the grace on top. */
export function lateAfter(start: string, grace: number): string {
  const from = minutesOf(start);
  if (grace === 0 || from === null) return "Late as soon as the day starts";
  const at = (from + grace) % 1440;
  const two = (n: number) => String(n).padStart(2, "0");
  return `Late after ${two(Math.floor(at / 60))}:${two(at % 60)}`;
}

/**
 * The company's hours, said as one sentence, and whether staff clock themselves
 * in.
 *
 * The switch is the narrower question: attendance is already on, and this is
 * whether each person clocks in or HR does it for them. It is the same setting,
 * in the same words, as the one in Attendance settings.
 */
export function CompanyHoursPanel({
  policy,
  editable,
  saving,
  save,
}: {
  policy: ApiAttendancePolicy;
  editable: boolean;
  saving: boolean;
  save: (patch: PolicyBody) => Promise<unknown>;
}) {
  return (
    <div className="flex flex-col gap-10">
      <LedgerHead
        title={weekInWords(policy.workingWeekdays)}
        figure={
          <DayFigure>
            {policy.shiftStart} to {policy.shiftEnd}
          </DayFigure>
        }
        subline={lateAfter(policy.shiftStart, policy.graceMinutes)}
      />
      <SettingRows>
        {editable ? (
          <SettingSwitchRow
            label="Staff clock themselves in"
            description="Off, only HR records attendance and nobody sees a clock-in button."
            checked={policy.selfServiceClockIn}
            busy={saving}
            save={(next) => save({ selfServiceClockIn: next })}
          />
        ) : (
          <SettingRow
            label="Clocking in"
            value={
              policy.selfServiceClockIn
                ? "Staff clock themselves in"
                : "HR records it"
            }
          />
        )}
      </SettingRows>
    </div>
  );
}

/** Changing the hours. Sends only what changed. */
export function EditHours({
  policy,
  open,
  onClose,
  save,
}: {
  policy: ApiAttendancePolicy;
  open: boolean;
  onClose: () => void;
  save: (patch: PolicyBody) => Promise<unknown>;
}) {
  const [start, setStart] = useState(policy.shiftStart);
  const [end, setEnd] = useState(policy.shiftEnd);
  const [grace, setGrace] = useState(policy.graceMinutes);
  const [days, setDays] = useState<number[]>(policy.workingWeekdays);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const patch: PolicyBody = {
    ...(start !== policy.shiftStart ? { shiftStart: start } : {}),
    ...(end !== policy.shiftEnd ? { shiftEnd: end } : {}),
    ...(grace !== policy.graceMinutes ? { graceMinutes: grace } : {}),
    ...(days.join() !== policy.workingWeekdays.join()
      ? { workingWeekdays: days }
      : {}),
  };
  const ready =
    Object.keys(patch).length > 0 &&
    days.length > 0 &&
    start !== "" &&
    end !== "";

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
      title="Company hours"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="accent"
            disabled={!ready}
            loading={busy}
            onClick={() => void submit()}
          >
            Save
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <FieldRow phone="pair">
          <Field label="Starts">
            <Input
              type="time"
              value={start}
              onChange={(event) => setStart(event.target.value)}
            />
          </Field>
          <Field label="Ends">
            <Input
              type="time"
              value={end}
              onChange={(event) => setEnd(event.target.value)}
            />
          </Field>
        </FieldRow>
        <Field label="Counts as late">
          <Select
            value={String(grace)}
            onChange={(event) => setGrace(Number(event.target.value))}
          >
            {withCurrent(GRACE_CHOICES, policy.graceMinutes).map((minutes) => (
              <option key={minutes} value={minutes}>
                {minutes === 0
                  ? "As soon as the day starts"
                  : `More than ${String(minutes)} minutes after the start`}
              </option>
            ))}
          </Select>
        </Field>
        <fieldset>
          <legend className="mb-2 text-body-sm font-medium text-ink">
            Working days
          </legend>
          <div className="grid grid-cols-2 gap-x-3 gap-y-2.5">
            {WEEKDAYS.map((day) => (
              <Checkbox
                key={day.iso}
                label={day.long}
                checked={days.includes(day.iso)}
                onChange={(event) => {
                  const on = event.target.checked;
                  setDays((was) =>
                    on
                      ? [...was, day.iso].sort((a, b) => a - b)
                      : was.filter((iso) => iso !== day.iso),
                  );
                }}
              />
            ))}
          </div>
          {days.length === 0 && (
            <p className="mt-3 text-body-sm text-danger-text">
              Choose at least one working day.
            </p>
          )}
        </fieldset>
        <p className="text-body-sm text-muted">
          Attendance uses these from the next time it loads, today included.
        </p>
        <Refusal>{refused}</Refusal>
      </div>
    </Modal>
  );
}

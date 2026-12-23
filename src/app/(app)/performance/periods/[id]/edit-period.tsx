"use client";

import { useState } from "react";
import {
  Button,
  Disclosure,
  Field,
  Input,
  Modal,
  Select,
  Textarea,
} from "@/components/ui";
import { DueTimeField } from "@/components/performance/due-time-field";
import type { ApiCycle } from "@/lib/api/performance";
import { DEFAULT_DUE_TIME, isDueTime } from "@/lib/performance/due-time";
import {
  REMINDER_CHOICES,
  STAFF_MESSAGE_WHERE,
  datesProblem,
  guideLinkProblem,
  messageProblem,
  reminderWords,
} from "@/lib/performance/period-details";
import { useCycleMutations } from "@/lib/store/performance";
import { useOpenSession } from "@/lib/use-open-session";
import { actionMessage } from "@/lib/use-action";

/* The API's own limits, so a name it would refuse is stopped here in words. */
const MIN = 3;
const MAX = 80;

/** The API's `YYYY-MM-DD`, or empty. A date input will not take anything else. */
const day = (value: string | null): string => value?.slice(0, 10) ?? "";

type Values = {
  name: string;
  start: string;
  end: string;
  due: string;
  time: string;
  remind: string;
  message: string;
  guide: string;
};
type Change = Parameters<
  ReturnType<typeof useCycleMutations>["updateCycle"]
>[1];

function valuesOf(period: ApiCycle): Values {
  const due = day(period.dueDate);
  return {
    name: period.name,
    start: day(period.periodStart),
    end: day(period.periodEnd),
    due,
    time: period.dueTime ?? "",
    remind: String(period.remindDaysBefore ?? 0),
    message: period.instructions ?? "",
    guide: period.guideUrl ?? "",
  };
}

/** Only what is different, because each field the API is sent it writes. */
function changeFrom(was: Values, now: Values, timed: boolean): Change {
  const change: Change = {};
  if (now.name.trim() !== was.name) change.name = now.name.trim();
  if (now.start !== was.start) change.periodStart = now.start || null;
  if (now.end !== was.end) change.periodEnd = now.end || null;
  if (now.due !== was.due) change.dueDate = now.due || null;
  /* A time means nothing without a date, and an emptied one is no time. */
  if (timed && now.due && now.time !== was.time)
    change.dueTime = isDueTime(now.time) ? now.time : null;
  if (now.due && now.remind !== was.remind)
    change.remindDaysBefore = Number(now.remind) || null;
  if (now.message.trim() !== was.message)
    change.instructions = now.message.trim() || null;
  if (now.guide.trim() !== was.guide)
    change.guideUrl = now.guide.trim() || null;
  return change;
}

function nameProblem(name: string): string | null {
  const { length } = name.trim();
  if (length < MIN) return `Use at least ${String(MIN)} characters.`;
  return length > MAX ? `Keep it to ${String(MAX)} characters.` : null;
}

/** A period's name, dates, reminder and message, at any time before it is published. */
export function EditPeriodDialog({
  period,
  open,
  onClose,
  onSaved,
}: {
  period: ApiCycle;
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const session = useOpenSession(open, period.id);
  return (
    <EditPeriodForm
      key={session}
      period={period}
      open={open}
      onClose={onClose}
      onSaved={onSaved}
    />
  );
}

function EditPeriodForm({
  period,
  open,
  onClose,
  onSaved,
}: {
  period: ApiCycle;
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const periods = useCycleMutations();
  const [was] = useState(() => valuesOf(period));
  const [now, setNow] = useState(was);
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);

  /* A server that does not keep the time of day sends none, and is not asked. */
  const timed = period.dueTime !== undefined;
  const problems = checked
    ? {
        name: nameProblem(now.name),
        dates: datesProblem(now.start, now.end),
        message: messageProblem(now.message),
        guide: guideLinkProblem(now.guide),
      }
    : null;
  const set = (patch: Partial<Values>) => {
    setNow((current) => ({ ...current, ...patch }));
    setRefusal(null);
  };
  const reminders = [...new Set([...REMINDER_CHOICES, Number(was.remind)])]
    .filter((days) => days > 0)
    .sort((a, b) => a - b);

  const save = async () => {
    if (saving) return;
    setChecked(true);
    if (
      nameProblem(now.name) ??
      datesProblem(now.start, now.end) ??
      messageProblem(now.message) ??
      guideLinkProblem(now.guide)
    ) {
      return;
    }
    const change = changeFrom(was, now, timed);
    if (Object.keys(change).length === 0) {
      onClose();
      return;
    }
    setSaving(true);
    setRefusal(null);
    try {
      await periods.updateCycle(period.id, change);
      onSaved();
      onClose();
    } catch (caught) {
      setRefusal(actionMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Edit details"
      size="md"
      footer={
        <>
          {refusal && (
            <p role="alert" className="mr-auto text-body-sm text-danger-text">
              {refusal}
            </p>
          )}
          <Button variant="ghost" disabled={saving} onClick={onClose}>
            Cancel
          </Button>
          <Button variant="accent" loading={saving} onClick={() => void save()}>
            Save
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <Field
          label="Name"
          {...(problems?.name ? { error: problems.name } : {})}
        >
          <Input
            value={now.name}
            maxLength={MAX}
            onChange={(event) => set({ name: event.target.value })}
          />
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Answers due">
            <Input
              type="date"
              value={now.due}
              onChange={(event) =>
                set({
                  due: event.target.value,
                  /* The day itself, unless somebody says an hour. */
                  ...(timed && now.time === "" && event.target.value
                    ? { time: DEFAULT_DUE_TIME }
                    : {}),
                })
              }
            />
          </Field>
          {timed && now.due !== "" && (
            <DueTimeField
              label="At"
              value={now.time}
              onChange={(time) => set({ time })}
            />
          )}
        </div>
        {now.due !== "" && (
          <Field
            label="Reminder"
            help="Sent once, to everybody who still has something to send."
          >
            <Select
              value={now.remind}
              onChange={(event) => set({ remind: event.target.value })}
            >
              <option value="0">None</option>
              {reminders.map((days) => (
                <option key={days} value={days}>
                  {reminderWords(days)}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            label="Period starts"
            {...(problems?.dates ? { error: problems.dates } : {})}
          >
            <Input
              type="date"
              value={now.start}
              onChange={(event) => set({ start: event.target.value })}
            />
          </Field>
          <Field label="Period ends">
            <Input
              type="date"
              value={now.end}
              onChange={(event) => set({ end: event.target.value })}
            />
          </Field>
        </div>
        <Disclosure
          title="Message to staff"
          dense
          defaultOpen={was.message !== "" || was.guide !== ""}
        >
          <div className="flex flex-col gap-5">
            <Field
              label="Message"
              help={STAFF_MESSAGE_WHERE}
              {...(problems?.message ? { error: problems.message } : {})}
            >
              <Textarea
                rows={4}
                value={now.message}
                onChange={(event) => set({ message: event.target.value })}
              />
            </Field>
            <Field
              label="Link to the company's guide"
              {...(problems?.guide ? { error: problems.guide } : {})}
            >
              <Input
                inputMode="url"
                value={now.guide}
                placeholder="https://"
                onChange={(event) => set({ guide: event.target.value })}
              />
            </Field>
          </div>
        </Disclosure>
      </form>
    </Modal>
  );
}

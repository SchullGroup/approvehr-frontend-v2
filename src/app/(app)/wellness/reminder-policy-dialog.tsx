"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import {
  Button,
  Field,
  FieldRow,
  IconButton,
  Input,
  Modal,
  Switch,
} from "@/components/ui";
import { InfoTooltip } from "@/components/ui/field";
import type { ApiReminderPolicy } from "@/lib/api/wellness";
import { useWellnessActions } from "@/lib/store/wellness";
import {
  BREAKS_MAX_COUNT,
  breakFieldProblem,
  parseIntervals,
  toDrafts,
  toPolicyBody,
  type BreakDraft,
} from "@/lib/wellness/reminders";
import { DialogActions, refusalText } from "../settings/setting-rows";

/**
 * Break reminders, yours or the company's, as one short form.
 *
 * Switched off, the rest of the form goes: there is nothing to say about how
 * often something that is off happens. The times that were saved are still sent
 * with it, so switching it back on finds them.
 */
export function ReminderPolicyDialog({
  scope,
  policy,
  onClose,
  onSaved,
}: {
  scope: "personal" | "organisation";
  policy: ApiReminderPolicy;
  onClose: () => void;
  onSaved: () => void;
}) {
  const actions = useWellnessActions();
  const [enabled, setEnabled] = useState(policy.enabled);
  const [intervals, setIntervals] = useState(policy.intervals.join(", "));
  const [breaks, setBreaks] = useState<BreakDraft[]>(toDrafts(policy.breaks));
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const personal = scope === "personal";
  const unsaved = policy.source === "DEFAULT";
  const every = parseIntervals(intervals);

  const change = (index: number, patch: Partial<BreakDraft>) =>
    setBreaks((current) =>
      current.map((entry, at) =>
        at === index ? { ...entry, ...patch } : entry,
      ),
    );

  const act = async (send: () => Promise<unknown>) => {
    setBusy(true);
    setRefused(null);
    try {
      await send();
      onSaved();
    } catch (error) {
      setRefused(refusalText(error));
      setBusy(false);
    }
  };

  const save = () => {
    setShown(true);
    const body = toPolicyBody(
      enabled
        ? { enabled, intervalsText: intervals, breaks }
        : {
            enabled,
            intervalsText: policy.intervals.join(", "),
            breaks: toDrafts(policy.breaks),
          },
    );
    if (!body.ok) return;
    void act(() =>
      personal
        ? actions.setMyReminders(body.value)
        : actions.setOrganisationReminders(body.value),
    );
  };

  const about = personal
    ? unsaved
      ? "These are suggestions. Nothing is sent until you press Save."
      : policy.source === "ORGANISATION"
        ? "Saving makes these your own settings."
        : null
    : unsaved
      ? "Applies to everybody who has not set their own. Nothing is sent until you press Save."
      : "Applies to everybody who has not set their own.";

  return (
    <Modal
      open
      onClose={onClose}
      title={personal ? "Your reminders" : "Break reminders for the company"}
      {...(about ? { description: about } : {})}
      footer={
        <DialogActions
          refused={refused}
          busy={busy}
          onCancel={onClose}
          onSave={save}
        />
      }
    >
      <form
        noValidate
        className="flex flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <Switch
          label="Reminders"
          checked={enabled}
          onChange={(event) => setEnabled(event.target.checked)}
        />

        {enabled && (
          <>
            <Field
              label="Remind every"
              help="Minutes between reminders, from 5 to 240. Give up to six, each different, like 15, 30."
              {...(shown && !every.ok ? { error: every.message } : {})}
            >
              <Input
                inputMode="numeric"
                autoComplete="off"
                suffix="minutes"
                value={intervals}
                onChange={(event) => setIntervals(event.target.value)}
              />
            </Field>

            <div className="flex flex-col gap-4">
              <h3 className="flex items-center gap-2 text-body-sm font-medium text-ink">
                Named breaks
                <InfoTooltip
                  id="wellness-breaks"
                  label="About named breaks"
                  text="Times are in the company's time zone. A break cannot overlap another or run past midnight, and each name is used once."
                />
              </h3>
              {breaks.map((entry, index) => (
                <BreakFields
                  key={index}
                  entry={entry}
                  shown={shown}
                  onChange={(patch) => change(index, patch)}
                  onRemove={() =>
                    setBreaks((current) =>
                      current.filter((_, at) => at !== index),
                    )
                  }
                />
              ))}
              {breaks.length < BREAKS_MAX_COUNT && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="self-start"
                  onClick={() => {
                    setShown(false);
                    setBreaks((current) => [
                      ...current,
                      { name: "", startsAt: "13:00", minutes: "30" },
                    ]);
                  }}
                >
                  Add a break
                </Button>
              )}
            </div>
          </>
        )}

        {personal && policy.source === "PERSONAL" && (
          <div className="border-t border-line pt-5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => void act(actions.clearMyReminders)}
            >
              Use company default
            </Button>
          </div>
        )}
        {/* The visible button is in the footer: this one is for Enter. */}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

function BreakFields({
  entry,
  shown,
  onChange,
  onRemove,
}: {
  entry: BreakDraft;
  /** Save has been pressed, so what is missing is marked. */
  shown: boolean;
  onChange: (patch: Partial<BreakDraft>) => void;
  onRemove: () => void;
}) {
  const wrong = shown ? breakFieldProblem(entry) : null;
  const errorIn = (field: keyof BreakDraft) =>
    wrong?.field === field ? { error: wrong.message } : {};
  return (
    <div className="flex items-start gap-2">
      <FieldRow cols={3} phone="stack" className="min-w-0 flex-1">
        <Field label="Name" {...errorIn("name")}>
          <Input
            value={entry.name}
            maxLength={40}
            onChange={(event) => onChange({ name: event.target.value })}
          />
        </Field>
        <Field label="Starts at" {...errorIn("startsAt")}>
          <Input
            type="time"
            value={entry.startsAt}
            onChange={(event) => onChange({ startsAt: event.target.value })}
          />
        </Field>
        <Field label="Length" {...errorIn("minutes")}>
          <Input
            inputMode="numeric"
            suffix="min"
            value={entry.minutes}
            onChange={(event) => onChange({ minutes: event.target.value })}
          />
        </Field>
      </FieldRow>
      <IconButton
        type="button"
        label={entry.name.trim() ? `Remove ${entry.name.trim()}` : "Remove"}
        className="mt-6.5 bg-transparent"
        onClick={onRemove}
      >
        <Trash2 aria-hidden="true" className="size-4" />
      </IconButton>
    </div>
  );
}

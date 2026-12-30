"use client";

import { useState } from "react";
import { ConfirmDialog, Field, Input, LoadState, Modal } from "@/components/ui";
import type {
  ApiReminderPolicy,
  ApiWellnessSettings,
} from "@/lib/api/wellness";
import { useCan } from "@/lib/permissions";
import { useWellnessActions, useWellnessSettings } from "@/lib/store/wellness";
import { intervalsText } from "@/lib/wellness/reminders";
import {
  DialogActions,
  SettingRow,
  SettingRows,
  refusalText,
} from "../settings/setting-rows";
import { ReminderPolicyDialog } from "./reminder-policy-dialog";
import { NotYours } from "./wellness-shell";

/**
 * Settings: the privacy floor and the company's break reminders, for whoever
 * runs the programme. Two rows, each saying its answer and opening its form.
 *
 * ## What the floor is ("Smallest group shown" on the page)
 *
 * The smallest group an employer is ever shown a number for. A count of two
 * people is itself a fact about two people, so below the floor the number is
 * withheld along with whatever was measured, and a challenge nobody joined looks
 * the same to the employer as one that two people joined.
 *
 * ## It can be raised and never lowered past 3
 *
 * Three layers hold that line on the server (the request, the service and a
 * database check), and this field holds it too, so a number below the minimum
 * cannot be sent from here. The minimum and maximum are read from the API rather
 * than written here, so the field and the server cannot disagree about them.
 *
 * ## Lowering it asks first
 *
 * Raising the floor only hides more, so it saves at once. Lowering it is the
 * direction that shows more, so it says what changes in plain words and waits
 * for a yes. The minimum does not move, and the confirm says so.
 *
 * ## It never un-promises anything
 *
 * Each person is told the floor in force when they join, and a challenge's
 * results use the highest of that and the company's current setting. So lowering
 * the number later cannot expose somebody who agreed to be shown only in a
 * larger group, and raising it hides smaller groups at once.
 */

export function SettingsScreen() {
  const canManage = useCan("MANAGE_SETTINGS");
  if (!canManage) return <NotYours />;
  return <SettingsList />;
}

/** Nothing is sent for the built-in answer, so it is not said to be on. */
const remindersAnswer = (policy: ApiReminderPolicy): string =>
  policy.source === "DEFAULT"
    ? "Not set up"
    : policy.enabled
      ? `Every ${intervalsText(policy.intervals)}`
      : "Off";

function SettingsList() {
  const settings = useWellnessSettings();
  const s = settings.data;
  const [open, setOpen] = useState<"floor" | "reminders" | null>(null);
  const close = () => setOpen(null);
  const done = () => {
    setOpen(null);
    settings.reload();
  };

  return (
    <LoadState
      loading={settings.loading}
      error={settings.error}
      onRetry={settings.reload}
      hasData={s !== null}
      subject="the wellness settings"
      skeleton="list"
    >
      {s && (
        <>
          <SettingRows>
            <SettingRow
              label="Smallest group shown"
              answer={`${String(s.privacyFloor)} people`}
              onOpen={() => setOpen("floor")}
            />
            <SettingRow
              label="Break reminders for the company"
              answer={remindersAnswer(s.reminders)}
              onOpen={() => setOpen("reminders")}
            />
          </SettingRows>
          {open === "floor" && (
            <FloorDialog settings={s} onClose={close} onSaved={done} />
          )}
          {open === "reminders" && (
            <ReminderPolicyDialog
              scope="organisation"
              policy={s.reminders}
              onClose={close}
              onSaved={done}
            />
          )}
        </>
      )}
    </LoadState>
  );
}

function FloorDialog({
  settings,
  onClose,
  onSaved,
}: {
  settings: ApiWellnessSettings;
  onClose: () => void;
  onSaved: () => void;
}) {
  const actions = useWellnessActions();
  const {
    privacyFloor,
    privacyFloorMinimum: min,
    privacyFloorMaximum: max,
  } = settings;
  const [text, setText] = useState(String(privacyFloor));
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const value = /^\d+$/.test(text.trim()) ? Number(text.trim()) : null;
  const valid = value !== null && value >= min && value <= max;

  /* Save is the one way in: a lower number goes through the confirm, which
     calls `save` once it is agreed. */
  const ask = () => {
    setShown(true);
    setRefused(null);
    if (!valid) return;
    if (value === privacyFloor) onClose();
    else if (value < privacyFloor) setConfirming(true);
    else void save(value);
  };

  const save = async (next: number) => {
    setBusy(true);
    setRefused(null);
    try {
      await actions.setPrivacyFloor(next);
      onSaved();
    } catch (error) {
      setConfirming(false);
      setRefused(refusalText(error));
      setBusy(false);
    }
  };

  if (confirming && value !== null) {
    return (
      <ConfirmDialog
        open
        onClose={() => setConfirming(false)}
        loading={busy}
        tone="primary"
        title={`Show groups of ${String(value)}?`}
        body={
          <>
            Fewer people will be needed before a team result is shown. It is{" "}
            {String(privacyFloor)} now, and it can never go below {String(min)}.
            Anyone who joined a challenge under a higher number keeps that one.
          </>
        }
        confirmLabel={`Lower to ${String(value)}`}
        onConfirm={() => void save(value)}
      />
    );
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Smallest group shown"
      size="sm"
      footer={
        <DialogActions
          refused={refused}
          busy={busy}
          onCancel={onClose}
          onSave={ask}
        />
      }
    >
      <form
        noValidate
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          ask();
        }}
      >
        <p className="text-body-sm leading-relaxed text-body">
          The company is shown a count or a total only once at least this many
          people are in it, and never anybody&apos;s own figure.
        </p>
        <Field
          label="People"
          help={`Never lower than ${String(min)}, and at most ${String(max)}. Raising it hides smaller groups at once. Lowering it never exposes people who joined under a higher number.`}
          {...(shown && !valid
            ? {
                error: `Use a whole number from ${String(min)} to ${String(max)}.`,
              }
            : {})}
        >
          <Input
            autoFocus
            inputMode="numeric"
            autoComplete="off"
            className="max-w-32"
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setShown(false);
            }}
          />
        </Field>
      </form>
    </Modal>
  );
}

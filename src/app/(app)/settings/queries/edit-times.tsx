"use client";

import { useState } from "react";
import { Button, Field, Input, Modal } from "@/components/ui";
import { Refusal } from "@/components/settings/setting-rows";
import type { ApiQuerySettings } from "@/lib/api/queries";
import { useQueryActions } from "@/lib/store/queries";
import { actionMessage } from "@/lib/use-action";

const HOURS_MAX = 720;

export const hours = (n: number): string =>
  n === 1 ? "1 hour" : `${String(n)} hours`;

const whole = (text: string): number | null =>
  /^\d+$/.test(text.trim()) ? Number(text) : null;

const inRange = (n: number | null): n is number =>
  n !== null && n >= 1 && n <= HOURS_MAX;

/** How long a query gives somebody, and how short is worth a warning. */
export function EditTimes({
  open,
  onClose,
  settings,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  settings: ApiQuerySettings;
  onSaved: () => void;
}) {
  const actions = useQueryActions();
  const [replyText, setReplyText] = useState(String(settings.replyHours));
  const [warnText, setWarnText] = useState(String(settings.warnHours));
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const reply = whole(replyText);
  const warn = whole(warnText);
  const valid = inRange(reply) && inRange(warn);
  const crossed = valid && warn > reply;

  async function save() {
    if (!inRange(reply) || !inRange(warn)) return;
    setBusy(true);
    setRefused(null);
    try {
      await actions.updateSettings({
        replyHours: reply,
        warnHours: warn,
        issuerMayDecideIfSole: settings.issuerMayDecideIfSole,
      });
      onSaved();
      onClose();
    } catch (error) {
      setRefused(actionMessage(error, "these rules"));
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title="Time to reply"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="accent"
            onClick={() => void save()}
            disabled={!valid || crossed}
            loading={busy}
          >
            Save
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <Field
          label="Usual time to reply (hours)"
          help="Each new query starts this far ahead. Whoever issues it can change it."
        >
          <Input
            inputMode="numeric"
            value={replyText}
            onChange={(event) => setReplyText(event.target.value)}
          />
        </Field>
        <Field
          label="Warn below (hours)"
          help="A query given less time shows a warning to whoever issues it. It never stops one."
        >
          <Input
            inputMode="numeric"
            value={warnText}
            onChange={(event) => setWarnText(event.target.value)}
          />
        </Field>
        {!valid && (
          <p className="text-body-sm text-muted">
            Use whole hours, from 1 to {HOURS_MAX}.
          </p>
        )}
        {crossed && (
          <p className="text-body-sm text-muted">
            The warning time cannot be longer than the usual reply time.
          </p>
        )}
        <Refusal>{refused}</Refusal>
      </div>
    </Modal>
  );
}

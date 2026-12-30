"use client";

import { useState } from "react";
import { ConfirmDialog } from "@/components/ui";
import { SettingSwitchRow } from "@/components/settings/setting-rows";
import { ApiError } from "@/lib/api/client";
import { actionMessage } from "@/lib/use-action";

/**
 * Saves a setting, and turns a refusal into words that can be shown: the
 * server's own sentence, or what went wrong in plain ones, never a status.
 */
export async function keepSetting(act: Promise<unknown>): Promise<void> {
  try {
    await act;
  } catch (caught) {
    throw new ApiError(0, "refused", actionMessage(caught, "that setting"));
  }
}

/**
 * A switch that asks before it moves one way.
 *
 * The way that changes what people are asked, or whose rules score them, asks
 * first and says so. The other way is one press. A refusal is said where the
 * press was: in the question, or under the switch.
 */
export function AskingSwitchRow({
  asksWhen,
  title,
  body = null,
  confirmLabel,
  save,
  busy = false,
  ...row
}: Omit<React.ComponentProps<typeof SettingSwitchRow>, "save"> & {
  /** The answer that is asked about before it is saved. */
  asksWhen: boolean;
  title: string;
  body?: React.ReactNode;
  confirmLabel: string;
  save: (next: boolean) => Promise<unknown>;
}) {
  const [asking, setAsking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const go = async () => {
    setSaving(true);
    setRefused(null);
    try {
      await keepSetting(save(asksWhen));
      setAsking(false);
    } catch (caught) {
      setRefused((caught as ApiError).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <SettingSwitchRow
        {...row}
        busy={busy || saving}
        save={async (next) => {
          if (next === asksWhen) {
            setRefused(null);
            setAsking(true);
            return;
          }
          await keepSetting(save(next));
        }}
      />
      <ConfirmDialog
        open={asking}
        /* Not while the save is out: closing would leave its answer with
           nothing on screen to say what it was about. */
        onClose={() => !saving && setAsking(false)}
        title={title}
        body={body}
        tone="primary"
        confirmLabel={confirmLabel}
        loading={saving}
        notice={refused}
        onConfirm={() => void go()}
      />
    </>
  );
}

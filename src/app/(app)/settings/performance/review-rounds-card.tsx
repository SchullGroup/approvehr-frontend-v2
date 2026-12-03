"use client";

import { useState } from "react";
import { Button, Field, Input, useToast } from "@/components/ui";
import { actionMessage } from "@/lib/use-action";
import { useFeatureSettings } from "@/lib/store/features";
import {
  LOADING,
  LOAD_FAILED,
  NOT_ON_SERVER,
  NO_SERVER,
  READ_ONLY,
} from "./setting-copy";

/**
 * How many times HR may send one manager's appraisal to the person it is about, for a comment, more
 * information or files.
 *
 * ## A number, and a row of the Records card
 *
 * One field with the rule behind the icon beside its name, and a Save that appears only once there is
 * something to save. It is a real number from 1 to 5, two for a company that has chosen nothing, so
 * there is no "none chosen" and no Stop: a limit of one is how a company says "once".
 *
 * ## What a change touches
 *
 * The count is per appraisal, across its whole life: it counts the sends to the person, and a forward
 * to the manager and a resend by the manager do not start it again. Raising or lowering it moves no
 * round already sent. The server refuses a send past the limit in its own words; this is only where
 * the number is chosen.
 *
 * ## States that are not two
 *
 * `reviewRoundLimit` is `null` when the server has not said: an API one deploy behind, or no server at
 * all (demo mode has nowhere to send a review). That is not a company's answer, so no control is
 * offered, and the line says which of loading, could not be read, server behind and no server it is.
 * Read-only without Manage settings, with the reason beside it.
 */

const INFO =
  "HR can send a manager's appraisal to the person it is about for a comment or files, and it comes back to HR. This is how many times HR can do that for one appraisal. It doesn't change anything already sent.";

const MIN = 1;
const MAX = 5;

const times = (n: number): string => (n === 1 ? "once" : `${String(n)} times`);

export function ReviewRoundsCard({ connected }: { connected: boolean }) {
  const features = useFeatureSettings();
  const toast = useToast();
  const limit = features.reviewRoundLimit;
  const [typed, setTyped] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const reading = features.loading && limit === null;
  const failed = !features.loading && features.error != null;
  const available = connected && limit !== null;
  const saving = features.saving === "reviewRoundLimit";

  const text = typed ?? (limit === null ? "" : String(limit));
  const next = text.trim() === "" ? null : Number(text);
  const valid =
    next !== null && Number.isInteger(next) && next >= MIN && next <= MAX;
  const changed = next !== limit;
  const canSave = features.editable && changed && valid && !saving;

  async function save(value: number) {
    setProblem(null);
    try {
      await features.setReviewRoundLimit(value);
      setTyped(null);
      toast.push({
        tone: "success",
        title: `HR can send an appraisal to the employee ${times(value)}`,
        detail: "It changes no round already sent.",
      });
    } catch (error) {
      setProblem(actionMessage(error, "that setting"));
    }
  }

  return (
    <div className="flex flex-col gap-3 px-5 py-4">
      {reading ? (
        <p className="text-body-sm text-muted">{LOADING}</p>
      ) : available ? (
        <>
          <div className="flex flex-wrap items-end gap-3">
            <Field
              label="Times HR can send an appraisal to the employee"
              help={INFO}
              className="max-w-md"
              {...(typed !== null && text.trim() !== "" && !valid
                ? {
                    error: `Enter a whole number from ${String(MIN)} to ${String(MAX)}.`,
                  }
                : {})}
            >
              <Input
                className="w-24"
                inputMode="numeric"
                value={text}
                disabled={!features.editable}
                onChange={(event) => setTyped(event.target.value)}
              />
            </Field>
            {canSave && next !== null && (
              <Button
                variant="accent"
                loading={saving}
                onClick={() => void save(next)}
              >
                Save
              </Button>
            )}
          </div>
          {problem && (
            <p role="alert" className="text-body-sm text-danger-text">
              {problem}
            </p>
          )}
          {!features.editable && (
            <p className="text-body-sm text-muted">{READ_ONLY}</p>
          )}
        </>
      ) : failed ? (
        <p className="text-body-sm text-muted">{LOAD_FAILED}</p>
      ) : (
        <p className="text-body-sm text-muted">
          {connected ? NOT_ON_SERVER : NO_SERVER}
        </p>
      )}
    </div>
  );
}

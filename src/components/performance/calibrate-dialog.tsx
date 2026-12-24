"use client";

import { useState } from "react";
import { Button, Field, Input, Modal, Textarea } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import type { ApiCalibration } from "@/lib/api/performance";
import { useCan } from "@/lib/permissions";
import {
  bpFromOutOf5,
  movedWords,
  outOf5,
} from "@/lib/performance/fairness-words";
import { useCycleMutations, useReviewFlag } from "@/lib/store/performance";

/**
 * Changing one person's score at the score review. Shared by the period's list
 * and the fairness check, so both record a change the same way.
 *
 * It is typed on the scale it is read on, 1.0 to 5.0. Saved untouched, the
 * score keeps the exact figure it had rather than the one decimal on screen.
 */
export function CalibrateDialog({
  open,
  onClose,
  onChanged,
  cycleId,
  employeeId,
  employeeName,
  computedBp,
  existing,
  showEvidence = true,
}: {
  open: boolean;
  onClose: () => void;
  onChanged: () => void;
  cycleId: string;
  employeeId: string;
  employeeName: string;
  /** What the answers produced. */
  computedBp: number;
  existing: ApiCalibration | null;
  /** Off where the evidence is already on screen beside the dialog. */
  showEvidence?: boolean;
}) {
  const periods = useCycleMutations();
  const [figure, setFigure] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [off, setOff] = useState(false);
  const [unsaid, setUnsaid] = useState(false);
  const [seededFor, setSeededFor] = useState(false);

  const current = existing?.calibratedBp ?? computedBp;

  // Seeded with what is on screen each time it opens; the reason never is,
  // because a new decision needs a new account of itself.
  if (open && !seededFor) {
    setSeededFor(true);
    setFigure(outOf5(current));
    setReason("");
    setFailed(null);
    setOff(false);
    setUnsaid(false);
  }
  if (!open && seededFor) setSeededFor(false);

  const canSeeFairness = useCan("VIEW_FAIRNESS");
  const { flag } = useReviewFlag(
    cycleId,
    employeeId,
    open && showEvidence && canSeeFairness,
  );
  const offEvidence =
    flag && (flag.status === "below" || flag.status === "above") ? flag : null;

  const save = async () => {
    const calibratedBp =
      figure.trim() === outOf5(current) ? current : bpFromOutOf5(figure);
    if (calibratedBp === null) {
      setOff(true);
      return;
    }
    if (reason.trim().length < 10) {
      setUnsaid(true);
      return;
    }
    setBusy(true);
    setFailed(null);
    try {
      await periods.calibrate(cycleId, employeeId, {
        calibratedBp,
        reason: reason.trim(),
      });
      onClose();
      onChanged();
    } catch (caught) {
      setFailed(
        caught instanceof ApiError
          ? caught.message
          : "Could not change that score.",
      );
    } finally {
      setBusy(false);
    }
  };

  const clear = async () => {
    setBusy(true);
    setFailed(null);
    try {
      await periods.clearCalibration(cycleId, employeeId);
      onClose();
      onChanged();
    } catch (caught) {
      setFailed(
        caught instanceof ApiError
          ? caught.message
          : "Could not put that score back.",
      );
    } finally {
      setBusy(false);
    }
  };

  /* One line under the title, for whichever of the two things is true: the score
     has been changed already, or the evidence points somewhere else. */
  const line = [
    existing
      ? `Changed ${movedWords(existing.originalBp, existing.calibratedBp)}${existing.calibratedByName ? ` by ${existing.calibratedByName}` : ""}: “${existing.reason}”`
      : null,
    offEvidence && offEvidence.expectedBp !== null
      ? `The evidence suggests ${outOf5(offEvidence.expectedBp)}.`
      : null,
  ]
    .filter((one): one is string => one !== null)
    .join(" ");

  // Stays mounted: `Modal` reads its own dismiss state for the exit animation.
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Change ${employeeName}'s score`}
      {...(line ? { description: line } : {})}
      size="sm"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          {existing ? (
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => void clear()}
            >
              Put it back
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button disabled={busy} onClick={onClose}>
              Cancel
            </Button>
            <Button variant="accent" loading={busy} onClick={() => void save()}>
              Save
            </Button>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <Field
          label="New score"
          required
          {...(off ? { error: "Give a score from 1.0 to 5.0, like 3.4." } : {})}
        >
          <div className="flex items-center gap-2.5">
            <Input
              inputMode="decimal"
              className="tabular w-20 text-right"
              value={figure}
              disabled={busy}
              onChange={(event) => {
                setFigure(event.target.value);
                setOff(false);
              }}
            />
            <span className="text-body-sm text-muted">out of 5</span>
          </div>
        </Field>

        <Field
          label="Why"
          required
          {...(unsaid ? { error: "Say why, in a few words." } : {})}
        >
          <Textarea
            rows={3}
            value={reason}
            disabled={busy}
            placeholder="Agreed at the review meeting: this team's targets were set higher than the rest of the department."
            onChange={(event) => {
              setReason(event.target.value);
              setUnsaid(false);
            }}
          />
        </Field>
        {failed && (
          <p role="alert" className="text-body-sm text-ink">
            {failed}
          </p>
        )}
      </div>
    </Modal>
  );
}

"use client";

import { useState } from "react";
import { Button, Field, Modal, RowActions, Textarea } from "@/components/ui";
import { CalibrateDialog } from "@/components/performance/calibrate-dialog";
import { RevisionDialog } from "@/components/performance/revision-dialog";
import type { ApiReviewFlag, ReviewCycleStage } from "@/lib/api/performance";
import { useCan } from "@/lib/permissions";
import { movedWords } from "@/lib/performance/fairness-words";
import { useFlagDecisions } from "@/lib/store/performance";
import { useOrgTimezone } from "@/lib/store/session";
import { formatDateShort } from "@/lib/time";
import { actionMessage } from "@/lib/use-action";

/** What a manager is sent back with, until the person writes their own. */
const ASK_PROMPT =
  "Please add the work this score is based on, or reconsider it before the score review.";

export type FlagOutcome = "approved" | "changed" | "sent back";

/**
 * How to decide one flagged score: it stands, or it changes. Sending the
 * appraisal back is the rarer third, so it sits in a menu. Publishing waits
 * until every flagged score has an answer here.
 */
export function FlagActions({
  cycleId,
  person,
  stage,
  onDecided,
}: {
  cycleId: string;
  person: ApiReviewFlag;
  stage: ReviewCycleStage | null;
  onDecided: (outcome: FlagOutcome) => void;
}) {
  const canManage = useCan("MANAGE_SETTINGS");
  const [dialog, setDialog] = useState<"stands" | "move" | "ask" | null>(null);

  if (stage === "PUBLISHED" || person.resolution?.state !== "open") return null;
  const canMove = canManage && (stage === "MANAGER" || stage === "CALIBRATION");
  const canAsk = canManage && person.managerReviewSubmitted;

  return (
    <div className="sticky bottom-0 z-10 flex items-center justify-end gap-2.5 border-t border-line bg-surface py-4 max-sm:[&>button]:flex-1">
      <RowActions
        label={`More for ${person.firstName}`}
        items={[
          {
            label: "Send back",
            available: canAsk,
            onSelect: () => setDialog("ask"),
          },
        ]}
      />
      {canMove && (
        <Button variant="outline" onClick={() => setDialog("move")}>
          Change the score
        </Button>
      )}
      <Button variant="accent" onClick={() => setDialog("stands")}>
        Approve
      </Button>

      <ApproveDialog
        open={dialog === "stands"}
        onClose={() => setDialog(null)}
        onDone={() => onDecided("approved")}
        cycleId={cycleId}
        person={person}
      />
      <CalibrateDialog
        open={dialog === "move"}
        onClose={() => setDialog(null)}
        onChanged={() => onDecided("changed")}
        cycleId={cycleId}
        employeeId={person.employeeId}
        employeeName={person.name}
        computedBp={person.markBp}
        existing={null}
        showEvidence={false}
      />
      {canAsk && (
        <RevisionDialog
          open={dialog === "ask"}
          onClose={() => setDialog(null)}
          onChanged={() => onDecided("sent back")}
          cycleId={cycleId}
          employeeId={person.employeeId}
          employeeName={person.name}
          message={ASK_PROMPT}
        />
      )}
    </div>
  );
}

/**
 * What was decided about a flagged score, by whom and why. An approval can be
 * taken back until the period is published.
 */
export function FlagDecision({
  cycleId,
  person,
  stage,
  onReopened,
}: {
  cycleId: string;
  person: ApiReviewFlag;
  stage: ReviewCycleStage | null;
  onReopened: () => void;
}) {
  const timeZone = useOrgTimezone();
  const { reopen } = useFlagDecisions();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const resolution = person.resolution;
  if (!resolution || resolution.state === "open") return null;
  const day = (iso: string) => formatDateShort(iso, timeZone);

  const takeBack = async () => {
    setBusy(true);
    setFailed(null);
    try {
      await reopen(cycleId, person.employeeId);
      onReopened();
    } catch (caught) {
      setFailed(actionMessage(caught, "the score"));
    } finally {
      setBusy(false);
    }
  };

  const [what, by, reason] =
    resolution.state === "stands"
      ? ["Approved", resolution.by, resolution.note]
      : resolution.state === "moved"
        ? [
            /* From what to what, only where the server sent both: half an
               answer invents no figure. */
            typeof resolution.originalBp === "number" &&
            typeof resolution.calibratedBp === "number"
              ? `Changed ${movedWords(resolution.originalBp, resolution.calibratedBp)}`
              : "Changed",
            resolution.by,
            resolution.reason,
          ]
        : ["Sent back", null, resolution.reason];

  return (
    <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 border-y border-line py-4">
      <div className="min-w-0 text-body-sm text-body">
        <p>
          <span className="font-semibold text-ink">{what}</span>
          {by ? ` by ${by}` : ""},{" "}
          {day(
            resolution.state === "waiting" ? resolution.since : resolution.at,
          )}
        </p>
        {reason && <p className="mt-1 leading-relaxed">{reason}</p>}
        {failed && (
          <p role="alert" className="mt-2 text-ink">
            {failed}
          </p>
        )}
      </div>
      {resolution.state === "stands" && stage !== "PUBLISHED" && (
        <Button
          variant="outline"
          size="sm"
          loading={busy}
          onClick={() => void takeBack()}
        >
          Reopen
        </Button>
      )}
    </div>
  );
}

function ApproveDialog({
  open,
  onClose,
  onDone,
  cycleId,
  person,
}: {
  open: boolean;
  onClose: () => void;
  onDone: () => void;
  cycleId: string;
  person: ApiReviewFlag;
}) {
  const { stands } = useFlagDecisions();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  const save = async () => {
    setBusy(true);
    setFailed(null);
    try {
      await stands(cycleId, person.employeeId, note.trim() || null);
      setNote("");
      onClose();
      onDone();
    } catch (caught) {
      setFailed(actionMessage(caught, "the score"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Approve ${person.firstName}'s score?`}
      size="sm"
      footer={
        <div className="flex justify-end gap-2">
          <Button disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button variant="accent" loading={busy} onClick={() => void save()}>
            Approve
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label="Note (optional)">
          <Textarea
            rows={3}
            value={note}
            disabled={busy}
            placeholder="The manager showed the client work behind the score."
            onChange={(event) => setNote(event.target.value)}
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

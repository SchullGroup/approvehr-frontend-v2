"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { Button, IconButton, SuccessMoment } from "@/components/ui";
import type { LeaveRow } from "@/lib/api/leave";
import { useEmployeeLeaveBalances } from "@/lib/store/leave-api";
import { leaveDecidedCopy, type LeaveStage } from "./leave-decided-copy";

/** The decision somebody has just made, kept until the next one or until it is closed. */
export type LeaveDecision = {
  request: LeaveRow;
  stage: LeaveStage;
  /** Counts decisions, so a second approval of the same person is a new moment. */
  n: number;
};

/**
 * Approving leave, said back.
 *
 * It stays, at the top of the list, until the next decision
 * replaces it or it is closed; carries the days and the dates, what that does to
 * the person's balance, and Undo in the one place somebody looks for it; and does
 * not say "approved" for a first approval that is still waiting on HR.
 *
 * The balance is read here, after the decision, rather than taken from the list
 * behind it: the list holds balances for the people it shows, which is not
 * necessarily this one, and a figure from before the decision would be a figure
 * from before.
 */
export function LeaveDecidedMoment({
  decision,
  onUndo,
  onDismiss,
}: {
  decision: LeaveDecision;
  /** Answers with what the server said, if it said no. */
  onUndo: () => Promise<string | null>;
  onDismiss: () => void;
}) {
  /* The year the leave falls in, which is not always this one. */
  const { balances } = useEmployeeLeaveBalances(
    decision.request.employeeId,
    Number(decision.request.from.slice(0, 4)),
  );
  const surface = useRef<HTMLDivElement>(null);
  const [undoing, setUndoing] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const undo = async () => {
    setUndoing(true);
    setRefused(await onUndo());
    setUndoing(false);
  };

  /* An approval can be made from a drawer, or from a row far down a long list;
     either way the answer is at the top. `nearest` does nothing when it is
     already in view. */
  useEffect(() => {
    surface.current?.scrollIntoView({ block: "nearest" });
  }, []);

  const copy = leaveDecidedCopy({
    request: decision.request,
    stage: decision.stage,
    balances,
  });

  return (
    <div
      ref={surface}
      className="relative scroll-mt-24 border-b border-line pb-6"
    >
      {/* Right padding clears the close button, which sits over the corner. */}
      <SuccessMoment
        compact
        className="pr-9"
        title={copy.title}
        lead={copy.lead}
        details={copy.details}
        actions={
          <Button
            variant="outline"
            size="sm"
            loading={undoing}
            onClick={() => void undo()}
          >
            Undo
          </Button>
        }
      />
      {refused && (
        <p role="alert" className="mt-3 text-body-sm text-ink">
          {refused}
        </p>
      )}
      <IconButton
        label="Close"
        size="sm"
        onClick={onDismiss}
        className="absolute top-0 right-0"
      >
        <X aria-hidden="true" className="size-4" />
      </IconButton>
    </div>
  );
}

"use client";

import { Button, ButtonLink } from "@/components/ui";
import type { RunApproval } from "@/lib/api/payroll";
import type { RunStage } from "@/lib/payroll/run-stage";

/** What the toast says once the server has told the approvers. */
export function sentForApprovalDetail(told: number): string {
  if (told === 0) return "They were told already. Their notice is up to date.";
  return told === 1
    ? "1 approver was told."
    : `${String(told)} approvers were told.`;
}

/** "Send to Tunde Bakare" for one approver, "Send for approval" for several. */
export function sendLabel(
  approval?: Pick<RunApproval, "approvers"> | null,
): string {
  const people = approval?.approvers ?? [];
  return people.length === 1
    ? `Send to ${people[0]!.name}`
    : "Send for approval";
}

function remindLabel(approval?: RunApproval | null): string {
  const people = approval?.approvers ?? [];
  const first = people.length === 1 ? people[0]!.name.split(" ")[0] : null;
  return first ? `Remind ${first}` : "Remind them";
}

export const sortOutLabel = (people: number): string =>
  `Sort out ${String(people)} ${people === 1 ? "person" : "people"}`;

/**
 * The one button for whoever is looking at an open payroll.
 *
 * Sort out, send, remind or approve: never two of them, and never an Approve the
 * API would refuse. `runStage` decides which; this only draws it.
 */
export function NextAction({
  stage,
  approval,
  people,
  canPrepare,
  canSend,
  busy,
  disabled = false,
  onFix,
  onSend,
  onApprove,
}: {
  stage: RunStage;
  approval?: RunApproval | null | undefined;
  /** How many people have something missing that holds it up. */
  people: number;
  canPrepare: boolean;
  /** There is an API to send it through. */
  canSend: boolean;
  busy: "send" | "approve" | null;
  /** The figures on screen are being worked out again. */
  disabled?: boolean;
  onFix: () => void;
  onSend: () => void;
  onApprove: () => void;
}) {
  if (stage === "fix") {
    return canPrepare ? (
      <Button variant="accent" onClick={onFix}>
        {people === 0 ? "Check the figures" : sortOutLabel(people)}
      </Button>
    ) : null;
  }

  if (stage === "approve") {
    return (
      <Button
        variant="accent"
        loading={busy === "approve"}
        disabled={disabled || busy !== null}
        onClick={onApprove}
      >
        Approve payroll
      </Button>
    );
  }

  if (!canPrepare || !canSend) return null;

  if (stage === "send" && approval && approval.approvers.length === 0) {
    return (
      <ButtonLink variant="accent" href="/settings/roles">
        Choose who approves payroll
      </ButtonLink>
    );
  }

  if (stage === "send" || stage === "waiting") {
    return (
      <Button
        variant={stage === "send" ? "accent" : "secondary"}
        loading={busy === "send"}
        disabled={disabled || busy !== null}
        onClick={onSend}
      >
        {stage === "send" ? sendLabel(approval) : remindLabel(approval)}
      </Button>
    );
  }

  return null;
}

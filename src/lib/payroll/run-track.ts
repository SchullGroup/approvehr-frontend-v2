import type { HeroTone, TrackPoint } from "@/components/payroll/run-hero";
import type { PayrollRun, RunApproval } from "@/lib/api/payroll";
import { approverNames, changedSinceSent, type RunStage } from "./run-stage";
import { dayIn, formatDay } from "@/lib/time";

type TrackRun = Pick<
  PayrollRun,
  "status" | "payDate" | "preparedAt" | "paidAt"
> & {
  approval?: RunApproval | null;
};

export const STAGE_TONE: Record<RunStage, HeroTone> = {
  /* The same card: only the step that needs work is marked. */
  fix: "indigo",
  send: "indigo",
  waiting: "indigo",
  approve: "indigo",
  pay: "indigo",
  paid: "green",
};

/** Review, approve, pay, with who has it or the day it was paid. */
export function trackFor(
  run: TrackRun,
  stage: RunStage,
  /** Paid just after midnight in Lagos is still yesterday in UTC. */
  timeZone: string,
): TrackPoint[] {
  const names = approverNames(run.approval);
  const approved = stage === "pay" || stage === "paid";
  const approver = (): string | undefined => {
    if (stage === "waiting") return names ? `Waiting for ${names}` : undefined;
    if (stage !== "send") return undefined;
    if (changedSinceSent(run)) return "Changed since it was sent";
    return names ? `To be approved by ${names}` : undefined;
  };

  return [
    { label: "Review", state: stage === "fix" ? "now" : "done" },
    {
      label: "Approve",
      detail: approver(),
      state: approved ? "done" : stage === "fix" ? "next" : "now",
    },
    {
      label: "Pay",
      detail:
        stage === "paid"
          ? `Paid ${formatDay(dayIn(run.paidAt, timeZone) ?? run.payDate)}`
          : undefined,
      state: stage === "paid" ? "done" : stage === "pay" ? "now" : "next",
    },
  ];
}

/** Before a month has been run at all. */
export function trackNotStarted(): TrackPoint[] {
  return [
    { label: "Review", state: "now" },
    { label: "Approve", state: "next" },
    { label: "Pay", state: "next" },
  ];
}

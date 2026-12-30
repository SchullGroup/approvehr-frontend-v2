import type { LedgerStep, StatusTone } from "@/components/ui/ledger";
import {
  paidPeopleLabel,
  wasDeducted,
  type PayrollRun,
  type Payslip,
  type RunApproval,
} from "@/lib/api/payroll";
import type { ApiStatutorySchedule } from "@/lib/api/statutory";
import { dayIn, formatDay } from "@/lib/time";
import { approverNames, changedSinceSent, type RunStage } from "./run-stage";

type Run = Pick<
  PayrollRun,
  "status" | "payDate" | "preparedAt" | "paidAt" | "employeeCount"
> & {
  approval?: RunApproval | null;
  preparedByName?: string | null;
  approvedByName?: string | null;
};

/** Paid just after midnight in Lagos is still yesterday in UTC. */
const paidOn = (run: Pick<Run, "paidAt" | "payDate">, timeZone: string) =>
  formatDay(dayIn(run.paidAt, timeZone) ?? run.payDate);

/** Where a payroll stands, in the words beside its figure. */
export function statusFor(
  run: Run,
  stage: RunStage,
  timeZone: string,
): { tone: StatusTone; label: string } {
  const names = approverNames(run.approval);
  switch (stage) {
    case "fix":
      return { tone: "waiting", label: "Almost ready" };
    case "send":
      return {
        tone: "waiting",
        label: changedSinceSent(run)
          ? "Changed since it was sent"
          : "Ready to send for approval",
      };
    case "waiting":
      return {
        tone: "moving",
        label: names ? `Waiting for ${names}` : "Waiting for approval",
      };
    case "approve":
      return { tone: "waiting", label: "Ready to approve" };
    case "pay":
      return { tone: "good", label: "Approved" };
    case "paid":
      return { tone: "good", label: `Paid ${paidOn(run, timeZone)}` };
  }
}

/** The payslips that have gone out, by email or by being opened in the app. */
export const payslipsSent = (
  slips: readonly Pick<Payslip, "emailedAt" | "viewedAt">[],
): number => slips.filter((slip) => slip.emailedAt || slip.viewedAt).length;

/**
 * Everything one payroll takes, from working it out to filing its tax.
 *
 * The last two are on other pages, and are here because they are what somebody
 * forgets: the payroll reads as finished once people are paid.
 */
export function railFor(
  run: Run &
    Pick<PayrollRun, "id" | "payeKobo"> & {
      operates?: PayrollRun["operates"];
      payslips: readonly Pick<Payslip, "emailedAt" | "viewedAt">[];
    },
  stage: RunStage,
  {
    toFix,
    timeZone,
    canPrepare,
    paye,
  }: {
    toFix: number;
    timeZone: string;
    /** Sends payslips and records filings, so those steps are links. */
    canPrepare: boolean;
    /** The PAYE this payroll owes. Null until it is approved, or not known. */
    paye: readonly Pick<ApiStatutorySchedule, "dueDate" | "filedAt">[] | null;
  },
): LedgerStep[] {
  const approved = stage === "pay" || stage === "paid";
  const names = approverNames(run.approval);
  const by = (name?: string | null) => (name ? `By ${name}` : undefined);
  const people = paidPeopleLabel(run);

  const approveDetail = (): string | undefined => {
    if (approved) return by(run.approvedByName);
    if (stage === "approve") return "Waiting on you";
    if (stage === "waiting") return names ? `Waiting for ${names}` : undefined;
    if (stage !== "send") return undefined;
    if (changedSinceSent(run)) return "Changed since it was sent";
    return names ? `To be approved by ${names}` : undefined;
  };

  const sent = payslipsSent(run.payslips);
  const total = run.payslips.length;
  const owed = paye
    ? paye.length > 0
    : wasDeducted(run.operates, "paye") && run.payeKobo > 0;
  const filed = paye !== null && paye.every((row) => row.filedAt !== null);
  const due = [...(paye ?? [])]
    .filter((row) => row.filedAt === null)
    .map((row) => row.dueDate)
    .sort()[0];

  const linked = approved && canPrepare;

  const steps: LedgerStep[] = [
    stage === "fix"
      ? {
          label: "Prepare",
          detail: `${String(toFix)} to sort out`,
          state: "now",
        }
      : {
          label: "Prepared",
          detail: by(run.preparedByName),
          state: "done",
        },
    {
      label: approved ? "Approved" : "Approve",
      detail: approveDetail(),
      state: approved ? "done" : stage === "fix" ? "next" : "now",
    },
    {
      label: stage === "paid" ? `Paid ${people}` : `Pay ${people}`,
      detail: stage === "paid" ? paidOn(run, timeZone) : formatDay(run.payDate),
      state: stage === "paid" ? "done" : stage === "pay" ? "now" : "next",
    },
    {
      label: sent > 0 ? "Payslips sent" : "Send payslips",
      detail:
        sent === 0
          ? "By email"
          : sent < total
            ? `${String(sent)} of ${String(total)}`
            : undefined,
      state: sent > 0 ? "done" : "next",
      ...(linked ? { href: `/payroll/payslips?run=${run.id}` } : {}),
    },
    ...(owed
      ? [
          {
            label: filed ? "PAYE filed" : "File PAYE",
            detail: due ? `By ${formatDay(due)}` : undefined,
            state: filed ? ("done" as const) : ("next" as const),
            ...(linked ? { href: "/payroll/statutory" } : {}),
          },
        ]
      : []),
  ];

  /* Once people are paid, the first thing still open is the one it is on. */
  if (stage === "paid") {
    const open = steps.find((step) => step.state === "next");
    if (open) open.state = "now";
  }
  return steps;
}

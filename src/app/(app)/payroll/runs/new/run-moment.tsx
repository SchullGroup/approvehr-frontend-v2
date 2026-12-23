"use client";

import {
  ApprovedScene,
  Button,
  ButtonLink,
  Money,
  PaidScene,
  SuccessDialog,
} from "@/components/ui";
import type { RecordedPayment } from "@/components/payroll/record-paid-dialog";
import {
  naira,
  paidPeopleLabel,
  periodLabel,
  type PayrollRunDetail,
} from "@/lib/api/payroll";
import { formatDay } from "@/lib/time";

/** The two things on this page worth stopping for. */
export type RunMoment =
  | { kind: "approved"; settled: string | null }
  | { kind: "paid"; recorded: RecordedPayment };

export function RunMomentDialog({
  open,
  moment,
  run,
  canPrepare,
  onClose,
}: {
  open: boolean;
  moment: RunMoment | null;
  run: PayrollRunDetail;
  /** May take the bank file and send payslips. */
  canPrepare: boolean;
  onClose: () => void;
}) {
  if (!moment) return null;
  const month = periodLabel(run.period);

  if (moment.kind === "approved") {
    return (
      <SuccessDialog
        open={open}
        onClose={onClose}
        scene={<ApprovedScene />}
        title={`${month} payroll approved`}
        figure={<Money amount={naira(run.netKobo)} decimals size="hero" />}
        line={`${paidPeopleLabel(run)}, pay day ${formatDay(run.payDate)}`}
        actions={
          <Button variant="accent" onClick={onClose}>
            {canPrepare ? `Pay ${paidPeopleLabel(run)}` : "Done"}
          </Button>
        }
      >
        {moment.settled && (
          <p className="mt-1 text-body-sm text-muted">{moment.settled}</p>
        )}
      </SuccessDialog>
    );
  }

  const { recorded } = moment;
  return (
    <SuccessDialog
      open={open}
      onClose={onClose}
      tone="green"
      scene={
        <PaidScene
          names={run.payslips.map((slip) => slip.name)}
          total={run.employeeCount}
        />
      }
      title={`${paidPeopleLabel(run)} paid`}
      figure={<Money amount={naira(recorded.totalKobo)} decimals size="hero" />}
      line={`${month}${recorded.paidOn ? `, on ${formatDay(recorded.paidOn)}` : ""}`}
      actions={
        canPrepare ? (
          <>
            <ButtonLink
              variant="accent"
              href={`/payroll/payslips?run=${run.id}`}
            >
              Send the payslips
            </ButtonLink>
            <Button variant="ghost" onClick={onClose}>
              Done
            </Button>
          </>
        ) : (
          <Button variant="accent" onClick={onClose}>
            Done
          </Button>
        )
      }
    />
  );
}

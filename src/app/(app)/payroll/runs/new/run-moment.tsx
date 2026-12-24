"use client";

import { Button, ButtonLink, FinishPage, Money } from "@/components/ui";
import type { LedgerStep } from "@/components/ui/ledger";
import type { RecordedPayment } from "@/components/payroll/record-paid-dialog";
import { monthName } from "@/components/payroll/run-changes";
import {
  naira,
  extraRunLabel,
  paidPeopleLabel,
  periodLabel,
  type PayrollRunDetail,
} from "@/lib/api/payroll";
import { formatDay } from "@/lib/time";

/** The two things on this page worth stopping for. */
export type RunMoment =
  | { kind: "approved"; settled: string | null }
  | { kind: "paid"; recorded: RecordedPayment };

/**
 * A payroll approved, or its people paid, with the next thing to do.
 *
 * What is left after that is the same list the page behind it carries, so the
 * two cannot name different steps.
 */
export function RunMomentPage({
  open,
  working,
  moment,
  run,
  steps,
  canPrepare,
  onClose,
  onPay,
}: {
  open: boolean;
  /** The approval has been asked for and has not come back. */
  working: boolean;
  moment: RunMoment | null;
  run: PayrollRunDetail;
  /** Where the payroll is now, from `railFor`. */
  steps: readonly LedgerStep[];
  /** May take the bank file and send payslips. */
  canPrepare: boolean;
  onClose: () => void;
  /** Closes it and goes to how these people are paid. */
  onPay: () => void;
}) {
  if (!moment) return null;
  const month = periodLabel(run.period);
  const extra = extraRunLabel(run);
  const about = `${month} payroll${extra ? ` (${extra})` : ""}`;
  const people = paidPeopleLabel(run);
  const left = (from: number) =>
    steps
      .slice(from)
      .filter((step) => step.state !== "done")
      .map(({ label, detail }) => ({ label, detail }));

  if (moment.kind === "approved") {
    return (
      <FinishPage
        open={open}
        onClose={onClose}
        about={about}
        working={
          working ? `Approving ${extra ?? `${monthName(month)} payroll`}` : null
        }
        title={`${extra ?? `${monthName(month)} payroll`} is approved`}
        figure={
          <Money amount={naira(run.netKobo)} decimals quietKobo size="xl" />
        }
        line={
          <>
            <p>Ready to go to {people}</p>
            {moment.settled && <p>{moment.settled}</p>}
          </>
        }
        actions={
          canPrepare ? (
            <>
              <Button variant="accent" onClick={onPay}>
                Pay {people}
              </Button>
              <Button variant="outline" onClick={onClose}>
                Not now
              </Button>
            </>
          ) : (
            <Button variant="accent" onClick={onClose}>
              Done
            </Button>
          )
        }
        after={left(canPrepare ? 3 : 2)}
      />
    );
  }

  const { recorded } = moment;
  const sendNow = canPrepare && steps[3]?.state !== "done";
  return (
    <FinishPage
      open={open}
      onClose={onClose}
      about={about}
      title={`${people} paid`}
      figure={
        <Money
          amount={naira(recorded.totalKobo)}
          decimals
          quietKobo
          size="xl"
        />
      }
      line={
        recorded.paidOn ? `${month}, on ${formatDay(recorded.paidOn)}` : month
      }
      actions={
        sendNow ? (
          <>
            <ButtonLink
              variant="accent"
              href={`/payroll/payslips?run=${run.id}`}
            >
              Send the payslips
            </ButtonLink>
            <Button variant="outline" onClick={onClose}>
              Not now
            </Button>
          </>
        ) : (
          <Button variant="accent" onClick={onClose}>
            Done
          </Button>
        )
      }
      after={left(sendNow ? 4 : 3)}
    />
  );
}

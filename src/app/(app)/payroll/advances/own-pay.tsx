"use client";

import {
  Button,
  LedgerHead,
  Money,
  StatusLine,
  formatMoney,
} from "@/components/ui";
import { InfoTooltip } from "@/components/ui/field";
import type { ApiAdvance, ApiEarned, ApiEligibility } from "@/lib/api/advances";
import { ADVANCE_STATUS, money, owedLine } from "./advance-moments-copy";

/** Asked for, or drawn, and not finished with yet. */
export const isOpen = (advance: ApiAdvance): boolean =>
  advance.status === "REQUESTED" ||
  advance.status === "APPROVED" ||
  (advance.status === "PAID" && advance.outstandingKobo > 0);

/**
 * The reader's own pay, as one figure.
 *
 * - They can draw: what they can draw now, and the button that asks for it.
 * - They have asked, or drawn: how much, and where it has got to.
 * - They cannot: what they have earned, and the API's own reason. Never ₦0.00,
 *   and never a button that would refuse. Somebody with no salary on file has no
 *   earned figure at all, which is not the same as having earned nothing.
 */
export function OwnPay({
  earned,
  eligibility,
  current,
  compact,
  onAsk,
  onSwitchOn,
  onWithdraw,
}: {
  earned: ApiEarned;
  eligibility: ApiEligibility;
  /** Their own unfinished request, if there is one. */
  current: ApiAdvance | undefined;
  /** Under somebody else's request, which leads the page. */
  compact: boolean;
  onAsk: () => void;
  /** Off for the company, and the reader can switch it on. */
  onSwitchOn?: (() => void) | undefined;
  onWithdraw: (advance: ApiAdvance) => void;
}) {
  const size = compact ? "xl" : "figure";
  const canDraw =
    eligibility.refusal === null && eligibility.availableKobo !== null;

  if (!canDraw && current) {
    const [tone, label] = ADVANCE_STATUS[current.status];
    const owed = owedLine(current);
    return (
      <LedgerHead
        title={current.status === "PAID" ? "You drew" : "You asked for"}
        figure={
          <Money
            amount={current.amountKobo / 100}
            decimals
            quietKobo
            size={size}
          />
        }
        subline={
          <>
            <StatusLine tone={tone} strong>
              {current.status === "REQUESTED" ? "Waiting for approval" : label}
            </StatusLine>
            {owed && (
              <span>
                {money(owed.kobo)}{" "}
                {current.status === "PAID"
                  ? "comes off your next payslip"
                  : "comes off your payslip once it is paid"}
              </span>
            )}
          </>
        }
        action={
          current.status === "REQUESTED" && (
            <Button variant="outline" onClick={() => onWithdraw(current)}>
              Withdraw
            </Button>
          )
        }
      />
    );
  }

  const figureKobo = canDraw ? eligibility.availableKobo : earned.earnedKobo;
  const facts = [
    canDraw && earned.earnedKobo !== null
      ? `${formatMoney(earned.earnedKobo / 100, "NGN", { decimals: true })} earned so far`
      : null,
    earned.earnedKobo !== null
      ? `${String(earned.daysEarned)} of ${String(earned.workingDaysInMonth)} working days`
      : null,
    earned.unpaidDaysSoFar > 0
      ? `${String(earned.unpaidDaysSoFar)} unpaid ${earned.unpaidDaysSoFar === 1 ? "day" : "days"} taken off`
      : null,
    eligibility.outstandingKobo > 0
      ? `${money(eligibility.outstandingKobo)} already drawn`
      : null,
  ].filter((fact): fact is string => fact !== null);

  return (
    <div className="flex flex-col gap-3">
      {figureKobo !== null && (
        <LedgerHead
          title={
            canDraw ? "You can draw now" : "You have earned so far this month"
          }
          figure={
            <Money amount={figureKobo / 100} decimals quietKobo size={size} />
          }
          subline={
            <>
              {facts.map((fact) => (
                <span key={fact}>{fact}</span>
              ))}
              <InfoTooltip
                id="advance-estimate"
                label="How this is worked out"
                text={eligibility.estimateNotice}
              />
            </>
          }
          action={
            canDraw ? (
              <Button variant={compact ? "outline" : "accent"} onClick={onAsk}>
                Draw pay early
              </Button>
            ) : (
              onSwitchOn && (
                <Button
                  variant={compact ? "outline" : "accent"}
                  onClick={onSwitchOn}
                >
                  Switch on pay early
                </Button>
              )
            )
          }
        />
      )}
      {!canDraw && eligibility.refusal && (
        <p className="max-w-2xl text-body-sm text-body">
          {eligibility.refusal}
        </p>
      )}
    </div>
  );
}

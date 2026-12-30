"use client";

import {
  Button,
  DescriptionList,
  Drawer,
  Money,
  StatusLine,
} from "@/components/ui";
import type { ApiAdvance } from "@/lib/api/advances";
import { useOrgTimezone } from "@/lib/store/session";
import { dayIn, formatDay } from "@/lib/time";
import { ADVANCE_STATUS, money, owedLine } from "./advance-moments-copy";

/** One request: how it was worked out, and the one thing to do with it now. */
export function AdvanceDrawer({
  open,
  advance,
  own,
  onWithdraw,
  onMarkPaid,
  onClose,
}: {
  open: boolean;
  advance: ApiAdvance;
  own: boolean;
  onWithdraw?: (() => void) | undefined;
  onMarkPaid?: (() => void) | undefined;
  onClose: () => void;
}) {
  const timeZone = useOrgTimezone();
  const [tone, label] = ADVANCE_STATUS[advance.status];
  const day = (at: string) => formatDay(dayIn(at, timeZone));
  const owed = owedLine(advance);

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={own ? "Your request" : `${advance.employeeName}'s request`}
      {...(onWithdraw || onMarkPaid
        ? {
            footer: onMarkPaid ? (
              <Button variant="accent" onClick={onMarkPaid}>
                Mark as paid
              </Button>
            ) : (
              <Button variant="outline" onClick={onWithdraw}>
                Withdraw
              </Button>
            ),
          }
        : {})}
    >
      <Money
        amount={advance.amountKobo / 100}
        decimals
        quietKobo
        size="figure"
        className="flex"
      />
      <StatusLine tone={tone} strong className="mt-2">
        {label}
      </StatusLine>
      {advance.declineReason && (
        <p className="mt-6 text-body-sm text-body">
          <span className="font-medium text-ink">Why it was declined: </span>
          {advance.declineReason}
        </p>
      )}
      <DescriptionList
        layout="rows"
        className="mt-6 border-t border-line pt-3"
        items={[
          { term: "Asked", value: day(advance.requestedAt) },
          {
            term: "Earned by then",
            value: money(advance.earnedAtRequestKobo),
          },
          {
            term: "Most they could draw",
            value: money(advance.capAtRequestKobo),
          },
          ...(advance.feeKobo > 0
            ? [{ term: "Fee", value: money(advance.feeKobo) }]
            : []),
          ...(advance.decidedAt
            ? [
                {
                  term: advance.status === "DECLINED" ? "Declined" : "Approved",
                  value: day(advance.decidedAt),
                },
              ]
            : []),
          ...(advance.paidAt
            ? [{ term: "Paid", value: day(advance.paidAt) }]
            : []),
          ...(owed ? [{ term: owed.term, value: money(owed.kobo) }] : []),
          ...(advance.recoveredAt
            ? [{ term: "Taken back", value: day(advance.recoveredAt) }]
            : []),
        ]}
      />
    </Drawer>
  );
}

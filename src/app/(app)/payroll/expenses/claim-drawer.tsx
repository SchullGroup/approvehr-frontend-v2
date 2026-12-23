"use client";

import {
  Button,
  DescriptionList,
  Drawer,
  Money,
  StatusLine,
} from "@/components/ui";
import type { Claim } from "@/lib/store/reimbursements";
import { useOrgTimezone } from "@/lib/store/session";
import { dayIn, formatDay } from "@/lib/time";
import { claimStatus, receiptText } from "./expense-moments-copy";

/** One claim: everything known about it, and the one thing to do with it now. */
export function ClaimDrawer({
  open,
  claim,
  own,
  needsReceipt,
  onChange,
  onWithdraw,
  onMarkPaid,
  onClose,
}: {
  open: boolean;
  claim: Claim;
  own: boolean;
  needsReceipt: boolean;
  /** Your own, while it is still waiting. */
  onChange?: (() => void) | undefined;
  /** The same, for an approver, who is the one the API lets take one back. */
  onWithdraw?: (() => void) | undefined;
  /** Approved, and the reader may settle it. */
  onMarkPaid?: (() => void) | undefined;
  onClose: () => void;
}) {
  const timeZone = useOrgTimezone();
  const [tone, label] = claimStatus(claim);
  const receipt = receiptText(claim, needsReceipt);
  const instant = (at: string | null) =>
    at ? formatDay(dayIn(at, timeZone)) : null;
  const decided = [claim.approvedByName, instant(claim.decidedAt)]
    .filter(Boolean)
    .join(", ");
  const paid = instant(claim.paidAt);

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={own ? "Your claim" : `${claim.employeeName}'s claim`}
      {...(onChange || onWithdraw || onMarkPaid
        ? {
            footer: (
              <>
                {onWithdraw && (
                  <Button variant="outline" onClick={onWithdraw}>
                    Withdraw
                  </Button>
                )}
                {onChange && (
                  <Button variant="outline" onClick={onChange}>
                    Change claim
                  </Button>
                )}
                {onMarkPaid && (
                  <Button variant="accent" onClick={onMarkPaid}>
                    Mark as paid
                  </Button>
                )}
              </>
            ),
          }
        : {})}
    >
      <Money
        amount={claim.amount}
        decimals
        quietKobo
        size="figure"
        className="flex"
      />
      <StatusLine tone={tone} strong className="mt-2">
        {label}
      </StatusLine>
      <p className="mt-6 text-body-md text-ink">{claim.description}</p>
      {claim.declinedReason && (
        <p className="mt-3 text-body-sm text-body">
          <span className="font-medium text-ink">Why it was declined: </span>
          {claim.declinedReason}
        </p>
      )}
      <DescriptionList
        layout="rows"
        className="mt-6 border-t border-line pt-3"
        items={[
          { term: "Kind", value: claim.type },
          { term: "Spent", value: formatDay(claim.incurredOn) },
          ...(receipt ? [{ term: "Receipt", value: receipt }] : []),
          { term: "Sent", value: instant(claim.submittedAt) },
          ...(decided
            ? [
                {
                  term: claim.status === "DECLINED" ? "Declined" : "Approved",
                  value: decided,
                },
              ]
            : []),
          ...(paid ? [{ term: "Paid", value: paid }] : []),
        ]}
      />
    </Drawer>
  );
}

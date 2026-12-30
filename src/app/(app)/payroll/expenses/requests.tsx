"use client";

import { RequestQueue } from "@/components/payroll/request-queue";
import { useToast } from "@/components/ui";
import type { Claim } from "@/lib/store/reimbursements";
import { DeclineClaimModal } from "./decisions";
import {
  claimApprovedTitle,
  claimLine,
  receiptText,
} from "./expense-moments-copy";

/** Claims waiting for an answer. How they are answered is `RequestQueue`. */
export function Requests({
  claims,
  firstId = null,
  myEmployeeId,
  needsReceipt,
  onApprove,
  onDecline,
  onOpen,
}: {
  claims: readonly Claim[];
  /** The one somebody came here for, ahead of the one that has waited longest. */
  firstId?: string | null;
  myEmployeeId: string | null;
  needsReceipt: (claim: Claim) => boolean;
  onApprove: (claim: Claim) => Promise<void>;
  onDecline: (claim: Claim, reason: string) => Promise<void>;
  onOpen: (claim: Claim) => void;
}) {
  const toast = useToast();

  return (
    <RequestQueue
      approveLabel="Approve claim"
      requests={[...claims]
        .sort(
          (a, b) =>
            Number(b.id === firstId) - Number(a.id === firstId) ||
            a.submittedAt.localeCompare(b.submittedAt),
        )
        .map((claim) => {
          const receipt = receiptText(claim, needsReceipt(claim));
          return {
            id: claim.id,
            item: claim,
            name: claim.employeeName,
            employeeId: claim.employeeId,
            amount: claim.amount,
            title: `${claim.employeeName}'s expense claim`,
            facts: [claimLine(claim), ...(receipt ? [receipt] : [])],
            note: claim.description,
            own: claim.employeeId === myEmployeeId,
          };
        })}
      onApprove={async (claim) => {
        await onApprove(claim);
        toast.push({ tone: "success", title: claimApprovedTitle(claim) });
      }}
      onOpen={onOpen}
      decline={({ item, own, open, onDone, onClose }) => (
        <DeclineClaimModal
          open={open}
          claim={item}
          own={own}
          onDecline={async (reason) => {
            await onDecline(item, reason);
            onDone();
          }}
          onClose={onClose}
        />
      )}
    />
  );
}

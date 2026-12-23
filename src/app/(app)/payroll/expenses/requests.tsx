"use client";

import { useState } from "react";
import {
  Avatar,
  Button,
  LedgerHead,
  LedgerSection,
  Money,
  StatusLine,
  useToast,
} from "@/components/ui";
import { useOpened } from "@/components/payroll/use-opened";
import { ApiError } from "@/lib/api/client";
import type { Claim } from "@/lib/store/reimbursements";
import { DeclineClaimModal } from "./decisions";
import {
  claimApprovedTitle,
  claimLine,
  receiptText,
} from "./expense-moments-copy";

/**
 * Claims waiting for an answer, decided where they are read.
 *
 * The one that has waited longest leads the page: who, how much, what for and
 * its receipt, with the two answers beside it. Answering it brings up the next.
 * The rest are rows under it with the same two answers. Approve is one press,
 * and a refusal is said under that claim.
 *
 * Nobody approves their own, so their own never leads and has Withdraw instead.
 */
export function Requests({
  claims,
  myEmployeeId,
  needsReceipt,
  onApprove,
  onDecline,
  onOpen,
}: {
  claims: readonly Claim[];
  myEmployeeId: string | null;
  needsReceipt: (claim: Claim) => boolean;
  onApprove: (claim: Claim) => Promise<void>;
  onDecline: (claim: Claim, reason: string) => Promise<void>;
  onOpen: (claim: Claim) => void;
}) {
  const toast = useToast();
  const [deciding, setDeciding] = useState<string | null>(null);
  const declining = useOpened<Claim>();
  const [refused, setRefused] = useState<{ id: string; why: string } | null>(
    null,
  );
  /* Answered here, so not offered again while the list is asked for afresh. */
  const [answered, setAnswered] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const answer = (id: string) => setAnswered((was) => new Set(was).add(id));

  async function approve(claim: Claim) {
    setDeciding(claim.id);
    setRefused(null);
    try {
      await onApprove(claim);
      answer(claim.id);
      toast.push({ tone: "success", title: claimApprovedTitle(claim) });
    } catch (error) {
      setRefused({
        id: claim.id,
        why:
          error instanceof ApiError
            ? error.message
            : "Something went wrong. Try again.",
      });
    } finally {
      setDeciding(null);
    }
  }

  const ordered = claims
    .filter((claim) => !answered.has(claim.id))
    .sort((a, b) => a.submittedAt.localeCompare(b.submittedAt));
  const isOwn = (claim: Claim) => claim.employeeId === myEmployeeId;
  const lead = ordered.find((claim) => !isOwn(claim));
  const rest = ordered.filter((claim) => claim !== lead);

  const buttons = (claim: Claim, leads: boolean) => {
    const size = leads ? "md" : "sm";
    if (isOwn(claim)) {
      return (
        <Button
          size={size}
          variant="outline"
          onClick={() => declining.show(claim)}
        >
          Withdraw
        </Button>
      );
    }
    return (
      <>
        <Button
          size={size}
          variant="outline"
          onClick={() => declining.show(claim)}
        >
          Decline
        </Button>
        <Button
          size={size}
          variant={leads ? "accent" : "outline"}
          loading={deciding === claim.id}
          onClick={() => void approve(claim)}
        >
          {leads ? "Approve claim" : "Approve"}
        </Button>
      </>
    );
  };
  const refusal = (claim: Claim) =>
    refused?.id === claim.id && (
      <p role="alert" className="text-body-sm font-medium text-ink">
        {refused.why}
      </p>
    );
  const receipt = (claim: Claim) => receiptText(claim, needsReceipt(claim));

  return (
    <>
      {lead && (
        <div className="flex flex-col gap-3 border-b border-line pb-8">
          <LedgerHead
            key={lead.id}
            title={`${lead.employeeName}'s expense claim`}
            figure={
              <Money amount={lead.amount} decimals quietKobo size="figure" />
            }
            subline={
              <>
                <StatusLine tone="waiting" strong>
                  Waiting on you
                </StatusLine>
                <span>{claimLine(lead)}</span>
                {receipt(lead) && <span>{receipt(lead)}</span>}
                <p className="mt-1 max-w-3xl basis-full text-body-md text-ink">
                  {lead.description}
                </p>
              </>
            }
            action={buttons(lead, true)}
          />
          {refusal(lead)}
        </div>
      )}
      {rest.length > 0 && (
        <LedgerSection
          title={
            lead
              ? `${String(rest.length)} more waiting`
              : `${String(rest.length)} waiting for approval`
          }
        >
          <ul className="divide-y divide-line border-y border-line">
            {rest.map((claim) => (
              <li key={claim.id} className="flex flex-col gap-2 py-3">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <Avatar name={claim.employeeName} size="sm" tone="accent" />
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-baseline gap-x-2 text-body-sm">
                        <button
                          type="button"
                          onClick={() => onOpen(claim)}
                          className="font-medium text-ink underline-offset-4 hover:underline"
                        >
                          {claim.employeeName}
                        </button>
                        <Money amount={claim.amount} decimals />
                        <span className="text-body">{claimLine(claim)}</span>
                      </p>
                      <p className="mt-0.5 truncate text-meta text-muted">
                        {claim.description}
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-2 max-sm:[&>*]:flex-1">
                    {buttons(claim, false)}
                  </div>
                </div>
                {refusal(claim)}
              </li>
            ))}
          </ul>
        </LedgerSection>
      )}
      {declining.about && (
        <DeclineClaimModal
          key={declining.key}
          open={declining.open}
          claim={declining.about}
          own={isOwn(declining.about)}
          onDecline={async (reason) => {
            const claim = declining.about;
            if (!claim) return;
            await onDecline(claim, reason);
            answer(claim.id);
          }}
          onClose={declining.close}
        />
      )}
    </>
  );
}

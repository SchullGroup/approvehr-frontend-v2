"use client";

import { Fragment, useState, type ReactNode } from "react";
import {
  Avatar,
  Button,
  LedgerHead,
  LedgerSection,
  Money,
  StatusLine,
} from "@/components/ui";
import { useOpened } from "@/components/payroll/use-opened";
import { ApiError } from "@/lib/api/client";

/** Something a person asked for, waiting for a yes or a no. */
export type QueuedRequest<T> = {
  id: string;
  /** What it is a request for, handed back when it is answered. */
  item: T;
  name: string;
  employeeId?: string | null | undefined;
  /** Naira. */
  amount: number;
  /** "Chidi Nwosu's expense claim". */
  title: string;
  /** What it is, in a few words, beside the amount. */
  facts: readonly string[];
  /** What the person wrote. */
  note?: string | undefined;
  /** The reader's own. Nobody approves their own, so it gets Withdraw. */
  own: boolean;
};

/**
 * Requests answered where they are read: expense claims, and pay asked for
 * early.
 *
 * The one that has waited longest leads the page, with the two answers beside
 * it. Answering it brings up the next. The rest are rows under it with the same
 * two answers. Approve is one press, and a refusal is said under that request.
 */
export function RequestQueue<T>({
  requests,
  approveLabel,
  onApprove,
  onOpen,
  decline,
}: {
  /** Longest waiting first. */
  requests: readonly QueuedRequest<T>[];
  approveLabel: string;
  onApprove: (item: T) => Promise<void>;
  onOpen: (item: T) => void;
  /** The pop-up that takes the reason, or that takes the reader's own back. */
  decline: (dialog: {
    item: T;
    own: boolean;
    open: boolean;
    /** It was answered, so it leaves the queue. */
    onDone: () => void;
    onClose: () => void;
  }) => ReactNode;
}) {
  const [deciding, setDeciding] = useState<string | null>(null);
  const [refused, setRefused] = useState<{ id: string; why: string } | null>(
    null,
  );
  const declining = useOpened<QueuedRequest<T>>();
  /* Answered here, so not offered again while the list is asked for afresh. */
  const [answered, setAnswered] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const answer = (id: string) => setAnswered((was) => new Set(was).add(id));

  async function approve({ id, item }: QueuedRequest<T>) {
    setDeciding(id);
    setRefused(null);
    try {
      await onApprove(item);
      answer(id);
    } catch (error) {
      setRefused({
        id,
        why:
          error instanceof ApiError
            ? error.message
            : "Something went wrong. Try again.",
      });
    } finally {
      setDeciding(null);
    }
  }

  const waiting = requests.filter((request) => !answered.has(request.id));
  const lead = waiting.find((request) => !request.own);
  const rest = waiting.filter((request) => request !== lead);

  const asked = declining.about;

  const buttons = (request: QueuedRequest<T>, leads: boolean) => {
    const size = leads ? "md" : "sm";
    return (
      <>
        <Button
          size={size}
          variant="outline"
          disabled={deciding !== null}
          onClick={() => declining.show(request)}
        >
          {request.own ? "Withdraw" : "Decline"}
        </Button>
        {!request.own && (
          <Button
            size={size}
            variant={leads ? "accent" : "outline"}
            loading={deciding === request.id}
            disabled={deciding !== null}
            onClick={() => void approve(request)}
          >
            {leads ? approveLabel : "Approve"}
          </Button>
        )}
      </>
    );
  };
  const refusal = (request: QueuedRequest<T>) =>
    refused?.id === request.id && (
      <p role="alert" className="text-body-sm font-medium text-ink">
        {refused.why}
      </p>
    );

  return (
    <>
      {lead && (
        <div className="flex flex-col gap-3 border-b border-line pb-8">
          <LedgerHead
            key={lead.id}
            title={lead.title}
            figure={
              <Money amount={lead.amount} decimals quietKobo size="figure" />
            }
            subline={
              <>
                <StatusLine tone="waiting" strong>
                  Waiting on you
                </StatusLine>
                {lead.facts.map((fact) => (
                  <span key={fact}>{fact}</span>
                ))}
                {lead.note && (
                  <p className="mt-1 max-w-3xl basis-full text-body-md text-ink">
                    {lead.note}
                  </p>
                )}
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
            {rest.map((request) => (
              <li key={request.id} className="flex flex-col gap-2 py-3">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <Avatar
                      name={request.name}
                      employeeId={request.employeeId}
                      size="sm"
                      tone="accent"
                    />
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-baseline gap-x-2 text-body-sm">
                        <button
                          type="button"
                          onClick={() => onOpen(request.item)}
                          className="font-medium text-ink underline-offset-4 hover:underline"
                        >
                          {request.name}
                        </button>
                        <Money amount={request.amount} decimals />
                        <span className="text-body">{request.facts[0]}</span>
                      </p>
                      <p className="mt-0.5 truncate text-meta text-muted">
                        {request.note ?? request.facts[1]}
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-2 max-sm:[&>*]:flex-1">
                    {buttons(request, false)}
                  </div>
                </div>
                {refusal(request)}
              </li>
            ))}
          </ul>
        </LedgerSection>
      )}
      {/* Keyed, so each opening starts with an empty reason. */}
      {asked && (
        <Fragment key={declining.key}>
          {decline({
            item: asked.item,
            own: asked.own,
            open: declining.open,
            onDone: () => answer(asked.id),
            onClose: declining.close,
          })}
        </Fragment>
      )}
    </>
  );
}

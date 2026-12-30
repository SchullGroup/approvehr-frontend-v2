"use client";

import { Lock } from "lucide-react";
import { StatusLine, type StatusTone } from "@/components/ui/ledger";
import {
  ticketClock,
  type ApiTicket,
  type TicketPriority,
  type TicketStatus,
} from "@/lib/api/helpdesk";

/**
 * How a request is described, in one place, so the list and the request itself
 * use the same words. A dot and a word; nothing here is a coloured pill.
 */

export const STATUS: Record<TicketStatus, { tone: StatusTone; label: string }> =
  {
    OPEN: { tone: "waiting", label: "Not started" },
    IN_PROGRESS: { tone: "moving", label: "Being worked on" },
    WAITING: { tone: "quiet", label: "Waiting on them" },
    RESOLVED: { tone: "good", label: "Sorted" },
  };

export const PRIORITY: Record<TicketPriority, { label: string }> = {
  HIGH: { label: "Urgent" },
  NORMAL: { label: "Normal" },
  LOW: { label: "Whenever" },
};

/** The label an internal note carries. One string, so it cannot drift. */
export const INTERNAL_LABEL = "Internal: the requester cannot see this";

export function TicketStatusLine({
  ticket,
  mine = false,
  strong = false,
}: {
  ticket: ApiTicket;
  /** The reader raised it, so "them" is the reader. */
  mine?: boolean;
  strong?: boolean;
}) {
  const status = STATUS[ticket.status];
  return (
    <StatusLine
      tone={mine && ticket.status === "WAITING" ? "waiting" : status.tone}
      strong={strong}
    >
      {mine && ticket.status === "WAITING" ? "Waiting on you" : status.label}
    </StatusLine>
  );
}

/** How long it has waited against the time promised. Weight, not colour. */
export function TicketClock({
  ticket,
  minutesPerDay,
}: {
  ticket: ApiTicket;
  minutesPerDay: number;
}) {
  const clock = ticketClock(ticket, minutesPerDay);
  return (
    <span
      className={
        clock.state === "overdue" ? "font-medium text-ink" : "text-body"
      }
    >
      {clock.label}
    </span>
  );
}

/** Marks a note as staff-only. Text plus a padlock. */
export function InternalMark() {
  return (
    <span className="inline-flex items-center gap-1.5 text-body-sm text-muted">
      <Lock aria-hidden="true" className="size-3.5" />
      {INTERNAL_LABEL}
    </span>
  );
}

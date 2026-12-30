"use client";

import { useState } from "react";
import { TextLink, Fact, Facts } from "@/components/ui";
import { isDecidableHere } from "@/lib/api/approvals";
import { employeeById } from "@/lib/mock/people";
import { fullName } from "@/lib/types";
import {
  leaveFacts,
  type QueueItem,
  type QueueLeave,
} from "@/lib/workflows/queue";
import {
  DecisionBar,
  DetailFrame,
  OpenBar,
  type DetailProps,
} from "./detail-parts";
import { headingOf, summaryParts } from "./words";
import { useRecordChanges } from "@/lib/store/approvals-api";
import { useLeaveRequestDetail } from "@/lib/store/leave-api";
import { formatDayRange } from "@/lib/time";

/** A link that opens the request itself, not only the page it is on. */
const opensTheRecord = (href: string): boolean =>
  href.includes("?") || href.startsWith("/people/offboarding/");

/**
 * Every request that is not a payroll or a loan.
 *
 * The kinds the approvals endpoint can decide have Approve and Decline. The rest
 * are decided on their own page, which the button opens.
 */
export function RequestDetail({
  item,
  mayDecideLeave,
  onApprove,
  onDecline,
  ...frame
}: DetailProps & {
  /**
   * False when the reader's role cannot decide leave at all. A request is still
   * routed to them as somebody's manager, and the API would refuse them.
   */
  mayDecideLeave: boolean;
  /** Answers with what the server said, if it said no. */
  onApprove: (item: QueueItem) => Promise<string | null>;
  onDecline: (item: QueueItem) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const { what, who } = headingOf(item);
  const { lines, changes: summarised } = summaryParts(item);
  /* The queue masks an account number. Whoever decides it reads the whole one. */
  const full = useRecordChanges(item);
  const changes = full
    ? full.map(({ label, before, after, changed }) => ({
        label,
        from: changed ? before : null,
        to: after ?? "Nothing",
      }))
    : summarised;
  /* Only a seed row knows who raised it. The API's row names the person it is
     about in its title, so nothing is guessed. */
  const raisedBy = item.requestedById
    ? employeeById(item.requestedById)
    : undefined;
  const cannotDecideLeave = item.kind === "leave" && !mayDecideLeave;
  const decidable = isDecidableHere(item.kind) && !cannotDecideLeave;
  /* An expense's summary is its amount, which is already the heading. */
  const said = lines.filter(
    (text) =>
      !(item.amount !== undefined && /^₦[\d,.]+$/.test(text)) &&
      /* What changes is in the rows below, in full. */
      !(full && text.includes("\u2192")),
  );

  async function approve() {
    setBusy(true);
    setRefused(null);
    const reason = await onApprove(item);
    setRefused(reason);
    setBusy(false);
  }

  return (
    <DetailFrame
      {...frame}
      {...(item.amount === undefined
        ? { what, who }
        : { what: item.title, amount: item.amount })}
      line={[
        raisedBy
          ? `Raised by ${fullName(raisedBy)}, ${item.requestedAt}`
          : `Raised ${item.requestedAt}`,
        item.deadline,
      ]
        .filter(Boolean)
        .join(" · ")}
      bar={
        decidable ? (
          <DecisionBar
            busy={busy}
            refused={refused}
            onApprove={() => void approve()}
            onDecline={() => {
              setRefused(null);
              onDecline(item);
            }}
          />
        ) : (
          <OpenBar
            href={item.href}
            label={
              item.kind === "employment_change"
                ? "Decide"
                : `Open ${item.kindLabel.toLowerCase()}`
            }
            why={
              cannotDecideLeave
                ? "Your role does not include approving leave."
                : null
            }
          />
        )
      }
    >
      {said.length > 0 && (
        <p className="text-body-md leading-relaxed text-ink first-letter:uppercase">
          {item.kind === "holiday" ? (
            <WithSourceLinks text={said.join(" · ")} />
          ) : (
            said.join(" · ")
          )}
        </p>
      )}
      {changes.length > 0 && (
        <Facts>
          {changes.map((change) => (
            <Fact key={change.label} label={change.label}>
              {change.from && (
                <span className="font-normal text-muted">
                  {change.from}
                  <span aria-hidden="true"> → </span>
                  <span className="sr-only"> to </span>
                </span>
              )}
              {change.to}
            </Fact>
          ))}
        </Facts>
      )}
      {item.leave && <LeaveFacts leave={item.leave} href={item.href} />}
      {decidable && opensTheRecord(item.href) && (
        <p className="text-body-sm">
          <TextLink href={item.href}>Full details</TextLink>
        </p>
      )}
    </DetailFrame>
  );
}

/** The reason and the balance, for whoever decides it (U22). */
function LeaveFacts({ leave, href }: { leave: QueueLeave; href: string }) {
  const { reason, balance } = leaveFacts(leave);
  /* Who else is off then is what decides leave, and it was only behind "Full
     details". The one request, asked for once it is the one being read. */
  const id = new URLSearchParams(href.split("?")[1] ?? "").get("request");
  const clashes = useLeaveRequestDetail(id).detail?.clashes ?? [];
  if (!reason && !balance && clashes.length === 0) return null;
  return (
    <Facts>
      {balance && <Fact label="Balance">{balance}</Fact>}
      {clashes.length > 0 && (
        <Fact label="Also off then">
          {clashes.map((clash) => (
            <span key={clash.id} className="block">
              {`${clash.employeeName}, ${formatDayRange(clash.from, clash.to)}`}
              {clash.status !== "approved" && (
                <span className="text-muted"> (asked for)</span>
              )}
            </span>
          ))}
        </Fact>
      )}
      {reason && <Fact label="Reason">{reason}</Fact>}
    </Facts>
  );
}

/**
 * Links the "Source: https://…" an FG announcement ends with. Holidays only, so
 * a link typed into any other request never becomes clickable.
 */
function WithSourceLinks({ text }: { text: string }) {
  return (
    <>
      {text.split(/(https?:\/\/\S+)/).map((part, index) => {
        if (index % 2 === 0) return part;
        let host = part;
        try {
          host = new URL(part).hostname.replace(/^www\./, "");
        } catch {
          return part;
        }
        return (
          <a
            key={index}
            href={part}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-accent-text underline underline-offset-4"
          >
            {host}
          </a>
        );
      })}
    </>
  );
}

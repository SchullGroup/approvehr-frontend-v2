"use client";

import {
  EmptyState,
  Illustration,
  LoadState,
  Money,
  StatusLine,
  type StatusTone,
} from "@/components/ui";
import type { ApprovalRow } from "@/lib/api/approvals";
import type {
  useDecidedApprovals,
  useSentApprovals,
} from "@/lib/store/approvals-api";
import { formatDay } from "@/lib/time";
import { plainTitle } from "@/lib/workflows/queue";
import { KindIcon } from "./kind-icon";
import { readable } from "./words";

const STATUS: Record<
  ApprovalRow["status"],
  { tone: StatusTone; label: string }
> = {
  pending: { tone: "moving", label: "Waiting" },
  approved: { tone: "good", label: "Approved" },
  declined: { tone: "quiet", label: "Declined" },
  withdrawn: { tone: "quiet", label: "Withdrawn" },
};

/**
 * What has been decided, or what the reader sent off. Read-only: a decided row
 * is history, and a sent one is somebody else's to decide.
 */
export function HistoryList({
  state,
  subject,
  empty,
  lead,
}: {
  state:
    | ReturnType<typeof useDecidedApprovals>
    | ReturnType<typeof useSentApprovals>;
  /** For a failure: "your decided approvals". */
  subject: string;
  /** "Nothing sent yet". */
  empty: string;
  /** `Sent` for the reader's own request, `Raised` for somebody else's. */
  lead: "Sent" | "Raised";
}) {
  return (
    <LoadState
      loading={state.loading}
      error={state.error}
      subject={subject}
      onRetry={state.reload}
      hasData={state.rows.length > 0}
      skeleton="list"
    >
      {state.rows.length === 0 ? (
        <EmptyState
          plain
          art={<Illustration name="hand-on-hip" />}
          title={empty}
        />
      ) : (
        <ul className="border-t border-line">
          {state.rows.map((row) => (
            <HistoryRow key={row.id} row={row} lead={lead} />
          ))}
        </ul>
      )}
    </LoadState>
  );
}

function HistoryRow({
  row,
  lead,
}: {
  row: ApprovalRow;
  lead: "Sent" | "Raised";
}) {
  const status = STATUS[row.status];
  return (
    <li className="flex items-start gap-3 border-b border-line py-4">
      <KindIcon kind={row.kind} />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-4">
          <h3 className="min-w-0 text-body-sm font-medium break-words text-ink">
            {plainTitle(row.title)}
          </h3>
          {row.amount !== null && (
            <span className="shrink-0 text-body-sm font-semibold">
              <Money amount={row.amount} decimals quietKobo size="inherit" />
            </span>
          )}
        </div>
        {row.summary && (
          <p className="mt-0.5 text-body-sm break-words text-body">
            {readable(row.summary)}
          </p>
        )}
        <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-meta text-muted">
          <StatusLine tone={status.tone} className="text-meta">
            {status.label}
          </StatusLine>
          <span>
            {lead} {formatDay(row.requestedAt)}
          </span>
          {row.status === "pending" && row.sentTo && (
            <span>With {row.sentTo}</span>
          )}
          {row.status !== "pending" && row.decidedAt && (
            <span>Decided {formatDay(row.decidedAt)}</span>
          )}
        </div>
        {row.status === "declined" && row.decisionNote && (
          <p className="mt-1.5 text-body-sm break-words text-body">
            “{row.decisionNote}”
          </p>
        )}
      </div>
    </li>
  );
}

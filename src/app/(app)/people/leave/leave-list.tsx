"use client";

import {
  LEDGER_TABLE,
  SortableTH,
  StatusLine,
  TableWrap,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  rowClick,
  type RowActionItem,
  type StatusTone,
} from "@/components/ui";
import { daysLabel, type LeaveRow, type LeaveRowStatus } from "@/lib/api/leave";
import { formatDayRange } from "@/lib/time";
import { shortDate } from "@/lib/today";
import { RowMenu } from "../attendance/page-menu";

export const STATUS: Record<
  LeaveRowStatus,
  { tone: StatusTone; label: string }
> = {
  pending: { tone: "waiting", label: "Waiting" },
  /* Waiting, not done. Half-approved is still outstanding, and a green dot
     would tell the employee to book a flight on a decision nobody has made. The
     label says who has it. */
  awaitingHr: { tone: "waiting", label: "With HR" },
  approved: { tone: "good", label: "Approved" },
  declined: { tone: "quiet", label: "Declined" },
  cancelled: { tone: "quiet", label: "Withdrawn" },
};

export type LeaveSort = {
  column: string | null;
  order: "asc" | "desc";
  toggle: (column: string, startDescending?: boolean) => void;
};

/**
 * Leave requests, a line each. Pressing one opens it.
 *
 * Nothing is decided here: Approve lives in My approvals and in the request
 * itself, where the balance and who else is off can be read first. What else a
 * request can have done to it is in its menu.
 *
 * Below `sm` the same rows are a list, because five columns of dates and names
 * cannot be read at 375px without dragging them sideways. One `requests` array
 * feeds both.
 */
export function LeaveList({
  requests,
  mine,
  sort,
  refused,
  menuFor,
  onOpen,
}: {
  requests: readonly LeaveRow[];
  /** One person's own list: named by the kind of leave, not by whose it is. */
  mine: boolean;
  sort: LeaveSort;
  /** Why the last thing done from a row's menu was turned down. */
  refused: { id: string; why: string } | null;
  menuFor: (request: LeaveRow) => readonly RowActionItem[];
  onOpen: (id: string) => void;
}) {
  const heading = (request: LeaveRow) => (
    <button
      type="button"
      onClick={() => onOpen(request.id)}
      aria-label={`Open ${request.employeeName}'s ${request.leaveType} request`}
      className="cursor-pointer rounded-xs text-left font-medium text-ink underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      {mine ? request.leaveType : request.employeeName}
    </button>
  );

  const status = (request: LeaveRow) => (
    <>
      <StatusLine tone={STATUS[request.status].tone}>
        {STATUS[request.status].label}
      </StatusLine>
      {whoHasIt(request) && (
        <span className="block text-meta text-muted">{whoHasIt(request)}</span>
      )}
      {refused?.id === request.id && (
        <span role="alert" className="block text-meta text-ink">
          {refused.why}
        </span>
      )}
    </>
  );

  const menu = (request: LeaveRow) => (
    <RowMenu
      label={`Actions for ${request.employeeName}'s ${request.leaveType}, ${formatDayRange(request.from, request.to)}`}
      items={menuFor(request)}
    />
  );

  return (
    <>
      <div className="max-sm:hidden">
        <TableWrap className={LEDGER_TABLE} caption="Leave requests">
          <THead>
            <TH>{mine ? "Leave" : "Person"}</TH>
            {!mine && <TH>Leave</TH>}
            {/* `startDate`: the API's allow-list name, not the column's label. A
                name it does not recognise is a header that appears to do
                nothing. */}
            <SortableTH
              column="startDate"
              active={sort.column ?? ""}
              order={sort.order}
              onSort={(column) => sort.toggle(column, true)}
              startDescending
            >
              Dates
            </SortableTH>
            <SortableTH
              column="days"
              active={sort.column ?? ""}
              order={sort.order}
              onSort={(column) => sort.toggle(column, true)}
              align="right"
              startDescending
            >
              Days
            </SortableTH>
            <SortableTH
              column="status"
              active={sort.column ?? ""}
              order={sort.order}
              onSort={(column) => sort.toggle(column)}
            >
              Status
            </SortableTH>
            <TH align="right">
              <span className="sr-only">Actions</span>
            </TH>
          </THead>
          <TBody>
            {requests.map((request) => (
              <TR
                key={request.id}
                interactive
                onClick={rowClick(() => onOpen(request.id))}
              >
                <TDPrimary
                  {...(mine
                    ? {}
                    : { avatar: request.employeeName, avatarTone: "accent" })}
                  title={heading(request)}
                  subtitle={
                    rowNote(request) ? (
                      <span className="line-clamp-2 max-w-sm">
                        {rowNote(request)}
                      </span>
                    ) : undefined
                  }
                />
                {!mine && <TD>{request.leaveType}</TD>}
                <TD className="tabular whitespace-nowrap">
                  {formatDayRange(request.from, request.to)}
                </TD>
                <TD align="right" className="tabular font-medium text-ink">
                  {request.days}
                </TD>
                <TD>{status(request)}</TD>
                <TD align="right" className="w-16">
                  {menu(request)}
                </TD>
              </TR>
            ))}
          </TBody>
        </TableWrap>
      </div>

      <ul className="divide-y divide-line border-y border-line sm:hidden">
        {requests.map((request) => (
          <li
            key={request.id}
            onClick={rowClick<HTMLLIElement>(() => onOpen(request.id))}
            className="flex cursor-pointer items-start justify-between gap-3 py-3"
          >
            <div className="min-w-0 text-body-sm">
              {heading(request)}
              <p className="tabular mt-0.5 text-body">
                {[
                  !mine && request.leaveType,
                  formatDayRange(request.from, request.to),
                  daysLabel(request.days),
                ]
                  .filter(Boolean)
                  .join(", ")}
              </p>
              {rowNote(request) && (
                <p className="mt-0.5 line-clamp-2 text-meta text-muted">
                  {rowNote(request)}
                </p>
              )}
              <div className="mt-1">{status(request)}</div>
            </div>
            {menu(request)}
          </li>
        ))}
      </ul>
    </>
  );
}

/**
 * The line under a request. Once it is decided, what the decider wrote (the
 * refusal reason was only visible after opening the request); until then, the
 * reason the person gave.
 */
function rowNote(request: LeaveRow): string | undefined {
  if (request.status !== "pending" && request.decisionNote) {
    return request.decisionNote;
  }
  return request.reason ?? undefined;
}

/** Whoever has it while it is open, and whoever decided it once it is not. */
function whoHasIt(request: LeaveRow): string {
  if (request.status === "pending") return request.approverName ?? "";
  return [
    request.decidedByName,
    request.decidedAt ? shortDate(request.decidedAt) : null,
  ]
    .filter(Boolean)
    .join(", ");
}

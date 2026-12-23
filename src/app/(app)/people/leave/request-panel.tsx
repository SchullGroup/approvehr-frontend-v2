"use client";

import { useState } from "react";
import {
  Button,
  DescriptionList,
  Drawer,
  DrawerSection,
  Skeleton,
  StatusLine,
  TextLink,
} from "@/components/ui";
import { LeaveHistory } from "@/components/leave/leave-history";
import { LeaveRequestFiles } from "@/components/leave/leave-request-files";
import { daysLabel, type LeaveRow } from "@/lib/api/leave";
import { leaveLabel } from "@/lib/leave-label";
import type { useLeaveRequestDetail } from "@/lib/store/leave-api";
import { formatDayRange } from "@/lib/time";
import { shortDate } from "@/lib/today";
import type { LeaveRowActions } from "./leave-actions";
import { STATUS } from "./leave-list";

/** "Fatima Bello, HR manager". */
const named = (name: string, job: string | null | undefined): string =>
  job ? `${name}, ${job}` : name;

/**
 * One request, with the two things a decision actually turns on: what the person
 * has left, and who else is off.
 *
 * Connected they come from the API, which can see the whole company; in demo
 * mode they are derived from this browser's requests, which can only see what it
 * holds. Neither is presented as the other.
 */
export function RequestPanel({
  open,
  onClose,
  loading,
  detail,
  refused,
  actionsFor,
  canWithdraw,
  onApprove,
  onSendBack,
  onUndo,
  onWithdraw,
  readerEmployeeId,
  isHr,
}: {
  open: boolean;
  onClose: () => void;
  loading: boolean;
  detail: ReturnType<typeof useLeaveRequestDetail>["detail"];
  /** The API's sentence when it refused this request to this reader (L30). */
  refused?: string | null | undefined;
  /** Who is reading, so the files know whether this is their own leave. */
  readerEmployeeId: string | null;
  /** Holds `APPROVE_LEAVE_ALL`. */
  isHr: boolean;
  actionsFor: (request: LeaveRow) => LeaveRowActions;
  canWithdraw: (request: LeaveRow) => boolean;
  onApprove: (request: LeaveRow) => void;
  onSendBack: (request: LeaveRow) => void;
  /** Answers with what the server said, if it said no. */
  onUndo: (request: LeaveRow) => Promise<string | null>;
  onWithdraw: (request: LeaveRow) => void;
}) {
  const request = detail?.request;
  const [undoing, setUndoing] = useState(false);
  const [notUndone, setNotUndone] = useState<{
    id: string;
    why: string;
  } | null>(null);

  /* A manager who decides this request is the one reader the screen cannot
     know about from their permissions alone: they hold `APPROVE_LEAVE` and the
     person reports to them, which is a relationship and not a permission. The
     API says so by sending the reduced read, so that is what this goes by.
     They decide the first step and not the second: a request already with HR is
     HR's to finish, and the API refuses another approver the same way. So the
     controls are offered while it is waiting, and a request that is with HR
     says whose it is instead of offering a button that can only refuse. */
  const reduced = detail?.reduced === true;
  const actions: LeaveRowActions = !request
    ? "none"
    : reduced
      ? request.status === "pending"
        ? "decide"
        : "none"
      : actionsFor(request);
  const withHr = reduced && request?.status === "awaitingHr";
  const withdrawable = request !== undefined && canWithdraw(request);

  /* Why there is nothing to press, or why what was pressed did not work. */
  const said =
    notUndone && notUndone.id === request?.id
      ? notUndone.why
      : withHr
        ? "With HR now. They make the final decision."
        : actions === "somebodyElse"
          ? "Somebody else decides"
          : null;

  const undo = async (row: LeaveRow) => {
    setUndoing(true);
    setNotUndone(null);
    const why = await onUndo(row);
    setUndoing(false);
    if (why) setNotUndone({ id: row.id, why });
    else onClose();
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={request ? request.employeeName : "Request"}
      size="sm"
      footer={
        request && (actions !== "none" || withdrawable || withHr) ? (
          <>
            {said && (
              <span className="mr-auto text-body-sm text-body">{said}</span>
            )}
            {/* The requester's own way out, first among the buttons: it is the
                only control here for the person who filed the leave. */}
            {withdrawable && (
              <Button variant="outline" onClick={() => onWithdraw(request)}>
                Withdraw request
              </Button>
            )}
            {/* `awaitingHr` is decided exactly like `pending`: see
                `leave-actions.ts`. Undo is only for what is already decided. */}
            {actions === "decide" && (
              <>
                <Button variant="outline" onClick={() => onSendBack(request)}>
                  Decline
                </Button>
                <Button variant="accent" onClick={() => onApprove(request)}>
                  Approve
                </Button>
              </>
            )}
            {actions === "undo" && (
              <Button
                variant="outline"
                loading={undoing}
                onClick={() => void undo(request)}
              >
                Undo the decision
              </Button>
            )}
          </>
        ) : undefined
      }
    >
      {loading && (
        <div role="status" className="flex flex-col gap-4">
          <span className="sr-only">Loading the request</span>
          <Skeleton className="h-10 w-32" />
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-40 w-full" />
        </div>
      )}

      {!loading && !request && (
        <p className="text-body-sm text-muted">
          {refused ??
            "That request is no longer here. It may have been withdrawn."}
        </p>
      )}

      {request && (
        <div className="flex flex-col gap-7">
          <div>
            <p className="text-body-sm text-muted">
              {leaveLabel(request.leaveType)}
            </p>
            <p className="tabular text-h2 font-semibold tracking-[-0.03em] text-ink">
              {daysLabel(request.days)}
            </p>
            <p className="tabular mt-1 text-body-sm text-body">
              {formatDayRange(request.from, request.to)}
            </p>
            <div className="mt-2">
              <StatusLine tone={STATUS[request.status].tone}>
                {STATUS[request.status].label}
              </StatusLine>
            </div>
          </div>

          <DescriptionList
            layout="rows"
            className="border-y border-line py-2.5"
            items={[
              ...(request.employeeJobTitle
                ? [{ term: "Job title", value: request.employeeJobTitle }]
                : []),
              ...(request.requestedAt
                ? [{ term: "Raised", value: shortDate(request.requestedAt) }]
                : []),
              request.decidedByName
                ? {
                    term: "Decided by",
                    value: named(
                      request.decidedByName,
                      request.decidedByJobTitle,
                    ),
                  }
                : {
                    term: "Approver",
                    value: request.approverName ?? "Nobody yet",
                  },
              /* Only when the API says so. A request with HR has had one yes
                 already, and HR deciding it should be able to see whose. */
              ...(request.firstApprovedByName
                ? [
                    {
                      term: "Approved first by",
                      value: `${named(request.firstApprovedByName, request.firstApprovedByJobTitle)}${request.firstApprovedAt ? `, ${shortDate(request.firstApprovedAt)}` : ""}`,
                    },
                  ]
                : []),
              /* What the first approver said, for whoever finishes it. HR's own
                 note never replaces it, so it is still here when HR decides. */
              ...(request.status === "awaitingHr" && request.firstApprovalNote
                ? [
                    {
                      term: "First approver's note",
                      value: request.firstApprovalNote,
                    },
                  ]
                : []),
              { term: "Reason", value: request.reason ?? "None given" },
              /* What was said when it was decided. With a history the same
                 words are a line in it, so only a request that was declined
                 repeats its reason here: that is the one thing the person who
                 filed it opens this to read. Without a history (demo mode, an
                 API that predates it) the row is the only place it is. */
              ...(!request.decisionNote
                ? []
                : detail && detail.history.length > 0
                  ? request.status === "declined"
                    ? [
                        {
                          term: "Why it was declined",
                          value: request.decisionNote,
                        },
                      ]
                    : []
                  : [{ term: "Decision note", value: request.decisionNote }]),
            ]}
          />

          {/* A type with no entitlement has nothing to measure: "0 of 0 days
              left" is a figure about an allowance that does not exist. */}
          {detail?.balance && detail.balance.entitled > 0 && (
            <DrawerSection title={`${detail.balance.leaveType} balance`}>
              <p className="tabular text-body-sm text-ink">
                {`${String(detail.balance.remaining)} of ${String(detail.balance.entitled)} days left`}
                {detail.balance.pending > 0 && (
                  <span className="text-muted">
                    {`, with ${daysLabel(detail.balance.pending)} still waiting`}
                  </span>
                )}
              </p>
              {detail.balance.remaining < 0 && (
                <p className="mt-1 text-body-sm text-warning-text">
                  Approving this takes them past their entitlement. The days
                  over are unpaid unless you say otherwise.
                </p>
              )}
            </DrawerSection>
          )}

          <DrawerSection
            title={
              detail?.clashesAmong === "team"
                ? "Who else in your team is off those days"
                : "Who else is off those days"
            }
          >
            {detail && detail.clashes === null ? (
              /* Withheld, not empty. A manager who decides the request gets the
                 reduced read, and "Nobody else" here would be a statement about
                 cover that the API did not make. */
              <p className="text-body-sm text-muted">
                Who else is off is not shown to you.
              </p>
            ) : detail && detail.clashes?.length === 0 ? (
              <p className="text-body-sm text-body">
                {detail.clashesAmong === "team"
                  ? "Nobody else in your team."
                  : "Nobody else."}
              </p>
            ) : (
              <ul className="divide-y divide-line border-y border-line">
                {detail?.clashes?.map((clash) => (
                  <li
                    key={clash.id}
                    className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2 text-body-sm"
                  >
                    {/* A manager cannot open a teammate's full record, so
                        their names are not links to one (U22). */}
                    {detail?.clashesAmong === "team" ? (
                      <span className="min-w-0 truncate text-ink">
                        {clash.employeeName}
                      </span>
                    ) : (
                      <TextLink
                        href={`/people/${clash.employeeId}`}
                        className="min-w-0 truncate font-normal text-ink"
                      >
                        {clash.employeeName}
                      </TextLink>
                    )}
                    <span className="tabular text-meta text-muted">
                      {[
                        formatDayRange(clash.from, clash.to),
                        clash.status !== "approved" &&
                          STATUS[clash.status].label.toLowerCase(),
                      ]
                        .filter(Boolean)
                        .join(", ")}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </DrawerSection>

          {/* Files, when the API says this reader may see them. */}
          <LeaveRequestFiles
            requestId={request.id}
            employeeId={request.employeeId}
            attachmentCount={request.attachmentCount}
            reader={{
              isOwner:
                readerEmployeeId !== null &&
                request.employeeId === readerEmployeeId,
              isHr,
              reduced: detail?.reduced === true,
            }}
          />

          {detail && <LeaveHistory history={detail.history} />}
        </div>
      )}
    </Drawer>
  );
}

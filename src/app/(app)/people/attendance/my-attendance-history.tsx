"use client";

import { useState } from "react";
import {
  Button,
  Field,
  FieldRow,
  FilterBar,
  Input,
  LEDGER_TABLE,
  LedgerSection,
  LoadState,
  Modal,
  Select,
  StatusLine,
  TBody,
  TD,
  TH,
  THead,
  TR,
  TableWrap,
  Textarea,
  useHasAnswered,
  type AppliedFilter,
} from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import {
  CLOSED_BY_APP,
  type ApiCorrectionRequest,
  type ApiHistoryRow,
  type HistoryStatusFilter,
} from "@/lib/api/attendance";
import {
  STATUS_LABEL,
  useAttendanceHistory,
  useCorrectionActions,
  useMyCorrections,
} from "@/lib/store/attendance";
import { useCan } from "@/lib/permissions";
import { weekdayIn } from "@/lib/time";
import { shortDate } from "@/lib/today";
import { STATUS_DOT, lateBy } from "./day-groups";
import { RowMenu } from "./page-menu";
import { useOpened } from "./use-opened";

const HISTORY_STATUS_LABEL: Record<HistoryStatusFilter, string> = {
  ...STATUS_LABEL,
  EARLY: "Left early",
};

/**
 * Somebody's own days, with a way to flag one that looks wrong and to see how it
 * came out.
 *
 * Shown to everybody with a staff record, a manager or somebody in HR as well as
 * a plain employee: their own days go wrong the same way. Whoever holds the
 * records permission cannot decide their own request (the API refuses it), so
 * for them the dialog says somebody else has to.
 *
 * Each day carries the **latest** request about it. Waiting, it can be
 * withdrawn. Decided, it says how it came out and, for a refusal, why, which is
 * the reason the approver was asked for and told you would read.
 *
 * Rest days nobody worked are left out unless they are asked for by status:
 * eight rows a month of nothing are most of what made this hard to read.
 */
export function MyAttendanceHistoryPanel() {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [status, setStatus] = useState<HistoryStatusFilter | "">("");
  const correcting = useOpened<ApiHistoryRow>();
  const [withdrawing, setWithdrawing] = useState<string | null>(null);
  /** Why a withdrawal was turned down, on the day it was about. */
  const [refused, setRefused] = useState<{ date: string; why: string } | null>(
    null,
  );
  const actions = useCorrectionActions();
  /* Holds the records permission, so somebody else has to decide their request. */
  const decidesOthers = useCan("EDIT_RECORDS");

  const history = useAttendanceHistory({
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
    ...(status ? { status } : {}),
  });
  const corrections = useMyCorrections();
  /* A filter changes the request and `loading` goes true again; what is on
     screen is the last answer until the next lands, so the controls are not
     taken away from under the person using them. */
  const answered = useHasAnswered(history.loading);

  const rows = history.rows.filter(
    (row) => status !== "" || row.status !== "REST_DAY" || row.clockIn !== null,
  );

  /**
   * The newest request against a given day, whatever became of it.
   *
   * The API sends them newest first, and a day can only have one waiting, so the
   * first one found is the one to show: a withdrawn one the day also has is older.
   */
  const latestFor = (date: string) =>
    corrections.requests.find((request) => request.workDate === date);

  const withdraw = async (request: ApiCorrectionRequest) => {
    setWithdrawing(request.id);
    setRefused(null);
    try {
      await actions.withdrawCorrection(request.id);
    } catch (caught) {
      /* A refusal here is nearly always "somebody decided it a moment ago", so the
         list is asked again and shows what it became. */
      corrections.reload();
      setRefused({
        date: request.workDate,
        why:
          caught instanceof ApiError
            ? caught.message
            : "Something went wrong. Try again.",
      });
    } finally {
      setWithdrawing(null);
    }
  };

  const dayStatus = (row: ApiHistoryRow) => {
    const latest = latestFor(row.date);
    return (
      <>
        <StatusLine tone={STATUS_DOT[row.status]}>
          {[
            row.status === "LATE" && row.lateByMinutes > 0
              ? `${lateBy(row.lateByMinutes).replace(/^./, (c) => c.toUpperCase())}`
              : row.offsite && row.status === "PRESENT" && !row.clockIn
                ? row.offsite
                : STATUS_LABEL[row.status],
            row.earlyByMinutes > 0 && "left early",
          ]
            .filter(Boolean)
            .join(", ")}
        </StatusLine>
        {latest?.status === "PENDING" && (
          <span className="block text-meta text-muted">Correction pending</span>
        )}
        {latest && <CorrectionOutcome request={latest} />}
        {refused?.date === row.date && (
          <span role="alert" className="block text-meta text-ink">
            {refused.why}
          </span>
        )}
      </>
    );
  };

  const dayActions = (row: ApiHistoryRow) => {
    const latest = latestFor(row.date);
    const waiting = latest?.status === "PENDING" ? latest : undefined;
    return (
      <RowMenu
        label={`Actions for ${shortDate(row.date)}`}
        items={[
          {
            label: "Ask for a correction",
            available:
              !waiting &&
              (row.status === "PRESENT" ||
                row.status === "LATE" ||
                row.status === "ABSENT"),
            onSelect: () => correcting.show(row),
          },
          {
            label: "Withdraw your request",
            available: waiting !== undefined,
            disabled: withdrawing !== null,
            onSelect: () => waiting && void withdraw(waiting),
          },
        ]}
      />
    );
  };

  const applied: AppliedFilter[] = [
    ...(from || to
      ? [
          {
            label: "Dates",
            value:
              from && to
                ? `${shortDate(from)} to ${shortDate(to)}`
                : from
                  ? `From ${shortDate(from)}`
                  : `Up to ${shortDate(to)}`,
            onClear: () => {
              setFrom("");
              setTo("");
            },
          },
        ]
      : []),
    ...(status
      ? [
          {
            label: "Status",
            value: HISTORY_STATUS_LABEL[status],
            onClear: () => setStatus(""),
          },
        ]
      : []),
  ];

  return (
    <LedgerSection
      title={applied.length > 0 ? "Your days" : "Your last 30 days"}
      action={
        <FilterBar
          applied={applied}
          noun={["day", "days"]}
          onClearAll={() => {
            setFrom("");
            setTo("");
            setStatus("");
          }}
        >
          <Field label="From">
            <Input
              type="date"
              value={from}
              max={to || undefined}
              onChange={(event) => setFrom(event.target.value)}
            />
          </Field>
          <Field label="To">
            <Input
              type="date"
              value={to}
              min={from || undefined}
              onChange={(event) => setTo(event.target.value)}
            />
          </Field>
          <Field label="Status">
            <Select
              value={status}
              placeholder="Any status"
              onChange={(event) =>
                setStatus(event.target.value as HistoryStatusFilter | "")
              }
            >
              {(Object.keys(HISTORY_STATUS_LABEL) as HistoryStatusFilter[]).map(
                (value) => (
                  <option key={value} value={value}>
                    {HISTORY_STATUS_LABEL[value]}
                  </option>
                ),
              )}
            </Select>
          </Field>
        </FilterBar>
      }
    >
      <LoadState
        loading={history.loading}
        error={history.error}
        subject="your attendance history"
        skeleton="table"
        hasData={answered}
        onRetry={history.reload}
      >
        {rows.length === 0 ? (
          <p className="border-t border-line py-5 text-body-sm text-muted">
            {applied.length > 0
              ? "No days match that."
              : "Nothing recorded for you yet."}
          </p>
        ) : (
          <>
            <div className="hidden sm:block">
              <TableWrap
                className={LEDGER_TABLE}
                caption="Your attendance, one row per day"
              >
                <THead>
                  <TH>Day</TH>
                  <TH>Status</TH>
                  <TH align="right">In</TH>
                  <TH align="right">Out</TH>
                  <TH align="right">
                    <span className="sr-only">Actions</span>
                  </TH>
                </THead>
                <TBody>
                  {rows.map((row) => (
                    <TR key={row.date}>
                      <TD className="font-medium text-ink">
                        {dayLabel(row.date)}
                      </TD>
                      <TD>{dayStatus(row)}</TD>
                      <TD align="right" className="tabular text-ink">
                        {row.clockIn}
                      </TD>
                      <TD align="right" className="tabular text-ink">
                        {row.clockOut}
                        {row.clockOutByApp && (
                          <span className="block text-meta text-muted">
                            {CLOSED_BY_APP}
                          </span>
                        )}
                      </TD>
                      <TD align="right" className="w-16 py-1">
                        {dayActions(row)}
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </TableWrap>
            </div>

            <ul className="divide-y divide-line border-y border-line sm:hidden">
              {rows.map((row) => (
                <li
                  key={row.date}
                  className="flex items-start justify-between gap-3 py-3"
                >
                  <div className="min-w-0">
                    <p className="text-body-sm font-medium text-ink">
                      {dayLabel(row.date)}
                    </p>
                    <div className="mt-0.5">{dayStatus(row)}</div>
                    {row.clockOutByApp && (
                      <p className="mt-0.5 text-meta text-muted">
                        {CLOSED_BY_APP}
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <span className="tabular text-body-sm text-body">
                      {[row.clockIn, row.clockOut].filter(Boolean).join(" to ")}
                    </span>
                    {dayActions(row)}
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </LoadState>

      {correcting.value && (
        <RequestCorrectionDialog
          key={correcting.key}
          open={correcting.open}
          row={correcting.value}
          decidedBySomeoneElse={decidesOthers}
          onClose={correcting.hide}
          /* Nothing to reload and nothing to announce: sending refreshes this
             list, and the day then says its correction is waiting. */
          onSent={correcting.hide}
        />
      )}
    </LedgerSection>
  );
}

/** "Tue 22 Dec". */
function dayLabel(date: string): string {
  return `${weekdayIn(`${date}T00:00:00Z`, "UTC").slice(0, 3)} ${shortDate(date)}`;
}

/**
 * How a request about a day came out, in a line or two.
 *
 * The approver's own words only: a refusal always has some (the inbox will not
 * take a decline without one), and an approval sometimes does. A request the
 * person took back says so and nothing more, because the note on it is a line
 * the server wrote, not something to read out as if somebody had said it.
 */
export function CorrectionOutcome({
  request,
}: {
  request: Pick<ApiCorrectionRequest, "status" | "decisionNote">;
}) {
  if (request.status === "PENDING") return null;
  if (request.status === "WITHDRAWN") {
    return (
      <span className="block text-meta text-muted">
        You withdrew this request.
      </span>
    );
  }
  const approved = request.status === "APPROVED";
  return (
    <span className="block max-w-prose text-meta break-words text-muted">
      <span className="font-medium text-body">
        {approved ? "Correction approved" : "Correction declined"}
      </span>
      {request.decisionNote && (
        <span className="block">
          {approved ? "Note: " : "Reason: "}
          {request.decisionNote}
        </span>
      )}
    </span>
  );
}

/**
 * Asking for one day to be put right.
 *
 * A proposal, not a write — the same shape `EmployeeChangeRequest` uses for
 * a bank account. HR sees this in the shared approvals queue and, on
 * approval, it is applied through the exact function an HR-typed fix already
 * uses. There is no "clear my clock-in" here on purpose: this form only ever
 * asks what a time should have been, never asks to erase one.
 *
 * Exported for `my-clock-card.tsx`, which opens it for an earlier day nobody
 * clocked out of. Only the three fields it reads are asked for, so a caller
 * with no history row to hand does not have to invent the rest of one.
 */
export function RequestCorrectionDialog({
  open = true,
  row,
  decidedBySomeoneElse = false,
  onClose,
  onSent,
}: {
  open?: boolean;
  row: Pick<ApiHistoryRow, "date" | "clockIn" | "clockOut">;
  /**
   * The person asking can decide corrections themselves, so for this one somebody
   * else has to. Only changes what the dialog says: the server is what refuses.
   */
  decidedBySomeoneElse?: boolean;
  onClose: () => void;
  onSent: () => void;
}) {
  const actions = useCorrectionActions();
  const [clockIn, setClockIn] = useState(row.clockIn ?? "");
  const [clockOut, setClockOut] = useState(row.clockOut ?? "");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async () => {
    const changedIn = clockIn && clockIn !== row.clockIn ? clockIn : undefined;
    const changedOut =
      clockOut && clockOut !== row.clockOut ? clockOut : undefined;
    if (!changedIn && !changedOut) {
      setError("Change the clock-in or the clock-out time first.");
      return;
    }
    /* A clock-out that reads earlier than the clock-in is not checked here. On a
       night shift it is the next morning and is the day, and a history row does
       not say which kind of day it was. The server knows, and on any other day it
       refuses with the same words ("The clock-out (07:00) is earlier than the
       clock-in (09:30). Check the times."), which land in the field below. */
    if (reason.trim().length < 10) {
      setError("Say a bit more, this is what HR has to go on.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await actions.requestCorrection({
        date: row.date,
        ...(changedIn ? { clockIn: changedIn } : {}),
        ...(changedOut ? { clockOut: changedOut } : {}),
        reason: reason.trim(),
      });
      onSent();
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.message : "Could not send that.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Correct ${shortDate(row.date)}`}
      description={
        decidedBySomeoneElse
          ? "Somebody else in HR decides. Nothing changes until they agree."
          : "HR decides. Nothing changes until they agree."
      }
      size="sm"
      footer={
        <>
          <Button variant="outline" disabled={saving} onClick={onClose}>
            Cancel
          </Button>
          <Button variant="accent" loading={saving} onClick={() => void send()}>
            {decidedBySomeoneElse ? "Send" : "Send to HR"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {/* Two clock times stay side by side on a phone: each is short and
            half of a 320px sheet is still wider than "12:00 PM" needs. They
            are in a `FieldRow` because a hand-written grid here once let the
            second one run off the screen in iPhone Safari. */}
        <FieldRow phone="pair">
          <Field label="Clock in should be">
            <Input
              type="time"
              value={clockIn}
              disabled={saving}
              onChange={(event) => setClockIn(event.target.value)}
            />
          </Field>
          <Field label="Clock out should be">
            <Input
              type="time"
              value={clockOut}
              disabled={saving}
              onChange={(event) => setClockOut(event.target.value)}
            />
          </Field>
        </FieldRow>
        <Field label="Why" required {...(error ? { error } : {})}>
          <Textarea
            rows={3}
            value={reason}
            disabled={saving}
            placeholder="My phone died, so I could not clock out."
            onChange={(event) => setReason(event.target.value)}
          />
        </Field>
      </div>
    </Modal>
  );
}

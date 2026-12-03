"use client";

import { useState } from "react";
import { CalendarSearch, Pencil, Undo2 } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Field,
  FieldRow,
  FilterBar,
  Input,
  Modal,
  Select,
  LoadState,
  useHasAnswered,
  TBody,
  TD,
  TH,
  THead,
  TR,
  TableWrap,
  Textarea,
  useToast,
  type AppliedFilter,
} from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import { cn } from "@/lib/cn";
import type {
  ApiCorrectionRequest,
  ApiHistoryRow,
  HistoryStatusFilter,
} from "@/lib/api/attendance";
import {
  STATUS_LABEL,
  STATUS_TONE,
  useAttendanceHistory,
  useCorrectionActions,
  useMyCorrections,
} from "@/lib/store/attendance";
import { useCan } from "@/lib/permissions";
import { shortDate } from "@/lib/today";

const HISTORY_STATUS_LABEL: Record<HistoryStatusFilter, string> = {
  ...STATUS_LABEL,
  EARLY: "Left early",
};

/**
 * An employee's own day-by-day attendance, with a way to flag one that looks
 * wrong, and to see how it came out.
 *
 * Shown to everybody with a staff record, a manager or somebody in HR as well as
 * a plain employee: they are staff too, and their own days go wrong the same
 * way. Whoever holds the records permission cannot decide their own request (the
 * API refuses it), so for them the dialog says somebody else has to.
 *
 * Each day carries the **latest** request about it. Waiting, it can be
 * withdrawn. Decided, it says how it came out and, for a refusal, why, which is
 * the reason the approver was asked for and told you would read. The same words
 * arrive as a notice when it is decided.
 *
 * Before this there was nowhere to see it at all — `MyAttendanceSummary`
 * above this gives the aggregate, and the company's day-by-day calendar
 * (`history-screen.tsx`) explicitly refuses anybody without `EDIT_RECORDS`
 * or a direct report, in its own words: "not your own". This is that missing
 * personal reading, filterable the same way a manager's roster search would
 * be, plus the request door `correct()` never had for the person the record
 * is about.
 */
export function MyAttendanceHistoryPanel() {
  const toast = useToast();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [status, setStatus] = useState<HistoryStatusFilter | "">("");
  const [correcting, setCorrecting] = useState<ApiHistoryRow | null>(null);
  const [withdrawing, setWithdrawing] = useState<string | null>(null);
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
  const ready = answered && !history.error;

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
    try {
      await actions.withdrawCorrection(request.id);
      toast.push({
        title: "Request withdrawn",
        tone: "info",
        detail: "Your record has not changed.",
      });
    } catch (caught) {
      /* A refusal here is nearly always "somebody decided it a moment ago", so the
         list is asked again and shows what it became. */
      corrections.reload();
      toast.push({
        title: "Could not withdraw that",
        tone: "danger",
        detail:
          caught instanceof ApiError
            ? caught.message
            : "Something went wrong. Try again.",
      });
    } finally {
      setWithdrawing(null);
    }
  };

  /** What goes in a day's last cell, desktop and phone alike. */
  const correctionCell = (row: ApiHistoryRow, align: "start" | "end") => {
    const latest = latestFor(row.date);
    const waiting = latest?.status === "PENDING" ? latest : undefined;
    const settled = latest && !waiting ? latest : undefined;
    const mayAsk =
      row.status === "PRESENT" ||
      row.status === "LATE" ||
      row.status === "ABSENT";
    return (
      <div
        className={cn(
          "flex flex-col gap-1.5",
          align === "end" ? "items-end text-right" : "items-start",
        )}
      >
        {settled && <CorrectionOutcome request={settled} />}
        {waiting ? (
          <>
            <span className="text-meta text-muted">Correction pending</span>
            <Button
              variant="ghost"
              size="sm"
              loading={withdrawing === waiting.id}
              disabled={withdrawing !== null}
              onClick={() => void withdraw(waiting)}
              aria-label={`Withdraw your correction for ${shortDate(row.date)}`}
            >
              <Undo2 aria-hidden="true" className="size-3.5" />
              Withdraw
            </Button>
          </>
        ) : (
          mayAsk && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setCorrecting(row)}
            >
              <Pencil aria-hidden="true" className="size-3.5" />
              Something wrong?
            </Button>
          )
        )}
      </div>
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
    <Card>
      <CardHeader
        title="Your day-by-day record"
        description="The last 30 days by default. Narrow it to a range or a status below."
        /* On the header's own line rather than its own row below — the
           collapsed state is just a button and a count, and giving it a
           full row under the title left that row empty space for nothing. */
        action={
          <FilterBar
            applied={applied}
            onClearAll={() => {
              setFrom("");
              setTo("");
              setStatus("");
            }}
            {...(ready ? { count: history.rows.length } : {})}
            noun={["day", "days"]}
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
                {(
                  Object.keys(HISTORY_STATUS_LABEL) as HistoryStatusFilter[]
                ).map((value) => (
                  <option key={value} value={value}>
                    {HISTORY_STATUS_LABEL[value]}
                  </option>
                ))}
              </Select>
            </Field>
          </FilterBar>
        }
      />
      <CardBody className="flex flex-col gap-4">
        <LoadState
          loading={history.loading}
          error={history.error}
          subject="your attendance history"
          skeleton="list"
          hasData={answered}
          onRetry={history.reload}
        >
          {history.rows.length === 0 ? (
            <EmptyState
              compact
              icon={<CalendarSearch aria-hidden="true" />}
              title="Nothing in this range"
              description="Nothing was recorded, or nothing here matches the filter."
            />
          ) : (
            <>
              <div className="hidden sm:block">
                <TableWrap caption="Your attendance, one row per day">
                  <THead>
                    <TH>Date</TH>
                    <TH>Status</TH>
                    <TH>Clock in</TH>
                    <TH>Clock out</TH>
                    <TH>&nbsp;</TH>
                  </THead>
                  <TBody>
                    {history.rows.map((row) => {
                      return (
                        <TR key={row.date}>
                          <TD>{shortDate(row.date)}</TD>
                          <TD>
                            <span className="flex flex-wrap items-center gap-1.5">
                              <Badge tone={STATUS_TONE[row.status]} size="sm">
                                {STATUS_LABEL[row.status]}
                              </Badge>
                              {row.earlyByMinutes > 0 && (
                                <Badge tone="warning" size="sm">
                                  Left early
                                </Badge>
                              )}
                            </span>
                          </TD>
                          <TD>{row.clockIn ?? "—"}</TD>
                          <TD>{row.clockOut ?? "—"}</TD>
                          <TD align="right">{correctionCell(row, "end")}</TD>
                        </TR>
                      );
                    })}
                  </TBody>
                </TableWrap>
              </div>

              <ul className="divide-y divide-line sm:hidden">
                {history.rows.map((row) => {
                  return (
                    <li key={row.date} className="flex flex-col gap-2 p-4">
                      <div className="flex items-center justify-between gap-3">
                        <span className="tabular text-body-sm font-medium text-ink">
                          {shortDate(row.date)}
                        </span>
                        <span className="flex flex-wrap items-center gap-1.5">
                          <Badge tone={STATUS_TONE[row.status]} size="sm">
                            {STATUS_LABEL[row.status]}
                          </Badge>
                          {row.earlyByMinutes > 0 && (
                            <Badge tone="warning" size="sm">
                              Left early
                            </Badge>
                          )}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-body-sm text-muted">
                        <span className="tabular">In {row.clockIn ?? "—"}</span>
                        <span className="tabular">
                          Out {row.clockOut ?? "—"}
                        </span>
                      </div>
                      {correctionCell(row, "start")}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </LoadState>
      </CardBody>

      {correcting && (
        <RequestCorrectionDialog
          /* Keyed so opening a different day remounts with fresh state,
             rather than deriving state from props during render. */
          key={correcting.date}
          row={correcting}
          decidedBySomeoneElse={decidesOthers}
          onClose={() => setCorrecting(null)}
          onSent={() => {
            /* No reload here: sending announces on the clock bus, which is what
               refreshes this list without it going blank while it asks again. */
            setCorrecting(null);
            toast.push({
              title: decidesOthers ? "Sent for approval" : "Sent to HR",
              tone: "success",
              detail: "You'll see it here once it's decided.",
            });
          }}
        />
      )}
    </Card>
  );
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
      <span className="text-meta text-muted">You withdrew this request.</span>
    );
  }
  const approved = request.status === "APPROVED";
  return (
    <>
      <Badge tone={approved ? "success" : "warning"} size="sm">
        {approved ? "Correction approved" : "Correction declined"}
      </Badge>
      {request.decisionNote && (
        <span className="max-w-xs text-meta break-words text-muted">
          {approved ? "Note: " : "Reason: "}
          {request.decisionNote}
        </span>
      )}
    </>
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
  row,
  decidedBySomeoneElse = false,
  onClose,
  onSent,
}: {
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
    /* What the day would say once it is changed: each side as typed, or as it
       stands where nothing was asked. The server refuses the same thing, and says
       so here first so nobody sends it to find out. */
    const resultingIn = changedIn ?? row.clockIn;
    const resultingOut = changedOut ?? row.clockOut;
    if (resultingIn && resultingOut && resultingOut < resultingIn) {
      setError(
        `The clock-out (${resultingOut}) is earlier than the clock-in (${resultingIn}). Check the times.`,
      );
      return;
    }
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
      open
      onClose={onClose}
      title={`${shortDate(row.date)} · something wrong?`}
      description={
        decidedBySomeoneElse
          ? "Say what it should say instead. Somebody else in HR decides; nothing changes until they agree."
          : "Say what it should say instead. HR sees this and decides; nothing changes until they agree."
      }
      size="sm"
      footer={
        <>
          <Button disabled={saving} onClick={onClose}>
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
        <p className="text-meta text-muted">
          The record currently says {row.clockIn ?? "no clock-in"} to{" "}
          {row.clockOut ?? "no clock-out"}.
        </p>
        <Field
          label="Why"
          required
          {...(error ? { error } : {})}
          help="A sentence is enough: this is the record of what happened."
        >
          <Textarea
            rows={3}
            value={reason}
            disabled={saving}
            placeholder="My phone died at lunchtime and I forgot to clock back in when I got back."
            onChange={(event) => setReason(event.target.value)}
          />
        </Field>
      </div>
    </Modal>
  );
}

"use client";

import { useState } from "react";
import {
  Button,
  Drawer,
  Field,
  Modal,
  SegmentedControl,
  Select,
  Skeleton,
  Textarea,
} from "@/components/ui";
import { Fact, Facts } from "@/components/ui/ledger";
import { LoadFailure } from "@/components/portal/load-failure";
import { ApiError } from "@/lib/api/client";
import { formatWorkingMinutes, type TicketPriority } from "@/lib/api/helpdesk";
import { useCan } from "@/lib/permissions";
import { useOrgTimezone, useSession } from "@/lib/store/session";
import { formatDateTimeShort } from "@/lib/time";
import { useEmployeeDirectory } from "@/lib/store/employees-api";
import { useTicket } from "@/lib/store/helpdesk";
import {
  INTERNAL_LABEL,
  InternalMark,
  PRIORITY,
  TicketClock,
  TicketStatusLine,
} from "./ticket-labels";

/**
 * One ticket, as a conversation.
 *
 * Not a form. The opening message and every reply in the order they were
 * written, oldest at the top, because that is how somebody catches up on a
 * ticket they have just been handed.
 *
 * ## Internal notes
 *
 * A note between staff is set apart three ways — a dashed border, a tinted
 * ground, and the sentence **"Internal — the requester cannot see this"** on the
 * note itself. Never colour alone, because the cost of misreading this one is
 * that somebody writes "her manager says she is on a final warning" into a
 * thread the person can read.
 *
 * The client never decides who may read a note. The API strips them before they
 * reach the wire, and it strips them for the **requester whatever permissions
 * they hold** — an HR administrator reading a ticket they raised themselves does
 * not see the notes on it. `showsInternalNotes` only says whether this reader is
 * being shown them, which is what the composer needs so it does not offer a
 * control the API would refuse.
 *
 * ## Resolve is one button
 *
 * It asks for one thing: what you did. The API posts that as a public reply
 * rather than filing it in a private field, because "resolved" with nothing
 * against it is how the same ticket comes back next week.
 */
export function TicketThread({
  open,
  id,
  onClose,
  onChanged,
  minutesPerDay,
}: {
  /** Controlled by the caller, which also owns the row/notification that opens this. */
  open: boolean;
  /**
   * The ticket to show, or `null` while closed. `useTicket` already treats a
   * null id as "nothing to fetch", so this stays mounted between opens rather
   * than fetching only once a reader had already opened something.
   */
  id: string | null;
  onClose: () => void;
  /** Called after any write, so the list behind can pull itself forward. */
  onChanged: () => void;
  minutesPerDay: number;
}) {
  const handlesTickets = useCan("EDIT_RECORDS");
  const { actingId } = useSession();
  const ticket = useTicket(id);

  const [draft, setDraft] = useState("");
  const [mode, setMode] = useState<"reply" | "note">("reply");
  const [busy, setBusy] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [reopening, setReopening] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  const detail = ticket.ticket;
  const iRaisedIt = detail?.requester?.id === actingId;
  const canWorkIt = handlesTickets || detail?.assignee?.id === actingId;
  const resolved = detail?.status === "RESOLVED";

  /* A write that worked shows on the page. One that did not says why, beside
     the buttons, in the API's own words. */
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setFailed(null);
    try {
      await action();
      onChanged();
      return true;
    } catch (error) {
      setFailed(
        error instanceof ApiError
          ? error.message
          : "That did not go through. Try again.",
      );
      return false;
    } finally {
      setBusy(false);
    }
  };

  const failure = failed && (
    <p role="alert" className="text-body-sm text-ink">
      {failed}
    </p>
  );

  return (
    <>
      {/* No early return on `open` here — `Drawer` decides whether to render,
          from the real `open` prop passed through below, so it can see the
          value go false and play its own exit animation. */}
      <Drawer
        open={open}
        onClose={() => {
          setFailed(null);
          onClose();
        }}
        title={detail ? detail.subject : "Request"}
        {...(detail
          ? { description: `${detail.category}, ${detail.reference}` }
          : {})}
        size="xl"
        footer={
          detail ? (
            <div className="flex w-full flex-col gap-3">
              {!resolving && !reopening && failure}
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="ghost" onClick={onClose}>
                  Close
                </Button>
                {resolved && (
                  <Button variant="outline" onClick={() => setReopening(true)}>
                    Not fixed
                  </Button>
                )}
                {!resolved && handlesTickets && detail.assignee === null && (
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => void run(ticket.takeIt)}
                  >
                    Take it
                  </Button>
                )}
                {!resolved && canWorkIt && (
                  <Button
                    variant="accent"
                    disabled={busy}
                    onClick={() => setResolving(true)}
                  >
                    Mark as sorted
                  </Button>
                )}
              </div>
            </div>
          ) : undefined
        }
      >
        {ticket.loading && (
          <div className="flex flex-col gap-3">
            <Skeleton className="h-20" />
            <Skeleton className="h-16" />
            <Skeleton className="h-16" />
          </div>
        )}

        <LoadFailure subject="this ticket" error={ticket.error} />

        {detail && (
          <div className="flex flex-col gap-8">
            <div className="flex flex-col gap-5">
              <TicketStatusLine ticket={detail} mine={iRaisedIt} strong />
              <Facts>
                {!iRaisedIt && (
                  <Fact label="Raised by">
                    {detail.requester?.name ?? "Not recorded"}
                  </Fact>
                )}
                {!(handlesTickets && !resolved) && (
                  <Fact label="Who has it">
                    {detail.assignee?.name ?? "Nobody yet"}
                  </Fact>
                )}
                <Fact label={resolved ? "Time taken" : "Due"}>
                  <TicketClock ticket={detail} minutesPerDay={minutesPerDay} />
                </Fact>
                {handlesTickets && detail.sla?.firstResponseMinutes != null && (
                  <Fact label="Reply promised within">
                    {formatWorkingMinutes(
                      detail.sla.firstResponseMinutes,
                      minutesPerDay,
                    )}
                  </Fact>
                )}
                {handlesTickets && detail.responseWorkingMinutes != null && (
                  <Fact label="First reply took">
                    {formatWorkingMinutes(
                      detail.responseWorkingMinutes,
                      minutesPerDay,
                    )}
                  </Fact>
                )}
              </Facts>
            </div>

            {handlesTickets && !resolved && (
              <TriageRow
                priority={detail.priority}
                assigneeId={detail.assignee?.id ?? null}
                busy={busy}
                onPriority={(value) =>
                  void run(() => ticket.setPriority(value))
                }
                onAssign={(value) => void run(() => ticket.handOver(value))}
              />
            )}

            <div className="divide-y divide-line">
              <h3 className="pb-2 text-body-sm font-semibold text-ink">
                Messages
              </h3>

              {detail.body && (
                <Message
                  authorName={detail.requester?.name ?? "Whoever raised it"}
                  body={detail.body}
                  at={detail.raisedAt}
                  internal={false}
                />
              )}

              {detail.comments.map((entry) => (
                <Message
                  key={entry.id}
                  authorName={entry.author?.name ?? "Somebody who has left"}
                  body={entry.body}
                  at={entry.createdAt}
                  internal={entry.internal}
                />
              ))}

              {!detail.body && detail.comments.length === 0 && (
                <p className="py-4 text-body-sm text-muted">
                  Nothing written yet.
                </p>
              )}
            </div>

            {!resolved && (
              <Composer
                canLeaveNote={detail.showsInternalNotes}
                mode={mode}
                onMode={setMode}
                draft={draft}
                onDraft={setDraft}
                busy={busy}
                onSend={async () => {
                  const body = draft.trim();
                  if (body.length === 0) return;
                  const internal = mode === "note";
                  const ok = await run(() => ticket.reply(body, internal));
                  if (ok) setDraft("");
                }}
              />
            )}
          </div>
        )}
      </Drawer>

      {/* Unconditionally mounted, like `Drawer` above — `open` folds in
          `detail !== null` because these two never had anything to act on
          without it (the buttons that set `resolving`/`reopening` only ever
          render once `detail` exists), not because of anything Modal-related. */}
      <ResolveModal
        open={resolving && detail !== null}
        busy={busy}
        failure={failure}
        onClose={() => setResolving(false)}
        onResolve={async (resolution) => {
          if (!detail) return;
          const ok = await run(() => ticket.resolve(resolution));
          if (ok) setResolving(false);
        }}
      />

      <ReopenModal
        open={reopening && detail !== null}
        busy={busy}
        failure={failure}
        onClose={() => setReopening(false)}
        onReopen={async (reason) => {
          if (!detail) return;
          const ok = await run(() => ticket.reopen(reason));
          if (ok) setReopening(false);
        }}
      />
    </>
  );
}

/* -------------------------------------------------------------------- triage */

/**
 * The two things triage changes: how urgent it is, and whose desk it is on.
 *
 * Its own component so the employee directory is fetched **only** for somebody
 * who can hand a ticket over. A staff member reading their own request has no
 * business calling the directory endpoint, and a request that would come back
 * 403 is a request not worth making.
 */
function TriageRow({
  priority,
  assigneeId,
  busy,
  onPriority,
  onAssign,
}: {
  priority: TicketPriority;
  assigneeId: string | null;
  busy: boolean;
  onPriority: (priority: TicketPriority) => void;
  onAssign: (assigneeId: string | null) => void;
}) {
  const { employees } = useEmployeeDirectory({ pageSize: 200 });

  return (
    <div className="grid gap-4 sm:grid-cols-[1fr_2fr]">
      <Field label="Urgency">
        <Select
          value={priority}
          disabled={busy}
          onChange={(event) => {
            const value = event.target.value as TicketPriority;
            onPriority(value);
          }}
        >
          <option value="HIGH">{PRIORITY.HIGH.label}</option>
          <option value="NORMAL">{PRIORITY.NORMAL.label}</option>
          <option value="LOW">{PRIORITY.LOW.label}</option>
        </Select>
      </Field>
      <Field label="Who has it">
        <Select
          value={assigneeId ?? ""}
          disabled={busy}
          onChange={(event) => {
            const value = event.target.value;
            onAssign(value === "" ? null : value);
          }}
        >
          <option value="">Nobody (back in the queue)</option>
          {employees.map((employee) => (
            <option key={employee.id} value={employee.id}>
              {employee.firstName} {employee.lastName}
            </option>
          ))}
        </Select>
      </Field>
    </div>
  );
}

/* ------------------------------------------------------------------ a message */

function Message({
  authorName,
  body,
  at,
  internal,
}: {
  authorName: string;
  body: string;
  at: string;
  internal: boolean;
}) {
  const timeZone = useOrgTimezone();
  return (
    <article className="py-4">
      <div className="mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-body-sm font-medium text-ink">{authorName}</span>
        {/* The company's clock, not the reader's: a request is something
            somebody may need to point back to ("we told them at 14:32"). */}
        <span className="text-body-sm text-muted">
          {formatDateTimeShort(at, timeZone)}
        </span>
        {internal && <InternalMark />}
      </div>
      <p className="whitespace-pre-wrap text-body-sm leading-relaxed text-body">
        {body}
      </p>
    </article>
  );
}

/* ----------------------------------------------------------------- composing */

/**
 * One box, two verbs.
 *
 * The internal-note switch only appears for somebody the API is already showing
 * notes to. Offering it to a requester would be a control that fails on press,
 * and the API refuses `internal: true` from them on the way in — not merely
 * filtered on the way out.
 *
 * When the switch is on, the label that will sit on the saved note is shown
 * before it is written, so nobody discovers what "internal" meant afterwards.
 */
function Composer({
  canLeaveNote,
  mode,
  onMode,
  draft,
  onDraft,
  busy,
  onSend,
}: {
  canLeaveNote: boolean;
  mode: "reply" | "note";
  onMode: (mode: "reply" | "note") => void;
  draft: string;
  onDraft: (value: string) => void;
  busy: boolean;
  onSend: () => Promise<void>;
}) {
  const note = canLeaveNote && mode === "note";

  return (
    <div className="flex flex-col gap-3">
      {canLeaveNote && (
        <SegmentedControl
          label="Who this goes to"
          options={[
            { value: "reply", label: "Reply to them" },
            { value: "note", label: "Internal note" },
          ]}
          value={mode}
          onChange={onMode}
        />
      )}

      <Field
        label={note ? "Note for staff" : "Your reply"}
        hideLabel
        {...(note ? { help: INTERNAL_LABEL } : {})}
      >
        <Textarea
          value={draft}
          rows={3}
          placeholder={
            note
              ? "Only staff who handle requests see this."
              : "Type your reply."
          }
          onChange={(event) => {
            const value = event.target.value;
            onDraft(value);
          }}
        />
      </Field>

      <div className="flex justify-end">
        <Button
          variant="outline"
          disabled={busy || draft.trim().length === 0}
          onClick={() => void onSend()}
        >
          {note ? "Save note" : "Send reply"}
        </Button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------- resolving */

function ResolveModal({
  open,
  busy,
  failure,
  onClose,
  onResolve,
}: {
  open: boolean;
  busy: boolean;
  failure: React.ReactNode;
  onClose: () => void;
  onResolve: (resolution: string) => Promise<void>;
}) {
  const [resolution, setResolution] = useState("");
  const ready = resolution.trim().length >= 5;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Mark as sorted"
      size="md"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="accent"
            disabled={!ready}
            loading={busy}
            onClick={() => void onResolve(resolution.trim())}
          >
            Mark as sorted
          </Button>
        </div>
      }
    >
      <Field label="What did you do?" required help="They will read this.">
        <Textarea
          value={resolution}
          autoFocus
          rows={4}
          placeholder="Reissued the July payslip. It is on your payslips page now."
          onChange={(event) => {
            const value = event.target.value;
            setResolution(value);
          }}
        />
      </Field>
      {failure && <div className="mt-4">{failure}</div>}
    </Modal>
  );
}

function ReopenModal({
  open,
  busy,
  failure,
  onClose,
  onReopen,
}: {
  open: boolean;
  busy: boolean;
  failure: React.ReactNode;
  onClose: () => void;
  onReopen: (reason?: string) => Promise<void>;
}) {
  const [reason, setReason] = useState("");

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Not fixed"
      size="md"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="accent"
            loading={busy}
            onClick={() => {
              const trimmed = reason.trim();
              void onReopen(trimmed.length >= 5 ? trimmed : undefined);
            }}
          >
            Open it again
          </Button>
        </div>
      }
    >
      <Field label="What is still wrong?" optional>
        <Textarea
          value={reason}
          autoFocus
          rows={3}
          placeholder="The payslip is there but the figure is still the old one."
          onChange={(event) => {
            const value = event.target.value;
            setReason(value);
          }}
        />
      </Field>
      {failure && <div className="mt-4">{failure}</div>}
    </Modal>
  );
}

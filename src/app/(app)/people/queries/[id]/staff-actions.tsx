"use client";

import { useState } from "react";
import {
  Archive,
  CalendarClock,
  FilePlus2,
  PencilLine,
  Printer,
  Undo2,
  UserRound,
} from "lucide-react";
import {
  ConfirmDialog,
  Field,
  FieldRow,
  Input,
  RowActions,
  Textarea,
  useToast,
} from "@/components/ui";
import {
  QUERY_DATE_MAX,
  QUERY_DATE_MIN,
  QUERY_LIMITS,
  type ApiQueryDetail,
} from "@/lib/api/queries";
import { counter } from "@/lib/queries/draft";
import { useQueryActions } from "@/lib/store/queries";
import { useOrgTimezone } from "@/lib/store/session";
import {
  formatDateTime,
  instantFromWall,
  wallClockIn,
  zoneLabel,
} from "@/lib/time";
import { actionMessage } from "@/lib/use-action";
import { useOpenSession } from "@/lib/use-open-session";
import { AskForDocumentDialog } from "./documents-asked";

/**
 * What a worker of queries can do to one besides the next step: print it, ask for a document, move
 * the reply-by time, archive it, withdraw it, and open the person's record. One menu in the page
 * header ("More for this query"), and only the acts that apply are in it (an act that can only be refused is absent, not greyed). Withdrawing is the
 * one that cannot be undone, so it is last and apart.
 *
 * Every item is drawn from `can`, which is computed by the rules the guards enforce, so none is
 * offered that the server will refuse. A refusal that still arrives (the state moved between the
 * page and the press) is the server's own sentence, shown in the dialog with what was typed.
 */
export function StaffActions({
  detail,
  publish,
  refresh,
  onEnterReply,
}: {
  detail: ApiQueryDetail;
  publish: (detail: ApiQueryDetail) => void;
  refresh: () => Promise<void>;
  /** Set only while a paper reply can be entered and is not already the page's own button. */
  onEnterReply?: () => void;
}) {
  const toast = useToast();
  const actions = useQueryActions();
  const [extending, setExtending] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [askingFor, setAskingFor] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const { can } = detail;
  const issued = detail.status !== "DRAFT";

  async function archive() {
    setBusy(true);
    setProblem(null);
    try {
      publish(await actions.archive(detail.id));
      setArchiving(false);
      toast.push({ tone: "info", title: "Archived" });
    } catch (error) {
      setProblem(actionMessage(error, "the query"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <RowActions
        label="More for this query"
        items={[
          {
            label: "Enter their reply from paper",
            icon: <PencilLine />,
            available: onEnterReply !== undefined,
            onSelect: () => onEnterReply?.(),
          },
          {
            label: "Print the letter",
            icon: <Printer />,
            available: issued,
            onSelect: () => window.print(),
          },
          {
            label: "Ask for a document",
            icon: <FilePlus2 />,
            available: can.askForDocument,
            onSelect: () => setAskingFor(true),
          },
          {
            label: "Extend the reply-by time",
            icon: <CalendarClock />,
            available: can.extend,
            onSelect: () => setExtending(true),
          },
          {
            label: "Open their record",
            icon: <UserRound />,
            href: `/people/${detail.subject.id}`,
          },
          {
            label: "Archive",
            icon: <Archive />,
            available: can.archive,
            onSelect: () => setArchiving(true),
          },
          {
            label: "Withdraw",
            icon: <Undo2 />,
            tone: "danger",
            available: can.withdraw,
            onSelect: () => setWithdrawing(true),
          },
        ]}
      />
      <ExtendDialog
        open={extending}
        onClose={() => setExtending(false)}
        detail={detail}
        publish={publish}
      />
      <WithdrawDialog
        open={withdrawing}
        onClose={() => setWithdrawing(false)}
        detail={detail}
        publish={publish}
      />
      {can.askForDocument && (
        <AskForDocumentDialog
          open={askingFor}
          queryId={detail.id}
          subjectName={detail.subject.name}
          onClose={() => setAskingFor(false)}
          onAsked={refresh}
        />
      )}
      <ConfirmDialog
        open={archiving}
        onClose={() => {
          if (busy) return;
          setArchiving(false);
          setProblem(null);
        }}
        onConfirm={() => void archive()}
        title="Archive this query?"
        body="It leaves the All queries list. Nothing is deleted, and an archived query can still be found with Show archived."
        notice={problem}
        confirmLabel="Archive it"
        cancelLabel="Not yet"
        tone="primary"
        loading={busy}
      />
    </>
  );
}

function ExtendDialog(props: {
  open: boolean;
  onClose: () => void;
  detail: ApiQueryDetail;
  publish: (detail: ApiQueryDetail) => void;
}) {
  const session = useOpenSession(props.open, props.detail.id);
  return <ExtendForm key={session} {...props} />;
}

function ExtendForm({
  open,
  onClose,
  detail,
  publish,
}: {
  open: boolean;
  onClose: () => void;
  detail: ApiQueryDetail;
  publish: (detail: ApiQueryDetail) => void;
}) {
  const actions = useQueryActions();
  const timeZone = useOrgTimezone();
  const current = wallClockIn(detail.replyBy, timeZone);

  const [day, setDay] = useState(current?.day ?? "");
  const [time, setTime] = useState(current?.time ?? "");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const instant = instantFromWall(day, time, timeZone);
  const later =
    instant !== null &&
    detail.replyBy !== null &&
    new Date(instant).getTime() > new Date(detail.replyBy).getTime();
  const reasonText = reason.trim();
  const ready =
    later &&
    reasonText.length >= QUERY_LIMITS.extendReason.min &&
    reasonText.length <= QUERY_LIMITS.extendReason.max;

  function close() {
    if (!busy) onClose();
  }

  async function extend() {
    if (!instant) return;
    setBusy(true);
    setProblem(null);
    try {
      publish(
        await actions.extend(detail.id, {
          replyBy: instant,
          reason: reasonText,
        }),
      );
      onClose();
    } catch (error) {
      setProblem(actionMessage(error, "the new time"));
      setBusy(false);
    }
  }

  return (
    <ConfirmDialog
      open={open}
      onClose={close}
      onConfirm={() => void extend()}
      title="Extend the reply-by time"
      confirmLabel="Extend it"
      cancelLabel="Cancel"
      tone="primary"
      confirmDisabled={!ready}
      loading={busy}
      notice={problem}
      body={
        <div className="flex flex-col gap-4">
          {detail.replyBy && (
            <p>
              Now {formatDateTime(detail.replyBy, timeZone)}. It can only be
              moved later, and the person is told the new time and why.
            </p>
          )}
          <FieldRow>
            <Field
              label="New date"
              required
              help={`In ${zoneLabel(timeZone)}.`}
            >
              <Input
                type="date"
                min={QUERY_DATE_MIN}
                max={QUERY_DATE_MAX}
                value={day}
                onChange={(event) => setDay(event.target.value)}
              />
            </Field>
            <Field label="New time" required>
              <Input
                type="time"
                value={time}
                onChange={(event) => setTime(event.target.value)}
              />
            </Field>
          </FieldRow>
          {instant !== null && !later && (
            <p className="text-muted">
              That is not later than the current reply-by time.
            </p>
          )}
          <Field label="Reason" required help="The person is told this.">
            <Textarea
              rows={3}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
            {counter(reason, QUERY_LIMITS.extendReason.max, 400) && (
              <span className="text-meta text-muted">
                {counter(reason, QUERY_LIMITS.extendReason.max, 400)}
              </span>
            )}
          </Field>
        </div>
      }
    />
  );
}

function WithdrawDialog(props: {
  open: boolean;
  onClose: () => void;
  detail: ApiQueryDetail;
  publish: (detail: ApiQueryDetail) => void;
}) {
  const session = useOpenSession(props.open, props.detail.id);
  return <WithdrawForm key={session} {...props} />;
}

function WithdrawForm({
  open,
  onClose,
  detail,
  publish,
}: {
  open: boolean;
  onClose: () => void;
  detail: ApiQueryDetail;
  publish: (detail: ApiQueryDetail) => void;
}) {
  const actions = useQueryActions();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const text = reason.trim();
  const ready =
    text.length >= QUERY_LIMITS.withdrawReason.min &&
    text.length <= QUERY_LIMITS.withdrawReason.max;

  function close() {
    if (!busy) onClose();
  }

  async function withdraw() {
    setBusy(true);
    setProblem(null);
    try {
      publish(await actions.withdraw(detail.id, { reason: text }));
      onClose();
    } catch (error) {
      setProblem(actionMessage(error, "the query"));
      setBusy(false);
    }
  }

  const served = detail.status !== "DRAFT";

  return (
    <ConfirmDialog
      open={open}
      onClose={close}
      onConfirm={() => void withdraw()}
      title="Withdraw this query?"
      confirmLabel="Withdraw it"
      cancelLabel="Cancel"
      confirmDisabled={!ready}
      loading={busy}
      notice={problem}
      body={
        <div className="flex flex-col gap-4">
          <p>
            {served
              ? "It stays on the record as withdrawn, with your reason, and the person is told that something has been recorded on it."
              : "A draft that is withdrawn stays on the record as withdrawn. Nobody was told about it."}{" "}
            Nothing is deleted.
          </p>
          <Field label="Reason" required>
            <Textarea
              rows={3}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </Field>
        </div>
      }
    />
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { QueryRow, QueryRows } from "@/components/queries/list-row";
import { QuerySection } from "@/components/queries/section";
import {
  Button,
  ConfirmDialog,
  Field,
  FileField,
  IconButton,
  Input,
  Modal,
  Textarea,
  useToast,
} from "@/components/ui";
import {
  ONCE_SENT,
  QUERY_LIMITS,
  type ApiQueryDetail,
} from "@/lib/api/queries";
import type { InlineFile } from "@/lib/api/uploads";
import { counter } from "@/lib/queries/draft";
import { dayLabel } from "@/lib/store/conduct";
import { useQueryActions } from "@/lib/store/queries";
import { useOrgTimezone } from "@/lib/store/session";
import { formatDateTime } from "@/lib/time";
import { actionMessage } from "@/lib/use-action";
import { Typed } from "./letter-view";
import { QUERY_FILE_ACCEPT, QueryFiles } from "./query-files";

/**
 * The reply: the person's one written answer, frozen when it is sent.
 *
 * ## One reply, and nothing edits it afterwards
 *
 * There is no route that changes a sent reply, so the sentence that matters (*Once sent, a reply
 * cannot be changed.*) is **on the page beside the Send button**, and is said once: not again in
 * the confirmation. Until it is sent the box is a draft only the person can read: staff are never
 * shown an unsent reply, and nothing here guesses at one.
 *
 * ## A late reply is a reply
 *
 * It is accepted and labelled by the server (`replyStateLabel`). This section shows that sentence
 * and adds nothing: a late reply is never marked down, and a missing one is never described as a
 * refusal.
 */
export function ReplyCard({
  detail,
  isSubject,
  publish,
  refresh,
}: {
  detail: ApiQueryDetail;
  isSubject: boolean;
  publish: (detail: ApiQueryDetail) => void;
  refresh: () => Promise<void>;
}) {
  const reply = detail.reply;
  if (detail.status === "DRAFT") return null;
  if (reply?.sent === true)
    return (
      <SentReply detail={detail} isSubject={isSubject} refresh={refresh} />
    );
  if (isSubject && detail.can.reply)
    return (
      <ReplyForm
        key={detail.id}
        detail={detail}
        publish={publish}
        refresh={refresh}
      />
    );
  /* Nothing to say about a reply that has not been sent: the rail has it, in the API's words. */
  return null;
}

/**
 * Where a replied query is opened: the list links to `#reply`.
 *
 * The page reads the query before it draws anything, so the browser has nothing to scroll to when
 * it looks for the address. The scroll happens here, once, and only if the address asked for it.
 */
function SentReply({
  detail,
  isSubject,
  refresh,
}: {
  detail: ApiQueryDetail;
  isSubject: boolean;
  refresh: () => Promise<void>;
}) {
  const ref = useRef<HTMLElement>(null);
  const timeZone = useOrgTimezone();
  useEffect(() => {
    if (window.location.hash === "#reply") {
      ref.current?.scrollIntoView({ block: "start" });
    }
  }, []);

  const reply = detail.reply;
  if (!reply) return null;
  const files = detail.files.filter((file) => file.role === "REPLY");
  return (
    <QuerySection
      id="reply"
      ref={ref}
      title={isSubject ? "Your reply" : "Their reply"}
      info="A sent reply is kept as it was written. It cannot be changed."
      description={
        reply.source === "FROM_PAPER"
          ? `Entered from paper${reply.enteredByName ? ` by ${reply.enteredByName}` : ""}${reply.receivedOn ? `, signed copy received on ${dayLabel(reply.receivedOn)}` : ""}.`
          : reply.sentAt
            ? `Sent in ApproveHR on ${formatDateTime(reply.sentAt, timeZone)}.`
            : "Sent in ApproveHR."
      }
    >
      <Typed>{reply.body}</Typed>
      {files.length > 0 && (
        <QueryFiles
          queryId={detail.id}
          role="REPLY"
          files={files}
          canAdd={false}
          canRemove={false}
          onChanged={refresh}
        />
      )}
    </QuerySection>
  );
}

function ReplyForm({
  detail,
  publish,
  refresh,
}: {
  detail: ApiQueryDetail;
  publish: (detail: ApiQueryDetail) => void;
  refresh: () => Promise<void>;
}) {
  const toast = useToast();
  const actions = useQueryActions();
  const box = useRef<HTMLDivElement>(null);
  const [saved, setSaved] = useState(detail.reply?.body ?? "");
  const [body, setBody] = useState(detail.reply?.body ?? "");
  const [busy, setBusy] = useState<"save" | "send" | null>(null);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const trimmed = body.trim();
  const dirty = trimmed !== saved.trim();
  const over = trimmed.length > QUERY_LIMITS.reply.max;
  const files = detail.files.filter((file) => file.role === "REPLY");
  const count = counter(body, QUERY_LIMITS.reply.max, 8000);

  async function save(): Promise<boolean> {
    if (!dirty) return true;
    try {
      const next = await actions.saveReply(detail.id, trimmed);
      publish(next);
      setSaved(next.reply?.body ?? trimmed);
      return true;
    } catch (error) {
      setProblem(actionMessage(error, "your reply"));
      return false;
    }
  }

  async function saveDraft() {
    setBusy("save");
    setProblem(null);
    if (await save()) toast.push({ tone: "success", title: "Draft saved" });
    setBusy(null);
  }

  async function send() {
    setBusy("send");
    setProblem(null);
    try {
      if (!(await save())) {
        setAsking(false);
        return;
      }
      const next = await actions.sendReply(detail.id);
      publish(next);
      setAsking(false);
      toast.push({ tone: "success", title: "Your reply was sent" });
    } catch (error) {
      setProblem(actionMessage(error, "your reply"));
      setAsking(false);
    } finally {
      setBusy(null);
    }
  }

  return (
    <QuerySection
      id="reply"
      title="Your reply"
      description="Write it in your own words. Until you send it, only you can read it."
    >
      <div ref={box} className="flex flex-col gap-5">
        <div className="flex flex-col gap-1">
          <Textarea
            id="your-reply"
            aria-label="Your reply"
            rows={9}
            value={body}
            onChange={(event) => setBody(event.target.value)}
          />
          {count && (
            <span
              className={
                over ? "text-meta text-danger-text" : "text-meta text-muted"
              }
            >
              {count}
            </span>
          )}
        </div>
        <QueryFiles
          queryId={detail.id}
          role="REPLY"
          files={files}
          canAdd
          canRemove
          onChanged={refresh}
          addLabel="Files to go with it"
        />
        <div className="flex flex-col gap-3">
          <p className="text-body-sm text-body">{ONCE_SENT}</p>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="accent"
              disabled={over || busy !== null}
              onClick={() => {
                /* With nothing written yet, the way on is the box. */
                if (trimmed === "")
                  box.current?.querySelector("textarea")?.focus();
                else setAsking(true);
              }}
            >
              Send your reply
            </Button>
            <Button
              variant="ghost"
              onClick={() => void saveDraft()}
              disabled={!dirty || trimmed === "" || over || busy !== null}
              loading={busy === "save"}
            >
              Save as a draft
            </Button>
          </div>
          {problem && (
            <p role="alert" className="text-body-sm text-ink">
              {problem}
            </p>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={asking}
        onClose={() => {
          if (busy !== "send") setAsking(false);
        }}
        onConfirm={() => void send()}
        title="Send your reply?"
        body="A late reply is still accepted. If you need more time, ask the person who issued the letter to extend the reply-by time."
        confirmLabel="Send it"
        cancelLabel="Keep editing"
        tone="primary"
        loading={busy === "send"}
      />
    </QuerySection>
  );
}

const PAPER_FILES = 5;

/**
 * A person with no sign-in replies on paper.
 *
 * Staff type the words from the signed copy and attach the scan, then read it back against the
 * copy before it is kept. The record says who entered it and that it came from paper, and the
 * server refuses it for anybody who has a sign-in: nobody replies in ApproveHR in somebody else's
 * name (`can.enterPaperReply` already says so).
 *
 * What was typed stays when the dialog is closed; the screen keys this by the query's id.
 */
export function PaperReplyDialog({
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
  const [body, setBody] = useState("");
  const [receivedOn, setReceivedOn] = useState("");
  const [files, setFiles] = useState<InlineFile[]>([]);
  const [reading, setReading] = useState(false);
  const [fileBox, setFileBox] = useState(0);
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const trimmed = body.trim();
  const ready =
    trimmed !== "" &&
    trimmed.length <= QUERY_LIMITS.reply.max &&
    receivedOn !== "" &&
    !reading;

  function close() {
    if (busy) return;
    setChecking(false);
    onClose();
  }

  async function enter() {
    setBusy(true);
    setProblem(null);
    try {
      const next = await actions.replyFromPaper(detail.id, {
        body: trimmed,
        receivedOn,
        files: files.map((file) => ({
          filename: file.filename,
          contentBase64: file.contentBase64,
        })),
      });
      publish(next);
      setChecking(false);
      onClose();
    } catch (error) {
      setProblem(actionMessage(error, "the reply"));
    } finally {
      setBusy(false);
    }
  }

  const names = files.length > 0 && (
    <QueryRows label="Files">
      {files.map((file, index) => (
        <QueryRow
          key={`${file.filename}-${String(index)}`}
          lead={file.filename}
          trailing={
            checking ? undefined : (
              <IconButton
                label={`Remove ${file.filename}`}
                onClick={() =>
                  setFiles((current) => current.filter((each) => each !== file))
                }
              >
                <X aria-hidden="true" className="size-4" />
              </IconButton>
            )
          }
        />
      ))}
    </QueryRows>
  );

  return (
    <Modal
      open={open}
      onClose={close}
      title={
        checking
          ? "Check it against the signed copy"
          : "Enter a reply from paper"
      }
      footer={
        checking ? (
          <>
            <Button
              variant="ghost"
              onClick={() => setChecking(false)}
              disabled={busy}
            >
              Keep editing
            </Button>
            <Button
              variant="accent"
              onClick={() => void enter()}
              loading={busy}
            >
              Enter it
            </Button>
          </>
        ) : (
          <>
            <Button variant="ghost" onClick={close}>
              Cancel
            </Button>
            <Button
              variant="accent"
              onClick={() => setChecking(true)}
              disabled={!ready}
            >
              Continue
            </Button>
          </>
        )
      }
    >
      {checking ? (
        <div className="flex flex-col gap-4">
          <Typed>{trimmed}</Typed>
          <p className="text-body-sm text-muted">
            Signed copy received on {dayLabel(receivedOn)}
          </p>
          {names}
          <p className="text-body-sm text-body">
            Once entered, the reply cannot be changed. The record says it came
            from paper and who entered it.
          </p>
          {problem && (
            <p role="alert" className="text-body-sm text-ink">
              {problem}
            </p>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <Field label="What the signed copy says" required>
            <Textarea
              rows={8}
              value={body}
              onChange={(event) => setBody(event.target.value)}
            />
          </Field>
          {counter(body, QUERY_LIMITS.reply.max, 8000) && (
            <p className="-mt-2 text-meta text-muted">
              {counter(body, QUERY_LIMITS.reply.max, 8000)}
            </p>
          )}
          <Field label="Signed copy received on" required>
            <Input
              type="date"
              value={receivedOn}
              onChange={(event) => setReceivedOn(event.target.value)}
            />
          </Field>
          {names}
          {files.length < PAPER_FILES && (
            <FileField
              key={fileBox}
              label="Signed scan"
              help="A PDF, a photo or a Word file, up to 10 MB. Up to five files."
              accept={QUERY_FILE_ACCEPT}
              maxBytes={QUERY_LIMITS.fileBytes}
              onAttached={(file) => {
                if (!file) return;
                setFiles((current) => [...current, file]);
                setFileBox((n) => n + 1);
              }}
              onBusyChange={setReading}
            />
          )}
        </div>
      )}
    </Modal>
  );
}

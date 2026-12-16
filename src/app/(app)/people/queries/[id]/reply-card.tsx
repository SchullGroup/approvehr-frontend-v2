"use client";

import { useEffect, useRef, useState, type ComponentProps } from "react";
import { QuerySection } from "@/components/queries/section";
import {
  Button,
  ConfirmDialog,
  Field,
  FieldRow,
  FileField,
  Input,
  Textarea,
  useToast,
} from "@/components/ui";
import { QUERY_LIMITS, type ApiQueryDetail } from "@/lib/api/queries";
import type { InlineFile } from "@/lib/api/uploads";
import { counter } from "@/lib/queries/draft";
import { dayLabel } from "@/lib/store/conduct";
import { useQueryActions } from "@/lib/store/queries";
import { useOrgTimezone } from "@/lib/store/session";
import { formatDateTime } from "@/lib/time";
import { actionMessage } from "@/lib/use-action";
import { Typed } from "./letter-view";
import { focusFirst, useStepHandle } from "./step";
import { QUERY_FILE_ACCEPT, QueryFiles } from "./query-files";

/**
 * The reply: the person's one written answer, frozen when it is sent.
 *
 * ## One reply, and nothing edits it afterwards
 *
 * There is no route that changes a sent reply, so the sentence that matters (*Once sent, a reply
 * cannot be changed.*) is **on the page beside the Send button**, in the next-step card, and is said
 * once: not in this section and not again in the confirmation. Until it is sent the box is a draft
 * only the person can read: staff are never shown an unsent reply, and nothing here guesses at one.
 *
 * ## A late reply is a reply
 *
 * It is accepted and labelled by the server (`replyStateLabel`). This section shows that sentence
 * and adds nothing: a late reply is never marked down, and a missing one is never described as a
 * refusal.
 *
 * ## A person with no sign-in replies on paper
 *
 * Staff type the words from the signed copy and attach the scan. The record says who entered it and
 * that it came from paper, and the server refuses it for anybody who has a sign-in: nobody replies
 * in ApproveHR in somebody else's name (`can.enterPaperReply` already says so).
 *
 * ## The button is not here
 *
 * The one primary button of the page is in the next-step card at the top (`step.tsx`): a form that
 * owns the step registers what pressing it does. A form that does not own it (a decider who could
 * also enter a paper reply) keeps a quiet button of its own.
 */
export function ReplyCard({
  detail,
  isSubject,
  publish,
  refresh,
  ownsStep,
}: {
  detail: ApiQueryDetail;
  isSubject: boolean;
  publish: (detail: ApiQueryDetail) => void;
  refresh: () => Promise<void>;
  /** Whether this form's action is the page's next step (the primary button). */
  ownsStep: boolean;
}) {
  const reply = detail.reply;
  const timeZone = useOrgTimezone();

  if (detail.status === "DRAFT") return null;

  const sent = reply?.sent === true;
  const replyFiles = detail.files.filter((file) => file.role === "REPLY");

  if (sent && reply) {
    return (
      <SentReplySection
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
        {replyFiles.length > 0 && (
          <QueryFiles
            queryId={detail.id}
            role="REPLY"
            files={replyFiles}
            canAdd={false}
            canRemove={false}
            onChanged={refresh}
          />
        )}
        {/* The API's own sentence for how it stands against the reply-by time. */}
        {detail.replyStateLabel && (
          <p className="text-meta text-muted">{detail.replyStateLabel}</p>
        )}
      </SentReplySection>
    );
  }

  if (isSubject && detail.can.reply) {
    return (
      <ReplyForm
        key={detail.id}
        detail={detail}
        publish={publish}
        refresh={refresh}
        ownsStep={ownsStep}
      />
    );
  }

  if (!isSubject && detail.can.enterPaperReply) {
    return (
      <PaperReplyForm
        key={detail.id}
        detail={detail}
        publish={publish}
        ownsStep={ownsStep}
      />
    );
  }

  /* Nothing to say about a reply that has not been sent, beyond the fact. The clock is in the
     status strip, in the API's words. */
  if (isSubject) return null;
  return (
    <QuerySection title="Their reply">
      <p className="text-body-sm text-muted">No reply has been sent yet.</p>
    </QuerySection>
  );
}

/**
 * Where the register's "Read the reply" lands.
 *
 * The page reads the query before it draws anything, so a plain `#reply` in the address has nothing
 * to scroll to when the browser looks for it. The scroll happens here, once, when the sent reply is
 * actually on the page, and only if the address asked for it.
 */
function SentReplySection(
  props: Omit<ComponentProps<typeof QuerySection>, "id" | "ref">,
) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (window.location.hash === "#reply") {
      ref.current?.scrollIntoView({ block: "start" });
    }
  }, []);
  return <QuerySection {...props} id="reply" ref={ref} />;
}

function ReplyForm({
  detail,
  publish,
  refresh,
  ownsStep,
}: {
  detail: ApiQueryDetail;
  publish: (detail: ApiQueryDetail) => void;
  refresh: () => Promise<void>;
  ownsStep: boolean;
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
  const replyFiles = detail.files.filter((file) => file.role === "REPLY");
  const count = counter(body, QUERY_LIMITS.reply.max, 8000);
  const ready = trimmed !== "" && !over;

  useStepHandle(
    ownsStep
      ? {
          press: () => {
            if (ready && busy === null) setAsking(true);
            else focusFirst(box.current);
          },
        }
      : null,
  );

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
      title="Your reply"
      description="Write it in your own words. Until you send it, only you can read it."
    >
      <div ref={box} className="flex flex-col gap-4">
        {problem && (
          <p role="alert" className="text-body-sm text-danger-text">
            {problem}
          </p>
        )}
        <Field label="Your reply" required>
          <Textarea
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
        </Field>

        <div className="flex flex-col gap-2">
          <p className="text-body-sm font-medium text-ink">
            Files to go with it
          </p>
          <QueryFiles
            queryId={detail.id}
            role="REPLY"
            files={replyFiles}
            canAdd
            canRemove
            onChanged={refresh}
            addLabel="Attach a file to your reply"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="secondary"
            onClick={() => void saveDraft()}
            disabled={!dirty || trimmed === "" || over || busy !== null}
            loading={busy === "save"}
          >
            Save as a draft
          </Button>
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

function PaperReplyForm({
  detail,
  publish,
  ownsStep,
}: {
  detail: ApiQueryDetail;
  publish: (detail: ApiQueryDetail) => void;
  ownsStep: boolean;
}) {
  const toast = useToast();
  const actions = useQueryActions();
  const box = useRef<HTMLDivElement>(null);
  const [body, setBody] = useState("");
  const [receivedOn, setReceivedOn] = useState("");
  const [files, setFiles] = useState<InlineFile[]>([]);
  const [picked, setPicked] = useState<InlineFile | null>(null);
  const [reading, setReading] = useState(false);
  const [fileBox, setFileBox] = useState(0);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const trimmed = body.trim();
  const ready =
    trimmed !== "" &&
    trimmed.length <= QUERY_LIMITS.reply.max &&
    receivedOn !== "";

  useStepHandle(
    ownsStep
      ? {
          press: () => {
            if (ready && !busy) setAsking(true);
            else focusFirst(box.current);
          },
        }
      : null,
  );

  async function send() {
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
      setAsking(false);
      toast.push({ tone: "success", title: "Reply entered from paper" });
    } catch (error) {
      setProblem(actionMessage(error, "the reply"));
      setAsking(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <QuerySection
      title="Enter a reply from paper"
      description="This person has no sign-in, so they cannot reply here. Type what the signed copy says and attach the scan."
    >
      <div ref={box} className="flex flex-col gap-4">
        {problem && (
          <p role="alert" className="text-body-sm text-danger-text">
            {problem}
          </p>
        )}
        <Field label="What the signed copy says" required>
          <Textarea
            rows={8}
            value={body}
            onChange={(event) => setBody(event.target.value)}
          />
        </Field>
        <FieldRow>
          <Field label="Signed copy received on" required>
            <Input
              type="date"
              value={receivedOn}
              onChange={(event) => setReceivedOn(event.target.value)}
            />
          </Field>
        </FieldRow>

        <div className="flex flex-col gap-2">
          {files.length > 0 && (
            <ul className="flex flex-col gap-1 text-body-sm text-ink">
              {files.map((file, index) => (
                <li key={`${file.filename}-${String(index)}`}>
                  {file.filename}
                </li>
              ))}
            </ul>
          )}
          {files.length < 5 && (
            <>
              <FileField
                key={fileBox}
                label="Signed scan"
                help="A PDF, a photo or a Word file, up to 10 MB. Up to five files."
                accept={QUERY_FILE_ACCEPT}
                maxBytes={QUERY_LIMITS.fileBytes}
                onAttached={setPicked}
                onBusyChange={setReading}
              />
              <div>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={!picked || reading}
                  onClick={() => {
                    if (!picked) return;
                    setFiles((current) => [...current, picked]);
                    setPicked(null);
                    setFileBox((n) => n + 1);
                  }}
                >
                  Add it to the reply
                </Button>
              </div>
            </>
          )}
        </div>

        {!ownsStep && (
          <div>
            <Button
              variant="secondary"
              onClick={() => setAsking(true)}
              disabled={!ready || busy}
            >
              Enter the reply
            </Button>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={asking}
        onClose={() => {
          if (!busy) setAsking(false);
        }}
        onConfirm={() => void send()}
        title="Enter this reply from paper?"
        body="Check it against the signed copy."
        confirmLabel="Enter it"
        cancelLabel="Keep editing"
        tone="primary"
        loading={busy}
      />
    </QuerySection>
  );
}

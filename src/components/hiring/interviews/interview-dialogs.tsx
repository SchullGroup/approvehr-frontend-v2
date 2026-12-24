"use client";

import { useState } from "react";
import {
  Button,
  Callout,
  Field,
  Modal,
  Switch,
  Textarea,
} from "@/components/ui";
import { PeopleEditor, type Person } from "@/components/hiring/people-editor";
import { ApiError } from "@/lib/api/client";
import {
  INTERVIEW_KIND_LABEL,
  type InterviewKind,
} from "@/lib/api/recruitment";
import type { EmailReadiness } from "@/lib/hiring/comms/model";
import { splitSeats } from "@/lib/hiring/comms/seats";
import { whyNotSent } from "@/lib/hiring/comms/why-not-sent";
import type { CalendarFile } from "@/lib/hiring/interviews/gateway";
import type {
  CancelInput,
  ChangeInput,
  ChangeResult,
  InterviewView,
  InviteExplainer,
  ScheduleInput,
} from "@/lib/hiring/interviews/model";
import {
  candidateIsTold,
  describeChanges,
  outcomeLines,
  senderLine,
} from "@/lib/hiring/interviews/words";
import { replanSentence } from "@/lib/hiring/interviews/reminders";
import { formatWeekdayTime } from "@/lib/time";
import { CalendarMenu } from "./calendar-menu";
import {
  KindField,
  WhatTheyWillSee,
  WhenFields,
  WhereFields,
  draftOf,
  newDraft,
  problemsOf,
  readDraft,
  type DraftProblems,
  type InterviewDraft,
} from "./interview-form";
import { SendChoice, WhoIsTold, WhyNot } from "./send-choice";

/**
 * Booking, changing and cancelling an interview.
 *
 * Four dialogs with one shape: say what is changing, choose whether to email the message
 * about it (**nothing is emailed** unless somebody switches it on), do it, and then say
 * what the API said about each message in plain words. They never say a message went out
 * unless the API says it did; `words.ts` is the one place that decides what a status is
 * called.
 *
 * A refusal is shown where the person is looking: under the box it is about when the
 * API names one, and beside the button otherwise, with what they typed kept.
 */

/* ---------------------------------------------------------------- refusals */

type Refusal = {
  /** Sentences under boxes, keyed by what the box is. */
  fields: Partial<
    Record<"when" | "duration" | "joinUrl" | "location" | "reason", string>
  >;
  /** A sentence about the whole thing, or `null` when every message has a box. */
  general: string | null;
};

const BOX_OF: Record<string, keyof Refusal["fields"]> = {
  scheduledFor: "when",
  date: "when",
  time: "when",
  durationMins: "duration",
  duration: "duration",
  joinUrl: "joinUrl",
  joinLink: "joinUrl",
  join_url: "joinUrl",
  location: "location",
  reason: "reason",
};

/** The API's refusal, sorted onto the boxes it names. Anything else is said once. */
export function refusalOf(error: unknown): Refusal {
  if (!(error instanceof ApiError))
    return { fields: {}, general: "Something went wrong. Try again." };
  const fields: Refusal["fields"] = {};
  let unplaced = false;
  for (const detail of error.fieldErrors) {
    const box = BOX_OF[detail.field];
    if (box) fields[box] = fields[box] ?? detail.message;
    else unplaced = true;
  }
  const placed = Object.keys(fields).length > 0;
  return {
    fields,
    general: placed && !unplaced ? null : error.message,
  };
}

const kindLabel = (kind: string): string =>
  INTERVIEW_KIND_LABEL[kind as InterviewKind] ?? kind;

const firstName = (name: string): string => name.trim().split(/\s+/)[0] ?? name;

/** What the boxes say: the form's own problem first, then the API's. */
const withRefusal = (
  problems: DraftProblems,
  refusal: Refusal | null,
): DraftProblems => ({
  day: problems.day,
  time: problems.time ?? refusal?.fields.when,
  duration: problems.duration ?? refusal?.fields.duration,
  joinUrl: problems.joinUrl ?? refusal?.fields.joinUrl,
  location: refusal?.fields.location,
});

const wrong = (problems: DraftProblems): boolean =>
  Object.values(problems).some(Boolean);

/* ------------------------------------------------------------ the result view */

function Outcome({
  result,
  done,
  getFile,
}: {
  result: ChangeResult;
  done: "booked" | "updated" | "cancelled" | "invited";
  getFile: (interview: InterviewView) => Promise<CalendarFile>;
}) {
  const { outcome, interview } = result;
  /* What the change did to the reminders, once the API has said. */
  const reminders = outcome.reminders ?? null;
  const replan =
    /* No invitation went, which the line above has just said. */
    reminders?.paused?.code === "no_invitation" && reminders.planned === 0
      ? null
      : replanSentence(
          done === "updated" ? "rescheduled" : done,
          reminders,
          reminders?.paused ?? null,
        );
  return (
    <div className="flex flex-col items-start gap-3 text-body-sm text-body">
      {outcomeLines(outcome).map((line) => (
        <p key={line}>{line}</p>
      ))}
      {replan && <p>{replan}</p>}
      {done !== "cancelled" && (
        <CalendarMenu
          interview={interview}
          who="staff"
          getFile={() => getFile(interview)}
          className="mt-1"
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ schedule */

export function ScheduleInterviewDialog({
  open,
  onClose,
  onConfirm,
  getFile,
  candidateName,
  stageName,
  timeZone,
  now,
  stagePanel,
  people,
  peopleLoading,
  panelSupported,
  readiness,
  explainer,
}: {
  open: boolean;
  onClose: () => void;
  /** Rejects with the API's refusal. */
  onConfirm: (input: ScheduleInput) => Promise<ChangeResult>;
  getFile: (interview: InterviewView) => Promise<CalendarFile>;
  candidateName: string;
  /** The stage they are in: it says what kind of interview this most likely is. */
  stageName?: string | null;
  /** The company's zone: the time typed here is on this clock. */
  timeZone: string;
  /** The time right now, as an ISO instant. */
  now: string;
  /** The panel of the stage they are in, when it is an interview stage with one. */
  stagePanel: Person[] | null;
  people: Person[];
  peopleLoading: boolean;
  /** Whether this server knows about panels and emails at all. */
  panelSupported: boolean;
  readiness: EmailReadiness | null;
  explainer: InviteExplainer | null;
}) {
  const [draft, setDraft] = useState<InterviewDraft>(() => newDraft(stageName));
  /* `null` is "whoever is on the stage's panel now", which the API works out; a
     list is people somebody picked for this one interview. */
  const [chosen, setChosen] = useState<Person[] | null>(null);
  const [send, setSend] = useState(false);
  /* The candidate's reminders are on unless somebody switches them off for this one. */
  const [noCandidateReminders, setNoCandidateReminders] = useState(false);
  const [more, setMore] = useState(false);
  const [tried, setTried] = useState(false);
  const [linkTouched, setLinkTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [result, setResult] = useState<ChangeResult | null>(null);
  const [wasOpen, setWasOpen] = useState(false);

  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setDraft(newDraft(stageName));
      setChosen(null);
      setSend(false);
      setNoCandidateReminders(false);
      setMore(false);
      setTried(false);
      setLinkTouched(false);
      setBusy(false);
      setRefusal(null);
      setResult(null);
    }
  }

  const change = (part: Partial<InterviewDraft>) =>
    setDraft((was) => ({ ...was, ...part }));
  const invited = chosen ?? stagePanel ?? [];
  const first = firstName(candidateName);
  const canSend = readiness?.supported === true;
  const canGo = whyNotSent(readiness) === null;
  const problems = (asked: boolean) =>
    problemsOf(draft, timeZone, {
      tried: asked,
      linkTouched,
      now: Date.parse(now),
      booking: true,
      message: null,
    });
  const shown = problems(tried);

  async function submit() {
    setTried(true);
    setRefusal(null);
    const read = readDraft(draft, timeZone);
    if (
      wrong(problems(true)) ||
      !read.scheduledFor ||
      read.durationMins === null
    )
      return;
    setBusy(true);
    try {
      setResult(
        await onConfirm({
          kind: draft.kind,
          scheduledFor: read.scheduledFor,
          timeZone,
          durationMins: read.durationMins,
          location: read.location,
          joinUrl: read.joinUrl,
          panel: chosen ? splitSeats(chosen.map((p) => p.id)) : null,
          sendInvite: send,
          ...(send && noCandidateReminders
            ? { candidateReminders: false }
            : {}),
        }),
      );
    } catch (error) {
      setRefusal(refusalOf(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="md"
      title={result ? "Interview booked" : "Schedule an interview"}
      description={
        result
          ? `${candidateName}, ${formatWeekdayTime(result.interview.scheduledFor, result.interview.timeZone ?? timeZone)}`
          : `With ${candidateName}`
      }
      footer={
        result ? (
          <Button variant="accent" onClick={onClose}>
            Done
          </Button>
        ) : (
          <>
            <Button variant="ghost" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button
              variant="accent"
              loading={busy}
              disabled={tried && wrong(shown)}
              onClick={() => void submit()}
            >
              {send && canGo ? "Schedule and email" : "Schedule interview"}
            </Button>
          </>
        )
      }
    >
      {result ? (
        <Outcome result={result} done="booked" getFile={getFile} />
      ) : (
        <div className="flex flex-col gap-5">
          {refusal?.general && (
            <Callout tone="danger">{refusal.general}</Callout>
          )}

          <WhenFields
            draft={draft}
            onChange={change}
            problems={withRefusal(shown, refusal)}
            timeZone={timeZone}
          />

          {panelSupported && (
            <div className="flex min-w-0 flex-col gap-2">
              <p className="text-body-sm font-medium text-ink">Who runs it</p>
              <PeopleEditor
                label="Running this interview"
                empty="Nobody yet. Anybody who manages hiring can score it."
                members={invited}
                people={people}
                loading={peopleLoading}
                addPlaceholder="Add an interviewer"
                onAdd={(person) => setChosen([...invited, person])}
                onRemove={(person) =>
                  setChosen(invited.filter((p) => p.id !== person.id))
                }
              />
            </div>
          )}

          <WhereFields
            draft={draft}
            onChange={change}
            problems={withRefusal(shown, refusal)}
            onLinkLeft={() => setLinkTouched(true)}
          />

          {canSend && (
            <SendChoice
              label={`Email ${first} the invitation`}
              value={send}
              onChange={setSend}
              readiness={readiness}
              explainer={explainer}
              instead={`The interview is booked all the same, so tell ${first} yourself.`}
            >
              <WhatTheyWillSee draft={draft} timeZone={timeZone} />
            </SendChoice>
          )}

          {more && (
            <>
              <KindField draft={draft} onChange={change} />
              {canSend && send && (
                <Switch
                  label={`Remind ${first} before it`}
                  description="The interviewers' reminders are not changed."
                  checked={!noCandidateReminders}
                  disabled={busy}
                  onChange={(event) =>
                    setNoCandidateReminders(!event.currentTarget.checked)
                  }
                />
              )}
            </>
          )}
          <button
            type="button"
            aria-expanded={more}
            onClick={() => setMore((was) => !was)}
            className="self-start text-body-sm font-medium text-accent-text underline-offset-2 hover:underline"
          >
            {more ? "Less" : "More"}
          </button>
        </div>
      )}
    </Modal>
  );
}

/* ---------------------------------------------------------------- reschedule */

export function RescheduleInterviewDialog({
  open,
  interview,
  onClose,
  onConfirm,
  getFile,
  timeZone: companyZone,
  now,
  readiness,
  explainer,
}: {
  open: boolean;
  /** `null` before anything has been picked: the dialog stays mounted either way. */
  interview: InterviewView | null;
  onClose: () => void;
  /** Rejects with the API's refusal. */
  onConfirm: (input: ChangeInput) => Promise<ChangeResult>;
  getFile: (interview: InterviewView) => Promise<CalendarFile>;
  timeZone: string;
  now: string;
  readiness: EmailReadiness | null;
  explainer: InviteExplainer | null;
}) {
  /* The time is read and written on the clock the interview was booked on, which is
     the company's unless it was booked on another. */
  const timeZone = interview?.timeZone ?? companyZone;
  const [draft, setDraft] = useState<InterviewDraft>(() => newDraft());
  const [send, setSend] = useState(false);
  const [tried, setTried] = useState(false);
  const [linkTouched, setLinkTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [result, setResult] = useState<ChangeResult | null>(null);

  /* One dialog serves every interview on the record, so the form is re-seeded during
     render whenever a different one is picked or it is opened again: keyed on the id
     and the open flag, not the object, because the list is a fresh array on every
     reload and would otherwise overwrite a draft mid-edit. */
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const key = open && interview ? interview.id : null;
  if (key !== loadedFor) {
    setLoadedFor(key);
    if (interview && key) {
      setDraft(draftOf(interview, timeZone));
      setSend(false);
      setTried(false);
      setLinkTouched(false);
      setBusy(false);
      setRefusal(null);
      setResult(null);
    }
  }

  const change = (part: Partial<InterviewDraft>) =>
    setDraft((was) => ({ ...was, ...part }));
  const canGo = whyNotSent(readiness) === null;
  const read = readDraft(draft, timeZone);
  const next = interview && {
    kind: draft.kind,
    scheduledFor: read.scheduledFor ?? interview.scheduledFor,
    durationMins: read.durationMins ?? interview.durationMins,
    location: read.location,
    joinUrl: read.joinUrl,
  };
  const changes =
    interview && next
      ? describeChanges(
          interview,
          next,
          (iso) => formatWeekdayTime(iso, timeZone),
          kindLabel,
        )
      : [];
  /* A length or a time that cannot be read is a change too: pressing Save is what
     says what is wrong with it. */
  const touched =
    changes.length > 0 || !read.scheduledFor || read.durationMins === null;
  const problems = (asked: boolean) =>
    problemsOf(draft, timeZone, {
      tried: asked,
      linkTouched,
      now: Date.parse(now),
      booking:
        !!interview &&
        !!read.scheduledFor &&
        Date.parse(read.scheduledFor) !== Date.parse(interview.scheduledFor),
      message: send ? "an updated invitation" : null,
    });
  const shown = problems(tried);
  const first = firstName(interview?.candidateName ?? "");
  /* Known only where the API says what was sent: `null` is "it does not say". */
  const told = interview?.notices ? candidateIsTold(interview.notices) : null;

  async function submit() {
    setTried(true);
    setRefusal(null);
    if (!interview || !next || changes.length === 0) return;
    if (
      wrong(problems(true)) ||
      !read.scheduledFor ||
      read.durationMins === null
    )
      return;

    const input: ChangeInput = { sendUpdate: send };
    if (next.kind !== interview.kind) input.kind = next.kind;
    if (next.scheduledFor !== interview.scheduledFor)
      input.scheduledFor = next.scheduledFor;
    if (next.durationMins !== interview.durationMins)
      input.durationMins = next.durationMins;
    if (next.location !== interview.location) input.location = next.location;
    if (next.joinUrl !== interview.joinUrl) input.joinUrl = next.joinUrl;

    setBusy(true);
    try {
      setResult(await onConfirm(input));
    } catch (error) {
      setRefusal(refusalOf(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="md"
      title={result ? "Interview updated" : "Change this interview"}
      description={
        !interview
          ? undefined
          : result
            ? `${interview.candidateName}, ${formatWeekdayTime(result.interview.scheduledFor, result.interview.timeZone ?? timeZone)}`
            : `With ${interview.candidateName}`
      }
      footer={
        result ? (
          <Button variant="accent" onClick={onClose}>
            Done
          </Button>
        ) : (
          <>
            <Button variant="ghost" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button
              variant="accent"
              loading={busy}
              disabled={!interview || !touched || (tried && wrong(shown))}
              onClick={() => void submit()}
            >
              {send && canGo ? "Save and email" : "Save changes"}
            </Button>
          </>
        )
      }
    >
      {result ? (
        <Outcome result={result} done="updated" getFile={getFile} />
      ) : (
        <div className="flex flex-col gap-5">
          {refusal?.general && (
            <Callout tone="danger">{refusal.general}</Callout>
          )}

          <WhenFields
            draft={draft}
            onChange={change}
            problems={withRefusal(shown, refusal)}
            timeZone={timeZone}
          />

          <WhereFields
            draft={draft}
            onChange={change}
            problems={withRefusal(shown, refusal)}
            onLinkLeft={() => setLinkTouched(true)}
          />

          <KindField draft={draft} onChange={change} />

          {changes.length > 0 && (
            <div className="flex flex-col gap-1 border-t border-line pt-4 text-body-sm text-body">
              <p className="font-medium text-ink">What changes</p>
              <ul className="flex flex-col gap-0.5">
                {changes.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
          )}

          {readiness?.supported && changes.length > 0 && (
            <SendChoice
              label={`Email ${first} the change`}
              value={send}
              onChange={setSend}
              readiness={readiness}
              explainer={explainer}
              whileOff={
                told
                  ? `${first} keeps the old invitation until you tell them.`
                  : null
              }
              instead={`The change is saved all the same, so tell ${first} yourself.`}
            >
              {told === false ? (
                <p>
                  They have not been sent an invitation for this interview, so
                  what would be sent is the invitation itself, not a change.
                </p>
              ) : (
                <p>
                  The new calendar file replaces the old entry in their
                  calendar.
                </p>
              )}
            </SendChoice>
          )}
        </div>
      )}
    </Modal>
  );
}

/* -------------------------------------------------------------------- cancel */

/** "Technical with Chioma Aduba, Tue 20 Oct, 10:00". */
const which = (interview: InterviewView, companyZone: string): string =>
  `${kindLabel(interview.kind)} with ${interview.candidateName}, ${formatWeekdayTime(interview.scheduledFor, interview.timeZone ?? companyZone)}`;

export function CancelInterviewDialog({
  open,
  interview,
  onClose,
  onConfirm,
  getFile,
  timeZone,
  readiness,
  explainer,
  askReason = false,
}: {
  open: boolean;
  interview: InterviewView | null;
  onClose: () => void;
  /** Rejects with the API's refusal. */
  onConfirm: (input: CancelInput) => Promise<ChangeResult>;
  /** Only where the server keeps what is written: otherwise the box would be a promise broken. */
  askReason?: boolean;
  getFile: (interview: InterviewView) => Promise<CalendarFile>;
  timeZone: string;
  readiness: EmailReadiness | null;
  explainer: InviteExplainer | null;
}) {
  const [reason, setReason] = useState("");
  const [send, setSend] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [result, setResult] = useState<ChangeResult | null>(null);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const key = open && interview ? interview.id : null;
  if (key !== loadedFor) {
    setLoadedFor(key);
    if (key) {
      setReason("");
      setSend(false);
      setBusy(false);
      setRefusal(null);
      setResult(null);
    }
  }

  const first = firstName(interview?.candidateName ?? "");
  /* Known only where the API says what was sent: `null` is "it does not say". */
  const told = interview?.notices ? candidateIsTold(interview.notices) : null;

  async function submit() {
    setRefusal(null);
    setBusy(true);
    try {
      setResult(
        await onConfirm({
          reason: reason.trim() === "" ? null : reason.trim(),
          sendCancellation: send,
        }),
      );
    } catch (error) {
      setRefusal(refusalOf(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="md"
      title={result ? "Interview cancelled" : "Cancel this interview?"}
      description={
        result || !interview ? undefined : which(interview, timeZone)
      }
      footer={
        result ? (
          <Button variant="accent" onClick={onClose}>
            Done
          </Button>
        ) : (
          <>
            <Button variant="ghost" onClick={onClose} disabled={busy}>
              Keep it
            </Button>
            <Button
              variant="danger"
              loading={busy}
              disabled={!interview}
              onClick={() => void submit()}
            >
              Cancel the interview
            </Button>
          </>
        )
      }
    >
      {result ? (
        <Outcome result={result} done="cancelled" getFile={getFile} />
      ) : (
        <div className="flex flex-col gap-5">
          {refusal?.general && (
            <Callout tone="danger">{refusal.general}</Callout>
          )}
          {askReason && (
            <Field
              label="Reason"
              optional
              help="Kept on the interview. It is not put in the email unless the email's own words use it."
              {...(refusal?.fields.reason
                ? { error: refusal.fields.reason }
                : {})}
            >
              <Textarea
                rows={2}
                maxLength={500}
                value={reason}
                onChange={(e) => setReason(e.currentTarget.value)}
              />
            </Field>
          )}
          {readiness?.supported && (
            <SendChoice
              label={`Email ${first} that it is off`}
              value={send}
              onChange={setSend}
              readiness={readiness}
              explainer={explainer}
              whileOff={
                told
                  ? `${first} still has it in their calendar until you tell them.`
                  : null
              }
              instead={`It is cancelled all the same, so tell ${first} yourself.`}
            >
              <p>
                {told === false
                  ? "They were never sent an invitation for this interview, so there is nothing for them to cancel."
                  : "It takes the entry out of their calendar."}
              </p>
            </SendChoice>
          )}
        </div>
      )}
    </Modal>
  );
}

/* -------------------------------------------------------------------- notify */

/**
 * "Send the invitation": for an interview that was booked without one.
 *
 * Nothing about this is a default. It opens only because somebody pressed the button that
 * names it, and the answer that closes it without sending is the first button.
 */
export function NotifyInterviewDialog({
  open,
  interview,
  onClose,
  onConfirm,
  getFile,
  timeZone,
  readiness,
  explainer,
}: {
  open: boolean;
  interview: InterviewView | null;
  onClose: () => void;
  /** Rejects with the API's refusal. */
  onConfirm: () => Promise<ChangeResult>;
  getFile: (interview: InterviewView) => Promise<CalendarFile>;
  timeZone: string;
  readiness: EmailReadiness | null;
  explainer: InviteExplainer | null;
}) {
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [result, setResult] = useState<ChangeResult | null>(null);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const key = open && interview ? interview.id : null;
  if (key !== loadedFor) {
    setLoadedFor(key);
    if (key) {
      setBusy(false);
      setRefusal(null);
      setResult(null);
    }
  }

  const sender = readiness?.sender ?? null;

  async function submit() {
    setRefusal(null);
    setBusy(true);
    try {
      setResult(await onConfirm());
    } catch (error) {
      setRefusal(refusalOf(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="md"
      title={result ? "Invitation asked for" : "Send the invitation?"}
      description={
        result || !interview ? undefined : which(interview, timeZone)
      }
      footer={
        result ? (
          <Button variant="accent" onClick={onClose}>
            Done
          </Button>
        ) : (
          <>
            <Button variant="ghost" onClick={onClose} disabled={busy}>
              Don&apos;t send
            </Button>
            <Button
              variant="accent"
              loading={busy}
              disabled={!interview}
              onClick={() => void submit()}
            >
              Send the invitation
            </Button>
          </>
        )
      }
    >
      {result ? (
        <Outcome result={result} done="invited" getFile={getFile} />
      ) : (
        <div className="flex flex-col gap-3 text-body-sm text-body">
          {refusal?.general && (
            <Callout tone="danger">{refusal.general}</Callout>
          )}
          <p>
            It goes to the candidate and everybody running the interview, with a
            calendar file. {explainer && <WhoIsTold explainer={explainer} />}
          </p>
          {sender?.replyTo && <p>{senderLine(sender)}</p>}
          <WhyNot
            readiness={readiness}
            instead="You can still ask: it is recorded as not sent, with the reason."
          />
        </div>
      )}
    </Modal>
  );
}

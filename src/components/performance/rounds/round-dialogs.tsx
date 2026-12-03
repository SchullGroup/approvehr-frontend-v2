"use client";

import { useState } from "react";
import { Button, Checkbox, Field, Modal, Textarea } from "@/components/ui";
import {
  ROUND_NOTE_MAX,
  roundNoteProblem,
  type ForwardRoundBody,
  type SendRoundBody,
} from "@/lib/api/review-rounds";
import { useOpenSession } from "@/lib/use-open-session";

/**
 * The three things HR says about a round: sending a manager's appraisal to the person it is about,
 * forwarding what came back to the manager, and closing it.
 *
 * ## A new form every time
 *
 * Each dialog is a thin wrapper that holds nothing but the session number, and renders the real form,
 * which owns every field, with it as its `key` (`useOpenSession`). What was typed and cancelled is not
 * still there the next time, and a note written about one person is never on the form for another.
 *
 * ## A refusal is the server's sentence, and the dialog stays
 *
 * `onSend`, `onForward` and `onClose` resolve to `null` when it worked and to the server's own sentence
 * when it did not. The dialog shows that sentence under what was typed and keeps what was typed, and it
 * cannot be closed while a request is out, so an answer is never lost behind a dialog that has gone.
 *
 * ## What the screen says is what pressing does
 *
 * The lines under each choice say what it does and nothing about why. The rules (how many rounds, who
 * may send, what a hold does to the score) are the server's, and where it has a sentence for one it is
 * drawn on the round after it is made.
 */

const firstName = (name: string): string => name.split(" ")[0] ?? name;

/* -------------------------------------------------------------------------- */

type SendProps = {
  open: boolean;
  onClose: () => void;
  /** Who the review is about, in full. */
  subjectName: string;
  /**
   * The manager's overall rating in the company's words, when the review carries one. `null` where it
   * does not: there is then nothing to show and the choice is not offered, because the server would
   * refuse it.
   */
  ratingLabel: string | null;
  /** Sending again says so in its title. */
  again?: boolean;
  /** Resolves to `null` on success, else the server's sentence. */
  onSend: (body: SendRoundBody) => Promise<string | null>;
};

export function SendRoundDialog(props: SendProps) {
  const session = useOpenSession(props.open);
  return <SendRoundForm key={session} {...props} />;
}

function SendRoundForm({
  open,
  onClose,
  subjectName,
  ratingLabel,
  again = false,
  onSend,
}: SendProps) {
  const first = firstName(subjectName);
  const [note, setNote] = useState("");
  const [showRating, setShowRating] = useState(false);
  const [holdScore, setHoldScore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const typed = note.trim();
  const noteProblem = roundNoteProblem(note);
  const ready = typed.length > 0 && noteProblem === null;

  /* Not while the request is out: closing would leave the answer with nothing on screen to say what
     it was about. */
  const close = () => {
    if (!busy) onClose();
  };

  async function submit() {
    setBusy(true);
    setProblem(null);
    try {
      const refused = await onSend({
        note: typed,
        showRating: showRating && ratingLabel !== null,
        holdScore,
      });
      if (refused === null) onClose();
      else setProblem(refused);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={close}
      title={again ? `Send to ${first} again` : `Send to ${first}`}
      size="md"
      footer={
        <>
          <Button type="button" variant="ghost" onClick={close} disabled={busy}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            loading={busy}
            disabled={!ready}
            onClick={() => void submit()}
          >
            {again ? `Send to ${first} again` : `Send to ${first}`}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field
          label={`Your note to ${first}`}
          help={`${first} reads this first. Say what you are asking for.`}
          required
          {...(noteProblem ? { error: noteProblem } : {})}
        >
          <Textarea
            rows={4}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </Field>
        <p className="text-meta text-muted">
          {typed.length.toLocaleString("en-NG")} of{" "}
          {ROUND_NOTE_MAX.toLocaleString("en-NG")} characters
        </p>

        {ratingLabel !== null && (
          <Checkbox
            label={`Show ${first} the manager's rating`}
            description={`Off: ${first} reads your note only. On: they also see "${ratingLabel}".`}
            checked={showRating}
            onChange={(event) => setShowRating(event.target.checked)}
          />
        )}
        <Checkbox
          label={`Hold the score while it is with ${first}`}
          description="Off: the score stays as it is. On: the score reads this review as not yet sent until the round ends."
          checked={holdScore}
          onChange={(event) => setHoldScore(event.target.checked)}
        />

        <p className="text-body-sm text-muted">
          {first} is told when you send it. The manager is not told.
        </p>

        {problem && (
          <p role="alert" className="text-body-sm text-danger-text">
            {problem}
          </p>
        )}
      </div>
    </Modal>
  );
}

/* -------------------------------------------------------------------------- */

type ForwardProps = {
  open: boolean;
  onClose: () => void;
  subjectName: string;
  /** Resolves to `null` on success, else the server's sentence. */
  onForward: (body: ForwardRoundBody) => Promise<string | null>;
};

export function ForwardRoundDialog(props: ForwardProps) {
  const session = useOpenSession(props.open);
  return <ForwardRoundForm key={session} {...props} />;
}

function ForwardRoundForm({
  open,
  onClose,
  subjectName,
  onForward,
}: ForwardProps) {
  const first = firstName(subjectName);
  const [seesResponse, setSeesResponse] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const typed = note.trim();
  /* A note to the manager may be left out, and is not held to the minimum a request to the person is:
     the server accepts any length up to the limit. */
  const lengthProblem =
    typed.length > ROUND_NOTE_MAX
      ? `Keep it to ${String(ROUND_NOTE_MAX)} characters.`
      : null;

  const close = () => {
    if (!busy) onClose();
  };

  async function submit() {
    setBusy(true);
    setProblem(null);
    try {
      const refused = await onForward({
        managerSeesResponse: seesResponse,
        ...(typed.length > 0 ? { note: typed } : {}),
      });
      if (refused === null) onClose();
      else setProblem(refused);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={close}
      title="Forward to the manager"
      size="md"
      footer={
        <>
          <Button type="button" variant="ghost" onClick={close} disabled={busy}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            loading={busy}
            disabled={lengthProblem !== null}
            onClick={() => void submit()}
          >
            Forward to the manager
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-body-sm text-body">
          The manager&apos;s review of {first} opens again so they can appraise
          again, and they are told it is waiting.
        </p>
        <Checkbox
          label={`Show the manager ${first}'s response and files`}
          description="Off: the manager reads your note only."
          checked={seesResponse}
          onChange={(event) => setSeesResponse(event.target.checked)}
        />
        <Field
          label="A note to the manager (optional)"
          {...(lengthProblem ? { error: lengthProblem } : {})}
        >
          <Textarea
            rows={3}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </Field>
        {problem && (
          <p role="alert" className="text-body-sm text-danger-text">
            {problem}
          </p>
        )}
      </div>
    </Modal>
  );
}

/* -------------------------------------------------------------------------- */

type CloseProps = {
  open: boolean;
  onClose: () => void;
  subjectName: string;
  /** Whether the person has answered. Closing a round they have not answered tells them. */
  answered: boolean;
  /** Resolves to `null` on success, else the server's sentence. */
  onCloseRound: (note?: string) => Promise<string | null>;
};

export function CloseRoundDialog(props: CloseProps) {
  const session = useOpenSession(props.open);
  return <CloseRoundForm key={session} {...props} />;
}

function CloseRoundForm({
  open,
  onClose,
  subjectName,
  answered,
  onCloseRound,
}: CloseProps) {
  const first = firstName(subjectName);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const typed = note.trim();
  const lengthProblem =
    typed.length > ROUND_NOTE_MAX
      ? `Keep it to ${String(ROUND_NOTE_MAX)} characters.`
      : null;

  const close = () => {
    if (!busy) onClose();
  };

  async function submit() {
    setBusy(true);
    setProblem(null);
    try {
      const refused = await onCloseRound(typed.length > 0 ? typed : undefined);
      if (refused === null) onClose();
      else setProblem(refused);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={close}
      title="Close this request?"
      size="md"
      footer={
        <>
          <Button type="button" variant="ghost" onClick={close} disabled={busy}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            loading={busy}
            disabled={lengthProblem !== null}
            onClick={() => void submit()}
          >
            Close it
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-body-sm text-body">
          The manager&apos;s appraisal stays exactly as it was written.{" "}
          {answered
            ? `${first}'s response stays on the record.`
            : `${first} is told nothing more is needed.`}
        </p>
        <Field
          label="Why? (optional)"
          {...(lengthProblem ? { error: lengthProblem } : {})}
        >
          <Textarea
            rows={3}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </Field>
        {problem && (
          <p role="alert" className="text-body-sm text-danger-text">
            {problem}
          </p>
        )}
      </div>
    </Modal>
  );
}

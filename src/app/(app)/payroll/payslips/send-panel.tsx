"use client";

import { useState } from "react";
import { RotateCw, Send } from "lucide-react";
import {
  Button,
  ConfirmDialog,
  Field,
  Input,
  Modal,
  RowActions,
  SentScene,
  SuccessDialog,
} from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import type { PayslipSendOutcome } from "@/lib/api/payroll";
import { usePayrollActions } from "@/lib/store/payroll";

/**
 * Sending this month's payslips to the people on it.
 *
 * ## What this closes
 *
 * The three delivery states on this screen — Not sent, Sent, Opened — have
 * been counted correctly and truthfully since they were built, off
 * `emailedAt` and `viewedAt`, and **nothing in the product ever wrote the
 * first column**. Every payslip has sat at "Not sent" for ever. The screen was
 * reporting the exact truth about a thing nobody could change, which is a
 * particular kind of dead end: it looks like a feature, so nobody reports it.
 *
 * ## Two things it must never say
 *
 * **It cannot claim to have sent what it did not.** The API stamps `emailedAt`
 * only after a provider accepts the message, and this renders the counts it
 * returns rather than the count it hoped for. Anything else is the green
 * "Paid" against money nobody moved.
 *
 * **It cannot skip anybody quietly.** Somebody with no address on their record
 * is named here, with their staff number, because the fix is a person going and
 * adding one. A bare "3 not sent" is a number to investigate; three names are
 * three things to do.
 */
export function SendPayslips({
  runId,
  month,
  approved,
  notSent,
  total,
  onSent,
}: {
  runId: string;
  /** "December 2026". */
  month: string;
  /**
   * Whether the run is approved.
   *
   * The API refuses a draft, and this refuses to offer it — `prepare` deletes
   * and rebuilds every payslip, and an email is the one act in this product
   * that cannot be taken back. Said in place of the button rather than by
   * greying it out, because "why is this off" is the question a greyed control
   * always raises and never answers.
   */
  approved: boolean;
  /** From the run's own counts, so this cannot disagree with the tile above. */
  notSent: number | undefined;
  /**
   * Everybody on the run, from the same counts. Absent until the server has
   * answered, and then "Resend all" says "all payslips" rather than a number it
   * does not have.
   */
  total?: number | undefined;
  /** Re-read the list, so the delivery counts on screen are the new ones. */
  onSent: () => void;
}) {
  const actions = usePayrollActions();
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<PayslipSendOutcome | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  /* The result is a small window, not a block on the page: it opens when a send
     finishes and is closed with Done. The answer itself is kept so the window can
     fade out without its words disappearing first. */
  const [resultOpen, setResultOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  /* Resending everybody has two steps: a warning, then typing a word. The first
     is the same kind of question "Send them" asks; the second exists because the
     people it reaches already have a payslip, so a slip of the mouse mails a whole
     company twice, and an email cannot be taken back. */
  const [resendStep, setResendStep] = useState<0 | 1 | 2>(0);
  const [typed, setTyped] = useState("");
  /* Everybody a send has named as having no address (U77). The run's counts
     cannot tell them apart from anybody else not yet sent, so without this the
     button went on offering "Send 48 payslips" to 48 people it had just been
     told it could not reach. Kept for the life of the screen: adding an
     address happens on the person's record, and coming back starts afresh. */
  const [noAddress, setNoAddress] = useState<ReadonlySet<string>>(new Set());
  const reachable =
    notSent === undefined ? undefined : Math.max(0, notSent - noAddress.size);
  /* Some payslips have gone. Only then is there anybody to resend to: before the
     first send the button above already reaches everybody, and a second way to do
     the same thing is noise (owner, 27 Nov 2026). Unknown until the counts are in. */
  const anySent =
    total !== undefined && notSent !== undefined && notSent < total;

  async function send(resend = false) {
    setConfirming(false);
    setResendStep(0);
    setTyped("");
    setBusy(true);
    setFailed(null);
    setOutcome(null);
    setResultOpen(false);
    try {
      const result = resend
        ? await actions.sendPayslips(runId, { resend: true })
        : await actions.sendPayslips(runId);
      setOutcome(result);
      setNoAddress(
        (known) =>
          new Set([...known, ...result.noEmail.map((p) => p.employeeNo)]),
      );
      setResultOpen(true);
      onSent();
    } catch (error) {
      setFailed(
        error instanceof ApiError
          ? error.message
          : "Nothing was sent. Try again.",
      );
      setResultOpen(true);
    } finally {
      setBusy(false);
    }
  }

  /* Not shown at all until the payroll is approved. The API refuses a draft
     and an email cannot be taken back, so there is nothing to offer, and a
     card explaining why there is nothing to offer is content nobody asked for. */
  if (!approved) return null;

  return (
    <div className="flex flex-col gap-3">
      <SendResult
        open={resultOpen}
        outcome={outcome}
        failed={failed}
        month={month}
        onClose={() => setResultOpen(false)}
      />

      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="accent"
          loading={busy}
          disabled={busy || reachable === 0}
          onClick={() => setConfirming(true)}
        >
          {!busy && <Send aria-hidden="true" className="size-4" />}
          {sendLabel(notSent, reachable)}
        </Button>
        {/* Resending everybody is the rare act, so it lives in a menu beside the
            send and only exists once something has been sent. */}
        {anySent && (
          <RowActions
            label="More payslip actions"
            disabled={busy}
            items={[
              {
                label: "Resend all payslips",
                icon: <RotateCw aria-hidden="true" className="size-4" />,
                onSelect: () => setResendStep(1),
              },
            ]}
          />
        )}
      </div>

      <ConfirmDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={() => void send()}
        tone="primary"
        confirmLabel="Send them"
        title={
          reachable === undefined
            ? "Send the payslips that have not gone?"
            : `Send ${String(reachable)} ${reachable === 1 ? "payslip" : "payslips"}?`
        }
        body={
          <p>
            Each person is emailed their payslip as a PDF. This cannot be
            undone.
          </p>
        }
      />

      {/* Resend all, step one: what it does, and that it reaches people who
          already have theirs. */}
      <ConfirmDialog
        open={resendStep === 1}
        onClose={() => setResendStep(0)}
        onConfirm={() => setResendStep(2)}
        tone="danger"
        confirmLabel="Continue"
        title={
          total === undefined
            ? "Resend every payslip?"
            : `Resend all ${String(total)} ${total === 1 ? "payslip" : "payslips"}?`
        }
        body={
          <div className="flex flex-col gap-2">
            <p>
              Everybody on this payroll is emailed their payslip again, attached
              as a PDF, including the people who already have one. Each of them
              receives a second email.
            </p>
            <p>An email cannot be taken back.</p>
          </div>
        }
      />

      {/* Step two: a word to type, so it cannot be done by a stray click. */}
      <Modal
        open={resendStep === 2}
        onClose={() => {
          setResendStep(0);
          setTyped("");
        }}
        title="Are you sure?"
        size="sm"
        footer={
          <>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setResendStep(0);
                setTyped("");
              }}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="danger"
              disabled={typed.trim().toUpperCase() !== "RESEND"}
              onClick={() => void send(true)}
            >
              {total === undefined
                ? "Resend all payslips"
                : `Resend all ${String(total)}`}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3 text-body-sm leading-relaxed text-body">
          <p>This sends every payslip on the payroll again.</p>
          <Field label="Type RESEND to confirm" required>
            <Input
              autoFocus
              autoComplete="off"
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
            />
          </Field>
        </div>
      </Modal>
    </div>
  );
}

function sendLabel(
  notSent: number | undefined,
  reachable: number | undefined,
): string {
  if (notSent === undefined || reachable === undefined)
    return "Send the ones that have not gone";
  if (notSent === 0) return "Everybody has theirs";
  if (reachable === 0) return "Nobody left to email";
  return `Send ${String(reachable)} ${reachable === 1 ? "payslip" : "payslips"}`;
}

/**
 * What a send did, in a small window.
 *
 * It used to be a bordered report that opened on top of the table and pushed the
 * page down, with a list of names under every figure (owner, 27 Nov 2026). Now it
 * is one line for the answer and, only for what needs doing, a line each: who has
 * no address, and who it did not go to. Names that share one reason share one
 * reason, said once, so thirty-seven people refused for the same cause read as one
 * sentence and a list, not thirty-seven sentences.
 *
 * A window rather than a toast, because the names have to be read and worked
 * through, and a toast is gone in six seconds.
 */
function SendResult({
  open,
  outcome,
  failed,
  month,
  onClose,
}: {
  open: boolean;
  month: string;
  outcome: PayslipSendOutcome | null;
  /** The request itself was refused, so there is no outcome to report. */
  failed: string | null;
  onClose: () => void;
}) {
  const reasons = outcome ? groupReasons(outcome.failed) : [];
  const title = failed
    ? "Nothing was sent"
    : outcome
      ? resultTitle(outcome)
      : "Payslips";

  /* Everybody it could reach, and nothing left to put right. */
  if (
    !failed &&
    outcome &&
    outcome.sent > 0 &&
    outcome.noEmail.length === 0 &&
    outcome.failed.length === 0
  ) {
    return (
      <SuccessDialog
        open={open}
        onClose={onClose}
        scene={<SentScene />}
        title={title}
        line={
          outcome.alreadySent > 0
            ? `${month}. ${String(outcome.alreadySent)} already had theirs.`
            : month
        }
        actions={
          <Button variant="accent" onClick={onClose}>
            Done
          </Button>
        }
      />
    );
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      footer={<Button onClick={onClose}>Done</Button>}
    >
      <div className="flex flex-col gap-4 text-body-sm text-body">
        {failed && <p>{failed}</p>}

        {outcome && outcome.sent > 0 && outcome.alreadySent > 0 && (
          <p className="text-muted">
            {outcome.alreadySent} already had theirs.
          </p>
        )}

        {outcome && outcome.noEmail.length > 0 && (
          <Group
            heading={`${String(outcome.noEmail.length)} ${outcome.noEmail.length === 1 ? "has" : "have"} no email address`}
            note="Add one on their record, or print the PDF from the table."
            names={outcome.noEmail.map((person) => person.name)}
          />
        )}

        {reasons.map((group) => (
          <Group
            key={group.reason}
            heading={`${String(group.people.length)} did not go`}
            note={group.reason}
            names={group.people.map((person) => person.name)}
            danger
          />
        ))}

        {reasons.length > 0 && (
          <p className="text-meta text-muted">
            {reasons.reduce(
              (total, group) => total + group.people.length,
              0,
            ) === 1
              ? "It is still marked not sent, so Send tries it again."
              : "They are still marked not sent, so Send tries them again."}
          </p>
        )}
      </div>
    </Modal>
  );
}

/** One line for the answer: what went, or that nothing did. */
function resultTitle(outcome: PayslipSendOutcome): string {
  if (outcome.sent > 0) {
    return `${String(outcome.sent)} ${outcome.sent === 1 ? "payslip" : "payslips"} sent`;
  }
  if (outcome.noEmail.length === 0 && outcome.failed.length === 0) {
    return outcome.alreadySent > 0
      ? "Everybody already had theirs"
      : "Nobody to send to";
  }
  return "Nothing was sent";
}

/** The people who were refused, gathered under each reason they were refused for. */
function groupReasons(
  failed: PayslipSendOutcome["failed"],
): { reason: string; people: PayslipSendOutcome["failed"] }[] {
  const groups = new Map<string, PayslipSendOutcome["failed"]>();
  for (const person of failed) {
    groups.set(person.reason, [...(groups.get(person.reason) ?? []), person]);
  }
  return [...groups.entries()].map(([reason, people]) => ({ reason, people }));
}

/** A heading with its one sentence, and the names under it in a short scrolling run. */
function Group({
  heading,
  note,
  names,
  danger = false,
}: {
  heading: string;
  note: string;
  names: string[];
  danger?: boolean;
}) {
  return (
    <div className="flex flex-col gap-1">
      <p className={`font-medium ${danger ? "text-danger" : "text-ink"}`}>
        {heading}
      </p>
      <p className="text-muted">{note}</p>
      <p className="max-h-24 overflow-y-auto text-meta text-muted">
        {names.join(", ")}
      </p>
    </div>
  );
}

"use client";

import { useState } from "react";
import { QuerySection } from "@/components/queries/section";
import { Button, Field, Modal, Radio, Textarea } from "@/components/ui";
import {
  OUTCOME_HELP,
  OUTCOME_LABEL,
  QUERY_CHANGES_NOTHING,
  QUERY_LIMITS,
  type ApiQueryDetail,
  type QueryOutcome,
} from "@/lib/api/queries";
import { counter } from "@/lib/queries/draft";
import { useQueryActions } from "@/lib/store/queries";
import { useOrgTimezone } from "@/lib/store/session";
import { formatDateTime } from "@/lib/time";
import { actionMessage } from "@/lib/use-action";
import { Typed } from "./letter-view";

const OUTCOMES = Object.keys(OUTCOME_LABEL) as QueryOutcome[];

/**
 * The outcome, once there is one, or the rule that says who records it.
 *
 * Recording it closes the query and nothing else. A `WARNING` or a `HEARING` is **recorded and
 * performed by nothing**: no warning letter is issued from here, no hearing is arranged, and no
 * pay, status or exit moves. Each outcome's own line says so, because the outcome is what the
 * person reads and it must not be mistaken for the act itself.
 *
 * Whoever issued a query cannot decide it unless nobody else could, counted by the server at that
 * moment. This never works that out: where the reader holds the permission and issued the query,
 * the rule is *stated*, so the missing button is not a mystery.
 */
export function OutcomeCard({
  detail,
  holdsDecide,
  issuedByMe,
}: {
  detail: ApiQueryDetail;
  /** Whether the viewer holds `DECIDE_QUERIES` (the permission, not whether they may decide this one). */
  holdsDecide: boolean;
  /** Whether the viewer issued this query: states the maker/checker rule in words. */
  issuedByMe: boolean;
}) {
  const timeZone = useOrgTimezone();
  const outcome = detail.outcome;

  if (outcome) {
    const by = [
      outcome.decidedByName ? `Recorded by ${outcome.decidedByName}` : null,
      outcome.decidedAt ? formatDateTime(outcome.decidedAt, timeZone) : null,
    ].filter(Boolean);
    return (
      <QuerySection
        title="Outcome"
        info={QUERY_CHANGES_NOTHING}
        {...(by.length > 0 ? { description: by.join(" · ") } : {})}
      >
        <p className="text-body-md font-semibold text-ink">
          {OUTCOME_LABEL[outcome.outcome] ?? outcome.outcome}
        </p>
        <Typed>{outcome.reasons}</Typed>
        {OUTCOME_HELP[outcome.outcome] && (
          <p className="max-w-prose text-body-sm text-muted">
            {OUTCOME_HELP[outcome.outcome]}
          </p>
        )}
      </QuerySection>
    );
  }

  const waiting =
    detail.status === "REPLIED" ||
    (detail.status === "ISSUED" &&
      detail.replyState === "no_reply_by_deadline");
  if (holdsDecide && issuedByMe && waiting && !detail.can.decide) {
    return (
      <QuerySection title="Outcome">
        <p className="max-w-prose text-body-sm text-body">
          You issued this query, so somebody else who can decide queries records
          the outcome, unless nobody else could. That is checked when the
          outcome is recorded.
        </p>
      </QuerySection>
    );
  }

  return null;
}

/**
 * Recording the outcome: one choice with its reasons in writing, then read back before it is kept.
 *
 * Offered by `can.decide` and nothing else. It can be recorded once the reply-by time has passed
 * with no reply, and it says what it is being decided on: the word it never uses is "refused". The
 * reasons are the decider's own words and the server requires them (ten characters).
 */
export function OutcomeDialog({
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
  /* What was typed stays when the dialog is closed: the decider closes it to read the reply again.
     The screen keys this by the query's id, so it is never left for another one. */
  const actions = useQueryActions();
  const [choice, setChoice] = useState<QueryOutcome | null>(null);
  const [reasons, setReasons] = useState("");
  const [short, setShort] = useState(false);
  const [reading, setReading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const trimmed = reasons.trim();
  const long = trimmed.length > QUERY_LIMITS.outcomeReasons.max;
  const count = counter(reasons, QUERY_LIMITS.outcomeReasons.max, 3200);

  function close() {
    setReading(false);
    onClose();
  }

  function next() {
    if (trimmed.length < QUERY_LIMITS.outcomeReasons.min) setShort(true);
    else setReading(true);
  }

  async function record() {
    if (!choice) return;
    setBusy(true);
    setProblem(null);
    try {
      publish(
        await actions.outcome(detail.id, { outcome: choice, reasons: trimmed }),
      );
      close();
    } catch (error) {
      /* The server's own sentence, including the maker/checker refusal if the count changed. */
      setProblem(actionMessage(error, "the outcome"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!busy) close();
      }}
      title={reading ? "Record this outcome?" : "Record the outcome"}
      footer={
        reading ? (
          <>
            <Button
              variant="ghost"
              onClick={() => setReading(false)}
              disabled={busy}
            >
              Back
            </Button>
            <Button
              variant="accent"
              onClick={() => void record()}
              loading={busy}
            >
              Record it
            </Button>
          </>
        ) : (
          <>
            <Button variant="ghost" onClick={close}>
              Cancel
            </Button>
            <Button
              variant="accent"
              onClick={next}
              disabled={choice === null || trimmed === "" || long}
            >
              Continue
            </Button>
          </>
        )
      }
    >
      {reading && choice ? (
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <p className="text-body-md font-semibold text-ink">
              {OUTCOME_LABEL[choice]}
            </p>
            <Typed>{trimmed}</Typed>
          </div>
          <p className="text-body-sm text-muted">{OUTCOME_HELP[choice]}</p>
          <p className="text-body-sm text-body">
            {detail.subject.name} reads the outcome and your reasons. This
            closes the query.
          </p>
          {problem && (
            <p role="alert" className="text-body-sm text-ink">
              {problem}
            </p>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          {detail.reply?.sent !== true && (
            <p className="text-body-sm text-body">
              The reply-by time has passed and no reply was sent. You can record
              an outcome on that basis, in your own words.
            </p>
          )}
          <fieldset className="flex flex-col gap-3">
            <legend className="sr-only">Outcome</legend>
            {OUTCOMES.map((key) => (
              <Radio
                key={key}
                name="query-outcome"
                label={OUTCOME_LABEL[key]}
                /* What it does is said for the one being chosen, and again when it is read back. */
                {...(choice === key ? { description: OUTCOME_HELP[key] } : {})}
                checked={choice === key}
                onChange={() => setChoice(key)}
              />
            ))}
          </fieldset>
          <Field
            label="Reasons"
            required
            help="Written so they can be read back later: what you decided, and on what."
            {...(short && trimmed.length < QUERY_LIMITS.outcomeReasons.min
              ? { error: "Say a little more: at least 10 characters." }
              : {})}
          >
            <Textarea
              rows={6}
              value={reasons}
              onChange={(event) => setReasons(event.target.value)}
            />
          </Field>
          {count && <p className="text-meta text-muted">{count}</p>}
        </div>
      )}
    </Modal>
  );
}

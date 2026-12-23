"use client";

import Link from "next/link";
import { useState } from "react";
import {
  Button,
  Checkbox,
  Field,
  Input,
  Modal,
  RadioCard,
  Textarea,
  LoadState,
  useToast,
} from "@/components/ui";
import {
  LedgerSection,
  StatusLine,
  type StatusTone,
} from "@/components/ui/ledger";
import {
  LinkedQueryField,
  LinkedQueryLine,
} from "@/components/queries/linked-query";
import { useOpenSession } from "@/lib/use-open-session";
import { ApiError } from "@/lib/api/client";
import type { ApiAction, DisciplinaryLevel } from "@/lib/api/conduct";
import { useCan } from "@/lib/permissions";
import {
  LEVEL_HINT,
  LEVEL_LABEL,
  OFFERED_LEVELS,
  levelsToOffer,
  actionStatus,
  dayLabel,
  lapseLabel,
  useConductRecord,
} from "@/lib/store/conduct";
import { useOrgTimezone, useSession } from "@/lib/store/session";
import { formatDateShort, todayIn } from "@/lib/time";

/**
 * Somebody's conduct record, for the employee record page.
 *
 * A panel rather than a route: a warning is a fact about an employment record
 * and belongs on it, next to the leave and the pay. There is no
 * `/people/[id]/conduct` page and there should not be — one more URL for one
 * more audience is exactly how the incumbent got to ~120 routes.
 *
 * ## Three readers, one panel
 *
 * | Who | Sees | Can |
 * |---|---|---|
 * | The person themselves | their own record | confirm they were told, and disagree |
 * | Somebody with `EDIT_RECORDS` | anybody's | record a warning, edit one |
 * | Anybody else | a refusal | nothing |
 *
 * There is no fourth case. Not the manager, not the department head. A manager
 * who needs to see their report's record needs `EDIT_RECORDS`, and that cost is
 * deliberate — this is the most sensitive data in the product.
 *
 * **Only the subject can confirm.** An administrator holding every permission in
 * the enum gets a 403 from the API on that one call, because a confirmation
 * somebody else entered is manufactured evidence. So the confirm buttons are
 * rendered on identity, never on permission.
 *
 * ## Every read here is audited
 *
 * `GET /conduct/employees/:id/actions` writes an audit event before it answers.
 * Nothing in this panel polls or re-fetches on an interval: the audit trail is
 * what answers "who has been looking at this person's warnings", and filling it
 * with reads nobody made would make it unsearchable.
 */
export function ConductPanel({
  employeeId,
  className,
  onStartExit,
}: {
  employeeId: string;
  className?: string;
  /** Opens the record's own "Record their exit", where it is offered. */
  onStartExit?: (() => void) | undefined;
}) {
  const { employeeId: me } = useSession();
  const canEdit = useCan("EDIT_RECORDS");
  const conduct = useConductRecord(employeeId);
  const toast = useToast();

  const isSubject = me !== null && me === employeeId;
  const [recording, setRecording] = useState(false);
  const [confirming, setConfirming] = useState<ApiAction | null>(null);
  const [editing, setEditing] = useState<ApiAction | null>(null);

  const run = async (
    action: () => Promise<unknown>,
    success: string | null,
  ) => {
    try {
      await action();
      if (success) toast.push({ title: success, tone: "success" });
      return true;
    } catch (error) {
      toast.push({
        title: "That did not work",
        tone: "danger",
        detail:
          error instanceof ApiError
            ? error.message
            : "Something went wrong. Try again.",
      });
      return false;
    }
  };

  /* A 403 here is a normal outcome rather than a failure: most people cannot
     read most records, which is the point. Say so plainly and stop. */
  if (conduct.error?.status === 403) {
    return (
      <LedgerSection title="Warnings">
        <p className="text-body-sm text-muted">
          This record is not yours to read.
        </p>
      </LedgerSection>
    );
  }

  const { summary, actions } = conduct.record;

  /**
   * The one number a manager actually asks for, said once.
   *
   * Undefined when there is nothing on file, because the card body already says
   * so and two ways of saying "none" is one too many. "Still counts" rather than
   * "active": a lapsed warning has not been deleted, it has stopped counting,
   * and that is the distinction a disciplinary meeting turns on.
   */
  const headline =
    summary.total === 0
      ? undefined
      : summary.active === 0
        ? `${summary.total} on file, none still counting.`
        : `${summary.active} of ${summary.total} still ${
            summary.active === 1 ? "counts" : "count"
          }.`;

  return (
    <>
      <LedgerSection
        title="Warnings"
        action={
          canEdit && conduct.editable ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setRecording(true)}
            >
              Record a warning
            </Button>
          ) : undefined
        }
      >
        <div className={className}>
          <LoadState
            loading={conduct.loading}
            error={conduct.error}
            subject="this person's conduct record"
            onRetry={conduct.reload}
            hasData={actions.length > 0}
            skeleton="list"
          >
            {actions.length === 0 ? (
              <p className="text-body-sm text-muted">
                No warnings have been recorded.
              </p>
            ) : (
              <>
                {headline && (
                  <p className="mb-3 text-body-sm text-muted">
                    {headline}
                    {summary.awaitingConfirmation > 0 &&
                      !isSubject &&
                      ` ${String(summary.awaitingConfirmation)} not confirmed by them yet.`}
                  </p>
                )}
                <ol className="border-t border-line">
                  {actions.map((action) => (
                    <ActionRow
                      key={action.id}
                      action={action}
                      canEdit={canEdit && conduct.editable}
                      isSubject={isSubject}
                      onConfirm={() => setConfirming(action)}
                      onEdit={() => setEditing(action)}
                    />
                  ))}
                </ol>
              </>
            )}
          </LoadState>
        </div>
      </LedgerSection>

      <RecordWarningModal
        open={recording}
        employeeId={employeeId}
        employeeName={conduct.record.employee.name || "this person"}
        onClose={() => setRecording(false)}
        onStartExit={
          onStartExit
            ? () => {
                setRecording(false);
                onStartExit();
              }
            : undefined
        }
        onSave={async (body) => {
          let told: boolean | null = null;
          const ok = await run(async () => {
            const created = await conduct.recordAction(body);
            told = created.employeeNotified;
          }, null);
          if (!ok) return;
          setRecording(false);
          /* Honest rather than assumed: `employeeNotified: false` means the
             product reached nobody, so somebody has to hand over the letter.
             There is no mail transport behind any of this either. */
          if (told === false) {
            toast.push({
              title: "Nobody was told",
              tone: "warning",
              detail: `${conduct.record.employee.name || "This person"} has no sign-in, so give them the letter yourself.`,
            });
          }
        }}
      />

      {confirming && (
        <ConfirmToldModal
          key={confirming.id}
          action={confirming}
          onClose={() => setConfirming(null)}
          onConfirm={async (body) => {
            const ok = await run(
              () => conduct.confirm(confirming.id, body),
              body.dispute
                ? "Confirmed, and your disagreement is on the record"
                : "Confirmed",
            );
            if (ok) setConfirming(null);
          }}
        />
      )}

      {editing && (
        <EditActionModal
          key={editing.id}
          action={editing}
          onClose={() => setEditing(null)}
          onSave={async (body) => {
            const ok = await run(() => conduct.update(editing.id, body), null);
            if (ok) setEditing(null);
          }}
        />
      )}
    </>
  );
}

/* -------------------------------------------------------------------------- */

/** Exported for `tests/conduct-acknowledgement.test.tsx` — see that file. */
export function ActionRow({
  action,
  canEdit,
  isSubject,
  onConfirm,
  onEdit,
}: {
  action: ApiAction;
  canEdit: boolean;
  isSubject: boolean;
  onConfirm: () => void;
  onEdit: () => void;
}) {
  const status = actionStatus(action);
  const timeZone = useOrgTimezone();

  return (
    <li className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 border-b border-line py-4 text-body-sm">
      <div className="min-w-0 flex-1 basis-72">
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="font-semibold text-ink">
            {LEVEL_LABEL[action.level]}
          </span>
          <span className="tabular text-muted">
            {dayLabel(action.incidentOn)}
          </span>
          <StatusLine tone={DOT[status.tone] ?? "quiet"}>
            {status.label}
          </StatusLine>
        </p>

        <p className="mt-1.5 text-ink">{action.summary}</p>
        {action.detail && <p className="mt-1 text-body">{action.detail}</p>}
        {action.outcome && (
          <p className="mt-1.5 text-body">
            <span className="font-medium text-ink">What was decided: </span>
            {action.outcome}
          </p>
        )}
        {action.disputeNote && (
          <p className="mt-1.5 text-body">
            <span className="font-medium text-ink">They disagree: </span>
            {action.disputeNote}
          </p>
        )}

        <p className="mt-1.5 text-muted">
          {[
            lapseLabel(action),
            action.issuedByName && `given by ${action.issuedByName}`,
            action.acknowledgedAt &&
              `confirmed ${formatDateShort(action.acknowledgedAt, timeZone)}`,
          ]
            .filter(Boolean)
            .join(", ")}
        </p>
        {/* Drawn only where the server sent the id, which it does for the person this is
            about and for whoever edits records. */}
        <LinkedQueryLine
          queryId={action.queryId}
          reference={action.queryReference}
          className="mt-1 text-body-sm text-muted"
        />
      </div>

      <div className="flex flex-wrap gap-2">
        {/* Rendered on identity, never on permission: the API refuses this
            call for everybody except the subject, whatever they hold. */}
        {isSubject && action.awaitingConfirmation && (
          <Button variant="accent" size="sm" onClick={onConfirm}>
            Yes, I was told
          </Button>
        )}
        {canEdit && (
          <Button variant="ghost" size="sm" onClick={onEdit}>
            Edit
          </Button>
        )}
      </div>
    </li>
  );
}

/** Only one still waiting on somebody is marked; a warning is not an alarm. */
const DOT: Partial<
  Record<ReturnType<typeof actionStatus>["tone"], StatusTone>
> = { warning: "waiting", danger: "waiting", success: "good" };

/* -------------------------------------------------------------------------- */

const MIN_SUMMARY = 5;

/**
 * Recording a warning, deliberately not quick.
 *
 * Four things, in the order somebody actually knows them: how serious it is,
 * what happened, when, and how long it counts for. The level is a list of five
 * cards rather than a dropdown because choosing between a written and a final
 * written warning is a decision about a person's job, and a dropdown makes it
 * look like a preference.
 *
 * The last line before the button says who will be able to see this. One line —
 * not a paragraph about data protection.
 */
function RecordWarningModal(props: RecordWarningProps) {
  /* A new form each time it opens: a query chosen for one warning must never be left chosen for
     the next, and a half-typed warning is not kept for another person. */
  const session = useOpenSession(props.open, props.employeeId);
  return <RecordWarningForm key={session} {...props} />;
}

type RecordWarningProps = {
  /* Controlled by `ConductPanel`, which owns the "Record a warning" button.
     This modal now stays mounted at all times so its own exit animation can
     run when `open` goes false — see `setup-guide.tsx` for the pattern. */
  open: boolean;
  employeeId: string;
  employeeName: string;
  onClose: () => void;
  onStartExit?: (() => void) | undefined;
  onSave: (body: {
    employeeId: string;
    level: DisciplinaryLevel;
    incidentOn: string;
    summary: string;
    detail?: string;
    outcome?: string;
    expiresOn?: string;
    queryId?: string;
  }) => Promise<void>;
};

function RecordWarningForm({
  open,
  employeeId,
  employeeName,
  onClose,
  onSave,
  onStartExit,
}: RecordWarningProps) {
  const timeZone = useOrgTimezone();
  /* The real clock, in the company's zone, not the demo's `TODAY`: an
     incident is dated against the company's own day, not whichever browser
     is filing it, and this modal only ever mounts on a click, so there is no
     server render to disagree with. */
  const today = todayIn(timeZone);

  const [level, setLevel] = useState<DisciplinaryLevel | "">("");
  const [incidentOn, setIncidentOn] = useState(today);
  const [summary, setSummary] = useState("");
  const [detail, setDetail] = useState("");
  const [outcome, setOutcome] = useState("");
  const [expiresOn, setExpiresOn] = useState("");
  const [queryId, setQueryId] = useState("");
  const [busy, setBusy] = useState(false);

  const dateProblem =
    incidentOn === ""
      ? "Say when it happened."
      : incidentOn > today
        ? "That day has not happened yet."
        : expiresOn !== "" && expiresOn <= incidentOn
          ? "It has to count for at least a day after the incident."
          : undefined;

  const ready =
    level !== "" &&
    summary.trim().length >= MIN_SUMMARY &&
    dateProblem === undefined;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Record a warning for ${employeeName}`}
      size="lg"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-3">
          <p className="text-body-sm text-muted">
            {employeeName} will see this.
          </p>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="accent"
              disabled={!ready || busy}
              onClick={() => {
                if (level === "") return;
                setBusy(true);
                void onSave({
                  employeeId,
                  level,
                  incidentOn,
                  summary: summary.trim(),
                  ...(detail.trim() ? { detail: detail.trim() } : {}),
                  ...(outcome.trim() ? { outcome: outcome.trim() } : {}),
                  ...(expiresOn ? { expiresOn } : {}),
                  ...(queryId !== "" ? { queryId } : {}),
                }).finally(() => setBusy(false));
              }}
            >
              {busy ? "Saving…" : "Record it"}
            </Button>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-5">
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-body-sm font-medium text-ink">
            How serious is it?
          </legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {OFFERED_LEVELS.map((option) => (
              <RadioCard
                key={option}
                name="conduct-level"
                value={option}
                label={LEVEL_LABEL[option]}
                description={LEVEL_HINT[option]}
                checked={level === option}
                onChange={() => setLevel(option)}
              />
            ))}
          </div>
          {/* Dismissal is not a level here (U48): ending employment is an
              exit, with its final pay and checklist. */}
          <p className="mt-1 text-meta text-muted">
            Ending their employment?{" "}
            {onStartExit ? (
              <button
                type="button"
                className="font-medium text-accent-text underline-offset-2 hover:underline"
                onClick={onStartExit}
              >
                Start an exit
              </button>
            ) : (
              <Link
                href="/people/offboarding"
                className="font-medium text-accent-text underline-offset-2 hover:underline"
              >
                Start an exit
              </Link>
            )}
          </p>
        </fieldset>

        <Field label="What happened" required>
          <Input
            value={summary}
            maxLength={300}
            placeholder="Left a client site without telling anyone."
            onChange={(e) => {
              const v = e.target.value;
              setSummary(v);
            }}
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="When it happened"
            required
            {...(dateProblem ? { error: dateProblem } : {})}
          >
            <Input
              type="date"
              value={incidentOn}
              max={today}
              onChange={(e) => {
                const v = e.target.value;
                setIncidentOn(v);
              }}
            />
          </Field>

          <Field label="Counts until" help="Blank never lapses.">
            <Input
              type="date"
              value={expiresOn}
              onChange={(e) => {
                const v = e.target.value;
                setExpiresOn(v);
              }}
            />
          </Field>
        </div>

        <Field optional label="The detail">
          <Textarea
            rows={5}
            value={detail}
            maxLength={8000}
            onChange={(e) => {
              const v = e.target.value;
              setDetail(v);
            }}
          />
        </Field>

        <Field optional label="What was decided">
          <Textarea
            rows={3}
            value={outcome}
            maxLength={2000}
            onChange={(e) => {
              const v = e.target.value;
              setOutcome(v);
            }}
          />
        </Field>

        {/* A note that this followed a query about the same person. Nothing is drawn for
            somebody who does not work queries, or when there is no query to link. */}
        <LinkedQueryField
          subjectId={employeeId}
          value={queryId}
          onChange={setQueryId}
        />
      </div>
    </Modal>
  );
}

/* -------------------------------------------------------------------------- */

/**
 * The subject confirming they were told, and disagreeing in the same act.
 *
 * One dialog rather than two buttons, because being told and disagreeing happen
 * in the same conversation — and a separate dispute route would allow "disputed
 * but unacknowledged", which means nothing. Confirming is not agreeing, and the
 * checkbox is where the difference lives instead of a paragraph saying so.
 */
function ConfirmToldModal({
  action,
  onClose,
  onConfirm,
}: {
  action: ApiAction;
  onClose: () => void;
  onConfirm: (body: {
    dispute: boolean;
    disputeNote?: string;
  }) => Promise<void>;
}) {
  const [dispute, setDispute] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const ready = !dispute || note.trim().length >= 3;

  return (
    <Modal
      open
      onClose={onClose}
      title="Confirm you were told"
      size="md"
      footer={
        <div className="flex w-full justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Not now
          </Button>
          <Button
            variant="accent"
            disabled={!ready || busy}
            onClick={() => {
              setBusy(true);
              void onConfirm({
                dispute,
                ...(dispute ? { disputeNote: note.trim() } : {}),
              }).finally(() => setBusy(false));
            }}
          >
            {busy ? "Saving…" : dispute ? "Confirm and disagree" : "Confirm"}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="border-l-2 border-line pl-3">
          <p className="text-body-sm text-muted">
            {LEVEL_LABEL[action.level]}, {dayLabel(action.incidentOn)}
          </p>
          <p className="mt-1 text-ink">{action.summary}</p>
        </div>

        <p className="text-body">
          Confirming means you were told. It does not mean you agree.
        </p>

        <Checkbox
          label="I disagree with this"
          checked={dispute}
          onChange={(e) => {
            const on = e.target.checked;
            setDispute(on);
          }}
        />

        {dispute && (
          <Field label="Why you disagree" required>
            <Textarea
              rows={5}
              value={note}
              maxLength={2000}
              autoFocus
              onChange={(e) => {
                const v = e.target.value;
                setNote(v);
              }}
            />
          </Field>
        )}
      </div>
    </Modal>
  );
}

/* -------------------------------------------------------------------------- */

/**
 * Editing a record.
 *
 * Once the employee has confirmed they were told, the level, the day and the
 * one-line summary are frozen — the API refuses them and names who confirmed
 * and when. So this form simply stops offering them, and shows them as the
 * facts they now are. A field that cannot be saved should not be a field.
 */
function EditActionModal({
  action,
  onClose,
  onSave,
}: {
  action: ApiAction;
  onClose: () => void;
  onSave: (body: {
    level?: DisciplinaryLevel;
    incidentOn?: string;
    summary?: string;
    detail?: string | null;
    outcome?: string | null;
    expiresOn?: string | null;
  }) => Promise<void>;
}) {
  const open = action.awaitingConfirmation;
  const timeZone = useOrgTimezone();
  const today = todayIn(timeZone);

  const [level, setLevel] = useState<DisciplinaryLevel>(action.level);
  const [incidentOn, setIncidentOn] = useState(action.incidentOn);
  const [summary, setSummary] = useState(action.summary);
  const [detail, setDetail] = useState(action.detail ?? "");
  const [outcome, setOutcome] = useState(action.outcome ?? "");
  const [expiresOn, setExpiresOn] = useState(action.expiresOn ?? "");
  const [busy, setBusy] = useState(false);

  const dateProblem =
    !open || incidentOn === ""
      ? undefined
      : incidentOn > today
        ? "That day has not happened yet."
        : undefined;
  const lapseProblem =
    expiresOn !== "" && expiresOn <= incidentOn
      ? "It has to count for at least a day after the incident."
      : undefined;

  const ready =
    (!open || summary.trim().length >= MIN_SUMMARY) &&
    dateProblem === undefined &&
    lapseProblem === undefined;

  return (
    <Modal
      open
      onClose={onClose}
      title="Edit this record"
      size="lg"
      footer={
        <div className="flex w-full justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="accent"
            disabled={!ready || busy}
            onClick={() => {
              setBusy(true);
              void onSave({
                ...(open
                  ? {
                      ...(level !== action.level ? { level } : {}),
                      ...(incidentOn !== action.incidentOn
                        ? { incidentOn }
                        : {}),
                      ...(summary.trim() !== action.summary
                        ? { summary: summary.trim() }
                        : {}),
                    }
                  : {}),
                detail: detail.trim() === "" ? null : detail.trim(),
                outcome: outcome.trim() === "" ? null : outcome.trim(),
                expiresOn: expiresOn === "" ? null : expiresOn,
              }).finally(() => setBusy(false));
            }}
          >
            {busy ? "Saving…" : "Save"}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-5">
        {open ? (
          <>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-body-sm font-medium text-ink">
                How serious is it?
              </legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {levelsToOffer(level).map((option) => (
                  <RadioCard
                    key={option}
                    name="conduct-level-edit"
                    value={option}
                    label={LEVEL_LABEL[option]}
                    description={LEVEL_HINT[option]}
                    checked={level === option}
                    onChange={() => setLevel(option)}
                  />
                ))}
              </div>
            </fieldset>

            <Field label="What happened" required>
              <Input
                value={summary}
                maxLength={300}
                onChange={(e) => {
                  const v = e.target.value;
                  setSummary(v);
                }}
              />
            </Field>

            <Field
              label="When it happened"
              required
              {...(dateProblem ? { error: dateProblem } : {})}
            >
              <Input
                type="date"
                value={incidentOn}
                max={today}
                onChange={(e) => {
                  const v = e.target.value;
                  setIncidentOn(v);
                }}
              />
            </Field>
          </>
        ) : (
          <div className="border-l-2 border-line pl-3">
            <p className="text-body-sm text-muted">
              {LEVEL_LABEL[action.level]}, {dayLabel(action.incidentOn)},
              confirmed {formatDateShort(action.acknowledgedAt, timeZone)}
            </p>
            <p className="mt-1 text-ink">{action.summary}</p>
          </div>
        )}

        <Field
          label="Counts until"
          help="Blank never lapses."
          {...(lapseProblem ? { error: lapseProblem } : {})}
        >
          <Input
            type="date"
            value={expiresOn}
            onChange={(e) => {
              const v = e.target.value;
              setExpiresOn(v);
            }}
          />
        </Field>

        <Field label="The detail">
          <Textarea
            rows={5}
            value={detail}
            maxLength={8000}
            onChange={(e) => {
              const v = e.target.value;
              setDetail(v);
            }}
          />
        </Field>

        <Field label="What was decided">
          <Textarea
            rows={3}
            value={outcome}
            maxLength={2000}
            onChange={(e) => {
              const v = e.target.value;
              setOutcome(v);
            }}
          />
        </Field>
      </div>
    </Modal>
  );
}

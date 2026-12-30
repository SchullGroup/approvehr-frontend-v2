"use client";

import { useState } from "react";
import { MessageSquareText, UserRoundPlus } from "lucide-react";
import {
  Button,
  Checkbox,
  Field,
  LedgerSection,
  Modal,
  Radio,
  RowActions,
  Textarea,
  useToast,
} from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import {
  OUTCOME_CHOICES,
  OUTCOME_LABELS,
  ownerLabel,
  type ApiExitGroup,
  type ApiExitTask,
  type ExitTaskOutcome,
  type UpdateTaskBody,
} from "@/lib/api/offboarding";
import { useEmployeeDirectory } from "@/lib/store/employees-api";
import { Select } from "@/components/ui";

/**
 * The checklist: a section per group, a row per line.
 *
 * Two claims, two people: the tick says it was done, "Mark as checked" says
 * somebody else saw it, and the API refuses to let one account make both. The
 * second is a control, never a gate on closing: an exit that could not close
 * because nobody was free to countersign would push people to do both.
 *
 * "Still not back" records what happened without ticking the line, so it keeps
 * blocking until the thing comes back or the company writes it off.
 */
export function Checklist({
  groups,
  closed,
  canTick,
  canWriteOff,
  canVerify,
  completedByMe,
  onUpdate,
  onVerify,
}: {
  groups: ApiExitGroup[];
  /** Nothing can change once the exit is closed or declined. */
  closed: boolean;
  canTick: (task: ApiExitTask) => boolean;
  /** Not on your own way out: writing off a laptop is the company's to do. */
  canWriteOff: boolean;
  /** `EDIT_RECORDS`. The second signature is not everybody's to give. */
  canVerify: boolean;
  /** A hint so the interface does not offer a refusal. The API is the control. */
  completedByMe: (task: ApiExitTask) => boolean;
  onUpdate: (taskId: string, body: UpdateTaskBody) => Promise<void>;
  onVerify: (taskId: string) => Promise<void>;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [recording, setRecording] = useState<ApiExitTask | null>(null);
  const [handing, setHanding] = useState<ApiExitTask | null>(null);

  async function run(taskId: string, action: () => Promise<void>) {
    setBusy(taskId);
    try {
      await action();
      return true;
    } catch (error) {
      toast.push({
        title: "That did not save",
        tone: "danger",
        detail:
          error instanceof ApiError
            ? error.message
            : "Something went wrong. Try again.",
      });
      return false;
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <div className="flex flex-col gap-10">
        {groups.map((group) => {
          const done = group.tasks.filter((task) => task.completed).length;
          return (
            <LedgerSection
              key={group.kind}
              title={group.label}
              action={
                <span className="tabular text-body-sm text-muted">
                  {done} of {group.tasks.length}
                </span>
              }
            >
              <ul className="divide-y divide-line border-b border-line">
                {group.tasks.map((task) => (
                  <TaskRow
                    key={task.id}
                    task={task}
                    closed={closed}
                    busy={busy === task.id}
                    canTick={canTick(task)}
                    canWriteOff={canWriteOff}
                    canVerify={canVerify}
                    tickedByMe={completedByMe(task)}
                    onTick={(next) =>
                      void run(task.id, () =>
                        onUpdate(task.id, { completed: next }),
                      )
                    }
                    onVerify={() => void run(task.id, () => onVerify(task.id))}
                    onRecord={() => setRecording(task)}
                    onHandOver={canVerify ? () => setHanding(task) : undefined}
                  />
                ))}
              </ul>
            </LedgerSection>
          );
        })}
      </div>

      {recording && (
        <OutcomeDialog
          /* Keyed so recording an outcome for a different task remounts with
             fresh state, rather than deriving state from props during
             render. */
          key={recording.id}
          task={recording}
          canWriteOff={canWriteOff}
          onClose={() => setRecording(null)}
          onSave={async (body) => {
            const ok = await run(recording.id, () =>
              onUpdate(recording.id, body),
            );
            if (ok) setRecording(null);
          }}
        />
      )}

      {handing && (
        <HandOverDialog
          /* Keyed so handing over a different task remounts with fresh
             state, rather than deriving state from props during render. */
          key={handing.id}
          task={handing}
          onClose={() => setHanding(null)}
          onSave={async (assigneeId) => {
            const ok = await run(handing.id, () =>
              onUpdate(handing.id, { assigneeId }),
            );
            if (ok) {
              toast.push({ title: "Handed over", tone: "success" });
              setHanding(null);
            }
          }}
        />
      )}
    </>
  );
}

/* -------------------------------------------------------------------------- */

function TaskRow({
  task,
  closed,
  busy,
  canTick,
  canWriteOff,
  canVerify,
  tickedByMe,
  onTick,
  onVerify,
  onRecord,
  onHandOver,
}: {
  task: ApiExitTask;
  closed: boolean;
  busy: boolean;
  canTick: boolean;
  canWriteOff: boolean;
  canVerify: boolean;
  /** True when this account ticked it off, so it cannot also confirm it. */
  tickedByMe: boolean;
  onTick: (next: boolean) => void;
  onVerify: () => void;
  onRecord: () => void;
  /** Absent for anybody who cannot reassign — HR only. */
  onHandOver?: (() => void) | undefined;
}) {
  const owner = ownerLabel(task.owner);
  const who =
    task.assigneeName && task.assigneeName !== owner
      ? `${owner} · ${task.assigneeName}`
      : owner;

  /* Equipment gets the four answers. Everything else gets one — writing it off —
     because "came back damaged" is not a sentence about a reference letter, and
     a mandatory line nobody can finish still needs a way out. */
  const choices = OUTCOME_CHOICES.filter((choice) =>
    choice.value === "WAIVED" ? canWriteOff : task.kind === "EQUIPMENT",
  );

  /* Once two people have signed a line off, correcting it means reopening it —
     so the outcome control goes away rather than quietly overwriting a
     confirmation. Equipment keeps it while unconfirmed, because "came back" and
     "came back damaged" are noticed a day apart. */
  const showOutcome =
    !closed &&
    canTick &&
    !task.verified &&
    (!task.completed || task.kind === "EQUIPMENT");

  return (
    <li className="flex items-start gap-4 py-3">
      <div className="min-w-0 flex-1">
        <Checkbox
          checked={task.completed}
          disabled={closed || busy || !canTick}
          onChange={(e) => onTick(e.target.checked)}
          label={
            <span className={task.completed ? "text-muted" : ""}>
              {task.label}
              {!task.mandatory && (
                <span className="font-normal text-muted"> (optional)</span>
              )}
            </span>
          }
          description={[
            who,
            task.outcome && task.outcome !== "DONE"
              ? OUTCOME_LABELS[task.outcome]
              : null,
            task.completed && task.completedByName
              ? `ticked by ${task.completedByName}`
              : null,
            task.verified
              ? task.verifiedByName
                ? `checked by ${task.verifiedByName}`
                : "checked"
              : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        />
        {task.note && (
          <p className="mt-1 ml-7 text-body-sm text-muted">{task.note}</p>
        )}
      </div>

      {/* The second signature: somebody else says they saw it. Offered only when
          there is something to confirm and this account may confirm it, because
          the API refuses to let one person make both claims. */}
      {!closed && task.completed && !task.verified && canVerify && (
        <Button
          variant="outline"
          size="sm"
          disabled={busy || tickedByMe}
          onClick={onVerify}
          {...(tickedByMe ? { title: "Somebody else has to check this" } : {})}
        >
          Mark as checked
        </Button>
      )}

      <RowActions
        label={`More for ${task.label}`}
        items={[
          {
            label:
              task.kind === "EQUIPMENT" ? "Say what happened" : "Write it off",
            icon: <MessageSquareText />,
            disabled: busy,
            onSelect: onRecord,
            available: showOutcome && choices.length > 0,
          },
          {
            label: task.assigneeName
              ? "Hand to somebody else"
              : "Give it to somebody",
            icon: <UserRoundPlus />,
            disabled: busy,
            onSelect: () => onHandOver?.(),
            available: Boolean(onHandOver) && !closed && !task.completed,
          },
        ]}
      />
    </li>
  );
}

/* -------------------------------------------------------------------------- */

/**
 * What happened to it.
 *
 * Every answer except "came back" needs a note, because each one is a claim
 * somebody will be asked about later — an insurance question, a final-pay
 * deduction, or a write-off in the accounts.
 *
 * ## Why the note is required whenever there already is one
 *
 * `PATCH /tasks/:id` takes `note` with a minimum length of one, so a note
 * cannot be *removed* once written — only replaced. Left alone, that produced a
 * row reading "Came back" with "Emeka says it is at home" underneath it: the
 * answer and the note contradicting each other, which is worse than either
 * alone. So a line that already carries a note has to be given a fresh one.
 *
 * TODO(clear-note): when the API accepts a null note, drop `alreadyNoted` from
 * `noteRequired` below and let an outdated line simply be cleared.
 */
function OutcomeDialog({
  task,
  canWriteOff,
  onClose,
  onSave,
}: {
  task: ApiExitTask;
  canWriteOff: boolean;
  onClose: () => void;
  onSave: (body: UpdateTaskBody) => Promise<void>;
}) {
  const choices = OUTCOME_CHOICES.filter((choice) =>
    choice.value === "WAIVED" ? canWriteOff : task.kind === "EQUIPMENT",
  );
  const first = choices[0];
  const [outcome, setOutcome] = useState<ExitTaskOutcome>(
    first ? first.value : "WAIVED",
  );
  const [note, setNote] = useState(task.note ?? "");
  const [busy, setBusy] = useState(false);

  const needsNote =
    choices.find((choice) => choice.value === outcome)?.needsNote ?? true;
  const alreadyNoted = task.note !== null;
  const noteRequired = needsNote || alreadyNoted;
  const ready = !noteRequired || note.trim().length > 0;

  return (
    <Modal
      open
      onClose={onClose}
      title={task.label}
      size="md"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="accent"
            disabled={!ready || busy}
            onClick={() => {
              setBusy(true);
              void onSave({
                outcome,
                ...(note.trim() ? { note: note.trim() } : {}),
              }).finally(() => setBusy(false));
            }}
          >
            {busy ? "Saving…" : "Save"}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2.5">
          {choices.map((choice) => (
            <Radio
              key={choice.value}
              name="exit-task-outcome"
              value={choice.value}
              checked={outcome === choice.value}
              onChange={() => setOutcome(choice.value)}
              label={choice.label}
              {...(choice.value === "NOT_RETURNED"
                ? { description: "Stays open until it comes back." }
                : {})}
            />
          ))}
        </div>

        <Field
          label="What happened"
          required={noteRequired}
          help={noteRequired ? undefined : "Optional."}
        >
          <Textarea
            rows={3}
            value={note}
            maxLength={1000}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Left it at home, bringing it Monday."
          />
        </Field>
      </div>
    </Modal>
  );
}

/* -------------------------------------------------------------------------- */

/**
 * Giving a line to a person.
 *
 * `PATCH /tasks/:id` has always taken an `assigneeId` and notified whoever the
 * line landed on. Nothing ever sent one, so every line owned by a *role* — "IT",
 * "Finance" — was owned by nobody, and a task with no name on it in a
 * thirty-person company is a task that gets done on the last day or not at all.
 *
 * The directory is loaded here rather than by the screen above, so opening a
 * leaver's page does not fetch two hundred people on the chance that somebody
 * reassigns something. This component only exists while the dialog is open.
 *
 * "Back to the role" sends `null`, which is the API's own way of saying the line
 * belongs to whoever is free again — a real answer, not a cleared field.
 */
function HandOverDialog({
  task,
  onClose,
  onSave,
}: {
  task: ApiExitTask;
  onClose: () => void;
  onSave: (assigneeId: string | null) => Promise<void>;
}) {
  const { employees, loading } = useEmployeeDirectory({ pageSize: 200 });
  const [assigneeId, setAssigneeId] = useState(task.assigneeId ?? "");
  const [busy, setBusy] = useState(false);

  return (
    <Modal
      open
      onClose={onClose}
      title={task.label}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="accent"
            disabled={busy || assigneeId === (task.assigneeId ?? "")}
            onClick={() => {
              setBusy(true);
              void onSave(assigneeId === "" ? null : assigneeId).finally(() =>
                setBusy(false),
              );
            }}
          >
            {busy ? "Saving…" : "Hand it over"}
          </Button>
        </div>
      }
    >
      <Field label="Who is doing it">
        <Select
          value={assigneeId}
          onChange={(e) => setAssigneeId(e.target.value)}
        >
          <option value="">
            {loading ? "Loading people…" : `Back to ${ownerLabel(task.owner)}`}
          </option>
          {employees.map((person) => (
            <option key={person.id} value={person.id}>
              {person.firstName} {person.lastName} · {person.jobTitle}
            </option>
          ))}
        </Select>
      </Field>
    </Modal>
  );
}

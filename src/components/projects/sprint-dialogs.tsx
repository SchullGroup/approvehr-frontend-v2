"use client";

import { useId, useState } from "react";
import {
  Button,
  ButtonLink,
  ConfirmDialog,
  Field,
  Input,
  Modal,
  Select,
  SuccessMoment,
  Textarea,
} from "@/components/ui";
import {
  completionFacts,
  sprintFigures,
  type CompletionDestination,
  type SprintFigures,
} from "@/lib/projects/backlog";
import { addDays } from "@/lib/projects/dates";
import {
  DEFAULT_SPRINT_DAYS,
  nextSprintDraft,
  sprintDatesProblem,
  startBlocker,
} from "@/lib/projects/sprints";
import {
  COMPLETE_CYCLE,
  CYCLE,
  CYCLE_GOAL,
  CYCLE_NAME,
  DELETE_CYCLE,
  EDIT_CYCLE,
  EFFORT,
  LATER,
  START_CYCLE,
  TAB_LABEL,
  TASK,
  count as countNoun,
} from "@/lib/projects/terms";
import type { CompleteSprintMove, Sprint } from "@/lib/projects/types";
import { useProject } from "./project-context";

/**
 * The four questions a sprint asks: start it, edit it, complete it, delete it.
 *
 * ## Stay mounted, keep the sprint
 *
 * Each dialog is mounted for good and told `open`, so `Modal` can play its exit.
 * That has two consequences, both handled here. The sprint it is about goes
 * `null` the moment it closes — and, for completing, the sprint is gone from the
 * project altogether a beat later — so each keeps the last one it was given
 * (`useHeld`, the adjust-state-during-render idiom; never a ref). And a draft
 * seeded once would greet the next sprint with the last one's text, so each draft
 * is reseeded on every open.
 *
 * ## Who may use them
 *
 * Starting, completing, editing and deleting are the lead's and HR's. The callers
 * only render the buttons for `canManage`; the API is the authority and says so
 * in its own words if it is ever asked by somebody else, which shows here, inside
 * the dialog, rather than as a toast over it.
 */

/** The last non-null value, kept so a closing dialog can still draw itself. */
function useHeld<T>(value: T | null): T | null {
  const [held, setHeld] = useState(value);
  if (value && value !== held) setHeld(value);
  return value ?? held;
}

/**
 * `value` while `live`, and what it last was when `live` stopped.
 *
 * Starting, completing or deleting a sprint changes the very figures the dialog
 * shows — completing leaves "Open 0" behind it — and the store applies the change
 * *before* the dialog is told to close, so the exit animation would play over the
 * new numbers. Callers pass `open && !busy`: frozen from the moment Save is
 * pressed, live again when the dialog next opens. Compared by content, because a
 * figures object is rebuilt on every render and comparing identities would never
 * settle.
 */
function useWhileLive<T>(value: T, live: boolean): T {
  const [held, setHeld] = useState(value);
  if (live && JSON.stringify(value) !== JSON.stringify(held)) setHeld(value);
  return live ? value : held;
}

const NO_FIGURES: SprintFigures = {
  issues: 0,
  points: 0,
  doneIssues: 0,
  donePoints: 0,
  openIssues: 0,
  openPoints: 0,
};

type Props = {
  sprint: Sprint | null;
  open: boolean;
  onClose: () => void;
};

/* ------------------------------------------------------------ start / edit -- */

type Draft = {
  name: string;
  startDate: string;
  endDate: string;
  goal: string;
};

function draftFor(
  sprint: Sprint,
  mode: "start" | "edit",
  today: string,
): Draft {
  /* Starting a sprint without dates would give the board no days to count, so a
     start offers a fortnight from today where there are none. Editing leaves
     what is there. */
  const start = sprint.startDate ?? (mode === "start" ? today : "");
  const end =
    sprint.endDate ??
    (mode === "start" ? addDays(today, DEFAULT_SPRINT_DAYS - 1) : "");
  return {
    name: sprint.name,
    startDate: start,
    endDate: end,
    goal: sprint.goal,
  };
}

export function SprintFormDialog({
  mode,
  sprint: given,
  open,
  onClose,
  onStarted,
}: Props & {
  mode: "start" | "edit";
  /** Called once a sprint has started, for the caller to go to the board. */
  onStarted?: () => void;
}) {
  const { project, issues, sprints, actions, today } = useProject();
  const formId = useId();
  const sprint = useHeld(given);
  /* Kept true after a save that worked: the dialog is on its way out, and what it
     shows must not change under the exit. Reset when it next opens. */
  const [busy, setBusy] = useState(false);
  const figures = useWhileLive(
    sprint ? sprintFigures(project.statuses, issues, sprint.id) : NO_FIGURES,
    open && !busy,
  );

  const [draft, setDraft] = useState<Draft>(() =>
    given ? draftFor(given, mode, today) : blankDraft(),
  );
  const [wasOpen, setWasOpen] = useState(open);
  const [nameError, setNameError] = useState<string | undefined>();
  const [datesError, setDatesError] = useState<string | undefined>();
  const [failure, setFailure] = useState<string | null>(null);

  if (open !== wasOpen) {
    setWasOpen(open);
    if (open && sprint) {
      setDraft(draftFor(sprint, mode, today));
      setNameError(undefined);
      setDatesError(undefined);
      setFailure(null);
      setBusy(false);
    }
  }

  if (!sprint) return null;

  const starting = mode === "start";
  /* Not once it has been sent: after it has started, "only a planned sprint can
     start" is true and would flash over the exit. */
  const blocker =
    starting && open && !busy ? startBlocker(sprint, sprints, issues) : null;
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!sprint || blocker) return;
    const name = draft.name.trim();
    let bad = false;
    if (!name) {
      setNameError(`Give the ${CYCLE.one} a name.`);
      bad = true;
    }
    const problem =
      starting && (!draft.startDate || !draft.endDate)
        ? `Set a start and an end date to start the ${CYCLE.one}.`
        : sprintDatesProblem(draft.startDate || null, draft.endDate || null);
    if (problem) {
      setDatesError(problem);
      bad = true;
    }
    if (bad) return;

    setBusy(true);
    setFailure(null);
    const edits = {
      name,
      goal: draft.goal.trim(),
      startDate: draft.startDate || null,
      endDate: draft.endDate || null,
    };
    const result = starting
      ? await actions.startSprint(sprint.id, edits, { quiet: true })
      : await actions.updateSprint(sprint.id, edits, { quiet: true });
    if (!result.ok) {
      setBusy(false);
      setFailure(result.message);
      return;
    }
    onClose();
    if (starting) onStarted?.();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={starting ? START_CYCLE : EDIT_CYCLE}
      {...(starting
        ? {
            description:
              figures.points > 0
                ? `${countNoun(figures.issues, "task")}, ${String(figures.points)} ${EFFORT.one}`
                : countNoun(figures.issues, "task"),
          }
        : {})}
      footer={
        <>
          <Refusal>{blocker ?? failure}</Refusal>
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          {!blocker && (
            <Button type="submit" form={formId} variant="accent" loading={busy}>
              {starting ? START_CYCLE : "Save"}
            </Button>
          )}
        </>
      }
    >
      <form id={formId} onSubmit={submit} noValidate className="space-y-4">
        <Field
          label={CYCLE_NAME}
          required
          {...(nameError ? { error: nameError } : {})}
        >
          <Input
            value={draft.name}
            maxLength={120}
            autoComplete="off"
            onChange={(event) => {
              set("name", event.target.value);
              if (nameError) setNameError(undefined);
            }}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Start date"
            required={starting}
            {...(datesError ? { error: datesError } : {})}
          >
            <Input
              type="date"
              value={draft.startDate}
              onChange={(event) => {
                set("startDate", event.target.value);
                if (datesError) setDatesError(undefined);
              }}
            />
          </Field>
          <Field label="End date" required={starting}>
            <Input
              type="date"
              value={draft.endDate}
              onChange={(event) => {
                set("endDate", event.target.value);
                if (datesError) setDatesError(undefined);
              }}
            />
          </Field>
        </div>
        <Field label={CYCLE_GOAL}>
          <Textarea
            rows={2}
            value={draft.goal}
            onChange={(event) => set("goal", event.target.value)}
          />
        </Field>
      </form>
    </Modal>
  );
}

/** Why it was refused, at the left of the buttons. */
function Refusal({ children }: { children: string | null }) {
  if (!children) return null;
  return (
    <p role="alert" className="mr-auto min-w-0 flex-1 text-body-sm text-ink">
      {children}
    </p>
  );
}

function blankDraft(): Draft {
  return { name: "", startDate: "", endDate: "", goal: "" };
}

/* ---------------------------------------------------------------- complete -- */

export function CompleteSprintDialog({ sprint: given, open, onClose }: Props) {
  const { project, issues, sprints, actions, today } = useProject();
  const formId = useId();
  const sprint = useHeld(given);
  /* Stays true after a completion that worked, so the exit plays over the figures
     it was asked with. Reset when the dialog next opens. */
  const [busy, setBusy] = useState(false);
  const figures = useWhileLive(
    sprint ? sprintFigures(project.statuses, issues, sprint.id) : NO_FIGURES,
    open && !busy,
  );

  const [dest, setDest] = useState("");
  const [wasOpen, setWasOpen] = useState(open);
  const [failure, setFailure] = useState<string | null>(null);
  /** Where the unfinished work went, once it is done. */
  const [finished, setFinished] = useState<CompletionDestination | null>(null);

  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setDest("");
      setFailure(null);
      setFinished(null);
      setBusy(false);
    }
  }

  if (!sprint) return null;

  const planned = sprints
    .filter((s) => s.state === "PLANNED" && s.id !== sprint.id)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  /* A choice that has since stopped being offered (that cycle was started or
     deleted by someone else) falls back to Later rather than being sent. */
  const choice =
    dest === "new" || planned.some((s) => s.id === dest) ? dest : "";

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!sprint) return;
    const move: CompleteSprintMove =
      choice === "new" ? "new" : choice === "" ? null : choice;
    const to: CompletionDestination =
      choice === "new"
        ? { kind: "new" }
        : choice === ""
          ? { kind: "backlog" }
          : {
              kind: "sprint",
              name:
                planned.find((s) => s.id === choice)?.name ?? `a ${CYCLE.one}`,
            };
    setBusy(true);
    setFailure(null);
    const result = await actions.completeSprint(
      sprint.id,
      move,
      nextSprintDraft(project, sprints, today),
      { quiet: true },
    );
    if (!result.ok) {
      setBusy(false);
      setFailure(result.message);
      return;
    }
    setFinished(to);
  }

  /* `figures` were frozen when the button was pressed, so both faces of the
     dialog read what the cycle held then. */
  if (finished) {
    const { done, moved } = completionFacts(figures, finished);
    return (
      <Modal open={open} onClose={onClose} title={sprint.name}>
        <SuccessMoment
          headingLevel={3}
          title={`${sprint.name} is complete`}
          {...(done ? { lead: done } : {})}
          {...(moved ? { details: [moved] } : {})}
          actions={
            <>
              <ButtonLink
                variant="accent"
                href={`/projects/${project.id}?view=backlog`}
                onClick={onClose}
              >
                Plan the next {CYCLE.one}
              </ButtonLink>
              <ButtonLink
                variant="outline"
                href={`/projects/${project.id}?view=reports`}
                onClick={onClose}
              >
                See {TAB_LABEL.reports}
              </ButtonLink>
            </>
          }
        />
      </Modal>
    );
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Complete ${sprint.name}`}
      footer={
        <>
          <Refusal>{failure}</Refusal>
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={formId} variant="accent" loading={busy}>
            {COMPLETE_CYCLE}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} noValidate className="space-y-5">
        <p className="tabular text-body-md text-ink">
          {figures.issues === 0
            ? `This ${CYCLE.one} has no ${TASK.many}.`
            : figures.openIssues === 0
              ? `Every ${TASK.one} is done.`
              : `${String(figures.doneIssues)} of ${countNoun(figures.issues, "task")} done, ${String(figures.openIssues)} left.`}
        </p>
        {figures.openIssues > 0 && (
          <Field
            label={
              figures.openIssues === 1
                ? `Move the unfinished ${TASK.one} to`
                : `Move the ${String(figures.openIssues)} unfinished ${TASK.many} to`
            }
          >
            <Select
              value={choice}
              onChange={(event) => setDest(event.target.value)}
            >
              <option value="">{LATER}</option>
              {planned.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
              <option value="new">A new {CYCLE.one}</option>
            </Select>
          </Field>
        )}
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------------------ delete -- */

export function DeleteSprintDialog({ sprint: given, open, onClose }: Props) {
  const { project, issues, actions } = useProject();
  const sprint = useHeld(given);
  const [busy, setBusy] = useState(false);
  const { issues: count } = useWhileLive(
    sprint ? sprintFigures(project.statuses, issues, sprint.id) : NO_FIGURES,
    open && !busy,
  );
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setBusy(false);
  }
  if (!sprint) return null;

  async function confirm() {
    if (!sprint) return;
    setBusy(true);
    const result = await actions.deleteSprint(sprint.id);
    if (!result.ok) {
      setBusy(false);
      return;
    }
    onClose();
  }

  return (
    <ConfirmDialog
      open={open}
      onClose={onClose}
      onConfirm={confirm}
      title={`Delete ${sprint.name}?`}
      confirmLabel={DELETE_CYCLE}
      loading={busy}
      body={
        count === 0
          ? `It has no ${TASK.many}. This cannot be undone.`
          : `Its ${countNoun(count, "task")} ${count === 1 ? "goes" : "go"} back to ${LATER}. This cannot be undone.`
      }
    />
  );
}

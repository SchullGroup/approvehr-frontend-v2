"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  Button,
  Disclosure,
  Field,
  Input,
  Modal,
  Select,
  Textarea,
  useToast,
} from "@/components/ui";
import { cn } from "@/lib/cn";
import { openSprints } from "@/lib/projects/board";
import { parsePoints } from "@/lib/projects/mutations";
import { whereItWent } from "@/lib/projects/where-it-went";
import { ApiError } from "@/lib/api/client";
import {
  CREATED_NOTE,
  CYCLE,
  DEFAULT_TYPE,
  EFFORT,
  INITIATIVE,
  LATER,
  NEW_INITIATIVE,
  NEW_TASK,
  TASK,
  TYPE_LABEL,
  displayType,
  isSimpleBoard,
} from "@/lib/projects/terms";
import {
  PICKABLE_ISSUE_TYPES,
  PRIORITIES,
  PRIORITY_LABEL,
  type IssueType,
  type NewIssueInput,
  type Priority,
} from "@/lib/projects/types";
import { AssigneeMenu } from "./assignees";
import { DueTimeInput } from "./due-time-input";
import { ObjectiveField } from "./objective-field";
import { closeTopPopup } from "./popups";
import { useProject } from "./project-context";
import {
  AttachButton,
  StagedList,
  attachStaged,
  useDropTarget,
  useStagedFiles,
} from "./task-files";
import { isUrgent } from "./task-parts";

type Draft = {
  type: IssueType;
  title: string;
  description: string;
  priority: Priority;
  points: string;
  epicId: string;
  sprintId: string;
  startDate: string;
  dueDate: string;
  dueTime: string;
  /** Everybody on it, the lead first. */
  assigneeIds: string[];
  /** The objective it counts towards; empty for none. */
  goalId: string;
};

/**
 * The API refused the cycle the task was put in: it closed, or it was deleted,
 * since the dialog opened. Anything else is a real refusal and is shown.
 */
function cycleIsGone(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    error.status === 422 &&
    /\bcycle\b/i.test(error.message)
  );
}

function blank(defaults: Partial<NewIssueInput>): Draft {
  return {
    type: displayType(defaults.type ?? DEFAULT_TYPE),
    title: "",
    description: "",
    priority: "MEDIUM",
    points: "",
    epicId: defaults.epicId ?? "",
    sprintId: defaults.sprintId ?? "",
    startDate: "",
    dueDate: "",
    dueTime: "",
    assigneeIds: [],
    goalId: "",
  };
}

/**
 * Make a task: what, who and when, and everything else under "More", which says
 * what is set in there. It stays mounted and reseeds its draft every time it
 * opens, so the last task's text never greets the next; the title takes focus.
 *
 * Nothing is said when the new task is on the screen behind the dialog. When it
 * is not (it went to a later cycle, a filter hides it, the tab has no tasks on
 * it), one line says where it went.
 *
 * A refusal from the API is shown inside the dialog, beside the form, rather than
 * as a toast over a dialog that is still open.
 *
 * ## Files
 *
 * "Attach files" (or a drop onto the form) stages files. Create makes the issue
 * first, then uploads and records each file on it, with its own progress. A file
 * that fails does not undo the issue: the dialog says the issue was created,
 * lists what did not attach and why, and offers to try those again — never to
 * create the issue twice. Only against the API; the demo keeps no files.
 */
export function CreateIssueDialog({
  open,
  onClose,
  defaults,
}: {
  open: boolean;
  onClose: () => void;
  defaults: Partial<NewIssueInput>;
}) {
  const {
    project,
    issues,
    sprints,
    actions,
    meId,
    connected,
    people,
    view,
    filter,
    today,
    dayOf,
  } = useProject();
  const toast = useToast();
  const formId = useId();
  const titleRef = useRef<HTMLInputElement>(null);

  const [draft, setDraft] = useState<Draft>(() => blank(defaults));
  const [wasOpen, setWasOpen] = useState(open);
  const [titleError, setTitleError] = useState<string | undefined>();
  const [dueError, setDueError] = useState<string | undefined>();
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /* Set once the issue exists but a file did not attach to it. */
  const [created, setCreated] = useState<{ id: string; key: string } | null>(
    null,
  );
  const staged = useStagedFiles();
  const drop = useDropTarget((files) => staged.add(files), connected);

  /* Reseeded on every open, from this open's defaults. Adjusting state during
     render, because the dialog stays mounted and a `useState` initialiser runs
     only once. */
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setDraft(blank(defaults));
      setTitleError(undefined);
      setFailure(null);
      setBusy(false);
      setCreated(null);
      staged.clear();
    }
  }

  useEffect(() => {
    if (!open) return;
    /* After the modal's own focus trap has put focus on its first control. */
    const timer = window.setTimeout(() => titleRef.current?.focus(), 0);
    return () => window.clearTimeout(timer);
  }, [open]);

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));

  const isEpic = draft.type === "EPIC";
  const scrum = project.type === "SCRUM";
  /* A simple board asks for no effort (U104): it has no cycles to plan with it. */
  const askEffort = !isEpic && !isSimpleBoard(project.type);
  const choices = openSprints(sprints);
  const cycle = choices.find((s) => s.id === draft.sprintId);
  /* What is set under More without anybody opening it. */
  const underMore = [
    draft.type === "BUG" ? TYPE_LABEL.BUG : null,
    isUrgent(draft.priority)
      ? `${PRIORITY_LABEL[draft.priority]} priority`
      : null,
    scrum && !isEpic ? (cycle?.name ?? LATER) : null,
  ].filter(Boolean);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const title = draft.title.trim();
    if (!title) {
      setTitleError("Add a title first.");
      titleRef.current?.focus();
      return;
    }
    /* A task and a problem always have a due date and time. An initiative may
       have neither: it is a group, and its span is its start date. */
    if (!isEpic && !draft.dueDate) {
      setDueError("Pick a due date.");
      return;
    }
    if (!isEpic && !draft.dueTime) {
      setDueError("Pick a due time.");
      return;
    }
    setBusy(true);
    setFailure(null);
    const input: NewIssueInput = {
      type: draft.type,
      title,
      description: draft.description,
      priority: draft.priority,
      points: askEffort ? parsePoints(draft.points) : null,
      epicId: isEpic ? null : draft.epicId || null,
      sprintId: isEpic || !scrum ? null : draft.sprintId || null,
      startDate: isEpic ? draft.startDate || null : null,
      dueDate: draft.dueDate || null,
      dueTime: draft.dueDate && draft.dueTime ? draft.dueTime : null,
      assigneeIds: draft.assigneeIds,
      ...(draft.goalId ? { goalId: draft.goalId } : {}),
    };
    let result = await actions.createIssue(input, { quiet: true });
    /* The cycle closed while the dialog was open (it was the running one when
       it opened). The task is still wanted, so it goes to Later, once, and the
       toast says why. */
    let cycleEnded = false;
    if (!result.ok && input.sprintId && cycleIsGone(result.error)) {
      result = await actions.createIssue(
        { ...input, sprintId: null },
        { quiet: true },
      );
      cycleEnded = result.ok;
    }
    if (!result.ok) {
      setBusy(false);
      setFailure(result.message);
      return;
    }
    const made = result.value;
    const issue = { id: made.id, key: made.key };
    const detail = cycleEnded
      ? CREATED_NOTE.cycleEnded
      : view
        ? whereItWent({
            view,
            project,
            issue: made,
            issues,
            sprints,
            today,
            doneDayOf: dayOf,
            filter,
            meId,
            nameOf: people.nameOf,
          })
        : null;
    const onScreen =
      detail === null &&
      (isEpic
        ? view === "roadmap"
        : view === "board" || view === "backlog" || view === "issues");
    if (!onScreen) {
      toast.push({
        tone: "success",
        title: `${issue.key} created`,
        ...(detail ? { detail } : {}),
      });
    }
    await attachFiles(issue);
  }

  /** Attach what is staged to the issue just made; close if all of it went. */
  async function attachFiles(issue: { id: string; key: string }) {
    setBusy(true);
    const failed = await attachStaged(issue, staged.items, staged);
    setBusy(false);
    if (failed > 0) {
      setCreated(issue);
      return;
    }
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        /* Escape closes an open list first, and keeps what was typed. */
        if (!closeTopPopup()) onClose();
      }}
      title={isEpic ? NEW_INITIATIVE : NEW_TASK}
      size="md"
      footer={
        created ? (
          <>
            <Button type="button" variant="ghost" onClick={onClose}>
              Close
            </Button>
            <Button
              type="button"
              variant="accent"
              loading={busy}
              onClick={() => void attachFiles(created)}
            >
              Try again
            </Button>
          </>
        ) : (
          <>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" form={formId} variant="accent" loading={busy}>
              Create {isEpic ? INITIATIVE.one : TASK.one}
            </Button>
          </>
        )
      }
    >
      {created && (
        <div className="space-y-3">
          <p role="status" className="text-body-sm text-ink">
            {created.key} was created without these files.
          </p>
          <StagedList
            items={staged.items}
            onRemove={staged.remove}
            busy={busy}
            label="Files that didn't attach"
          />
        </div>
      )}
      <form
        id={formId}
        onSubmit={submit}
        noValidate
        hidden={created !== null}
        className={cn(
          "space-y-4 rounded-md",
          drop.over &&
            "outline-2 outline-offset-4 outline-dashed outline-accent",
        )}
        {...drop.handlers}
      >
        <Field
          label="Title"
          required
          {...(titleError ? { error: titleError } : {})}
        >
          <Input
            ref={titleRef}
            value={draft.title}
            maxLength={240}
            placeholder="What needs doing"
            autoComplete="off"
            onChange={(e) => {
              set("title", e.target.value);
              if (titleError) setTitleError(undefined);
            }}
          />
        </Field>

        <Field label="Description">
          <Textarea
            value={draft.description}
            rows={2}
            className="min-h-20 field-sizing-content"
            onChange={(e) => set("description", e.target.value)}
          />
        </Field>

        <div className="space-y-1.5">
          <p className="text-body-sm font-medium text-ink">Who</p>
          <AssigneeMenu
            look="field"
            align="start"
            people={people}
            meId={meId}
            value={draft.assigneeIds}
            candidates={project.memberIds}
            onChange={(next) => set("assigneeIds", next)}
          />
        </div>

        <div
          className={cn(
            "grid gap-4",
            isEpic ? "sm:grid-cols-2" : "sm:grid-cols-[minmax(0,1fr)_auto]",
          )}
        >
          {isEpic && (
            <Field label="Start date">
              <Input
                type="date"
                value={draft.startDate}
                onChange={(e) => set("startDate", e.target.value)}
              />
            </Field>
          )}
          <Field
            label="Due date"
            required={!isEpic}
            {...(dueError && !draft.dueDate ? { error: dueError } : {})}
          >
            <Input
              type="date"
              value={draft.dueDate}
              onChange={(e) => {
                set("dueDate", e.target.value);
                if (dueError) setDueError(undefined);
                /* Clearing the date clears the time, on screen as on save. */
                if (!e.target.value) set("dueTime", "");
              }}
            />
          </Field>
          {!isEpic && (
            <Field
              label="Due time"
              required
              {...(dueError && draft.dueDate && !draft.dueTime
                ? { error: dueError }
                : {})}
            >
              <DueTimeInput
                required
                date={draft.dueDate}
                value={draft.dueTime}
                onChange={(next) => {
                  set("dueTime", next ?? "");
                  if (dueError) setDueError(undefined);
                }}
              />
            </Field>
          )}
        </div>

        <Disclosure
          title="More"
          meta={
            underMore.length > 0 ? (
              <span className="text-body-sm font-normal text-muted">
                {underMore.join(", ")}
              </span>
            ) : null
          }
          dense
          keepMounted
          region={false}
          className="border-0"
          buttonClassName="-mx-2 w-[calc(100%+1rem)] items-center px-2 py-2 [&>svg]:mt-0 [&>span>span:first-child]:flex-nowrap"
          panelClassName="border-t-0 px-0 pb-0 pt-2"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Type">
              <Select
                value={draft.type}
                onChange={(e) => set("type", e.target.value as IssueType)}
              >
                {PICKABLE_ISSUE_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {TYPE_LABEL[type]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Priority">
              <Select
                value={draft.priority}
                onChange={(e) => set("priority", e.target.value as Priority)}
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {PRIORITY_LABEL[p]}
                  </option>
                ))}
              </Select>
            </Field>
            {scrum && !isEpic && (
              <Field label={CYCLE.One}>
                <Select
                  value={draft.sprintId}
                  onChange={(e) => set("sprintId", e.target.value)}
                >
                  <option value="">{LATER}</option>
                  {choices.map((sprint) => (
                    <option key={sprint.id} value={sprint.id}>
                      {sprint.name}
                      {sprint.state === "ACTIVE" ? " (now)" : ""}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            {askEffort && (
              <Field label={EFFORT.One}>
                <Input
                  type="number"
                  min={0}
                  step={1}
                  inputMode="numeric"
                  value={draft.points}
                  onChange={(e) => set("points", e.target.value)}
                />
              </Field>
            )}
            <div className="space-y-4 sm:col-span-2">
              <ObjectiveField
                value={draft.goalId}
                assigneeId={draft.assigneeIds[0] ?? null}
                onChange={(next) => set("goalId", next)}
              />
              {connected && !created && (
                <AttachButton
                  look="quiet"
                  onFiles={(files) => void staged.add(files)}
                />
              )}
            </div>
          </div>
        </Disclosure>

        {/* Outside More: a file dropped on the form is seen at once. */}
        {connected && !created && (
          <StagedList
            items={staged.items}
            onRemove={staged.remove}
            busy={busy}
            label="Files to attach"
          />
        )}

        {failure && (
          <p role="alert" className="text-body-sm text-ink">
            {failure}
          </p>
        )}
      </form>
    </Modal>
  );
}

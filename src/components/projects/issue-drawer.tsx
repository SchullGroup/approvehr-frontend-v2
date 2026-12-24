"use client";

import { useId, useMemo, useState } from "react";
import { Link2, Plus, Trash2 } from "lucide-react";
import {
  ConfirmDialog,
  Disclosure,
  Drawer,
  RowActions,
  useToast,
  type RowActionItem,
} from "@/components/ui";
import { cn } from "@/lib/cn";
import { canDeleteComment } from "@/lib/projects/access";
import { assigneesOf, isOn } from "@/lib/projects/assignees";
import { openSprints } from "@/lib/projects/board";
import { dueLabel, isPastDue, nowHHMMIn } from "@/lib/projects/due";
import { describeActivity, type HistoryLookup } from "@/lib/projects/history";
import {
  childrenOf,
  parseLabels,
  parsePoints,
  storiesOf,
} from "@/lib/projects/mutations";
import { countProgress } from "@/lib/projects/progress";
import { byRank } from "@/lib/projects/rank";
import {
  CYCLE,
  EFFORT,
  INITIATIVE,
  LATER,
  STAGE,
  SUBTASK,
  TASK,
  TYPE_LABEL,
  WORK_TYPES,
  displayType,
  isSimpleBoard,
} from "@/lib/projects/terms";
import {
  PRIORITIES,
  PRIORITY_LABEL,
  type Issue,
  type IssueAttachment,
  type IssueComment,
  type NewIssueInput,
  type Priority,
  type Watcher,
} from "@/lib/projects/types";
import {
  checkboxTarget,
  effectiveStatus,
  isDone,
  sortStatuses,
} from "@/lib/projects/workflow";
import { useProjectActor } from "@/lib/store/project-session";
import { useIssueThread } from "@/lib/store/projects";
import { useSession } from "@/lib/store/session";
import { formatDateTimeShort } from "@/lib/time";
import { AssigneeMenu, AssigneeStack, Named } from "./assignees";
import { CommentItem } from "./comment-item";
import { DraftHeading, DraftInput, DraftTextarea } from "./draft-fields";
import { useFinishMarks } from "./finish-marks";
import { StatusPill } from "./glyphs";
import { LinkedTasks } from "./linked-tasks";
import { MentionComposer } from "./mention-composer";
import { IssueObjectiveLink } from "./objective-link";
import {
  PanelHeading,
  PanelRow,
  QUIET_ADD,
  QUIET_FIELD,
  QuietDate,
  QuietSelect,
} from "./panel-parts";
import { PersonAvatar, PersonName } from "./person";
import { closeTopPopup } from "./popups";
import { useProject } from "./project-context";
import { SectionTabs } from "./section-tabs";
import { SubtaskComposer } from "./subtask-composer";
import { TaskFiles } from "./task-files";
import {
  DueText,
  TASK_ROW,
  TaskTick,
  TickFace,
  isUrgent,
  type TickState,
} from "./task-parts";
import { Watchers } from "./watchers";

const NO_FILES: IssueAttachment[] = [];
const NO_WATCHERS: Watcher[] = [];

/**
 * One task, in a panel beside the board.
 *
 * Read from the top: what it is (with the tick that finishes it), where it has
 * got to, who is on it and when it is due. What is touched once in a while
 * (priority, objective, type, effort, cycle, initiative, labels, who follows it)
 * is one "More" line, which says what is set in there so nobody opens it to find
 * out. Then the description, the subtasks, the files and what has been said.
 *
 * ## It stays mounted
 *
 * The panel is always rendered and only its `open` flag moves, so `Drawer`'s own
 * exit animation can run; the task it shows is frozen at the last one while it
 * closes. Its body is keyed by the task's id, so switching tasks starts every
 * draft fresh instead of carrying the last task's half-typed text across.
 *
 * ## Changes are saved as they are made
 *
 * Choices and dates save on change; text saves when you leave it (`draft-fields`).
 * Each goes through `actions.patchIssue`, which applies it at once and rolls it
 * back, saying why, if the API refuses. A change that shows says nothing more.
 */
export function IssueDrawer({
  issue,
  onClose,
}: {
  issue: Issue | null;
  onClose: () => void;
}) {
  /* Frozen at the last issue while closing. `useState` with an update during
     render, never a ref: reading one during render is what this repo's lint
     forbids. */
  const [shown, setShown] = useState(issue);
  if (issue && issue !== shown) setShown(issue);

  return (
    <Drawer
      open={issue !== null}
      onClose={() => {
        /* A dropdown open inside the panel closes first, so Escape never throws
           away a half-made choice along with the drawer. */
        if (!closeTopPopup()) onClose();
      }}
      title={shown ? shown.key : "Task"}
      size="xl"
      /* The task's own title is what the panel is headed with; its number is
         small beside the close button. */
      className="sm:max-w-2xl [&>div:first-child]:border-b-0 [&>div:first-child]:pb-1 [&>div:first-child_h2]:text-body-sm [&>div:first-child_h2]:font-normal [&>div:first-child_h2]:text-muted"
    >
      {shown && <DrawerBody key={shown.id} issue={shown} onClose={onClose} />}
    </Drawer>
  );
}

/**
 * A field the reader may not change, shown as what it says.
 *
 * Not a switched-off control: a person without the right is never shown the
 * editor at all, only the value (or "None" when there is nothing to show).
 */
function Value({ children }: { children?: React.ReactNode }) {
  const empty =
    children === undefined ||
    children === null ||
    children === false ||
    children === "";
  return (
    <span className={cn("block min-w-0 break-words", empty && "text-muted")}>
      {empty ? "None" : children}
    </span>
  );
}

function DrawerBody({ issue, onClose }: { issue: Issue; onClose: () => void }) {
  const {
    project,
    issues,
    sprints,
    epics,
    issueById,
    actions,
    people,
    meId,
    canWork,
    canComment = canWork,
    canChangeStatus = canWork,
    canEditDetails = canWork,
    canManage,
    connected,
    timeZone,
    today,
    openIssue,
    personal,
  } = useProject();
  const toast = useToast();
  const actor = useProjectActor();
  /* `addedById` on a watcher is a user id, not an employee id. */
  const userId = useSession().user?.id ?? null;
  const { thread, reload: reloadThread } = useIssueThread(issue.id);
  const base = useId();

  const [confirming, setConfirming] = useState(false);
  const [addingKid, setAddingKid] = useState(false);
  const [tab, setTab] = useState<"comments" | "history">("comments");

  const statuses = useMemo(
    () => sortStatuses(project.statuses),
    [project.statuses],
  );
  const status = effectiveStatus(project.statuses, issue.statusId);
  const isEpic = issue.type === "EPIC";
  const isSubtask = issue.type === "SUBTASK";
  const kids = useMemo(
    () =>
      (isEpic
        ? storiesOf(issues, issue.id)
        : childrenOf(issues, issue.id)
      ).sort(byRank),
    [issues, issue.id, isEpic],
  );
  const progress = countProgress(project.statuses, kids);
  const parent = issue.parentId
    ? (issueById.get(issue.parentId) ?? null)
    : null;
  const epic = issue.epicId ? (issueById.get(issue.epicId) ?? null) : null;
  const planned = openSprints(sprints);
  const currentSprint = sprints.find((s) => s.id === issue.sprintId);
  const sprintChoices =
    currentSprint && currentSprint.state === "CLOSED"
      ? [...planned, currentSprint]
      : planned;

  /* Who can be put on it: a board's members; on a personal list, anybody at
     the company, with the list's owner always kept on it. */
  const assignable = personal
    ? people.people.map((p) => p.id)
    : project.memberIds;
  const locked = personal && project.leadId ? [project.leadId] : [];

  const save = (patch: Parameters<typeof actions.patchIssue>[1]) =>
    void actions.patchIssue(issue, patch);

  const lookup: HistoryLookup = {
    statusName: (id) => project.statuses.find((s) => s.id === id)?.name ?? null,
    personName: (id) => people.nameOf(id),
    sprintName: (id) => sprints.find((s) => s.id === id)?.name ?? null,
    issueKey: (id) => issueById.get(id)?.key ?? null,
  };

  const comments = [...thread.comments].reverse();
  const history = [...thread.activity].reverse();

  async function addKid(
    input: Pick<NewIssueInput, "title" | "assigneeIds" | "dueDate">,
  ): Promise<boolean> {
    const result = await actions.createIssue(
      isEpic
        ? { type: "TASK", epicId: issue.id, ...input }
        : { type: "SUBTASK", parentId: issue.id, ...input },
    );
    return result.ok;
  }

  async function remove() {
    const label = issue.key;
    onClose();
    const result = await actions.deleteIssue(issue);
    if (result.ok) toast.push({ tone: "success", title: `${label} deleted` });
  }

  async function copyLink() {
    const url = `${window.location.origin}${window.location.pathname}?issue=${issue.key}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.push({ tone: "success", title: `Link to ${issue.key} copied` });
    } catch {
      toast.push({
        tone: "info",
        title: "Could not copy the link",
        detail: "It is in the address bar.",
      });
    }
  }

  /* Files and watchers. Only the API keeps them, so the demo has neither. The
     issue's read says who may attach to the task itself and choose its
     watchers (`canAttachToTask`, `canManageWatchers`); everybody who can open
     it comments, with files. A watcher can be taken off by themselves, by
     whoever added them (a user id), or by whoever may manage: the lead or HR on
     a board, the owner or their leader on a personal task. */
  const isOwner =
    Boolean(personal) && meId !== null && meId === issue.assigneeId;
  /* On a personal task the author or its owner deletes a comment, as the API
     rules; HR and leaders, who may manage a board, may not. */
  /* Somebody who can read a board task and change nothing (a program's read
     access, or the Master grant) is offered no change at all, whoever wrote the
     comment: the API would refuse it, and a control that only refuses is noise. */
  const readOnly = !personal && !canWork;
  const canDelete = (c: IssueComment) =>
    !readOnly &&
    (personal
      ? (meId !== null && c.authorId === meId) || isOwner
      : canDeleteComment(actor, project, c));
  const canAttachToTask = connected && thread.canAttachToTask === true;
  const mayChooseWatchers = connected && thread.canManageWatchers === true;
  const mayRemoveWatcher = (w: Watcher) =>
    (meId !== null && w.id === meId) ||
    (userId !== null && w.addedById === userId) ||
    (personal ? mayChooseWatchers : canManage);
  const watchState = useMemo(
    () => ({
      watchers: thread.watchers ?? NO_WATCHERS,
      watching: thread.watching ?? false,
    }),
    [thread.watchers, thread.watching],
  );

  /* How it finished: the words go under the title, the acts into the one menu, the dialog where it
     was. Nothing for a task with no mark and nothing to offer; the server's refusal is shown as it
     wrote it, and the task is read again whether the write worked or not. */
  const finish = useFinishMarks(
    {
      issue,
      canMarkWontDo: connected && thread.canMarkWontDo === true,
      canAccept: connected && thread.canAccept === true,
      onSettled: () => {
        void actions.refreshIssue(issue);
        reloadThread();
      },
    },
    true,
  );
  const menuItems: RowActionItem[] = [
    ...finish.items,
    ...(personal
      ? []
      : [
          {
            label: "Copy link",
            icon: <Link2 />,
            onSelect: () => void copyLink(),
          },
        ]),
    ...(canWork
      ? [
          "separator" as const,
          {
            label: "Delete this task",
            icon: <Trash2 />,
            tone: "danger" as const,
            onSelect: () => setConfirming(true),
          },
        ]
      : []),
  ];

  const done = isDone(project.statuses, issue);
  const tick: TickState = done
    ? "done"
    : status.category === "IN_PROGRESS"
      ? "moving"
      : "todo";
  const late = !done && isPastDue(issue, today, nowHHMMIn(timeZone));
  const due = issue.dueDate ? (
    <DueText
      task={{ dueDate: issue.dueDate }}
      today={today}
      late={late}
      className="text-body-sm text-ink"
    />
  ) : null;
  const finishedOrBack = (row: Issue, isDoneNow: boolean) =>
    void actions.patchIssue(row, {
      statusId: checkboxTarget(project.statuses, isDoneNow).id,
    });

  /* What is set under More, so nobody has to open it to know. */
  const under = parent ?? epic;
  const set = [
    isUrgent(issue.priority)
      ? `${PRIORITY_LABEL[issue.priority]} priority`
      : null,
    currentSprint && !isEpic && !isSubtask ? currentSprint.name : null,
    parent ? null : (epic?.title ?? null),
    ...issue.labels,
  ].filter(Boolean);
  const nothingSaid = comments.length === 0;

  return (
    <div className="space-y-6">
      <div>
        {(under || isEpic || issue.type === "BUG") && (
          <nav
            aria-label="Where this task sits"
            className="mb-1 flex min-w-0 items-center gap-1.5 text-body-sm text-muted"
          >
            <span className="shrink-0">
              {isSubtask
                ? `${SUBTASK.One} of`
                : isEpic
                  ? INITIATIVE.One
                  : issue.type === "BUG"
                    ? `${TYPE_LABEL.BUG}${under ? " in" : ""}`
                    : "In"}
            </span>
            {under && (
              <button
                type="button"
                onClick={() => openIssue(under)}
                title={under.key}
                className="min-w-0 truncate rounded-sm text-ink underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-accent-text"
              >
                {under.title}
              </button>
            )}
          </nav>
        )}
        <div className="flex items-start gap-1">
          {canChangeStatus ? (
            <TaskTick
              state={tick}
              title={issue.title}
              onPress={() => finishedOrBack(issue, done)}
              className="-ml-2 pointer-coarse:-ml-3 pointer-coarse:-mt-1"
            />
          ) : (
            <span className="-ml-2 flex size-9 shrink-0 items-center justify-center">
              <TickFace state={tick} />
            </span>
          )}
          <div className="min-w-0 flex-1">
            <DraftHeading
              value={issue.title}
              aria-label="Summary"
              disabled={!canEditDetails}
              clean={(draft) => (draft.trim() ? draft.trim() : null)}
              onCommit={(title) => save({ title })}
              buttons
            />
          </div>
          <RowActions label="More for this task" items={menuItems} />
        </div>
      </div>

      <ConfirmDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          void remove();
        }}
        title={`Delete ${issue.key}?`}
        confirmLabel="Delete"
        tone="danger"
        body={`${
          isEpic && kids.length > 0
            ? `Its ${kids.length} ${kids.length === 1 ? `${TASK.one} stays` : `${TASK.many} stay`}, without an ${INITIATIVE.one}.`
            : kids.length > 0
              ? `Its ${kids.length} ${kids.length === 1 ? SUBTASK.one : SUBTASK.many} go with it.`
              : ""
        } This cannot be undone.`.trim()}
      />

      {finish.lines}
      {finish.dialog}

      <aside aria-label="Details">
        <PanelRow
          label={STAGE.One}
          htmlFor={canChangeStatus ? `${base}-status` : undefined}
        >
          {canChangeStatus ? (
            <QuietSelect
              id={`${base}-status`}
              value={status.id}
              onChange={(statusId) => save({ statusId })}
              face={<StatusPill status={status} className="text-ink" />}
            >
              {statuses.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </QuietSelect>
          ) : (
            <StatusPill status={status} className="text-ink" />
          )}
        </PanelRow>

        {(!personal || canWork) && (
          <PanelRow label="Who">
            {canWork ? (
              <AssigneeMenu
                look="words"
                meId={meId}
                people={people}
                value={assigneesOf(issue)}
                candidates={assignable}
                locked={locked}
                align="start"
                onChange={(next) => save({ assigneeIds: next })}
              />
            ) : (
              <Named people={people} ids={assigneesOf(issue)} everybody />
            )}
            {!personal &&
              canWork &&
              meId &&
              !isOn(issue, meId) &&
              project.memberIds.includes(meId) && (
                <button
                  type="button"
                  className="text-body-sm text-accent-text underline-offset-4 hover:underline"
                  onClick={() =>
                    save({ assigneeIds: [...assigneesOf(issue), meId] })
                  }
                >
                  Assign to me
                </button>
              )}
          </PanelRow>
        )}

        <PanelRow
          label="Due"
          htmlFor={canEditDetails ? `${base}-due` : undefined}
        >
          {canEditDetails ? (
            <>
              <QuietDate
                id={`${base}-due`}
                value={issue.dueDate ?? ""}
                onChange={(next) => save({ dueDate: next || null })}
                face={due ?? <span className="text-muted">Add a date</span>}
              />
              {issue.dueDate && (
                <QuietDate
                  type="time"
                  aria-label="Due time"
                  value={issue.dueTime ?? ""}
                  onChange={(next) => save({ dueTime: next || null })}
                  face={
                    issue.dueTime ?? (
                      <span className="text-muted">Add a time</span>
                    )
                  }
                />
              )}
            </>
          ) : (
            <Value>
              {issue.dueDate ? (
                <DueText
                  task={issue}
                  today={today}
                  late={late}
                  className="text-body-sm text-ink"
                />
              ) : null}
            </Value>
          )}
        </PanelRow>

        {personal?.setByName && (
          <PanelRow label="Set by">{personal.setByName}</PanelRow>
        )}

        <Disclosure
          title={<span className="font-normal text-muted">More</span>}
          meta={
            set.length > 0 ? (
              <span className="min-w-0 truncate text-body-sm font-normal text-muted">
                {set.join(", ")}
              </span>
            ) : null
          }
          level={3}
          dense
          keepMounted
          region={false}
          className="border-0"
          buttonClassName="-mx-2 w-[calc(100%+1rem)] items-center rounded-md px-2 py-2 [&>svg]:mt-0 [&>span>span:first-child]:flex-nowrap"
          panelClassName="border-t-0 px-0 pb-0 pt-1"
        >
          <PanelRow
            label="Priority"
            htmlFor={canWork ? `${base}-priority` : undefined}
          >
            {canWork ? (
              <QuietSelect
                id={`${base}-priority`}
                value={issue.priority}
                onChange={(next) => save({ priority: next as Priority })}
                face={PRIORITY_LABEL[issue.priority]}
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {PRIORITY_LABEL[p]}
                  </option>
                ))}
              </QuietSelect>
            ) : (
              <Value>{PRIORITY_LABEL[issue.priority]}</Value>
            )}
          </PanelRow>

          <IssueObjectiveLink
            issue={
              thread.canLinkObjective === undefined
                ? issue
                : { ...issue, canLinkObjective: thread.canLinkObjective }
            }
          />

          {/* A personal task is never an initiative: there is no timeline to put one on. */}
          <PanelRow
            label="Type"
            htmlFor={
              isEpic || isSubtask || personal || !canWork
                ? undefined
                : `${base}-type`
            }
          >
            {isEpic || isSubtask || personal || !canWork ? (
              <Value>{TYPE_LABEL[issue.type]}</Value>
            ) : (
              <QuietSelect
                id={`${base}-type`}
                value={displayType(issue.type)}
                onChange={(next) => save({ type: next as Issue["type"] })}
                face={TYPE_LABEL[issue.type]}
              >
                {WORK_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {TYPE_LABEL[type]}
                  </option>
                ))}
              </QuietSelect>
            )}
          </PanelRow>

          {project.type === "SCRUM" && !isEpic && !isSubtask && (
            <PanelRow
              label={CYCLE.One}
              htmlFor={canWork ? `${base}-sprint` : undefined}
            >
              {canWork ? (
                <QuietSelect
                  id={`${base}-sprint`}
                  value={issue.sprintId ?? ""}
                  onChange={(next) => save({ sprintId: next || null })}
                  face={currentSprint ? currentSprint.name : LATER}
                >
                  <option value="">{LATER}</option>
                  {sprintChoices.map((sprint) => (
                    <option key={sprint.id} value={sprint.id}>
                      {sprint.name}
                      {sprint.state === "ACTIVE"
                        ? " (now)"
                        : sprint.state === "CLOSED"
                          ? " (finished)"
                          : ""}
                    </option>
                  ))}
                </QuietSelect>
              ) : (
                <Value>{currentSprint ? currentSprint.name : LATER}</Value>
              )}
            </PanelRow>
          )}

          {!personal && !isEpic && !isSubtask && (
            <PanelRow
              label={INITIATIVE.One}
              htmlFor={canWork ? `${base}-epic` : undefined}
            >
              {canWork ? (
                <QuietSelect
                  id={`${base}-epic`}
                  value={issue.epicId ?? ""}
                  onChange={(next) => save({ epicId: next || null })}
                  face={
                    epic ? epic.title : <span className="text-muted">None</span>
                  }
                >
                  <option value="">None</option>
                  {epics.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.title}
                    </option>
                  ))}
                </QuietSelect>
              ) : (
                <Value>{epic ? epic.title : null}</Value>
              )}
            </PanelRow>
          )}

          {/* A simple board has no effort (U104), but a figure a task already
              carries is still shown and can be cleared. */}
          {!isEpic &&
            (!isSimpleBoard(project.type) || issue.points !== null) && (
              <PanelRow
                label={EFFORT.One}
                htmlFor={canWork ? `${base}-points` : undefined}
              >
                {canWork ? (
                  <DraftInput
                    id={`${base}-points`}
                    type="number"
                    min={0}
                    step={1}
                    inputMode="numeric"
                    placeholder="None"
                    value={issue.points === null ? "" : String(issue.points)}
                    clean={(draft) => {
                      if (draft.trim() === "") return "";
                      const points = parsePoints(draft);
                      return points === null ? null : String(points);
                    }}
                    onCommit={(next) => save({ points: parsePoints(next) })}
                    className={cn(QUIET_FIELD, "w-24")}
                  />
                ) : (
                  <Value>{issue.points === null ? null : issue.points}</Value>
                )}
              </PanelRow>
            )}

          <PanelRow
            label="Labels"
            htmlFor={canWork ? `${base}-labels` : undefined}
          >
            {canWork ? (
              <DraftInput
                id={`${base}-labels`}
                placeholder="None"
                value={issue.labels.join(", ")}
                clean={(draft) => parseLabels(draft).join(", ")}
                onCommit={(next) => save({ labels: parseLabels(next) })}
                className={cn(QUIET_FIELD, "w-[calc(100%+1rem)]")}
              />
            ) : (
              <Value>{issue.labels.join(", ")}</Value>
            )}
          </PanelRow>

          {isEpic && (
            <PanelRow
              label="Start"
              htmlFor={canWork ? `${base}-start` : undefined}
            >
              {canWork ? (
                <QuietDate
                  id={`${base}-start`}
                  value={issue.startDate ?? ""}
                  onChange={(next) => save({ startDate: next || null })}
                  face={
                    issue.startDate ? (
                      dueLabel({ dueDate: issue.startDate }, today, "card")
                    ) : (
                      <span className="text-muted">Add a date</span>
                    )
                  }
                />
              ) : (
                <Value>
                  {issue.startDate
                    ? dueLabel({ dueDate: issue.startDate }, today, "card")
                    : null}
                </Value>
              )}
            </PanelRow>
          )}

          {!personal && (
            <PanelRow label="Set by">
              <PersonName people={people} id={issue.reporterId} />
            </PanelRow>
          )}

          <When
            label="Created"
            at={formatDateTimeShort(issue.createdAt, timeZone)}
          />
          <When
            label="Updated"
            at={formatDateTimeShort(issue.updatedAt, timeZone)}
          />
          {/* In a Done column and not finished: the row says what is true, and when
              it was closed, and does not call it Done. */}
          {issue.wontDo ? (
            <When
              label="Won't do"
              at={formatDateTimeShort(issue.wontDo.at, timeZone)}
            />
          ) : (
            issue.doneAt && (
              <When
                label="Done"
                at={formatDateTimeShort(issue.doneAt, timeZone)}
              />
            )
          )}

          {connected && (
            <Watchers
              issueId={issue.id}
              state={watchState}
              meId={meId}
              people={people}
              candidates={
                personal ? people.people.map((p) => p.id) : project.memberIds
              }
              mayChoose={mayChooseWatchers}
              mayRemove={mayRemoveWatcher}
              readOnly={readOnly}
              onChanged={reloadThread}
            />
          )}
        </Disclosure>
      </aside>

      {canEditDetails ? (
        <DraftTextarea
          value={issue.description}
          rows={2}
          placeholder="Add a description"
          aria-label="Description"
          onCommit={(description) => save({ description })}
          buttons
          quiet
        />
      ) : (
        issue.description.trim() && (
          <p className="whitespace-pre-wrap break-words text-body-sm leading-relaxed text-ink">
            {issue.description}
          </p>
        )
      )}

      {/* What the task has, each under its name; then, on one line, what can be
          added to it. A part with nothing in it is only its "add". */}
      <div className="flex flex-wrap gap-x-5 gap-y-6 empty:hidden">
        {!isSubtask &&
          (kids.length > 0 || addingKid ? (
            <section
              aria-labelledby={`${base}-kids`}
              className="order-1 w-full"
            >
              <PanelHeading
                id={`${base}-kids`}
                {...(kids.length > 0
                  ? { count: `${progress.done} of ${progress.total} done` }
                  : {})}
              >
                {isEpic
                  ? `${TASK.Many} in this ${INITIATIVE.one}`
                  : SUBTASK.Many}
              </PanelHeading>
              {/* Not `overflow-hidden`: it would clip each row's people menu. */}
              <ul>
                {kids.map((kid) => {
                  const kidDone = isDone(project.statuses, kid);
                  const kidStatus = effectiveStatus(
                    project.statuses,
                    kid.statusId,
                  );
                  const face: TickState = kidDone
                    ? "done"
                    : kidStatus.category === "IN_PROGRESS"
                      ? "moving"
                      : "todo";
                  return (
                    <li key={kid.id} className={cn(TASK_ROW, "items-center")}>
                      {canChangeStatus ? (
                        <TaskTick
                          state={face}
                          title={kid.title}
                          onPress={() => finishedOrBack(kid, kidDone)}
                          className="-ml-2"
                        />
                      ) : (
                        <span className="-ml-2 flex size-9 shrink-0 items-center justify-center">
                          <TickFace state={face} />
                          <span className="sr-only">
                            {kidDone ? "Done" : "Not done"}
                          </span>
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => openIssue(kid)}
                        className={cn(
                          "min-w-0 flex-1 truncate rounded-sm py-2 text-left text-body-sm focus-visible:outline-2 focus-visible:outline-accent-text",
                          kidDone ? "text-muted" : "text-ink",
                        )}
                      >
                        {kid.title}
                      </button>
                      {kid.dueDate && !kidDone && (
                        <DueText
                          task={kid}
                          today={today}
                          late={isPastDue(kid, today, nowHHMMIn(timeZone))}
                          className="hidden sm:inline-flex"
                        />
                      )}
                      {canWork ? (
                        <AssigneeMenu
                          people={people}
                          value={assigneesOf(kid)}
                          candidates={assignable}
                          locked={locked}
                          label={`Assignees of ${kid.title}`}
                          onChange={(next) =>
                            void actions.patchIssue(kid, { assigneeIds: next })
                          }
                        />
                      ) : (
                        <AssigneeStack people={people} ids={assigneesOf(kid)} />
                      )}
                    </li>
                  );
                })}
              </ul>
              {addingKid ? (
                <SubtaskComposer
                  people={people}
                  candidates={assignable}
                  locked={locked}
                  noun={isEpic ? TASK.one : SUBTASK.one}
                  onCreate={addKid}
                  onClose={() => setAddingKid(false)}
                />
              ) : (
                canWork && (
                  <button
                    type="button"
                    onClick={() => setAddingKid(true)}
                    className={QUIET_ADD}
                  >
                    <Plus aria-hidden="true" className="size-4" />
                    Add {isEpic ? TASK.one : SUBTASK.one}
                  </button>
                )
              )}
            </section>
          ) : (
            canWork && (
              <div className="order-2">
                <button
                  type="button"
                  onClick={() => setAddingKid(true)}
                  className={QUIET_ADD}
                >
                  <Plus aria-hidden="true" className="size-4" />
                  Add {isEpic ? TASK.one : SUBTASK.one}
                </button>
              </div>
            )
          ))}

        {connected && (
          <TaskFiles
            issueId={issue.id}
            issueKey={issue.key}
            attachments={thread.attachments ?? NO_FILES}
            canAttach={canAttachToTask}
            canRemove={(file) =>
              !readOnly &&
              (file.uploadedBy === meId || (personal ? isOwner : canManage))
            }
            onChanged={reloadThread}
          />
        )}

        <LinkedTasks
          key={issue.id}
          issueId={issue.id}
          onChanged={reloadThread}
        />
      </div>

      <div className="border-t border-line pt-4">
        <SectionTabs
          label="Comments and history"
          items={[
            {
              id: "comments",
              label: "Comments",
              ...(nothingSaid ? {} : { count: comments.length }),
            },
            { id: "history", label: "History" },
          ]}
          value={tab}
          onChange={setTab}
        >
          {tab === "comments" ? (
            <div className="space-y-5">
              {canComment && meId && (
                <MentionComposer
                  people={people}
                  memberIds={project.memberIds}
                  meId={meId}
                  attach={connected ? { issueId: issue.id } : undefined}
                  onPost={async (body, attachments) => {
                    const result =
                      attachments.length > 0
                        ? await actions.addComment(issue.id, body, {
                            attachments,
                          })
                        : await actions.addComment(issue.id, body);
                    return result.ok;
                  }}
                />
              )}
              {nothingSaid && !(canComment && meId) && (
                <p className="text-body-sm text-muted">No comments</p>
              )}
              {!nothingSaid && (
                <ul className="space-y-5">
                  {comments.map((comment) => (
                    <CommentItem
                      key={comment.id}
                      comment={comment}
                      people={people}
                      memberIds={project.memberIds}
                      meId={meId}
                      timeZone={timeZone}
                      canEdit={
                        !readOnly && meId !== null && comment.authorId === meId
                      }
                      canDelete={canDelete(comment)}
                      onSave={async (body) =>
                        (await actions.editComment(issue.id, comment.id, body))
                          .ok
                      }
                      onDelete={() =>
                        void actions.deleteComment(issue.id, comment.id)
                      }
                    />
                  ))}
                </ul>
              )}
            </div>
          ) : history.length === 0 ? (
            <p className="text-body-sm text-muted">Nothing yet</p>
          ) : (
            <ul className="space-y-3">
              {history.map((row) => {
                const text = describeActivity(row, lookup);
                return (
                  <li key={row.id} className="flex items-start gap-2.5">
                    <PersonAvatar people={people} id={row.actorId} decorative />
                    <p className="min-w-0 flex-1 pt-0.5 text-body-sm text-muted">
                      <span className="font-medium text-ink">
                        {row.actorId ? people.nameOf(row.actorId) : "Someone"}
                      </span>{" "}
                      {text.verb}
                      {text.from !== null && text.to !== null && (
                        <>
                          {" "}
                          <span className="line-through">
                            {text.from}
                          </span> to <span className="text-ink">{text.to}</span>
                        </>
                      )}{" "}
                      <time
                        dateTime={row.at}
                        className="whitespace-nowrap text-meta"
                      >
                        {formatDateTimeShort(row.at, timeZone)}
                      </time>
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </SectionTabs>
      </div>
    </div>
  );
}

/** When something happened to the task, by the clock. */
function When({ label, at }: { label: string; at: string }) {
  return (
    <PanelRow label={label}>
      <span className="tabular">{at}</span>
    </PanelRow>
  );
}

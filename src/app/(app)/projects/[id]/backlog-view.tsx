"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ListPlus, Pencil, Plus, Trash2 } from "lucide-react";
import { Button, RowActions, useToast } from "@/components/ui";
import { DragGhost, useDragInto } from "@/components/ui/drag-into";
import { cn } from "@/lib/cn";
import { AddFromLaterDialog } from "@/components/projects/add-from-later-dialog";
import { BacklogRow } from "@/components/projects/backlog-row";
import { CycleHead } from "@/components/projects/cycle-head";
import { IssueFilterBar } from "@/components/projects/issue-filter-bar";
import { useProject } from "@/components/projects/project-context";
import { QuickAdd } from "@/components/projects/quick-add";
import {
  CompleteSprintDialog,
  DeleteSprintDialog,
  SprintFormDialog,
} from "@/components/projects/sprint-dialogs";
import {
  BACKLOG,
  buildBacklog,
  decodeChoice,
  listFor,
  moveOptions,
  resolveBacklogMove,
  resolveChoice,
  type SprintSection,
} from "@/lib/projects/backlog";
import {
  applyFilter,
  filterContext,
  isFiltering,
} from "@/lib/projects/filters";
import { nextSprintDraft, startBlocker } from "@/lib/projects/sprints";
import {
  ADD_FROM_LATER,
  COMPLETE_CYCLE,
  CYCLE,
  DELETE_CYCLE,
  EDIT_CYCLE,
  EFFORT,
  EMPTY,
  LATER,
  NEW_CYCLE,
  START_CYCLE,
  TAB_LABEL,
  TASK,
  count as countNoun,
} from "@/lib/projects/terms";
import type { Issue } from "@/lib/projects/types";
import { effectiveStatus, isDone } from "@/lib/projects/workflow";

/**
 * Plan: where the work is put in order and planned into cycles.
 *
 * A list per open cycle (the running one first), then Later. Rows are dragged
 * between lists to plan and within one to order, the top being picked up first,
 * and every one of those moves can also be made from the row's "Move to…" or
 * the task's own panel, so nothing needs a mouse. A cycle is filled several
 * tasks at a time from its "Add tasks from Later".
 *
 * What a move changes is decided in `lib/projects/backlog.ts`; this file draws the
 * lists and sends what it returns. A cycle's figures are its own and ignore the
 * filter: a filter narrows the rows, not the plan.
 *
 * Starting, completing, editing and deleting a cycle are the lead's and HR's
 * (`canManage`); anyone in the project can make one and plan by moving.
 */

type DialogKind = "start" | "edit" | "complete" | "delete" | "add";

export function BacklogView() {
  const {
    project,
    issues,
    sprints,
    epics,
    issueById,
    filter,
    meId,
    people,
    actions,
    canWork,
    canManage,
    timeZone,
    today,
    dayOf,
    openIssue,
  } = useProject();
  const router = useRouter();
  const toast = useToast();
  const scrum = project.type === "SCRUM";

  /* The backlog never lists a subtask, so typing one's name finds its parent. */
  const searchContext = useMemo(
    () => filterContext(issues, people.nameOf),
    [issues, people.nameOf],
  );
  const layout = useMemo(
    () =>
      buildBacklog({
        project,
        issues,
        sprints,
        today,
        doneDayOf: dayOf,
        visible: isFiltering(filter)
          ? (issue) =>
              applyFilter(
                [issue],
                filter,
                meId,
                project.statuses,
                project.memberDepartments,
                searchContext,
              ).length > 0
          : () => true,
      }),
    [project, issues, sprints, today, dayOf, filter, meId, searchContext],
  );
  const filtering = isFiltering(filter);

  /* ------------------------------------------------------------- the drag -- */

  const onDrop = useCallback(
    (
      moved: { id: string },
      section: string,
      point: { x: number; y: number },
    ) => {
      const issue = issueById.get(moved.id);
      if (!issue) return;
      const patch = resolveBacklogMove({
        issue,
        section,
        siblings: listFor(layout, section),
        beforeId: rowBefore(section, point.y, issue.id),
        scrum,
      });
      if (patch) void actions.patchIssue(issue, patch);
    },
    [issueById, layout, scrum, actions],
  );
  const canDrop = useCallback(() => canWork, [canWork]);
  const { drag, start } = useDragInto({ onDrop, canDrop });
  const held = drag ? issueById.get(drag.id) : undefined;

  /* A line above the row the drop would land in front of. Drawn on the DOM
     rather than held in state: it follows the pointer, and a state update per
     pointer move for a one-pixel rule is not worth the render. */
  useEffect(() => {
    if (!drag?.over) return;
    const before = rowBefore(drag.over, drag.y, drag.id);
    const row = before
      ? [...document.querySelectorAll<HTMLElement>("[data-row-id]")].find(
          (el) => el.dataset["rowId"] === before,
        )
      : undefined;
    row?.setAttribute("data-drop-before", "true");
    return () => row?.removeAttribute("data-drop-before");
  }, [drag]);

  /* ------------------------------------------------- the non-drag path -- */

  const choose = useCallback(
    async (issue: Issue, value: string) => {
      const choice = decodeChoice(value);
      if (!choice) return;
      const patch = resolveChoice({
        issue,
        choice,
        layout,
        sprints,
        statuses: project.statuses,
      });
      if (!patch) return;
      const result = await actions.patchIssue(issue, patch);
      if (!result.ok) return;
      /* Reordering is there to see. Another list can be off the screen. */
      if (choice.kind !== "section") return;
      const where =
        choice.section === BACKLOG
          ? LATER
          : (sprints.find((s) => s.id === choice.section)?.name ??
            `the ${CYCLE.one}`);
      toast.push({ tone: "success", title: `Moved to ${where}` });
    },
    [layout, sprints, project.statuses, actions, toast],
  );

  /* ------------------------------------------------------------ the cycles -- */

  const [dialog, setDialog] = useState<{
    kind: DialogKind;
    sprintId: string;
    open: boolean;
  }>({ kind: "start", sprintId: "", open: false });
  const show = (kind: DialogKind, sprintId: string) =>
    setDialog({ kind, sprintId, open: true });
  const hide = () => setDialog((d) => ({ ...d, open: false }));
  const target = sprints.find((s) => s.id === dialog.sprintId) ?? null;
  const about = (kind: DialogKind) => ({
    sprint: dialog.kind === kind ? target : null,
    open: dialog.open && dialog.kind === kind,
    onClose: hide,
  });

  /* A new cycle is named and dated for them, and changed under its menu. It is
     brought into view, because it lands under the cycles there already are. */
  const [creating, setCreating] = useState(false);
  const [made, setMade] = useState<string | null>(null);
  async function createSprint() {
    if (creating) return;
    setCreating(true);
    const result = await actions.createSprint(
      nextSprintDraft(project, sprints, today),
    );
    setCreating(false);
    if (result.ok) setMade(result.value.id);
  }
  const madeIsHere = layout.sprints.some((s) => s.sprint.id === made);
  useEffect(() => {
    if (!madeIsHere) return;
    [...document.querySelectorAll<HTMLElement>("[data-drop-id]")]
      .find((el) => el.dataset["dropId"] === made)
      ?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  }, [made, madeIsHere]);

  /* ---------------------------------------------------------------- the page -- */

  const newCycle = canWork && scrum && (
    <Button
      variant="outline"
      onClick={() => void createSprint()}
      loading={creating}
    >
      <Plus aria-hidden="true" className="size-4" />
      {NEW_CYCLE}
    </Button>
  );
  const nothingYet = issues.length === 0 && sprints.length === 0;
  /* The first cycle in line says what it is waiting for. Said on every one it
     would be the same line down the page. */
  const nextUp = layout.sprints.find((s) => s.sprint.state === "PLANNED");

  const rowFor = (issue: Issue) => (
    <BacklogRow
      key={issue.id}
      issue={issue}
      initiative={
        epics.length > 1 && issue.epicId
          ? (issueById.get(issue.epicId)?.title ?? null)
          : null
      }
      status={effectiveStatus(project.statuses, issue.statusId)}
      people={people}
      done={isDone(project.statuses, issue)}
      today={today}
      timeZone={timeZone}
      dragging={drag?.id === issue.id}
      canMove={canWork}
      options={moveOptions({
        issue,
        layout,
        sprints,
        statuses: project.statuses,
      })}
      onGrab={start(issue.id, "issue")}
      onOpen={() => openIssue(issue)}
      onChoose={(value) => void choose(issue, value)}
    />
  );
  const shownNote = (shown: number, all: number) =>
    filtering && shown < all ? <span>{shown} shown</span> : null;

  return (
    <div className="space-y-9">
      <h2 className="sr-only">{TAB_LABEL.backlog}</h2>

      {!nothingYet && <IssueFilterBar actions={newCycle} />}

      {layout.sprints.map((section) => (
        <CycleSection
          key={section.sprint.id}
          section={section}
          filtering={filtering}
          over={drag?.over === section.sprint.id}
          canWork={canWork}
          canManage={canManage}
          hasLater={layout.backlog.count > 0}
          blocker={startBlocker(section.sprint, sprints, issues)}
          isNext={nextUp === section}
          rowFor={rowFor}
          note={shownNote(section.shown.length, section.count)}
          onDo={(kind) => show(kind, section.sprint.id)}
        />
      ))}

      {scrum && layout.sprints.length === 0 && (
        <section className="flex flex-wrap items-center justify-between gap-3 border-y border-line py-4">
          <h3 className="text-body-md font-semibold text-ink">
            {sprints.length === 0
              ? EMPTY.noCycles
              : `No ${CYCLE.one} is planned`}
          </h3>
          {nothingYet && newCycle}
        </section>
      )}

      <PlanList
        id={BACKLOG}
        name={LATER}
        over={drag?.over === BACKLOG}
        head={
          <div className="flex min-h-9 flex-wrap items-center gap-x-4 text-body-sm text-muted">
            <h2 className="text-body-md font-semibold text-ink">{LATER}</h2>
            {layout.backlog.count > 0 && (
              <span className="tabular">
                {countNoun(layout.backlog.count, "task")}
              </span>
            )}
            {layout.backlog.points > 0 && (
              <span className="tabular">
                {layout.backlog.points} {EFFORT.one}
              </span>
            )}
            {shownNote(layout.backlog.shown.length, layout.backlog.count)}
          </div>
        }
      >
        {layout.backlog.shown.map(rowFor)}
        {layout.backlog.shown.length === 0 && (
          <EmptyRow>
            {filtering && layout.backlog.count > 0
              ? `No ${TASK.many} here match.`
              : `Nothing in ${LATER}.`}
          </EmptyRow>
        )}
        {canWork && (
          <li>
            <QuickAdd label={LATER} sprintId={null} />
          </li>
        )}
      </PlanList>

      {drag && held && (
        <DragGhost x={drag.x} y={drag.y}>
          {held.title}
        </DragGhost>
      )}

      <SprintFormDialog
        mode="start"
        {...about("start")}
        onStarted={() => router.push(`/projects/${project.id}`)}
      />
      <SprintFormDialog mode="edit" {...about("edit")} />
      <CompleteSprintDialog {...about("complete")} />
      <DeleteSprintDialog {...about("delete")} />
      <AddFromLaterDialog {...about("add")} later={layout.backlog.all} />
    </div>
  );
}

/* ------------------------------------------------------------------ pieces -- */

function CycleSection({
  section,
  filtering,
  over,
  canWork,
  canManage,
  hasLater,
  blocker,
  isNext,
  rowFor,
  note,
  onDo,
}: {
  section: SprintSection;
  filtering: boolean;
  over: boolean;
  canWork: boolean;
  canManage: boolean;
  /** There is something in Later to add. */
  hasLater: boolean;
  blocker: string | null;
  /** The first cycle still to start. */
  isNext: boolean;
  rowFor: (issue: Issue) => React.ReactNode;
  note: React.ReactNode;
  onDo: (kind: DialogKind) => void;
}) {
  const { sprint, shown, count } = section;
  const running = sprint.state === "ACTIVE";
  return (
    <PlanList
      id={sprint.id}
      name={sprint.name}
      over={over}
      head={
        <CycleHead
          sprint={sprint}
          action={
            <>
              {canManage && running && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => onDo("complete")}
                >
                  {COMPLETE_CYCLE}
                </Button>
              )}
              {canManage && !running && !blocker && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => onDo("start")}
                >
                  {START_CYCLE}
                </Button>
              )}
              {/* No button for what cannot happen yet, only what is left. An
                  empty cycle says it in its own list. */}
              {canManage && isNext && blocker && count > 0 && (
                <span className="text-body-sm text-muted">{blocker}</span>
              )}
              {/* The one thing here for somebody who works the tasks and does
                  not run the cycle: a button, not a menu of one. An empty cycle
                  offers it in its own list. */}
              {!canManage && canWork && hasLater && count > 0 && (
                <Button size="sm" variant="ghost" onClick={() => onDo("add")}>
                  {ADD_FROM_LATER}
                </Button>
              )}
              {canManage && (
                <RowActions
                  label={`More for ${sprint.name}`}
                  items={[
                    {
                      label: ADD_FROM_LATER,
                      icon: <ListPlus aria-hidden="true" />,
                      onSelect: () => onDo("add"),
                      available: canWork && hasLater,
                    },
                    {
                      label: EDIT_CYCLE,
                      icon: <Pencil aria-hidden="true" />,
                      onSelect: () => onDo("edit"),
                    },
                    {
                      label: DELETE_CYCLE,
                      icon: <Trash2 aria-hidden="true" />,
                      tone: "danger",
                      onSelect: () => onDo("delete"),
                      available: !running,
                    },
                  ]}
                />
              )}
            </>
          }
        >
          {note}
        </CycleHead>
      }
    >
      {shown.map(rowFor)}
      {shown.length === 0 && (
        <EmptyRow>
          {filtering && count > 0
            ? `No ${TASK.many} here match.`
            : `Nothing in this ${CYCLE.one} yet.`}
          {canWork && count === 0 && hasLater && (
            <Button size="sm" variant="outline" onClick={() => onDo("add")}>
              {ADD_FROM_LATER}
            </Button>
          )}
        </EmptyRow>
      )}
      {canWork && (
        <li>
          <QuickAdd label={sprint.name} sprintId={sprint.id} />
        </li>
      )}
    </PlanList>
  );
}

/**
 * One list. The whole of it is where a task can be dropped, heading and empty
 * space included, so a cycle can be dropped on without aiming at a row.
 */
function PlanList({
  id,
  name,
  over,
  head,
  children,
}: {
  id: string;
  name: string;
  over: boolean;
  head: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section
      data-drop-id={id}
      aria-label={name}
      className={cn(
        "rounded-lg transition-[background-color,box-shadow]",
        over && "bg-accent-soft shadow-[0_0_0_8px_var(--color-accent-soft)]",
      )}
    >
      {head}
      <ul className="mt-2 border-t border-line">{children}</ul>
    </section>
  );
}

function EmptyRow({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex min-h-13 flex-wrap items-center justify-between gap-3 border-b border-line py-2 text-body-sm text-muted">
      {children}
    </li>
  );
}

/**
 * The row a drop at `y` landed in front of, or null for the end of the list.
 * Read from the rows on screen — the filtered ones — which is why
 * `resolveBacklogMove` is then given the whole list to rank against.
 */
function rowBefore(
  section: string,
  y: number,
  movingId: string,
): string | null {
  const frame = [
    ...document.querySelectorAll<HTMLElement>("[data-drop-id]"),
  ].find((el) => el.dataset["dropId"] === section);
  if (!frame) return null;
  const rows = [...frame.querySelectorAll<HTMLElement>("[data-row-id]")].filter(
    (el) => el.dataset["rowId"] !== movingId,
  );
  for (const row of rows) {
    const box = row.getBoundingClientRect();
    if (y < box.top + box.height / 2) return row.dataset["rowId"] ?? null;
  }
  return null;
}

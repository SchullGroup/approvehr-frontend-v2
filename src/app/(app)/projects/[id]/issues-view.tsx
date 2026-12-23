"use client";

import { isPastDue, nowHHMMIn } from "@/lib/projects/due";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { useDragInto } from "@/components/ui/drag-into";
import { usePressToDrag } from "@/components/projects/use-press-to-drag";
import { firstStatusIn } from "@/lib/projects/my-tasks-board";
import { columnIssues, resolveDrop } from "@/lib/projects/board";
import { sortStatuses } from "@/lib/projects/workflow";
import {
  Button,
  Checkbox,
  EmptyState,
  RowActions,
  SortableTH,
  TBody,
  TD,
  TH,
  THead,
  TR,
  TableWrap,
  rowClick,
} from "@/components/ui";
import { cn } from "@/lib/cn";
import { StatusPill } from "@/components/projects/glyphs";
import { BulkLinkDialog } from "@/components/projects/bulk-link-dialog";
import { FinishTag } from "@/components/projects/finish-tag";
import { IssueFilterBar } from "@/components/projects/issue-filter-bar";
import { useMayLinkIssue } from "@/components/projects/objective-link";
import { BULK_LINK_LIMIT } from "@/lib/projects/bulk-link";
import { useBulkLink } from "@/lib/store/completions";
import { PersonAvatar, PersonName } from "@/components/projects/person";
import {
  DueText,
  TaskTick,
  TickFace,
  UrgentMark,
  type TickState,
} from "@/components/projects/task-parts";
import { assigneesOf } from "@/lib/projects/assignees";
import { useProject } from "@/components/projects/project-context";
import {
  applyFilter,
  filterContext,
  isFiltering,
} from "@/lib/projects/filters";
import {
  DEFAULT_SORT,
  nextSort,
  sortIssues,
  type SortKey,
} from "@/lib/projects/sort";
import {
  CYCLE,
  EFFORT,
  EMPTY,
  STAGE,
  TAB_LABEL,
  TASK,
  TYPE_LABEL,
  displayType,
  count as countNoun,
  isSimpleBoard,
} from "@/lib/projects/terms";
import { PRIORITY_LABEL, type Issue } from "@/lib/projects/types";
import { effectiveStatus, isDone } from "@/lib/projects/workflow";
import { formatDateShort } from "@/lib/time";

/** Which of the optional columns are on. Off by default; remembered on this device. */
const COLUMNS_KEY = "ahr.projects.list-columns";
type Extra = "key" | "priority" | "points" | "sprint" | "updated";
const EXTRAS: readonly Extra[] = [
  "key",
  "priority",
  "points",
  "sprint",
  "updated",
];

/** On a phone the row says it all under the title, so these are for wider screens. */
const SM = "hidden sm:table-cell";

function readExtras(raw: string | null): Extra[] {
  try {
    const parsed: unknown = JSON.parse(raw ?? "[]");
    return Array.isArray(parsed)
      ? EXTRAS.filter((extra) => parsed.includes(extra))
      : [];
  } catch {
    return [];
  }
}

/**
 * List: every task of the project in one sortable table, initiatives and
 * subtasks included. Press a row to open it, or its tick to finish it.
 *
 * Four columns answer what a list is read for: what, how far along, who, when.
 * The task's number, its priority, effort, cycle and last change are one menu
 * away and remembered on this device. Linking several tasks to an objective is
 * in the same menu: it turns the ticks into boxes to choose with until it is
 * done or cancelled.
 */
export function IssuesView() {
  const {
    project,
    issues,
    sprints,
    filter,
    meId,
    people,
    canWork,
    today,
    timeZone,
    openIssue,
    openCreate,
    actions,
  } = useProject();
  const [sort, setSort] = useState(DEFAULT_SORT);
  /* A simple board has no effort and no cycles (U104), so neither column, unless
     a task already carries one: a value somebody set is not hidden. */
  const simple = isSimpleBoard(project.type);
  const effortAvailable = !simple || issues.some((i) => i.points !== null);
  const cycleAvailable = !simple || issues.some((i) => i.sprintId !== null);
  const [extras, setExtras] = useState<Extra[]>([]);
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read after mount to match the server render
      setExtras(readExtras(localStorage.getItem(COLUMNS_KEY)));
    } catch {
      /* storage unavailable: the four */
    }
  }, []);
  const toggleExtra = (extra: Extra) => {
    const next = extras.includes(extra)
      ? extras.filter((e) => e !== extra)
      : [...extras, extra];
    setExtras(next);
    try {
      localStorage.setItem(COLUMNS_KEY, JSON.stringify(next));
    } catch {
      /* not remembered */
    }
  };
  const keyColumn = extras.includes("key");
  const priorityColumn = extras.includes("priority");
  const effortColumn = effortAvailable && extras.includes("points");
  const cycleColumn = cycleAvailable && extras.includes("sprint");
  const updatedColumn = extras.includes("updated");
  const columnItems = (
    [
      ["key", "Task number", true],
      ["priority", "Priority", true],
      ["points", EFFORT.One, effortAvailable],
      ["sprint", CYCLE.One, cycleAvailable],
      ["updated", "Updated", true],
    ] as const
  ).map(([extra, name, available]) => ({
    label: `${extras.includes(extra) ? "Hide" : "Show"} ${name.toLowerCase()}`,
    available,
    onSelect: () => toggleExtra(extra),
  }));
  const mayLink = useMayLinkIssue();
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [linking, setLinking] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const stopChoosing = () => {
    setChoosing(false);
    setPicked(new Set());
  };
  /* Something was changed, so the project is read again when the dialog closes. */
  const [stale, setStale] = useState(false);
  const bulkLink = useBulkLink();
  const headingRef = useRef<HTMLHeadingElement>(null);

  const searchContext = useMemo(
    () => filterContext(issues, people.nameOf),
    [issues, people.nameOf],
  );
  const rows = useMemo(
    () =>
      sortIssues(
        applyFilter(
          issues,
          filter,
          meId,
          project.statuses,
          project.memberDepartments,
          searchContext,
        ),
        sort,
        {
          statuses: project.statuses,
          sprints,
          nameOf: people.nameOf,
        },
      ),
    [
      issues,
      filter,
      meId,
      sort,
      project.statuses,
      project.memberDepartments,
      sprints,
      people.nameOf,
      searchContext,
    ],
  );

  /* Linking is optional, and offered only for the tasks this person may link: a
     member sees a tick on their own, the lead and HR on every one. Nobody who may
     link none of them is drawn a column of nothing. */
  const linkable = useMemo(
    () => rows.filter((i) => mayLink(i)),
    [rows, mayLink],
  );
  const selectable = choosing && linkable.length > 0;
  const chosen = useMemo(
    () => linkable.filter((i) => picked.has(i.id)),
    [linkable, picked],
  );
  const atLimit = chosen.length >= BULK_LINK_LIMIT;
  const toggle = (id: string) =>
    setPicked((now) => {
      const next = new Set(now);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const allShown = linkable.slice(0, BULK_LINK_LIMIT);
  const allChosen =
    allShown.length > 0 && allShown.every((i) => picked.has(i.id));

  const onSort = (column: string) => setSort(nextSort(sort, column as SortKey));
  const order = sort.dir === 1 ? "asc" : "desc";
  const th = (
    key: SortKey,
    label: string,
    align?: "right",
    className?: string,
  ) => (
    <SortableTH
      column={key}
      {...(className ? { className } : {})}
      active={sort.key}
      order={order}
      onSort={onSort}
      {...(align ? { align } : {})}
    >
      {label}
    </SortableTH>
  );

  /* A row is dragged to a stage once the pointer moves; while something is held,
     a band per stage opens above the table. Without a mouse, the stage is
     changed in the task itself. */
  const canMove = canWork && project.archived !== true;
  const columns = useMemo(
    () => sortStatuses(project.statuses),
    [project.statuses],
  );
  const moveTo = useCallback(
    (issue: Issue, statusId: string) => {
      const status = project.statuses.find((s) => s.id === statusId);
      if (!status) return;
      const patch = resolveDrop({
        issue,
        target: { statusId, laneKey: "all" },
        cell: columnIssues(project.statuses, status, issues),
        beforeId: null,
        mode: "none",
        memberIds: project.memberIds,
      });
      if (patch) void actions.patchIssue(issue, patch);
    },
    [project.statuses, project.memberIds, issues, actions],
  );
  const { drag, start } = useDragInto({
    onDrop: (moved, targetId) => {
      const issue = issues.find((i) => i.id === moved.id);
      if (issue) moveTo(issue, targetId);
    },
    canDrop: () => canMove,
  });
  /* One set of handlers for every row: the row says which issue it is. */
  const rowPress = usePressToDrag((event) => {
    const id = event.currentTarget.dataset["issueId"];
    if (id) start(id, "task")(event);
  });

  /* The tick: into the project's first Done stage, and back to its first one. */
  const finish = (issue: Issue, done: boolean) => {
    const to =
      firstStatusIn(project.statuses, done ? "TODO" : "DONE") ??
      firstStatusIn(project.statuses, "IN_PROGRESS");
    if (to) moveTo(issue, to.id);
  };

  if (issues.length === 0) {
    return (
      <EmptyState
        title={EMPTY.noTasks}
        {...(canWork
          ? {
              action: (
                <Button variant="outline" onClick={() => openCreate()}>
                  <Plus aria-hidden="true" className="size-4" />
                  Add the first one
                </Button>
              ),
            }
          : {})}
      />
    );
  }

  return (
    <div className="space-y-5">
      <h2 ref={headingRef} tabIndex={-1} className="sr-only">
        {TAB_LABEL.issues}
      </h2>

      <IssueFilterBar
        count={rows.length}
        actions={
          <RowActions
            label="Columns and more"
            items={[
              ...columnItems,
              "separator",
              {
                label: "Link several to an objective",
                available: linkable.length > 0 && !choosing,
                onSelect: () => setChoosing(true),
              },
            ]}
          />
        }
      />

      {selectable && (
        <div className="flex flex-wrap items-center gap-2 text-body-sm">
          <span className="mr-1 text-ink">
            {chosen.length === 0
              ? `Choose the ${TASK.many} to link.`
              : atLimit
                ? `${String(chosen.length)} chosen, the most at a time`
                : `${String(chosen.length)} chosen`}
          </span>
          {chosen.length > 0 && (
            <Button size="sm" variant="accent" onClick={() => setLinking(true)}>
              Link to an objective
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={stopChoosing}>
            Cancel
          </Button>
        </div>
      )}

      {drag && (
        <div
          className="grid gap-2"
          style={{
            gridTemplateColumns: `repeat(${String(columns.length)}, minmax(0, 1fr))`,
          }}
        >
          {columns.map((status) => (
            <div
              key={status.id}
              data-drop-id={status.id}
              className={cn(
                "rounded-lg border border-dashed px-3 py-4 text-center text-body-sm transition-colors",
                drag.over === status.id
                  ? "border-accent bg-accent-soft text-ink"
                  : "border-line-strong text-muted",
              )}
            >
              {status.name}
            </div>
          ))}
        </div>
      )}
      <TableWrap caption={`${TASK.Many} in this project`}>
        <THead>
          <TH className="w-10 pr-0">
            {selectable ? (
              <Checkbox
                hiddenLabel="Choose every task shown that you can link"
                checked={allChosen}
                indeterminate={chosen.length > 0 && !allChosen}
                onChange={() =>
                  setPicked(
                    allChosen ? new Set() : new Set(allShown.map((i) => i.id)),
                  )
                }
              />
            ) : (
              <span className="sr-only">Done</span>
            )}
          </TH>
          {keyColumn && th("key", "Number", undefined, SM)}
          {th("title", TASK.One)}
          {th("status", STAGE.One, undefined, SM)}
          {th("assignee", "Who", undefined, SM)}
          {priorityColumn && th("priority", "Priority", undefined, SM)}
          {effortColumn && th("points", EFFORT.One, "right", SM)}
          {cycleColumn && th("sprint", CYCLE.One, undefined, SM)}
          {th("due", "Due", undefined, SM)}
          {updatedColumn && th("updated", "Updated", undefined, SM)}
        </THead>
        <TBody>
          {rows.map((issue) => {
            const status = effectiveStatus(project.statuses, issue.statusId);
            const done = isDone(project.statuses, issue);
            const late = !done && isPastDue(issue, today, nowHHMMIn(timeZone));
            const sprint = sprints.find((s) => s.id === issue.sprintId);
            const type = displayType(issue.type);
            const others = assigneesOf(issue).length - 1;
            const tick: TickState = done
              ? "done"
              : status.category === "IN_PROGRESS"
                ? "moving"
                : "todo";
            const due = done ? null : (
              <DueText task={issue} today={today} late={late} />
            );
            return (
              <TR
                key={issue.id}
                interactive
                data-issue-id={issue.id}
                className={canMove ? "select-none" : undefined}
                onClick={rowClick(() => openIssue(issue))}
                {...(canMove ? rowPress : {})}
              >
                <TD
                  className="w-10 pr-0 align-top sm:align-middle"
                  onClick={(e) => e.stopPropagation()}
                >
                  {selectable ? (
                    mayLink(issue) && (
                      <Checkbox
                        hiddenLabel={`Choose ${issue.key} ${issue.title}`}
                        checked={picked.has(issue.id)}
                        disabled={atLimit && !picked.has(issue.id)}
                        onChange={() => toggle(issue.id)}
                      />
                    )
                  ) : canMove ? (
                    <TaskTick
                      state={tick}
                      title={issue.title}
                      onPress={() => finish(issue, done)}
                      className="-m-2 pointer-coarse:-m-3"
                    />
                  ) : (
                    <TickFace state={tick} />
                  )}
                </TD>
                {keyColumn && (
                  <TD
                    className={cn(SM, "tabular whitespace-nowrap text-muted")}
                  >
                    {issue.key}
                  </TD>
                )}
                <TD className="w-full max-w-0">
                  <span className="flex min-w-0 items-baseline gap-3">
                    <button
                      type="button"
                      onClick={() => openIssue(issue)}
                      className={cn(
                        "min-w-0 rounded-sm text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text sm:truncate",
                        done ? "text-muted" : "font-medium text-ink",
                      )}
                    >
                      {issue.title}
                    </button>
                    {type !== "TASK" && (
                      <span className="shrink-0 text-meta text-muted">
                        {TYPE_LABEL[type]}
                      </span>
                    )}
                    {!done && !priorityColumn && (
                      <UrgentMark
                        priority={issue.priority}
                        className="shrink-0"
                      />
                    )}
                  </span>
                  <span className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 sm:hidden">
                    <StatusPill status={status} />
                    <FinishTag
                      wontDo={issue.wontDo}
                      accepted={issue.accepted}
                    />
                    {due}
                    {issue.assigneeId && (
                      <PersonAvatar
                        people={people}
                        id={issue.assigneeId}
                        className="ml-auto"
                      />
                    )}
                  </span>
                </TD>
                <TD className={SM}>
                  {/* A task closed as won't do sits in its Done column and was not finished, so
                      the stage alone would read it as work somebody did. The same words as on
                      the card, the backlog and the Master list. */}
                  <span className="inline-flex items-center gap-3 whitespace-nowrap">
                    <StatusPill status={status} />
                    <FinishTag
                      wontDo={issue.wontDo}
                      accepted={issue.accepted}
                    />
                  </span>
                </TD>
                <TD className={SM}>
                  {issue.assigneeId && (
                    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                      <PersonName people={people} id={issue.assigneeId} />
                      {others > 0 && (
                        <span className="text-meta text-muted">+{others}</span>
                      )}
                    </span>
                  )}
                </TD>
                {priorityColumn && (
                  <TD className={cn(SM, "whitespace-nowrap")}>
                    {PRIORITY_LABEL[issue.priority]}
                  </TD>
                )}
                {effortColumn && (
                  <TD align="right" className={cn(SM, "tabular")}>
                    {issue.points ?? ""}
                  </TD>
                )}
                {cycleColumn && (
                  <TD className={cn(SM, "whitespace-nowrap text-muted")}>
                    {sprint?.name ?? ""}
                  </TD>
                )}
                <TD className={SM}>{due}</TD>
                {updatedColumn && (
                  <TD
                    className={cn(SM, "tabular whitespace-nowrap text-muted")}
                  >
                    {formatDateShort(issue.updatedAt, timeZone)}
                  </TD>
                )}
              </TR>
            );
          })}
          {rows.length === 0 && (
            <TR>
              <TD
                colSpan={
                  5 +
                  (keyColumn ? 1 : 0) +
                  (priorityColumn ? 1 : 0) +
                  (effortColumn ? 1 : 0) +
                  (cycleColumn ? 1 : 0) +
                  (updatedColumn ? 1 : 0)
                }
                className="py-8 text-center text-muted"
              >
                {isFiltering(filter)
                  ? `No ${TASK.many} match.`
                  : `No ${TASK.many}.`}
              </TD>
            </TR>
          )}
        </TBody>
      </TableWrap>

      <BulkLinkDialog
        open={linking}
        onClose={() => {
          setLinking(false);
          /* The list is read again once the answer has been read and closed,
             not behind it. */
          if (stale) {
            setStale(false);
            actions.refreshProject();
          }
        }}
        tasks={chosen}
        focusAfter={() => headingRef.current}
        run={(target) =>
          bulkLink(
            chosen.map((issue) => ({
              id: issue.id,
              key: issue.key,
              personId: issue.assigneeId ?? null,
            })),
            target,
          )
        }
        onDone={(result) => {
          setPicked(new Set());
          setChoosing(false);
          if (result.changed > 0) setStale(true);
        }}
      />
    </div>
  );
}

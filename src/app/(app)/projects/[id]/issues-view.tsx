"use client";

import { dueLabel, isPastDue, nowHHMMIn } from "@/lib/projects/due";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GripVertical, Plus } from "lucide-react";
import { useDragInto } from "@/components/ui/drag-into";
import { usePressToDrag } from "@/components/projects/use-press-to-drag";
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
import {
  IssueKey,
  PriorityIcon,
  StatusPill,
  TypeIcon,
} from "@/components/projects/glyphs";
import { BulkLinkDialog } from "@/components/projects/bulk-link-dialog";
import { FinishTag } from "@/components/projects/finish-tag";
import { IssueFilterBar } from "@/components/projects/issue-filter-bar";
import { useMayLinkIssue } from "@/components/projects/objective-link";
import { BULK_LINK_LIMIT } from "@/lib/projects/bulk-link";
import { useBulkLink } from "@/lib/store/completions";
import { PersonName } from "@/components/projects/person";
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
  NEW_TASK,
  STAGE,
  TAB_LABEL,
  TASK,
  count as countNoun,
  isSimpleBoard,
} from "@/lib/projects/terms";
import { PRIORITY_LABEL, type Issue } from "@/lib/projects/types";
import { effectiveStatus, isDone } from "@/lib/projects/workflow";
import { formatDateShort } from "@/lib/time";

/** Which of the three optional columns are on. Off by default; remembered on this device. */
const COLUMNS_KEY = "ahr.projects.list-columns";
type Extra = "points" | "sprint" | "updated";
const EXTRAS: readonly Extra[] = ["points", "sprint", "updated"];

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
 * All issues: every issue of the project in one sortable table, epics and
 * sub-tasks included. Click a row (or its summary) to open the drawer.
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
  /* Six columns by default; Effort, Cycle and Updated are one menu away. */
  const [extras, setExtras] = useState<Extra[]>([]);
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read after mount to match the server render
      setExtras(readExtras(localStorage.getItem(COLUMNS_KEY)));
    } catch {
      /* storage unavailable: the six */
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
  const effortColumn = effortAvailable && extras.includes("points");
  const cycleColumn = cycleAvailable && extras.includes("sprint");
  const updatedColumn = extras.includes("updated");
  const columnItems = (
    [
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
  const selectable = linkable.length > 0;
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
  const th = (key: SortKey, label: string, align?: "right") => (
    <SortableTH
      column={key}
      active={sort.key}
      order={order}
      onSort={onSort}
      {...(align ? { align } : {})}
    >
      {label}
    </SortableTH>
  );

  /* A row is dragged to a stage: its grip, or the whole row once the pointer
     moves. While something is held, a band per stage opens above the table. */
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

  if (issues.length === 0) {
    return (
      <EmptyState
        title={EMPTY.noTasks}
        {...(canWork
          ? {
              action: (
                <Button variant="primary" onClick={() => openCreate()}>
                  <Plus aria-hidden="true" className="size-4" />
                  {NEW_TASK}
                </Button>
              ),
            }
          : {})}
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2
            ref={headingRef}
            tabIndex={-1}
            className="text-h4 text-ink focus:outline-none"
          >
            {TAB_LABEL.issues}
          </h2>
          <p className="tabular mt-1 text-body-sm text-muted">
            {rows.length} of {countNoun(issues.length, "task")}
          </p>
        </div>
        <RowActions
          label="Columns in this list"
          triggerText="Columns"
          items={columnItems}
        />
      </div>

      <IssueFilterBar />

      {chosen.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-body-sm">
          <span className="text-ink">
            {chosen.length === 1
              ? "1 chosen"
              : `${String(chosen.length)} chosen`}
          </span>
          <Button size="sm" onClick={() => setLinking(true)}>
            Link to an objective
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setPicked(new Set())}
          >
            Clear choice
          </Button>
          {atLimit && (
            <span className="text-meta text-muted">
              Up to {String(BULK_LINK_LIMIT)} at a time.
            </span>
          )}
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
                "rounded-lg border-2 border-dashed px-3 py-4 text-center text-body-sm transition-colors",
                drag.over === status.id
                  ? "border-accent-line bg-accent-soft text-ink"
                  : "border-line text-muted",
              )}
            >
              Move to {status.name}
            </div>
          ))}
        </div>
      )}
      <TableWrap caption={`${TASK.Many} in this project`}>
        <THead>
          {selectable && (
            <TH className="w-10 pr-0">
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
            </TH>
          )}
          <TH className="w-16">
            <span className="sr-only">Move and type</span>
          </TH>
          {th("key", "Task number")}
          {th("title", "Title")}
          {th("status", STAGE.One)}
          {th("assignee", "Assignee")}
          {th("priority", "Priority")}
          {effortColumn && th("points", EFFORT.One, "right")}
          {cycleColumn && th("sprint", CYCLE.One)}
          {th("due", "Due")}
          {updatedColumn && th("updated", "Updated")}
        </THead>
        <TBody>
          {rows.map((issue) => {
            const status = effectiveStatus(project.statuses, issue.statusId);
            const done = isDone(project.statuses, issue);
            const overdue =
              !done && isPastDue(issue, today, nowHHMMIn(timeZone));
            const sprint = sprints.find((s) => s.id === issue.sprintId);
            return (
              <TR
                key={issue.id}
                interactive
                data-issue-id={issue.id}
                className={canMove ? "select-none" : undefined}
                onClick={rowClick(() => openIssue(issue))}
                {...(canMove ? rowPress : {})}
              >
                {selectable && (
                  <TD className="pr-0" onClick={(e) => e.stopPropagation()}>
                    {mayLink(issue) && (
                      <Checkbox
                        hiddenLabel={`Choose ${issue.key} ${issue.title}`}
                        checked={picked.has(issue.id)}
                        disabled={atLimit && !picked.has(issue.id)}
                        onChange={() => toggle(issue.id)}
                      />
                    )}
                  </TD>
                )}
                <TD className="pr-0">
                  <span className="inline-flex items-center gap-1">
                    {canMove && (
                      <button
                        type="button"
                        aria-label={`Move ${issue.key}`}
                        onPointerDown={(event) => {
                          /* The grip starts the drag itself; the row must not too. */
                          event.stopPropagation();
                          start(issue.id, "task")(event);
                        }}
                        onClick={(event) => event.stopPropagation()}
                        className="flex size-6 shrink-0 cursor-grab touch-none items-center justify-center rounded-sm text-faint hover:bg-canvas hover:text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text active:cursor-grabbing"
                      >
                        <GripVertical aria-hidden="true" className="size-4" />
                      </button>
                    )}
                    <TypeIcon type={issue.type} />
                  </span>
                </TD>
                <TD>
                  <IssueKey issueKey={issue.key} done={done} />
                </TD>
                <TD className="max-w-md">
                  <button
                    type="button"
                    onClick={() => openIssue(issue)}
                    className="block max-w-full truncate rounded-sm text-left font-medium text-ink hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text"
                  >
                    {issue.title}
                  </button>
                </TD>
                <TD>
                  {/* A task closed as won't do sits in its Done column and was not finished, so
                      the stage alone would read it as work somebody did. The same words as on
                      the card, the backlog and the Master list. */}
                  <span className="inline-flex flex-wrap items-center gap-2">
                    <StatusPill status={status} />
                    <FinishTag
                      wontDo={issue.wontDo}
                      accepted={issue.accepted}
                    />
                  </span>
                </TD>
                <TD>
                  <PersonName
                    people={people}
                    id={issue.assigneeId}
                    className="whitespace-nowrap"
                  />
                  {assigneesOf(issue).length > 1 && (
                    <span className="ml-1 text-meta text-muted">
                      +{assigneesOf(issue).length - 1}
                    </span>
                  )}
                </TD>
                <TD>
                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                    <PriorityIcon priority={issue.priority} />
                    {PRIORITY_LABEL[issue.priority]}
                  </span>
                </TD>
                {effortColumn && (
                  <TD align="right" className="tabular">
                    {issue.points ?? ""}
                  </TD>
                )}
                {cycleColumn && (
                  <TD className="whitespace-nowrap text-muted">
                    {sprint?.name ?? ""}
                  </TD>
                )}
                <TD
                  className={cn(
                    "tabular whitespace-nowrap",
                    overdue ? "font-medium text-warning-text" : "text-muted",
                  )}
                >
                  {issue.dueDate ? dueLabel(issue, today, "card") : ""}
                </TD>
                {updatedColumn && (
                  <TD className="tabular whitespace-nowrap text-muted">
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
                  (selectable ? 8 : 7) +
                  (effortColumn ? 1 : 0) +
                  (cycleColumn ? 1 : 0) +
                  (updatedColumn ? 1 : 0)
                }
                className="py-8 text-center text-muted"
              >
                {isFiltering(filter)
                  ? `No ${TASK.many} match these filters.`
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
          if (result.changed > 0) setStale(true);
        }}
      />
    </div>
  );
}

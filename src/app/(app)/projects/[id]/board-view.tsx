"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import {
  AttentionMark,
  Button,
  ButtonLink,
  EmptyState,
  Select,
  type BadgeTone,
} from "@/components/ui";
import { useDragInto } from "@/components/ui/drag-into";
import {
  BoardGhost,
  useFlip,
  type Settle,
} from "@/components/projects/board-motion";
import { cn } from "@/lib/cn";
import { IssueCard } from "@/components/projects/issue-card";
import { IssueFilterBar } from "@/components/projects/issue-filter-bar";
import { PersonAvatar } from "@/components/projects/person";
import { useProject } from "@/components/projects/project-context";
import { TypeIcon } from "@/components/projects/glyphs";
import { CompleteSprintDialog } from "@/components/projects/sprint-dialogs";
import { useQueryParam } from "@/components/projects/use-query-param";
import {
  SWIMLANE_LABEL,
  boardScope,
  hiddenDoneCount,
  columnIssues,
  decodeDropTarget,
  encodeDropTarget,
  laneGroups,
  resolveDrop,
  sprintStrip,
  subtaskTallies,
  type Swimlanes,
} from "@/lib/projects/board";
import {
  applyFilter,
  filterContext,
  isFiltering,
} from "@/lib/projects/filters";
import { sprintPoints } from "@/lib/projects/progress";
import {
  COMPLETE_CYCLE,
  CYCLE,
  EFFORT,
  EMPTY,
  LATER,
  LIMIT,
  TAB_LABEL,
  TASK,
  count as countNoun,
} from "@/lib/projects/terms";
import type { Issue, StatusCategory } from "@/lib/projects/types";
import { isDone, sortStatuses, wipState } from "@/lib/projects/workflow";
import { shortDate } from "@/lib/today";

/**
 * The board: a Scrum project's active sprint, or a Kanban project's flow.
 *
 * Columns are the project's statuses in order; each shows how many issues it
 * holds, against its WIP limit if it has one (marked once over, advisory: nothing
 * blocks). Swimlanes split the same columns by assignee or by epic, and dropping
 * a card into another lane changes that field too.
 *
 * The drag is the house one (`useDragInto`: pointer events, so it works on touch
 * and in a test) rather than the browser's HTML5 drag. Every card also has a
 * "Move to…" menu and the drawer has a Status field, so nothing needs a drag.
 */

const CATEGORY_RULE: Record<StatusCategory, string> = {
  TODO: "border-t-line-strong",
  IN_PROGRESS: "border-t-accent",
  DONE: "border-t-accent-text",
};

const COLUMN_WIDTH = "17.5rem";

export function BoardView() {
  const {
    project,
    issues,
    sprints,
    issueById,
    filter,
    meId,
    people,
    actions,
    canWork,
    canManage,
    today,
    dayOf,
    openIssue,
    openCreate,
  } = useProject();

  const [lanesParam, setLanesParam] = useQueryParam("lanes", "none");
  const [completing, setCompleting] = useState(false);
  const mode: Swimlanes =
    lanesParam === "assignee" || lanesParam === "epic" ? lanesParam : "none";

  const statuses = useMemo(
    () => sortStatuses(project.statuses),
    [project.statuses],
  );
  const hiddenDone = useMemo(
    () => hiddenDoneCount({ project, issues, today, doneDayOf: dayOf }),
    [project, issues, today, dayOf],
  );
  const scope = useMemo(
    () =>
      boardScope({
        project,
        issues,
        sprints,
        today,
        doneDayOf: dayOf,
      }),
    [project, issues, sprints, today, dayOf],
  );
  const tallies = useMemo(
    () => subtaskTallies(project.statuses, issues),
    [project.statuses, issues],
  );
  /* From every task, not just the board's: a subtask outside the sprint still
     brings its parent up when its name is typed. */
  const searchContext = useMemo(
    () => filterContext(issues, people.nameOf),
    [issues, people.nameOf],
  );
  const shown = useMemo(
    () =>
      applyFilter(
        scope.issues,
        filter,
        meId,
        project.statuses,
        project.memberDepartments,
        searchContext,
      ),
    [
      scope.issues,
      filter,
      meId,
      project.statuses,
      project.memberDepartments,
      searchContext,
    ],
  );
  const lanes = useMemo(
    () =>
      laneGroups({
        mode,
        issues: shown,
        allIssues: issues,
        nameOf: people.nameOf,
      }),
    [mode, shown, issues, people.nameOf],
  );

  /** Every cell of the grid, in display order, by its drop id. */
  const cells = useMemo(() => {
    const map = new Map<string, Issue[]>();
    for (const lane of lanes) {
      for (const status of statuses) {
        map.set(
          encodeDropTarget({ statusId: status.id, laneKey: lane.key }),
          columnIssues(project.statuses, status, lane.items),
        );
      }
    }
    return map;
  }, [lanes, statuses, project.statuses]);

  const columnCount = useCallback(
    (statusId: string) => {
      let n = 0;
      for (const lane of lanes) {
        n +=
          cells.get(encodeDropTarget({ statusId, laneKey: lane.key }))
            ?.length ?? 0;
      }
      return n;
    },
    [lanes, cells],
  );

  /* Where the card in the hand would land: a cell and a place in it. Drives the
     gap the other cards open up, and is what a release uses. */
  const [slot, setSlot] = useState<{ cellId: string; index: number } | null>(
    null,
  );
  const slotRef = useRef<{ cellId: string; index: number } | null>(null);
  const [grab, setGrab] = useState<{
    w: number;
    h: number;
    dx: number;
    dy: number;
    html: string;
  } | null>(null);
  const settleRef = useRef<Settle | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  useFlip(gridRef, settleRef);

  const drop = useCallback(
    (movedId: string, targetId: string, point: { x: number; y: number }) => {
      const issue = issueById.get(movedId);
      const target = decodeDropTarget(targetId);
      if (!issue || !target) return;
      const cell = cells.get(targetId) ?? [];
      const patch = resolveDrop({
        issue,
        target,
        cell,
        beforeId:
          slotRef.current?.cellId === targetId
            ? (cell.filter((c) => c.id !== issue.id)[slotRef.current.index]
                ?.id ?? null)
            : cardBefore(targetId, point.y, issue.id),
        mode,
        memberIds: project.memberIds,
      });
      if (patch) void actions.patchIssue(issue, patch);
    },
    [issueById, cells, mode, project.memberIds, actions],
  );

  const grabRef = useRef(grab);
  useEffect(() => {
    grabRef.current = grab;
  }, [grab]);
  const onDrop = useCallback(
    (
      moved: { id: string },
      targetId: string,
      point: { x: number; y: number },
    ) => {
      const g = grabRef.current;
      if (g)
        settleRef.current = {
          id: moved.id,
          left: point.x - g.dx,
          top: point.y - g.dy,
          tilt: 3,
        };
      drop(moved.id, targetId, point);
    },
    [drop],
  );
  const canDrop = useCallback(() => canWork, [canWork]);
  const { drag, start } = useDragInto({ onDrop, canDrop });
  const held = drag ? issueById.get(drag.id) : undefined;
  const dragId = drag?.id ?? null;
  /* The gap: wherever the pointer says, or back where the card came from while
     it is held over nothing. */
  const where = gapAt(dragId, slot, cells);

  /* While a card is held, work out where it would land on every move. Measured
     from layout offsets, which a running slide animation does not disturb, and
     with the gap itself taken out so the answer does not flip back and forth as
     the cards move. */
  useEffect(() => {
    if (!dragId) return;
    const move = (event: PointerEvent) => {
      const under = document.elementFromPoint(event.clientX, event.clientY);
      const cell = under?.closest<HTMLElement>("[data-drop-id]") ?? null;
      let next: { cellId: string; index: number } | null = null;
      if (cell && canWork) {
        const box = cell.getBoundingClientRect();
        const pointer = event.clientY - box.top;
        const gap = cell.querySelector<HTMLElement>("[data-placeholder]");
        const shift = gap ? gap.offsetHeight + 8 : 0;
        let seen = false;
        let index = 0;
        for (const child of Array.from(cell.children) as HTMLElement[]) {
          if (child.dataset["placeholder"] !== undefined) {
            seen = true;
            continue;
          }
          if (child.dataset["moving"] !== undefined) continue;
          if (child.dataset["flip"] === undefined) continue;
          const top = child.offsetTop - (seen ? shift : 0);
          if (pointer > top + child.offsetHeight / 2) index += 1;
        }
        next = { cellId: cell.dataset["dropId"] ?? "", index };
      }
      slotRef.current = next;
      setSlot((was) =>
        was?.cellId === next?.cellId && was?.index === next?.index ? was : next,
      );
    };
    window.addEventListener("pointermove", move);
    return () => {
      window.removeEventListener("pointermove", move);
      slotRef.current = null;
      setSlot(null);
    };
  }, [dragId, canWork]);

  const grabCard =
    (issue: Issue) => (event: React.PointerEvent<HTMLElement>) => {
      const card = event.currentTarget.closest<HTMLElement>("[data-card-id]");
      if (card) {
        const box = card.getBoundingClientRect();
        setGrab({
          w: box.width,
          h: box.height,
          dx: event.clientX - box.left,
          dy: event.clientY - box.top,
          html: card.outerHTML,
        });
      }
      start(issue.id, "issue")(event);
    };

  const moveTo = (issue: Issue, statusId: string) => {
    const target = encodeDropTarget({ statusId, laneKey: "all" });
    const cell = columnIssues(
      project.statuses,
      statuses.find((s) => s.id === statusId)!,
      shown,
    );
    const patch = resolveDrop({
      issue,
      target: decodeDropTarget(target)!,
      cell,
      beforeId: null,
      mode: "none",
      memberIds: project.memberIds,
    });
    if (patch) void actions.patchIssue(issue, patch);
  };

  const sprint = scope.sprint;

  /* Kept mounted across the board becoming "No active cycle": completing the
     cycle is exactly what removes the header it was opened from, and the dialog
     should leave the way it arrived. A `key`, so it is the same dialog in both. */
  const completeDialog = (
    <CompleteSprintDialog
      key="complete-sprint"
      sprint={sprint}
      open={completing}
      onClose={() => setCompleting(false)}
    />
  );

  /* Scrum with nothing started: the board has nothing to show, and the next
     step is the backlog. */
  if (project.type === "SCRUM" && !scope.sprint) {
    return (
      <div className="space-y-6">
        <EmptyState
          title={EMPTY.noActiveCycle}
          description={`Plan a ${CYCLE.one} on the ${TAB_LABEL.backlog} tab and start it. Its ${TASK.many} show up here as columns you can move work across.`}
          action={
            <ButtonLink
              variant="primary"
              href={`/projects/${project.id}?view=backlog`}
            >
              Go to {TAB_LABEL.backlog}
            </ButtonLink>
          }
        />
        {completeDialog}
      </div>
    );
  }

  const filtering = isFiltering(filter);

  return (
    <div className="space-y-5">
      {sprint ? (
        <SprintHeader
          {...(canManage ? { onComplete: () => setCompleting(true) } : {})}
        />
      ) : (
        <div>
          <h2 className="text-h4 text-ink">Simple board</h2>
          <p className="mt-1 text-body-sm text-muted">
            Done work drops off after 14 days.
            {hiddenDone > 0 && (
              <>
                {" "}
                {hiddenDone === 1
                  ? `1 finished ${TASK.one} older than 14 days is hidden.`
                  : `${hiddenDone} finished ${TASK.many} older than 14 days are hidden.`}{" "}
                <Link
                  className="font-medium text-accent-text underline-offset-4 hover:underline"
                  href={`/projects/${project.id}?view=issues&status=DONE`}
                >
                  View all done {TASK.many}
                </Link>
              </>
            )}
          </p>
        </div>
      )}

      <IssueFilterBar
        extra={
          <div className="w-[calc(50%-0.5rem)] sm:w-52">
            <Select
              aria-label="Swimlanes"
              value={mode}
              onChange={(event) => setLanesParam(event.target.value, "replace")}
            >
              {(Object.keys(SWIMLANE_LABEL) as Swimlanes[]).map((key) => (
                <option key={key} value={key}>
                  {SWIMLANE_LABEL[key]}
                </option>
              ))}
            </Select>
          </div>
        }
      />

      <div className="scroll-x -mx-5 px-5 pb-2 sm:-mx-7 sm:px-7">
        <div ref={gridRef} className="min-w-max space-y-4">
          <div
            className="grid gap-3"
            style={{
              gridTemplateColumns: `repeat(${statuses.length}, ${COLUMN_WIDTH})`,
            }}
          >
            {statuses.map((status) => {
              const count = columnCount(status.id);
              const state = wipState(count, status.wipLimit);
              return (
                <div
                  key={status.id}
                  className={cn(
                    /* `relative` is load-bearing: the count carries `sr-only` text,
                       which is absolutely positioned, and without a positioned
                       ancestor inside the scroller its containing block is the page —
                       so it escapes the board's clipping and widens the document
                       (and on a phone, the whole layout viewport). */
                    "relative flex items-center gap-2 rounded-lg border border-t-[3px] border-line bg-sunken px-3 py-2.5",
                    CATEGORY_RULE[status.category],
                  )}
                >
                  <h3 className="min-w-0 flex-1 truncate text-body-sm font-semibold text-ink">
                    {status.name}
                  </h3>
                  <span
                    className={cn(
                      "tabular text-body-sm",
                      state === "over"
                        ? "font-semibold text-warning-text"
                        : "text-muted",
                    )}
                    title={
                      status.wipLimit !== null
                        ? `${LIMIT.One} ${status.wipLimit}`
                        : undefined
                    }
                  >
                    <span className="sr-only">
                      {state === "over"
                        ? `${countNoun(count, "task")}, over the ${LIMIT.one} of ${status.wipLimit}`
                        : countNoun(count, "task")}
                    </span>
                    <span aria-hidden="true">
                      {count}
                      {status.wipLimit !== null ? `/${status.wipLimit}` : ""}
                    </span>
                  </span>
                  {state === "over" && (
                    <AttentionMark
                      text={`Over the ${LIMIT.one} of ${status.wipLimit}`}
                    />
                  )}
                </div>
              );
            })}
          </div>

          {lanes.map((lane) => (
            <section
              key={lane.key}
              aria-label={lane.label ?? TASK.Many}
              className="space-y-2"
            >
              {lane.label !== null && (
                <h3 className="sticky left-0 flex w-fit items-center gap-2 text-body-sm font-semibold text-ink">
                  {lane.kind === "assignee" && (
                    <PersonAvatar
                      people={people}
                      id={lane.key === "none" ? null : lane.key}
                    />
                  )}
                  {lane.kind === "epic" && lane.key !== "none" && (
                    <TypeIcon type="EPIC" />
                  )}
                  <span>{lane.label}</span>
                  <span className="tabular font-normal text-muted">
                    {lane.items.length}
                  </span>
                </h3>
              )}
              <div
                className="grid items-start gap-3"
                style={{
                  gridTemplateColumns: `repeat(${statuses.length}, ${COLUMN_WIDTH})`,
                }}
              >
                {statuses.map((status) => {
                  const id = encodeDropTarget({
                    statusId: status.id,
                    laneKey: lane.key,
                  });
                  const items = cells.get(id) ?? [];
                  const over = drag?.over === id;
                  return (
                    <ul
                      key={id}
                      data-drop-id={id}
                      aria-label={`${status.name}${lane.label ? `, ${lane.label}` : ""}`}
                      className={cn(
                        "relative flex min-h-24 flex-col gap-2 rounded-lg border p-2 transition-colors",
                        over
                          ? "border-accent bg-accent-soft"
                          : "border-transparent bg-sunken",
                      )}
                    >
                      {(() => {
                        const nodes: React.ReactNode[] = [];
                        let place = 0;
                        const gapHere = (n: number) =>
                          dragId !== null &&
                          where?.cellId === id &&
                          where.index === n;
                        for (const issue of items) {
                          const moving = issue.id === dragId;
                          if (!moving && gapHere(place)) {
                            nodes.push(
                              <li
                                key="gap"
                                data-placeholder=""
                                data-flip="gap"
                                aria-hidden="true"
                                className="rounded-md border border-dashed border-accent bg-accent-soft"
                                style={{ height: grab?.h }}
                              />,
                            );
                          }
                          nodes.push(
                            <li
                              key={issue.id}
                              data-flip={`card:${issue.id}`}
                              {...(moving ? { "data-moving": "" } : {})}
                              className={
                                moving
                                  ? "pointer-events-none invisible absolute h-0 overflow-hidden"
                                  : undefined
                              }
                            >
                              <IssueCard
                                issue={issue}
                                subtasks={tallies.get(issue.id) ?? null}
                                epic={
                                  issue.epicId
                                    ? (issueById.get(issue.epicId) ?? null)
                                    : null
                                }
                                statuses={statuses}
                                people={people}
                                today={today}
                                done={isDone(project.statuses, issue)}
                                dragging={false}
                                canMove={canWork}
                                onGrab={grabCard(issue)}
                                onOpen={() => openIssue(issue)}
                                onMove={(statusId) => moveTo(issue, statusId)}
                              />
                            </li>,
                          );
                          if (!moving) place += 1;
                        }
                        if (gapHere(place)) {
                          nodes.push(
                            <li
                              key="gap"
                              data-placeholder=""
                              data-flip="gap"
                              aria-hidden="true"
                              className="rounded-md border border-dashed border-accent bg-accent-soft"
                              style={{ height: grab?.h }}
                            />,
                          );
                        }
                        return nodes;
                      })()}
                      {items.filter((i) => i.id !== dragId).length === 0 &&
                        !(dragId !== null && where?.cellId === id) && (
                          <li className="flex flex-1 items-center justify-center rounded-md border border-dashed border-line-strong px-3 py-5 text-center text-meta text-faint">
                            {canWork ? "Drop a task here" : "Nothing here"}
                          </li>
                        )}
                    </ul>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      </div>

      {shown.length === 0 && !filtering && (
        <div className="flex flex-wrap items-center gap-3 text-body-sm text-muted">
          <span>
            {project.type === "KANBAN"
              ? `No ${TASK.many} yet.`
              : `This ${CYCLE.one} has no ${TASK.many}.`}
          </span>
          {project.type === "KANBAN" ? (
            canWork && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => openCreate()}
              >
                <Plus aria-hidden="true" className="size-4" />
                Create the first one
              </Button>
            )
          ) : (
            <Link
              className="font-medium text-accent-text underline-offset-4 hover:underline"
              href={`/projects/${project.id}?view=backlog`}
            >
              Add some from {LATER}
            </Link>
          )}
        </div>
      )}
      {shown.length === 0 && filtering && (
        <p className="text-body-sm text-muted">
          No {TASK.many} match these filters.
        </p>
      )}

      {drag && held && grab && <BoardGhost x={drag.x} y={drag.y} grab={grab} />}

      {completeDialog}
    </div>
  );
}

/** The card a drop at `y` landed in front of, or null for the end of the cell. */
function cardBefore(
  targetId: string,
  y: number,
  movingId: string,
): string | null {
  const cell = [
    ...document.querySelectorAll<HTMLElement>("[data-drop-id]"),
  ].find((el) => el.dataset["dropId"] === targetId);
  if (!cell) return null;
  const cards = [
    ...cell.querySelectorAll<HTMLElement>("[data-card-id]"),
  ].filter((el) => el.dataset["cardId"] !== movingId);
  for (const card of cards) {
    const box = card.getBoundingClientRect();
    if (y < box.top + box.height / 2) return card.dataset["cardId"] ?? null;
  }
  return null;
}

function SprintHeader({ onComplete }: { onComplete?: () => void }) {
  const { project, issues, sprints, today } = useProject();
  const sprint = sprints.find((s) => s.state === "ACTIVE");
  if (!sprint) return null;
  const { left, late } = sprintStrip(sprint, today);
  const points = sprintPoints(project.statuses, issues, sprint);
  const tone: BadgeTone = late ? "danger" : "neutral";
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-h4 text-ink">{sprint.name}</h2>
        {onComplete && (
          <Button size="sm" onClick={onComplete}>
            {COMPLETE_CYCLE}
          </Button>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-body-sm text-muted">
        {sprint.goal && <span>{sprint.goal}</span>}
        {sprint.startDate && sprint.endDate && (
          <span className="tabular">
            {shortDate(sprint.startDate)} – {shortDate(sprint.endDate)}
          </span>
        )}
        {left !== null && (
          <span
            className={cn(
              "tabular rounded-full border px-2.5 py-0.5 text-meta font-medium",
              tone === "danger"
                ? "border-warning-line bg-warning-soft text-warning-text"
                : "border-line bg-surface text-body",
            )}
          >
            {late
              ? `${Math.abs(left)} ${Math.abs(left) === 1 ? "day" : "days"} over`
              : `${left} ${left === 1 ? "day" : "days"} left`}
          </span>
        )}
        <span>
          <strong className="tabular font-semibold text-ink">
            {points.done}
          </strong>{" "}
          of{" "}
          <strong className="tabular font-semibold text-ink">
            {points.total}
          </strong>{" "}
          {EFFORT.one} done
        </span>
      </div>
    </div>
  );
}

function gapAt(
  dragId: string | null,
  slot: { cellId: string; index: number } | null,
  cells: Map<string, Issue[]>,
): { cellId: string; index: number } | null {
  if (!dragId) return null;
  if (slot) return slot;
  for (const [cellId, list] of cells) {
    const index = list.findIndex((i) => i.id === dragId);
    if (index >= 0) return { cellId, index };
  }
  return null;
}

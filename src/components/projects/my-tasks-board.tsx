"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { ListChecks } from "lucide-react";
import { Avatar, Button, EmptyState, useToast } from "@/components/ui";
import { useDragInto } from "@/components/ui/drag-into";
import {
  BoardGhost,
  useFlip,
  type Settle,
} from "@/components/projects/board-motion";
import {
  BoardCard,
  ColumnHeading,
  LANE,
  LANE_OVER,
  LANE_REST,
} from "@/components/projects/board-card";
import { type PersonalTask } from "@/lib/api/projects";
import { cn } from "@/lib/cn";
import { isPastDue, nowHHMMIn } from "@/lib/projects/due";
import { finishedMeta } from "@/lib/projects/finish-marks";
import { assigneeSummary, rowTarget } from "@/lib/projects/my-tasks";
import {
  BOARD_COLUMNS,
  cannotMoveReason,
  groupByCategory,
  stageNote,
  withMove,
} from "@/lib/projects/my-tasks-board";
import {
  createStagesFor,
  moveFailureDetail,
  saveCategoryMove,
} from "@/lib/projects/my-task-move";
import { CATEGORY_LABEL } from "@/lib/projects/terms";
import type { ProjectStatus, StatusCategory } from "@/lib/projects/types";

/**
 * My tasks as a board: To do, In progress and Done, across every list and
 * board the person has work on.
 *
 * A column is a category, not a stage, because the tasks come from projects
 * with different stages. A card says its own stage when that says more than the
 * column ("In review" under In progress).
 *
 * ## Moving a card
 *
 * Drag it, or pick a column from "Move to…" on the card. The card
 * moves at once; then the task's own project is asked for its first stage in
 * that category (a personal list's stages come with the task, a board's with
 * the project, each read once and kept), and the task is saved there. A refusal
 * (a read-only project, a task the person may not move, a project they have
 * left) puts the card back and says why. Success reloads the screen's lists, so
 * what is shown is what the server has.
 */

type Pending = Pick<ProjectStatus, "id" | "name" | "category"> & {
  settled: boolean;
};

export function MyTasksBoard({
  tasks,
  source,
  today,
  timeZone,
  filtering,
  onClearFilters,
  onOpen,
  onMoved,
}: {
  /** The tasks the list would show on Open, then Done. */
  tasks: PersonalTask[];
  /** The loaded data the tasks came from; a new one means the server answered again. */
  source: unknown;
  today: string;
  timeZone: string;
  filtering: boolean;
  onClearFilters: () => void;
  onOpen: (id: string) => void;
  /** After a move is saved: load the lists again. */
  onMoved: () => void;
}) {
  const toast = useToast();

  /* Moves this board has made that the lists have not caught up with. Settled
     ones go when the lists are read again; one still in flight stays. */
  const [moves, setMoves] = useState<ReadonlyMap<string, Pending>>(new Map());
  const [seen, setSeen] = useState(source);
  if (seen !== source) {
    setSeen(source);
    setMoves((prev) => {
      const next = new Map([...prev].filter(([, m]) => !m.settled));
      return next.size === prev.size ? prev : next;
    });
  }

  const shown = useMemo(() => {
    let rows = tasks;
    for (const [id, move] of moves) rows = withMove(rows, id, move);
    return rows;
  }, [tasks, moves]);
  const byId = useMemo(() => new Map(shown.map((t) => [t.id, t])), [shown]);
  const columns = useMemo(() => groupByCategory(shown), [shown]);

  /* Each project's stages, asked for once; see `my-task-move`. */
  const stagesFor = useMemo(() => createStagesFor(), []);
  const move = useCallback(
    async (task: PersonalTask, category: StatusCategory) => {
      if (task.statusCategory === category) return;
      const why = cannotMoveReason(task);
      if (why) {
        toast.push({
          tone: "danger",
          title: `Could not move ${task.key}`,
          detail: why,
        });
        return;
      }
      const put = (m: Pending | null) =>
        setMoves((prev) => {
          const next = new Map(prev);
          if (m) next.set(task.id, m);
          else next.delete(task.id);
          return next;
        });
      put({
        id: task.statusId,
        name: CATEGORY_LABEL[category],
        category,
        settled: false,
      });
      try {
        const landed = await saveCategoryMove(
          task,
          category,
          stagesFor,
          (status) => put({ ...status, settled: false }),
        );
        put({
          id: landed.id,
          name: landed.name,
          category: landed.category,
          settled: true,
        });
        onMoved();
      } catch (error) {
        put(null);
        stagesFor.forget(task.project.id);
        toast.push({
          tone: "danger",
          title: `Could not move ${task.key}`,
          detail: moveFailureDetail(error),
        });
      }
    },
    [stagesFor, onMoved, toast],
  );

  /* The drag: the house one, onto a column. */
  const [grab, setGrab] = useState<{
    w: number;
    dx: number;
    dy: number;
    html: string;
  } | null>(null);
  const grabRef = useRef(grab);
  const settleRef = useRef<Settle | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  useFlip(gridRef, settleRef);

  const onDrop = useCallback(
    (
      moved: { id: string },
      targetId: string,
      point: { x: number; y: number },
    ) => {
      const task = byId.get(moved.id);
      const g = grabRef.current;
      if (g)
        settleRef.current = {
          id: moved.id,
          left: point.x - g.dx,
          top: point.y - g.dy,
          tilt: 3,
        };
      if (task) void move(task, targetId as StatusCategory);
    },
    [byId, move],
  );
  const canDrop = useCallback(
    (moved: { id: string }, targetId: string) => {
      const task = byId.get(moved.id);
      return (
        !!task &&
        task.statusCategory !== targetId &&
        (BOARD_COLUMNS as readonly string[]).includes(targetId)
      );
    },
    [byId],
  );
  const { drag, start } = useDragInto({ onDrop, canDrop });

  const grabCard =
    (task: PersonalTask) => (event: React.PointerEvent<HTMLElement>) => {
      const card = event.currentTarget.closest<HTMLElement>("[data-card-id]");
      if (card) {
        const box = card.getBoundingClientRect();
        const next = {
          w: box.width,
          dx: event.clientX - box.left,
          dy: event.clientY - box.top,
          html: card.outerHTML,
        };
        grabRef.current = next;
        setGrab(next);
      }
      start(task.id, "task")(event);
    };

  if (tasks.length === 0) {
    return filtering ? (
      <EmptyState
        mood="search"
        icon={<ListChecks />}
        title="No tasks match"
        action={
          <Button variant="secondary" onClick={onClearFilters}>
            Clear filters
          </Button>
        }
      />
    ) : (
      <EmptyState
        mood="start"
        icon={<ListChecks />}
        title="Nothing on your list"
      />
    );
  }

  const nowHHMM = nowHHMMIn(timeZone);

  return (
    <div className="scroll-x -mx-5 px-5 pb-2 sm:-mx-7 sm:px-7">
      <div
        ref={gridRef}
        className="grid min-w-max grid-cols-[repeat(3,17.5rem)] items-start gap-4 lg:min-w-0 lg:grid-cols-3"
      >
        {BOARD_COLUMNS.map((category) => {
          const items = columns[category];
          const over = drag?.over === category;
          const label = CATEGORY_LABEL[category];
          return (
            <section key={category} aria-label={label} className="min-w-0">
              <ColumnHeading
                category={category}
                name={
                  <>
                    {label}
                    {category === "DONE" && (
                      <span className="font-normal text-muted">
                        {" "}
                        (last 14 days)
                      </span>
                    )}
                  </>
                }
                /* Cards in Done include a task closed as won't do, which nobody finished: said as
                   two numbers, never one that reads as work done. */
                aside={category === "DONE" ? finishedMeta(items) : items.length}
              />
              <ul
                data-drop-id={category}
                aria-label={`${label} column`}
                className={cn(LANE, "mt-1", over ? LANE_OVER : LANE_REST)}
              >
                {items.map((task) => (
                  <li
                    key={task.id}
                    data-flip={`card:${task.id}`}
                    className={cn(drag?.id === task.id && "opacity-40")}
                  >
                    <TaskCard
                      task={task}
                      late={
                        task.statusCategory !== "DONE" &&
                        isPastDue(task, today, nowHHMM)
                      }
                      today={today}
                      onGrab={grabCard(task)}
                      onOpen={onOpen}
                      onMove={(to) => void move(task, to)}
                    />
                  </li>
                ))}
                {items.length === 0 && drag && (
                  <li className="flex flex-1 items-center justify-center py-5 text-center text-meta text-muted">
                    Drop here
                  </li>
                )}
              </ul>
            </section>
          );
        })}
      </div>
      {drag && grab && <BoardGhost x={drag.x} y={drag.y} grab={grab} />}
    </div>
  );
}

const MOVES = BOARD_COLUMNS.map((category) => ({
  value: category,
  label: CATEGORY_LABEL[category],
}));

/** Where the task lives, and its own stage where that says more than the column does. */
function cardNote(task: PersonalTask): string | null {
  if (task.lostAccess) return "You're no longer on this project";
  const where = task.sharedBy
    ? `Shared by ${task.sharedBy.name}`
    : task.project.personal
      ? null
      : task.project.name;
  return [where, stageNote(task)].filter(Boolean).join(" \u00b7 ") || null;
}

function TaskCard({
  task,
  late,
  today,
  onGrab,
  onOpen,
  onMove,
}: {
  task: PersonalTask;
  late: boolean;
  today: string;
  onGrab: (event: React.PointerEvent<HTMLElement>) => void;
  onOpen: (id: string) => void;
  onMove: (to: StatusCategory) => void;
}) {
  const target = rowTarget(task);
  const names = task.assignees.map((a) => a.name);
  return (
    <BoardCard
      id={task.id}
      taskKey={task.key}
      title={task.title}
      opens={
        target.kind === "board"
          ? { href: target.href }
          : target.kind === "drawer"
            ? { onOpen: () => onOpen(task.id) }
            : null
      }
      done={task.statusCategory === "DONE"}
      task={task}
      today={today}
      late={late}
      priority={task.priority}
      wontDo={task.wontDo}
      accepted={task.accepted}
      note={cardNote(task)}
      /* On your own board every card is yours, so a face says nothing until
         somebody else is on it too. */
      people={names.length > 1 ? <Faces people={task.assignees} /> : null}
      {...(cannotMoveReason(task) === null
        ? {
            move: {
              onGrab,
              options: MOVES,
              current: task.statusCategory,
              onMove: (to: string) => onMove(to as StatusCategory),
            },
          }
        : {})}
    />
  );
}

function Faces({
  people,
}: {
  people: readonly { id: string; name: string }[];
}) {
  const names = people.map((one) => one.name);
  return (
    <span
      className="flex shrink-0 -space-x-1"
      title={names.join(", ")}
      aria-label={`On it: ${assigneeSummary(names)}`}
      role="img"
    >
      {people.slice(0, 3).map(({ id, name }) => (
        <Avatar
          key={id}
          name={name}
          employeeId={id}
          size="xs"
          className="ring-2 ring-surface"
        />
      ))}
      {names.length > 3 && (
        <span className="tabular flex size-6 items-center justify-center rounded-full bg-sunken text-meta text-muted ring-2 ring-surface">
          +{names.length - 3}
        </span>
      )}
    </span>
  );
}

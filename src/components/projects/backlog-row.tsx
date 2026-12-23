"use client";

import { ArrowRightLeft, GripVertical } from "lucide-react";
import { cn } from "@/lib/cn";
import { assigneesOf } from "@/lib/projects/assignees";
import type { MoveOption } from "@/lib/projects/backlog";
import { isPastDue, nowHHMMIn } from "@/lib/projects/due";
import { EFFORT, TYPE_LABEL, displayType } from "@/lib/projects/terms";
import type { Issue, ProjectStatus } from "@/lib/projects/types";
import type { People } from "@/lib/store/project-session";
import { FinishTag } from "./finish-tag";
import { StatusPill } from "./glyphs";
import { PersonAvatar, PersonName } from "./person";
import { DueText, UrgentMark } from "./task-parts";
import { usePressToDrag } from "./use-press-to-drag";

/**
 * One task in a list on the Plan tab.
 *
 * ## Three ways to move it, as on the board
 *
 * - **Drag** the row with a mouse, or its grip on a touch screen, where a finger
 *   anywhere else still scrolls the page.
 * - **Move to…**: a real `<select>` laid over an icon, so a phone gets its own
 *   picker and a keyboard gets arrow keys. It lists the other cycles, Later, and
 *   top and bottom of the list the task is already in.
 * - **Open it** and change its cycle in the panel.
 *
 * The title is a button stretched over the whole row, so the row is a real
 * control that Enter opens. The grip and the menu sit above it.
 */
export function BacklogRow({
  issue,
  initiative = null,
  status,
  people,
  done,
  today,
  timeZone,
  dragging = false,
  canMove,
  options,
  onGrab,
  onOpen,
  onChoose,
}: {
  issue: Issue;
  /** Its initiative's name, where the project has more than one to tell apart. */
  initiative?: string | null;
  status: ProjectStatus;
  people: People;
  done: boolean;
  today: string;
  timeZone: string;
  dragging?: boolean;
  canMove: boolean;
  options: readonly MoveOption[];
  /** From `useDragInto`'s `start`. */
  onGrab: (event: React.PointerEvent<HTMLElement>) => void;
  onOpen: () => void;
  onChoose: (value: string) => void;
}) {
  const press = usePressToDrag(onGrab);
  const groups = ["Move to", "Order"] as const;
  const type = displayType(issue.type);
  const late = !done && isPastDue(issue, today, nowHHMMIn(timeZone));
  const others = assigneesOf(issue).length - 1;
  const due = done ? null : <DueText task={issue} today={today} late={late} />;
  const effort =
    issue.points === null ? null : `${String(issue.points)} ${EFFORT.one}`;

  return (
    <li
      data-row-id={issue.id}
      {...(canMove ? press : {})}
      className={cn(
        "ahr-sortable-row group/row relative flex min-h-13 items-center gap-3 border-b border-line py-2.5",
        "hover:bg-canvas focus-within:ring-2 focus-within:ring-inset focus-within:ring-accent/40",
        "data-[drop-before=true]:shadow-[inset_0_3px_0_0_var(--color-accent)]",
        canMove && "select-none",
        dragging && "z-10",
      )}
    >
      {canMove && (
        <button
          type="button"
          tabIndex={-1}
          onPointerDown={(event) => {
            event.stopPropagation();
            onGrab(event);
          }}
          aria-label={`Drag ${issue.key}`}
          className="relative z-10 -mr-3 -ml-3 hidden size-11 shrink-0 cursor-grab touch-none items-center justify-center text-faint active:cursor-grabbing pointer-coarse:flex"
        >
          <GripVertical aria-hidden="true" className="size-4" />
        </button>
      )}

      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-baseline gap-3">
          <button
            type="button"
            onClick={onOpen}
            className={cn(
              "min-w-0 text-left text-body-sm focus-visible:outline-none sm:truncate",
              "after:absolute after:inset-0 after:content-['']",
              done ? "text-muted" : "font-medium text-ink",
            )}
          >
            <span className="sr-only">{issue.key}: </span>
            {issue.title}
          </button>
          {type !== "TASK" && (
            <span className="shrink-0 text-meta text-muted">
              {TYPE_LABEL[type]}
            </span>
          )}
          {!done && (
            <UrgentMark
              priority={issue.priority}
              className="hidden shrink-0 sm:inline"
            />
          )}
          {initiative && (
            <span className="hidden min-w-0 max-w-44 shrink-[99] truncate text-meta text-muted lg:inline">
              {initiative}
            </span>
          )}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 sm:hidden">
          <StatusPill status={status} />
          <FinishTag wontDo={issue.wontDo} accepted={issue.accepted} />
          {due}
          {!done && <UrgentMark priority={issue.priority} />}
          {effort && <span className="text-meta text-muted">{effort}</span>}
        </div>
      </div>
      {issue.assigneeId && (
        <PersonAvatar
          people={people}
          id={issue.assigneeId}
          className="sm:hidden"
        />
      )}

      <div className="hidden shrink-0 items-center gap-4 sm:flex">
        {due}
        <span className="inline-flex min-w-28 items-center gap-3">
          <StatusPill status={status} />
          <FinishTag wontDo={issue.wontDo} accepted={issue.accepted} />
        </span>
        <span className="flex w-8 items-center gap-1.5 text-body-sm text-body lg:w-40">
          {issue.assigneeId && (
            <>
              <PersonName
                people={people}
                id={issue.assigneeId}
                className="hidden lg:inline-flex"
              />
              <PersonAvatar
                people={people}
                id={issue.assigneeId}
                className="lg:hidden"
              />
              {others > 0 && (
                <span className="text-meta text-muted">+{others}</span>
              )}
            </>
          )}
        </span>
        <span className="tabular w-16 text-right text-meta text-muted">
          {effort}
        </span>
      </div>

      {canMove && (
        <label
          className={cn(
            "relative z-10 inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted transition-opacity pointer-coarse:size-11",
            "pointer-fine:opacity-0 pointer-fine:group-hover/row:opacity-100 pointer-fine:focus-within:opacity-100",
            "hover:bg-sunken hover:text-ink focus-within:outline-2 focus-within:-outline-offset-2 focus-within:outline-accent-text",
          )}
          title="Move to…"
        >
          <ArrowRightLeft aria-hidden="true" className="size-4" />
          <select
            aria-label={`Move ${issue.key} to…`}
            value=""
            onChange={(event) => {
              if (event.target.value) onChoose(event.target.value);
            }}
            className="absolute inset-0 size-full cursor-pointer opacity-0"
          >
            <option value="" disabled>
              Move to…
            </option>
            {groups.map((group) => {
              const inGroup = options.filter((o) => o.group === group);
              if (inGroup.length === 0) return null;
              return (
                <optgroup key={group} label={group}>
                  {inGroup.map((option) => (
                    <option
                      key={option.value}
                      value={option.value}
                      disabled={option.disabled}
                    >
                      {option.label}
                    </option>
                  ))}
                </optgroup>
              );
            })}
          </select>
        </label>
      )}
    </li>
  );
}

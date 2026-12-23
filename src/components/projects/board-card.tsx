"use client";

import Link from "next/link";
import { ArrowRightLeft, GripVertical } from "lucide-react";
import { cn } from "@/lib/cn";
import type { AcceptedMark, Priority, WontDoMark } from "@/lib/projects/types";
import type { Deadline } from "@/lib/projects/due";
import { FinishTag } from "./finish-tag";
import { DueText, UrgentMark, isUrgent } from "./task-parts";
import { usePressToDrag } from "./use-press-to-drag";

/**
 * A task on a board: a project's own board, and My tasks shown as one.
 *
 * ## What is on the face
 *
 * The title, then at most three things: when it is due, "High priority" when it
 * is, and who has it. The task's number, its type, its effort, its initiative
 * and its labels are one click away. "Won't do" and "Accepted" stay, because a
 * card in Done that was not finished has to say so without being opened.
 *
 * ## Three ways to move it, because dragging is only one of them
 *
 * - **Drag the card** with a mouse or a pen. On touch the same movement scrolls
 *   the board, so touch gets a grip.
 * - **Move to…**: a real `<select>` laid over an icon, so a phone gets its own
 *   picker and a keyboard gets arrow keys. It shows when the card is pointed at
 *   or reached with the keyboard, and always on touch.
 * - **Open it** and change its stage.
 *
 * The card is one link or button (the title) stretched over the whole card, so
 * it is reachable by keyboard and announced as what it is.
 */
export function BoardCard({
  id,
  taskKey,
  title,
  opens,
  done,
  lifted = false,
  task,
  today,
  late,
  priority,
  wontDo,
  accepted,
  note,
  people,
  move,
}: {
  id: string;
  /** Read out before the title, and in the names of the controls. */
  taskKey: string;
  title: string;
  /** Where pressing the card goes. `null`: nowhere the reader may go. */
  opens: { href: string } | { onOpen: () => void } | null;
  done: boolean;
  /** It is being dragged: this is the gap it left. */
  lifted?: boolean;
  task: Deadline;
  today: string;
  late: boolean;
  priority: Priority;
  /** `true` where the list says only that it was closed so. */
  wontDo?: WontDoMark | boolean | null | undefined;
  accepted?: AcceptedMark | null | undefined;
  /** One quiet line under the title, only where the board mixes several places. */
  note?: string | null;
  /** Who has it, drawn at the right. */
  people?: React.ReactNode;
  /** Left out for somebody who may not move it. */
  move?: {
    onGrab: (event: React.PointerEvent<HTMLElement>) => void;
    options: readonly { value: string; label: string }[];
    current: string;
    onMove: (value: string) => void;
  };
}) {
  const press = usePressToDrag(move?.onGrab ?? noGrab);
  const titleClass = cn(
    "block w-full break-words text-left text-body-sm font-medium",
    done ? "text-muted" : "text-ink",
    "after:absolute after:inset-0 after:content-['']",
    "focus-visible:outline-none",
  );
  const words = (
    <>
      <span className="sr-only">{taskKey}: </span>
      {title}
    </>
  );
  const showDue = task.dueDate !== null && !done;
  const facts =
    showDue ||
    (!done && isUrgent(priority)) ||
    Boolean(wontDo) ||
    Boolean(accepted) ||
    Boolean(people);

  return (
    <div
      data-card-id={id}
      className={cn(
        "ahr-sortable-row",
        lifted && "ahr-sortable-lifted relative z-10",
      )}
    >
      <article
        {...(move ? press : {})}
        className={cn(
          "group/card relative rounded-lg border border-line bg-surface px-3.5 py-3 shadow-xs transition-shadow hover:shadow-sm",
          "focus-within:ring-2 focus-within:ring-accent/40",
          move && "select-none",
          !opens && "opacity-70",
        )}
      >
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            {!opens ? (
              <p className="break-words text-body-sm font-medium text-muted">
                {words}
              </p>
            ) : "href" in opens ? (
              <Link href={opens.href} className={titleClass}>
                {words}
              </Link>
            ) : (
              <button
                type="button"
                onClick={opens.onOpen}
                className={titleClass}
              >
                {words}
              </button>
            )}
            {note && (
              <p className="mt-0.5 truncate text-meta text-muted">{note}</p>
            )}
          </div>
          {move && (
            <span className="relative z-10 -my-1.5 -mr-2 flex shrink-0 items-center">
              <button
                type="button"
                onPointerDown={(event) => {
                  /* The grip starts the drag itself; the card must not also start one. */
                  event.stopPropagation();
                  move.onGrab(event);
                }}
                aria-label={`Drag ${taskKey}`}
                tabIndex={-1}
                className="hidden size-11 cursor-grab touch-none items-center justify-center rounded-sm text-faint active:cursor-grabbing pointer-coarse:flex"
              >
                <GripVertical aria-hidden="true" className="size-4" />
              </button>
              <label
                className={cn(
                  "relative inline-flex size-8 items-center justify-center rounded-sm text-muted transition-opacity",
                  "pointer-fine:opacity-0 pointer-fine:group-hover/card:opacity-100 pointer-fine:focus-within:opacity-100",
                  "hover:bg-canvas hover:text-ink focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent-text",
                )}
                title="Move to…"
              >
                <ArrowRightLeft aria-hidden="true" className="size-4" />
                <select
                  aria-label={`Move ${taskKey} to…`}
                  value=""
                  onChange={(event) => {
                    if (event.target.value) move.onMove(event.target.value);
                  }}
                  className="absolute inset-0 size-full cursor-pointer opacity-0"
                >
                  <option value="" disabled>
                    Move to…
                  </option>
                  {move.options.map((option) => (
                    <option
                      key={option.value}
                      value={option.value}
                      disabled={option.value === move.current}
                    >
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
            </span>
          )}
        </div>
        {facts && (
          <div className="mt-2 flex min-h-6 items-center gap-x-3 gap-y-1">
            <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
              {showDue && <DueText task={task} today={today} late={late} />}
              {!done && <UrgentMark priority={priority} />}
              <FinishTag wontDo={wontDo} accepted={accepted} />
            </span>
            {people}
          </div>
        )}
      </article>
    </div>
  );
}

/** Stands in for the drag on a card that cannot be moved: the hook needs a function either way. */
function noGrab() {}

/**
 * A column's heading: what it holds, and how many. The dot says how far along
 * the work in it is, the same three everywhere.
 */
export function ColumnHeading({
  category,
  name,
  aside,
  children,
}: {
  category: "TODO" | "IN_PROGRESS" | "DONE";
  name: React.ReactNode;
  /** The count, and anything that goes with it. */
  aside: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex min-h-9 flex-wrap items-center gap-x-2 gap-y-0.5 px-1.5">
      <span
        aria-hidden="true"
        className={cn(
          "size-2 shrink-0 rounded-full",
          category === "TODO"
            ? "bg-line-strong"
            : category === "IN_PROGRESS"
              ? "bg-accent"
              : "bg-check",
        )}
      />
      <h2 className="min-w-0 truncate text-body-sm font-semibold text-ink">
        {name}
      </h2>
      <span className="tabular text-body-sm text-muted">{aside}</span>
      {children}
    </div>
  );
}

/** The lane a column's cards sit in. Tinted, so a white card reads as an object on it. */
export const LANE =
  "relative flex min-h-24 flex-col gap-2 rounded-xl p-2 transition-colors";
export const LANE_REST = "bg-canvas";
export const LANE_OVER = "bg-accent-soft";

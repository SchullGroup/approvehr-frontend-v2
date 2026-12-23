"use client";

import { cn } from "@/lib/cn";
import { dueLabel, type Deadline } from "@/lib/projects/due";
import { PRIORITY_LABEL, type Priority } from "@/lib/projects/types";

/**
 * The small parts a task is drawn with, on a list row, a board card and in the
 * panel, so late, urgent and finished look the same wherever a task is.
 */

/**
 * A task's row: a tick, then what it is. The tint under the pointer reaches a
 * little past the row on both sides, so the tick can sit flush with the heading.
 */
export const TASK_ROW =
  "relative isolate flex items-start gap-1 " +
  "before:absolute before:-inset-x-2 before:inset-y-0 before:-z-10 before:rounded-md before:bg-canvas before:opacity-0 " +
  "before:transition-opacity hover:before:opacity-100 focus-within:before:opacity-100";

export type TickState = "todo" | "moving" | "done";

/**
 * The round tick at the start of a task's row. Empty before it starts, half
 * full while it is being worked on, ticked once it is done.
 *
 * Pressing it finishes the task and pressing it again puts the task back, so it
 * needs no message and no separate undo: the row it is on is the answer.
 */
export function TaskTick({
  state,
  title,
  onPress,
  disabled = false,
  className,
}: {
  state: TickState;
  /** The task's title, for a reader who cannot see which row this is. */
  title: string;
  onPress: () => void;
  disabled?: boolean;
  className?: string;
}) {
  const done = state === "done";
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={done}
      aria-label={done ? `Not done: ${title}` : `Done: ${title}`}
      disabled={disabled}
      onClick={onPress}
      className={cn(
        "group/tick relative z-10 flex size-9 shrink-0 items-center justify-center rounded-full pointer-coarse:size-11",
        "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-text",
        "disabled:cursor-default",
        className,
      )}
    >
      <TickFace state={state} />
    </button>
  );
}

/** The tick alone, for a task the reader may see and not change. */
export function TickFace({ state }: { state: TickState }) {
  return (
    <span
      aria-hidden="true"
      data-tick={state}
      className={cn(
        "relative flex size-5 items-center justify-center rounded-full border-[1.5px] transition-[background-color,border-color,scale] duration-200 ease-out motion-reduce:transition-none",
        state === "done"
          ? "border-transparent bg-check text-well-ink"
          : "border-line-strong group-enabled/tick:group-hover/tick:border-ink-soft group-active/tick:scale-90",
        state === "moving" && "border-accent-text",
      )}
    >
      {state === "moving" && (
        <span className="size-3 overflow-hidden rounded-full transition-opacity group-enabled/tick:group-hover/tick:opacity-0">
          <span className="ml-auto block h-full w-1/2 bg-accent-text" />
        </span>
      )}
      <svg
        viewBox="0 0 12 12"
        fill="none"
        className={cn(
          "absolute size-3",
          state !== "done" &&
            "text-muted opacity-0 group-enabled/tick:group-hover/tick:opacity-100",
        )}
      >
        <path
          d="M2.5 6.4 5 8.8l4.6-5.4"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          pathLength={1}
          strokeDasharray={1}
          className="transition-[stroke-dashoffset] duration-300 ease-out motion-reduce:transition-none"
        />
      </svg>
    </span>
  );
}

/**
 * When a task is due. Late is an ochre dot and the word, never a red pill: the
 * date is what the reader needs, and the dot is only there to find it by.
 */
export function DueText({
  task,
  today,
  late,
  text,
  className,
}: {
  task: Deadline;
  today: string;
  late: boolean;
  /** Instead of the usual wording, where the row's own group says part of it. */
  text?: string;
  className?: string;
}) {
  if (!task.dueDate) return null;
  const label = text ?? dueLabel(task, today, "card");
  if (!late) {
    return (
      <span className={cn("whitespace-nowrap text-meta text-muted", className)}>
        <span className="sr-only">Due </span>
        {label}
      </span>
    );
  }
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap text-meta text-ink",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="size-1.5 shrink-0 rounded-full bg-warning"
      />
      Late, {label}
    </span>
  );
}

/** Whether a priority is worth a mark. The other three are the ordinary run of work. */
export const isUrgent = (priority: Priority): boolean =>
  priority === "HIGHEST" || priority === "HIGH";

/** The one mark a card may carry: this is the task to do first. */
export function UrgentMark({
  priority,
  className,
}: {
  priority: Priority;
  className?: string;
}) {
  if (!isUrgent(priority)) return null;
  return (
    <span
      className={cn(
        "whitespace-nowrap text-meta font-medium text-warning-text",
        className,
      )}
    >
      {PRIORITY_LABEL[priority]} priority
    </span>
  );
}

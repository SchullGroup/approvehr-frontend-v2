"use client";

import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";

/**
 * What the task panel is laid out with: a section's heading, the quiet buttons
 * that add to a task, and the fields that read as words until they are pressed.
 */

/** A section's name, how many are in it, and the way to add another. */
export function PanelHeading({
  id,
  count,
  action,
  children,
}: {
  id: string;
  count?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-9 items-center justify-between gap-3">
      <h3 id={id} className="text-body-sm font-semibold text-ink">
        {children}
        {count !== undefined && (
          <span className="tabular ml-2 font-normal text-muted">{count}</span>
        )}
      </h3>
      {action}
    </div>
  );
}

/** "Attach files", "Add subtask", "Link a task": words, with a tint under the pointer. */
export const QUIET_ADD =
  "-mx-2 inline-flex h-9 items-center gap-1.5 rounded-md px-2 text-body-sm text-muted transition-colors pointer-coarse:h-11 " +
  "hover:bg-canvas hover:text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-text " +
  "disabled:cursor-not-allowed disabled:opacity-60";

/** What a field is called, then the field. */
export function PanelRow({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor?: string | undefined;
  children: React.ReactNode;
}) {
  const name = cn("pt-2 text-body-sm text-muted pointer-coarse:pt-3");
  return (
    <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-4">
      {htmlFor ? (
        <label htmlFor={htmlFor} className={name}>
          {label}
        </label>
      ) : (
        <span className={name}>{label}</span>
      )}
      <div className="flex min-h-9 min-w-0 flex-wrap items-center gap-x-3 text-body-sm text-ink pointer-coarse:min-h-11">
        {children}
      </div>
    </div>
  );
}

/** A field with no box until it is pointed at or used. */
export const QUIET_FIELD =
  "-mx-[calc(0.5rem+1px)] h-9 rounded-md border border-transparent bg-transparent px-2 text-body-sm text-ink transition-colors pointer-coarse:h-11 pointer-coarse:text-body-md " +
  "hover:border-transparent hover:bg-canvas focus:bg-surface";

/**
 * A date or a time that reads the way the page says dates ("Friday", "Late, 12
 * Dec") until it is used, when the browser's own control takes its place: the
 * reader's own date order to type in, and its calendar.
 */
export function QuietDate({
  id,
  type = "date",
  value,
  onChange,
  face,
  "aria-label": ariaLabel,
}: {
  id?: string;
  type?: "date" | "time";
  value: string;
  onChange: (value: string) => void;
  /** What it says while nobody is in it. */
  face: React.ReactNode;
  "aria-label"?: string;
}) {
  return (
    <span className="relative -mx-2 inline-flex h-9 items-center rounded-md px-2 text-body-sm transition-colors hover:bg-canvas pointer-coarse:h-11">
      <input
        {...(id ? { id } : {})}
        {...(ariaLabel ? { "aria-label": ariaLabel } : {})}
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onClick={(event) => {
          /* Straight to the calendar. Not every browser has it, and one that has
             it refuses inside a frame; either way the field itself still works. */
          try {
            event.currentTarget.showPicker?.();
          } catch {
            /* the field is focused and can be typed in */
          }
        }}
        className="peer absolute inset-0 size-full cursor-pointer rounded-md bg-transparent px-2 text-ink opacity-0 outline-none focus:cursor-text focus:opacity-100 focus:ring-2 focus:ring-accent-text"
      />
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none peer-focus:invisible",
          type === "date" ? "min-w-28" : "min-w-20",
        )}
      >
        {face}
      </span>
    </span>
  );
}

/**
 * A choice that reads as its answer. The real `<select>` lies over the words, so
 * a phone gets its own picker and a keyboard its arrow keys.
 */
export function QuietSelect({
  id,
  value,
  onChange,
  face,
  disabled = false,
  children,
  "aria-label": ariaLabel,
}: {
  id?: string;
  value: string;
  disabled?: boolean;
  onChange: (value: string) => void;
  /** What it is set to, as the page says it. */
  face: React.ReactNode;
  /** The `<option>`s. */
  children: React.ReactNode;
  "aria-label"?: string;
}) {
  return (
    <span
      className={cn(
        "relative -mx-2 inline-flex h-9 max-w-[calc(100%+1rem)] items-center gap-1.5 rounded-md px-2 text-body-sm text-ink transition-colors pointer-coarse:h-11",
        "hover:bg-canvas focus-within:outline-2 focus-within:-outline-offset-2 focus-within:outline-accent-text",
      )}
    >
      <span aria-hidden="true" className="min-w-0 truncate">
        {face}
      </span>
      <ChevronDown
        aria-hidden="true"
        className="size-3.5 shrink-0 text-muted"
      />
      <select
        {...(id ? { id } : {})}
        {...(ariaLabel ? { "aria-label": ariaLabel } : {})}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        className="absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-default"
      >
        {children}
      </select>
    </span>
  );
}

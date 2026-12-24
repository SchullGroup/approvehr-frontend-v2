"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown, Search, UserPlus } from "lucide-react";
import { Avatar } from "@/components/ui";
import { registerPopup } from "@/lib/popups";
import { cn } from "@/lib/cn";
import type { People } from "@/lib/store/project-session";
import { PersonAvatar } from "./person";

/**
 * Several people on one task: who is on it, and choosing them.
 *
 * The first person is the lead. Credit for finished work and the weekly task
 * follow them, so the list says which one that is rather than leaving it to the
 * order of the avatars.
 */

/** Overlapping avatars, the lead first; past `max`, a "+2". */
export function AssigneeStack({
  people,
  ids,
  max = 3,
  className,
}: {
  people: People;
  ids: readonly string[];
  max?: number;
  className?: string;
}) {
  if (ids.length === 0) return <PersonAvatar people={people} id={null} />;
  const shown = ids.slice(0, max);
  const more = ids.length - shown.length;
  const names = ids.map((id) => people.nameOf(id)).join(", ");
  return (
    <span
      role="img"
      aria-label={names}
      title={names}
      className={cn("inline-flex shrink-0 items-center", className)}
    >
      {shown.map((id, index) => (
        <span
          key={id}
          aria-hidden="true"
          className={cn(
            "rounded-full ring-2 ring-surface",
            index > 0 && "-ml-1",
          )}
        >
          <Avatar name={people.nameOf(id)} employeeId={id} size="xs" />
        </span>
      ))}
      {more > 0 && (
        <span
          aria-hidden="true"
          className="-ml-1 inline-flex size-6 items-center justify-center rounded-full bg-sunken text-meta font-medium text-ink ring-2 ring-surface"
        >
          +{more}
        </span>
      )}
    </span>
  );
}

/** Past this many people a filter box appears. */
const FILTER_FROM = 8;

/**
 * A button that opens a tick list of people, and says who is chosen: who does a
 * task, wherever that is asked. Each tick is saved as it is made.
 */
export function AssigneeMenu({
  people,
  value,
  candidates,
  onChange,
  label = "Assignees",
  disabled = false,
  align = "end",
  locked = [],
  look = "faces",
  meId = null,
}: {
  people: People;
  value: readonly string[];
  candidates: readonly string[];
  onChange: (next: string[]) => void;
  /**
   * `faces` is only the avatars, for a row. `words` says who it is, for the
   * panel. `field` says who it is in a box like the inputs beside it.
   */
  look?: "faces" | "words" | "field";
  label?: string;
  disabled?: boolean;
  /** Which edge of the button the list lines up with, so it stays in the panel. */
  align?: "start" | "end";
  /** People who stay on it, ticked and fixed: a personal list's owner. */
  locked?: readonly string[];
  /** Listed first, as "(you)": the person most often chosen. */
  meId?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const wrap = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const listId = useId();

  useEffect(() => {
    if (!open) return;
    const close = () => {
      setOpen(false);
      trigger.current?.focus();
    };
    const unregister = registerPopup(close);
    const outside = (event: MouseEvent) => {
      if (wrap.current && !wrap.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", outside);
    return () => {
      unregister();
      document.removeEventListener("mousedown", outside);
    };
  }, [open]);

  const needle = query.trim().toLowerCase();
  /* Somebody who has left the project is still listed while they are on the task,
     so they can be taken off it. */
  const options = [...new Set([...candidates, ...value])]
    .map((id) => ({ id, name: people.nameOf(id) }))
    .sort(
      (a, b) =>
        Number(b.id === meId) - Number(a.id === meId) ||
        a.name.localeCompare(b.name),
    )
    .filter((p) => !needle || p.name.toLowerCase().includes(needle));

  const toggle = (id: string) => {
    if (locked.includes(id)) return;
    onChange(
      value.includes(id) ? value.filter((x) => x !== id) : [...value, id],
    );
  };

  const chosen = value.map((id) => people.nameOf(id)).join(", ");

  return (
    <div ref={wrap} className="relative">
      <button
        ref={trigger}
        type="button"
        disabled={disabled}
        aria-label={chosen ? `${label}: ${chosen}` : `${label}: nobody yet`}
        aria-expanded={open}
        aria-controls={listId}
        title={chosen || "Assign people"}
        onClick={() => setOpen((now) => !now)}
        className={cn(
          "inline-flex h-9 items-center rounded-md pointer-coarse:h-11",
          "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-text disabled:cursor-not-allowed disabled:opacity-60",
          look === "words" &&
            "-mx-2 max-w-[calc(100%+1rem)] gap-2 px-2 text-body-sm text-ink hover:bg-canvas",
          look === "field" &&
            "h-11 w-full justify-between gap-2 border border-field-line bg-surface px-3 text-body-sm text-ink hover:border-ink-soft",
          look === "faces" &&
            "min-w-9 justify-center px-1.5 text-muted hover:bg-sunken hover:text-ink pointer-coarse:min-w-11",
        )}
      >
        {look !== "faces" ? (
          <>
            <Named people={people} ids={value} />
            {look === "field" && (
              <ChevronDown
                aria-hidden="true"
                className="size-4 shrink-0 text-muted"
              />
            )}
          </>
        ) : value.length > 0 ? (
          <AssigneeStack people={people} ids={value} max={2} />
        ) : (
          <UserPlus aria-hidden="true" className="size-4" />
        )}
      </button>
      {open && (
        <div
          id={listId}
          role="group"
          aria-label={label}
          className={cn(
            "absolute z-30 mt-1 w-64 rounded-md border border-line bg-surface p-1.5 shadow-lg",
            align === "start" ? "left-0" : "right-0",
          )}
        >
          {candidates.length > FILTER_FROM && (
            <label className="mb-1 flex items-center gap-2 rounded-sm border border-line px-2">
              <Search aria-hidden="true" className="size-3.5 text-muted" />
              <input
                autoFocus
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Find someone"
                aria-label="Find someone"
                className="h-8 min-w-0 flex-1 bg-transparent text-body-sm text-ink outline-none pointer-coarse:text-body-md"
              />
            </label>
          )}
          <ul className="max-h-64 overflow-y-auto">
            {options.map((person) => {
              const on = value.includes(person.id);
              const lead = value.length > 1 && value[0] === person.id;
              return (
                <li key={person.id}>
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={on}
                    aria-disabled={locked.includes(person.id) || undefined}
                    onClick={() => toggle(person.id)}
                    className="flex min-h-11 w-full items-center gap-2 rounded-sm px-2 text-left text-body-sm text-ink hover:bg-sunken focus:bg-sunken focus:outline-none"
                  >
                    <PersonAvatar people={people} id={person.id} decorative />
                    <span className="min-w-0 flex-1 truncate">
                      {person.name}
                      {person.id === meId && (
                        <span className="text-muted"> (you)</span>
                      )}
                    </span>
                    {lead && <span className="text-meta text-muted">Lead</span>}
                    {on && (
                      <Check
                        aria-hidden="true"
                        className="size-4 text-accent-text"
                      />
                    )}
                  </button>
                </li>
              );
            })}
            {options.length === 0 && (
              <li className="px-2 py-2 text-body-sm text-muted">
                Nobody matches.
              </li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Who is on it, in words: their name, or the first person's and how many more. */
export function Named({
  people,
  ids,
  everybody = false,
}: {
  people: People;
  ids: readonly string[];
  /** Name each of them, where there is no list to open. */
  everybody?: boolean;
}) {
  if (ids.length === 0) return <span className="text-muted">Nobody yet</span>;
  if (everybody && ids.length > 1) {
    return <span>{ids.map((id) => people.nameOf(id)).join(", ")}</span>;
  }
  const more = ids.length - 1;
  return (
    <span className="flex min-w-0 items-center gap-2">
      <AssigneeStack people={people} ids={ids} />
      <span className="min-w-0 truncate">
        {people.nameOf(ids[0])}
        {more > 0 && ` and ${more} more`}
      </span>
    </span>
  );
}

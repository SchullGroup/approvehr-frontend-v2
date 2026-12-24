"use client";

import { useEffect, useRef, useState } from "react";
import { Button, Input } from "@/components/ui";
import { registerPopup } from "@/lib/popups";
import { SUBTASK } from "@/lib/projects/terms";
import type { NewIssueInput } from "@/lib/projects/types";
import type { People } from "@/lib/store/project-session";
import { AssigneeMenu } from "./assignees";
import { TickFace } from "./task-parts";

/**
 * Adding subtasks one after another: a name, who does it and when, then Enter.
 *
 * The row stays open after a save with the name cleared and focus back in it,
 * so a run of them can be typed without reaching for the mouse. The people and
 * the date stay as they were set, because a run of subtasks usually shares them;
 * change them for the next one, or Done to close. Its priority is set on the
 * subtask itself.
 *
 * The name is cleared the moment it is sent, so a second Enter cannot add it
 * twice, and put back if the store refuses (the store has already said why).
 */
export function SubtaskComposer({
  people,
  candidates,
  onCreate,
  onClose,
  noun = SUBTASK.one,
  canAssign = true,
  locked = [],
}: {
  people: People;
  /** Who may be put on it: the project's members. */
  candidates: readonly string[];
  /** Resolves true when it was made. */
  onCreate: (
    input: Pick<NewIssueInput, "title" | "assigneeIds" | "dueDate">,
  ) => Promise<boolean>;
  onClose: () => void;
  /** "subtask", or "task" in an initiative. */
  noun?: string;
  /** False where nobody can be chosen. */
  canAssign?: boolean;
  /** People always on it, chosen to begin with: a personal list's owner. */
  locked?: readonly string[];
}) {
  const [title, setTitle] = useState("");
  const [assigneeIds, setAssigneeIds] = useState<string[]>(() => [...locked]);
  const [dueDate, setDueDate] = useState("");
  const sending = useRef(false);
  const input = useRef<HTMLInputElement>(null);

  /* Escape closes this row, not the drawer around it. */
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => registerPopup(() => close.current()), []);

  async function save() {
    const text = title.trim();
    if (!text || sending.current) return;
    sending.current = true;
    setTitle("");
    const made = await onCreate({
      title: text,
      ...(canAssign ? { assigneeIds } : {}),
      ...(dueDate ? { dueDate } : {}),
    });
    sending.current = false;
    if (!made) setTitle((now) => now || text);
    input.current?.focus();
  }

  return (
    <div role="group" aria-label={`New ${noun}`} className="py-1.5">
      <div className="flex items-center gap-2">
        <span className="flex w-5 shrink-0 justify-center">
          <TickFace state="todo" />
        </span>
        <input
          ref={input}
          autoFocus
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              void save();
            }
          }}
          placeholder={`Name the ${noun}`}
          aria-label={`Name of the new ${noun}`}
          autoComplete="off"
          maxLength={240}
          className="h-9 min-w-0 flex-1 bg-transparent text-body-sm text-ink outline-none placeholder:text-muted pointer-coarse:text-body-md"
        />
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-2 pl-7">
        {canAssign && (
          <AssigneeMenu
            people={people}
            value={assigneeIds}
            candidates={candidates}
            onChange={setAssigneeIds}
            label={`Assignees for the new ${noun}`}
            locked={locked}
            align="start"
          />
        )}
        <Input
          type="date"
          value={dueDate}
          onChange={(event) => setDueDate(event.target.value)}
          aria-label={`Due date for the new ${noun}`}
          className="h-9 w-auto"
        />
        <span className="ml-auto flex items-center gap-2">
          <Button size="sm" variant="ghost" onClick={onClose}>
            Done
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void save()}
            disabled={!title.trim()}
          >
            Add
          </Button>
        </span>
      </div>
    </div>
  );
}

"use client";

import { useRef, useState } from "react";
import { Plus } from "lucide-react";
import { Button, useToast } from "@/components/ui";
import { EMPTY_FILTER, isFiltering } from "@/lib/projects/filters";
import {
  CREATED_NOTE,
  DEFAULT_TYPE,
  TASK,
  TYPE_LABEL,
  WORK_TYPES,
} from "@/lib/projects/terms";
import type { IssueType } from "@/lib/projects/types";
import { QuietSelect } from "./panel-parts";
import { useProject } from "./project-context";

/**
 * The line at the foot of a list that adds a task to it: type, press Enter, type
 * the next one.
 *
 * `sprintId` is where it goes: a cycle's id for a cycle's own line, null for
 * Later (and always null on a simple board, which has no cycles). The new task
 * takes the last rank, so it lands right above the line it was typed on, and
 * the field keeps focus.
 *
 * The text is cleared the moment it is sent, so a second Enter cannot add it
 * twice, and put back if the store refuses; the store has already said why.
 * Nothing is said when it works, because the task is there. Only a task the
 * filter is hiding needs words.
 */
export function QuickAdd({
  label,
  sprintId,
}: {
  /** Names the list for assistive technology: "Cycle 3", "Later". */
  label: string;
  sprintId: string | null;
}) {
  const { project, actions, filter, setFilter } = useProject();
  const toast = useToast();
  const [type, setType] = useState<IssueType>(DEFAULT_TYPE);
  const [title, setTitle] = useState("");
  const field = useRef<HTMLInputElement>(null);
  const sending = useRef(false);

  async function add(event: React.FormEvent) {
    event.preventDefault();
    const text = title.trim();
    if (!text || sending.current) return;
    sending.current = true;
    setTitle("");
    field.current?.focus();
    const result = await actions.createIssue({
      type,
      title: text,
      sprintId: project.type === "SCRUM" ? sprintId : null,
    });
    sending.current = false;
    if (!result.ok) {
      setTitle((now) => now || text);
      return;
    }
    if (isFiltering(filter)) {
      toast.push({
        tone: "success",
        title: `${result.value.key} added`,
        detail: CREATED_NOTE.filtered,
        action: {
          label: "Clear filters",
          onClick: () => setFilter(EMPTY_FILTER),
        },
      });
    }
  }

  const writing = title.trim() !== "";
  return (
    <form
      noValidate
      onSubmit={(event) => void add(event)}
      className="relative flex min-h-13 items-center gap-3 rounded-md focus-within:bg-canvas"
    >
      <Plus aria-hidden="true" className="size-4 shrink-0 text-muted" />
      <input
        ref={field}
        type="text"
        value={title}
        maxLength={240}
        autoComplete="off"
        enterKeyHint="done"
        aria-label={`Add a ${TASK.one} to ${label}`}
        placeholder={`Add a ${TASK.one}`}
        onChange={(event) => setTitle(event.target.value)}
        className="h-11 min-w-0 flex-1 bg-transparent text-body-sm text-ink outline-none placeholder:text-muted pointer-coarse:text-body-md"
      />
      {writing && (
        <>
          <QuietSelect
            aria-label={`Type of the ${TASK.one} to add to ${label}`}
            value={type}
            onChange={(value) => setType(value as IssueType)}
            face={TYPE_LABEL[type]}
          >
            {WORK_TYPES.map((value) => (
              <option key={value} value={value}>
                {TYPE_LABEL[value]}
              </option>
            ))}
          </QuietSelect>
          <Button type="submit" size="sm" variant="outline" className="mr-2">
            Add
          </Button>
        </>
      )}
    </form>
  );
}

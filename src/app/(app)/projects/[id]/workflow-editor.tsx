"use client";

import { useId, useState } from "react";
import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import { Button, IconButton, Input, Modal, Select } from "@/components/ui";
import { useProject } from "@/components/projects/project-context";
import {
  CATEGORY_LABEL,
  STATUS_CATEGORIES,
  type StatusCategory,
  type StatusInput,
} from "@/lib/projects/types";
import { LIMIT, STAGE, count as countNoun } from "@/lib/projects/terms";
import {
  MAX_STATUSES,
  removalBlocker,
  sortStatuses,
  workflowProblem,
} from "@/lib/projects/workflow";

/**
 * Edit stages: the board's columns, in order.
 *
 * Edited as a draft and saved as a whole, because the rules (at least two, at
 * least one Done, none removed while it holds tasks) are about the list rather
 * than any one row, and a half-saved list is a board with the wrong columns.
 * What a stage counts as decides whether a task in it is done; its limit only
 * colours the count, and stops nothing.
 *
 * A stage that holds tasks cannot be removed. Pressing its button says how many
 * it holds, with the way to them, rather than a grey button that says nothing.
 */

type Row = {
  /** Stable across edits, so React keeps the right input focused. */
  key: string;
  id: string | undefined;
  name: string;
  category: StatusCategory;
  wip: string;
};

/* On a phone: the name beside its buttons, then what it counts as and its limit. */
const COLUMNS =
  "grid-cols-[minmax(0,1fr)_7rem] gap-x-2 gap-y-2 sm:grid-cols-[minmax(0,1fr)_9.5rem_6.5rem_7rem]";

let rowSeed = 0;
const newKey = () => `new-${(rowSeed += 1)}`;

function fromSaved(statuses: ReturnType<typeof sortStatuses>): Row[] {
  return statuses.map((s) => ({
    key: s.id,
    id: s.id,
    name: s.name,
    category: s.category,
    wip: s.wipLimit === null ? "" : String(s.wipLimit),
  }));
}

function toInputs(rows: readonly Row[]): StatusInput[] {
  return rows.map((row) => {
    const wip = row.wip.trim() === "" ? null : Number(row.wip);
    return {
      ...(row.id ? { id: row.id } : {}),
      name: row.name.trim(),
      category: row.category,
      wipLimit: wip,
    };
  });
}

export function WorkflowDialog({
  open,
  onClose,
  onShowTasks,
}: {
  open: boolean;
  onClose: () => void;
  /** Goes to the tasks in one stage, so they can be moved out of it. */
  onShowTasks: (statusId: string) => void;
}) {
  const { project, issues, actions } = useProject();
  const formId = useId();
  const saved = sortStatuses(project.statuses);
  /* `null` until something is edited: a refresh that changes the saved list is
     not hidden behind a stale copy. */
  const [draft, setDraft] = useState<Row[] | null>(null);
  const [saving, setSaving] = useState(false);
  /* Beside the button: a list that cannot be saved, or the API's refusal. */
  const [failure, setFailure] = useState<string | null>(null);
  /* The row whose remove button was pressed while it cannot go, and why. */
  const [refused, setRefused] = useState<{ key: string; why: string } | null>(
    null,
  );

  const rows = draft ?? fromSaved(saved);

  const change = (next: Row[]) => {
    setDraft(next);
    setFailure(null);
    setRefused(null);
  };
  const update = (key: string, patch: Partial<Row>) =>
    change(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const move = (index: number, by: -1 | 1) => {
    const target = index + by;
    if (target < 0 || target >= rows.length) return;
    const next = [...rows];
    [next[index], next[target]] = [next[target]!, next[index]!];
    change(next);
  };
  const add = () => {
    if (rows.length >= MAX_STATUSES) {
      setFailure(
        `A project can have at most ${countNoun(MAX_STATUSES, "stage")}.`,
      );
      return;
    }
    /* Before the last column, so a new stage lands between the work and Done. */
    const next = [...rows];
    next.splice(Math.max(0, next.length - 1), 0, {
      key: newKey(),
      id: undefined,
      name: "",
      category: "IN_PROGRESS",
      wip: "",
    });
    change(next);
  };

  /** Why a stage cannot go, judged against the saved list and its tasks. */
  const blocker = (row: Row): string | null => {
    if (row.id) {
      const fromSavedList = removalBlocker(saved, issues, row.id);
      if (fromSavedList) return fromSavedList;
    }
    /* The draft may already have shrunk below the minimum or lost its last Done. */
    if (rows.length <= 2)
      return `A workflow needs at least ${countNoun(2, "stage")}.`;
    const others = rows.filter((r) => r.key !== row.key);
    if (row.id && !others.some((r) => r.category === "DONE")) {
      return `Keep at least one Done ${STAGE.one}.`;
    }
    return null;
  };
  const remove = (row: Row) => {
    const why = blocker(row);
    if (why) setRefused({ key: row.key, why });
    else change(rows.filter((r) => r.key !== row.key));
  };

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (draft === null) {
      onClose();
      return;
    }
    const inputs = toInputs(draft);
    const problem = workflowProblem(inputs);
    if (problem) {
      setFailure(problem);
      return;
    }
    setSaving(true);
    setFailure(null);
    const result = await actions.saveWorkflow(inputs, { quiet: true });
    setSaving(false);
    if (result.ok) onClose();
    else setFailure(result.message);
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Edit stages"
      size="lg"
      footer={
        <>
          {failure && (
            <p
              role="alert"
              className="mr-auto min-w-0 flex-1 text-body-sm text-ink"
            >
              {failure}
            </p>
          )}
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={formId} variant="accent" loading={saving}>
            Save stages
          </Button>
        </>
      }
    >
      <form
        id={formId}
        noValidate
        onSubmit={(event) => void save(event)}
        className="space-y-4"
      >
        <div>
          <div
            aria-hidden="true"
            className={`${COLUMNS} hidden pb-2 text-body-sm text-muted sm:grid`}
          >
            <span>{STAGE.One}</span>
            <span>Counts as</span>
            <span>{LIMIT.One}</span>
          </div>
          <ul className="divide-y divide-line border-y border-line">
            {rows.map((row, index) => {
              const name = row.name || `this ${STAGE.one}`;
              const held = row.id
                ? issues.some((i) => i.statusId === row.id)
                : false;
              return (
                <li key={row.key} className="py-2.5">
                  <div className={`${COLUMNS} grid items-center`}>
                    <Input
                      aria-label={`${STAGE.One} ${index + 1} name`}
                      value={row.name}
                      placeholder={`${STAGE.One} name`}
                      maxLength={40}
                      autoFocus={row.id === undefined && row.name === ""}
                      onChange={(e) =>
                        update(row.key, { name: e.target.value })
                      }
                    />
                    <div className="order-3 min-w-0 sm:order-none">
                      {" "}
                      <Select
                        aria-label={`${STAGE.One} ${index + 1} counts as`}
                        value={row.category}
                        onChange={(e) =>
                          update(row.key, {
                            category: e.target.value as StatusCategory,
                          })
                        }
                      >
                        {STATUS_CATEGORIES.map((category) => (
                          <option key={category} value={category}>
                            {CATEGORY_LABEL[category]}
                          </option>
                        ))}
                      </Select>
                    </div>
                    <Input
                      aria-label={`${STAGE.One} ${index + 1} ${LIMIT.one}`}
                      className="order-4 sm:order-none"
                      type="number"
                      min={1}
                      step={1}
                      inputMode="numeric"
                      value={row.wip}
                      placeholder={`No ${LIMIT.one}`}
                      onChange={(e) => update(row.key, { wip: e.target.value })}
                    />
                    <span className="order-2 flex items-center justify-self-end sm:order-none">
                      <IconButton
                        type="button"
                        label={`Move ${name} up`}
                        size="sm"
                        disabled={index === 0}
                        onClick={() => move(index, -1)}
                      >
                        <ArrowUp aria-hidden="true" className="size-4" />
                      </IconButton>
                      <IconButton
                        type="button"
                        label={`Move ${name} down`}
                        size="sm"
                        disabled={index === rows.length - 1}
                        onClick={() => move(index, 1)}
                      >
                        <ArrowDown aria-hidden="true" className="size-4" />
                      </IconButton>
                      <IconButton
                        type="button"
                        label={`Remove ${name}`}
                        size="sm"
                        onClick={() => remove(row)}
                      >
                        <X aria-hidden="true" className="size-4" />
                      </IconButton>
                    </span>
                  </div>
                  {refused?.key === row.key && (
                    <p role="alert" className="mt-2 text-body-sm text-ink">
                      {refused.why}
                      {held && row.id && draft === null && (
                        <>
                          {" "}
                          <button
                            type="button"
                            className="font-medium text-accent-text underline underline-offset-2"
                            onClick={() => {
                              onClose();
                              onShowTasks(row.id!);
                            }}
                          >
                            Show them
                          </button>
                        </>
                      )}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="mt-2 -ml-2"
            onClick={add}
          >
            <Plus aria-hidden="true" className="size-4" />
            Add a {STAGE.one}
          </Button>
        </div>
        <p className="text-body-sm text-muted">
          A {LIMIT.one} colours the count when a {STAGE.one} holds more. It
          stops nothing.
        </p>
      </form>
    </Modal>
  );
}

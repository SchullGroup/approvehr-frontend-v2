"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Button, Field, Modal } from "@/components/ui";
import {
  bulkLinkLine,
  type BulkLinkResult,
  type BulkTarget,
} from "@/lib/projects/bulk-link";
import { flattenGroups, objectiveGroups } from "@/lib/projects/objectives";
import { count as countNoun } from "@/lib/projects/terms";
import { useKpis } from "@/lib/store/performance";
import { MeasurePicker, ObjectivePicker } from "./objective-picker";

/**
 * Link, or clear, many tasks at once.
 *
 * Opened from a project's task list and from a person's completed list with the
 * tasks already chosen. Choosing an objective (and, if it has measures, one of
 * them) links every task to it; choosing "No link" clears it on every task.
 * Either way it is the same change as one task's own link, task by task, and the
 * answer is one line and, for any task that could not be changed, one plain
 * reason beside its key. A task that could not be changed is not an alarm: it
 * is somebody else's to link, or it has gone.
 *
 * The dialog never says it changed anything until it has: the line it ends in
 * is built from what each task answered.
 */
export function BulkLinkDialog({
  open,
  onClose,
  tasks,
  assigneeId,
  run,
  onDone,
  focusAfter,
}: {
  open: boolean;
  onClose: () => void;
  /** The tasks chosen, keyed so a failure can name one. */
  tasks: readonly { id: string; key: string }[];
  /** Whose tasks these are, when they are one person's: their KPIs are listed first. */
  assigneeId?: string | null;
  /** Does the changing, and answers what each task said. */
  run: (target: BulkTarget) => Promise<BulkLinkResult>;
  /** The changes are made; refresh whatever is showing them. */
  onDone: (result: BulkLinkResult) => void;
  /**
   * Where focus goes if it has nowhere to return to. The tasks that were chosen
   * are let go once they are changed, and the button that opened this went with
   * them, so a keyboard user would land on the page's top.
   */
  focusAfter?: () => HTMLElement | null;
}) {
  /* Asked for only once the dialog is open: one of these sits behind every list
     that offers it, and none of them should cost a request until it is used. */
  const { goals, loading, error, reload } = useKpis("company", open);
  const formId = useId();
  /* `undefined` until something is chosen. "No link" is a choice (null) and
     clears every task, so it is never what happens by pressing the button. */
  const [goalId, setGoalId] = useState<string | null | undefined>(undefined);
  const [missing, setMissing] = useState(false);
  const [keyResultId, setKeyResultId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{
    value: BulkLinkResult;
    title: string | null;
    total: number;
  } | null>(null);

  const groups = useMemo(
    () =>
      objectiveGroups(goals, { meId: null, assigneeId: assigneeId ?? null }),
    [goals, assigneeId],
  );
  const chosen = flattenGroups(groups).find((o) => o.id === goalId);

  /* What was asked is held as it was asked, so the line that follows names the
     objective the tasks went to even if the lists change under it. */
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || tasks.length === 0) return;
    if (goalId === undefined) {
      setMissing(true);
      return;
    }
    setBusy(true);
    const title = chosen?.title ?? null;
    const target: BulkTarget = goalId ? { goalId, keyResultId } : null;
    const value = await run(target);
    setBusy(false);
    setResult({ value, title, total: tasks.length });
    onDone(value);
  }

  /* When it closes, the dialog's own focus handling has already given focus back
     to the button that opened it (it runs first, in the child). If that button
     went with the tasks that were chosen, focus is still in the leaving dialog or
     on the page, and there is nothing to type into or tab from: put it where the
     person was reading. */
  const wasOpen = useRef(open);
  useEffect(() => {
    if (wasOpen.current && !open && focusAfter) {
      const now = document.activeElement;
      const stranded =
        !now ||
        now === document.body ||
        !now.isConnected ||
        now.closest('[role="dialog"]') !== null;
      if (stranded) focusAfter()?.focus();
    }
    wasOpen.current = open;
  });

  function close() {
    onClose();
    /* Reset once it has gone, so reopening starts clean. */
    setResult(null);
    setGoalId(undefined);
    setKeyResultId(null);
    setMissing(false);
  }

  const count = countNoun(tasks.length, "task");

  return (
    <Modal
      open={open}
      onClose={close}
      size="sm"
      title={result ? "Objective" : `Link ${count} to an objective`}
      footer={
        result ? (
          <Button type="button" variant="outline" onClick={close}>
            Done
          </Button>
        ) : (
          <>
            <Button type="button" variant="ghost" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" form={formId} variant="accent" loading={busy}>
              {goalId === null ? `Clear the link on ${count}` : `Link ${count}`}
            </Button>
          </>
        )
      }
    >
      {result ? (
        <div className="space-y-3">
          <p className="text-body-sm text-ink" aria-live="polite">
            {bulkLinkLine(result.value, result.total, result.title)}
          </p>
          {result.value.failed.length > 0 && (
            <ul className="space-y-1.5 text-body-sm text-muted">
              {result.value.failed.map((failure) => (
                <li key={failure.id} className="break-words">
                  <span className="tabular font-medium text-body">
                    {failure.key}
                  </span>{" "}
                  {failure.reason}
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <form
          id={formId}
          noValidate
          onSubmit={(event) => void submit(event)}
          className="space-y-4"
        >
          <Field
            label="Objective"
            {...(missing ? { error: "Choose an objective." } : {})}
          >
            <ObjectivePicker
              groups={groups}
              value={goalId ?? null}
              placeholder={
                goalId === undefined && !loading
                  ? "Choose an objective"
                  : undefined
              }
              loading={loading}
              onChange={(next) => {
                setGoalId(next);
                setMissing(false);
                setKeyResultId(null);
              }}
            />
          </Field>
          {chosen && chosen.measures.length > 0 && (
            <Field label="Target">
              <MeasurePicker
                labelled
                measures={chosen.measures}
                value={keyResultId}
                onChange={setKeyResultId}
              />
            </Field>
          )}
          {error && (
            <p className="flex flex-wrap items-center gap-x-2 text-body-sm text-muted">
              Objectives could not be loaded.
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={reload}
              >
                Try again
              </Button>
            </p>
          )}
        </form>
      )}
    </Modal>
  );
}

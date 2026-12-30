"use client";

import { useId, useState } from "react";
import { Button, Checkbox, Input, Modal } from "@/components/ui";
import { resolveBacklogMove } from "@/lib/projects/backlog";
import { byRank } from "@/lib/projects/rank";
import { EFFORT, LATER, TASK, count as countNoun } from "@/lib/projects/terms";
import type { Issue, Sprint } from "@/lib/projects/types";
import { isDone } from "@/lib/projects/workflow";
import { useProject } from "./project-context";
import { UrgentMark } from "./task-parts";

/** From this many tasks up, the list has a search box. */
const SEARCH_FROM = 9;

/**
 * Filling a cycle: tick what goes in it, and it is all moved at once.
 *
 * Each task is the same single move the row's own "Move to…" makes, one after
 * the other so they land in the order Later had them. If one is refused the
 * rest wait: what was moved stays moved, what was not stays ticked, and the
 * reason is beside the button.
 */
export function AddFromLaterDialog({
  sprint: given,
  later,
  open,
  onClose,
}: {
  sprint: Sprint | null;
  /** Everything in Later, in its order. */
  later: readonly Issue[];
  open: boolean;
  onClose: () => void;
}) {
  const { project, issues, people, actions } = useProject();
  const formId = useId();
  const [sprint, setSprint] = useState(given);
  if (given && given !== sprint) setSprint(given);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  /* What was on offer when it opened, so the list does not empty under the
     button while the tasks go across. */
  const [offered, setOffered] = useState<readonly Issue[]>([]);
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setOffered(later.filter((i) => !isDone(project.statuses, i)));
      setPicked(new Set());
      setQ("");
      setProblem(null);
      setBusy(false);
    }
  }
  if (!sprint) return null;

  const find = q.trim().toLowerCase();
  const shown = offered.filter(
    (i) =>
      !find ||
      i.title.toLowerCase().includes(find) ||
      i.key.toLowerCase().includes(find) ||
      (i.assigneeId &&
        people.nameOf(i.assigneeId).toLowerCase().includes(find)),
  );
  const chosen = offered.filter((i) => picked.has(i.id));
  const effort = chosen.reduce((n, i) => n + (i.points ?? 0), 0);

  function toggle(id: string) {
    setProblem(null);
    setPicked((now) => {
      const next = new Set(now);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!sprint || busy) return;
    if (chosen.length === 0) {
      setProblem(`Tick at least one ${TASK.one}.`);
      return;
    }
    setBusy(true);
    setProblem(null);
    const there = issues.filter((i) => i.sprintId === sprint.id).sort(byRank);
    for (const issue of chosen) {
      const patch = resolveBacklogMove({
        issue,
        section: sprint.id,
        siblings: there,
        beforeId: null,
        scrum: true,
      });
      if (!patch) continue;
      const result = await actions.patchIssue(issue, patch, { quiet: true });
      if (!result.ok) {
        setBusy(false);
        setProblem(result.message);
        return;
      }
      there.push({ ...issue, ...patch } as Issue);
      setPicked((now) => {
        const next = new Set(now);
        next.delete(issue.id);
        return next;
      });
      setOffered((now) => now.filter((i) => i.id !== issue.id));
    }
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Add to ${sprint.name}`}
      footer={
        <>
          {problem ? (
            <p role="alert" className="mr-auto text-body-sm text-ink">
              {problem}
            </p>
          ) : (
            effort > 0 && (
              <p className="tabular mr-auto text-body-sm text-muted">
                {effort} {EFFORT.one}
              </p>
            )
          )}
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={formId} variant="accent" loading={busy}>
            {chosen.length === 0
              ? `Add ${TASK.many}`
              : `Add ${countNoun(chosen.length, "task")}`}
          </Button>
        </>
      }
    >
      <form id={formId} noValidate onSubmit={(event) => void submit(event)}>
        {offered.length >= SEARCH_FROM && (
          <Input
            type="search"
            value={q}
            aria-label={`Search ${LATER}`}
            placeholder={`Search ${LATER}`}
            onChange={(event) => setQ(event.target.value)}
            className="mb-3"
          />
        )}
        <ul className="border-t border-line">
          {shown.map((issue) => (
            <li
              key={issue.id}
              className="flex items-start gap-3 border-b border-line"
            >
              <Checkbox
                className="min-w-0 flex-1 py-3"
                checked={picked.has(issue.id)}
                disabled={busy}
                onChange={() => toggle(issue.id)}
                label={issue.title}
              />
              <span className="flex shrink-0 items-center gap-3 py-3 text-meta text-muted">
                <UrgentMark
                  priority={issue.priority}
                  className="hidden sm:inline"
                />
                {issue.points !== null && (
                  <span className="tabular">
                    {issue.points} {EFFORT.one}
                  </span>
                )}
              </span>
            </li>
          ))}
          {shown.length === 0 && (
            <li className="border-b border-line py-3 text-body-sm text-muted">
              No {TASK.many} match.
            </li>
          )}
        </ul>
      </form>
    </Modal>
  );
}

"use client";

import { StatusLine } from "@/components/ui/ledger";
import { sprintStrip } from "@/lib/projects/board";
import { sprintFigures } from "@/lib/projects/backlog";
import { EFFORT, count } from "@/lib/projects/terms";
import type { Sprint } from "@/lib/projects/types";
import { shortDate } from "@/lib/today";
import { useProject } from "./project-context";

const days = (n: number) => `${String(n)} ${n === 1 ? "day" : "days"}`;

/**
 * A cycle on one line: its name, when it ends and how far along it is, with its
 * goal beneath. The Board shows it for the running cycle, Plan for every open one.
 *
 * The figures are the cycle's own and ignore the filter. Effort is what a cycle
 * is measured in; one where nobody has estimated anything is counted in tasks,
 * so it never reads "0 of 0".
 */
export function CycleHead({
  sprint,
  action,
  children,
}: {
  sprint: Sprint;
  action?: React.ReactNode;
  /** More on the same line: how many rows a filter left. */
  children?: React.ReactNode;
}) {
  const { project, issues, today } = useProject();
  const running = sprint.state === "ACTIVE";
  const { left, late } = sprintStrip(sprint, today);
  const held = sprintFigures(project.statuses, issues, sprint.id);
  const far =
    held.issues === 0
      ? null
      : running
        ? held.points > 0
          ? `${String(held.donePoints)} of ${String(held.points)} ${EFFORT.one} done`
          : `${String(held.doneIssues)} of ${count(held.issues, "task")} done`
        : count(held.issues, "task");
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
      <div className="min-w-0">
        <div className="flex min-h-9 flex-wrap items-center gap-x-4 gap-y-1 text-body-sm text-muted">
          <h2 className="text-body-md font-semibold text-ink">{sprint.name}</h2>
          {running ? (
            left !== null &&
            (late ? (
              <StatusLine tone="waiting">
                {days(Math.abs(left))} over
              </StatusLine>
            ) : (
              <StatusLine tone="moving">
                {left === 0 ? "Ends today" : `${days(left)} left`}
              </StatusLine>
            ))
          ) : (
            <StatusLine tone="quiet">Not started</StatusLine>
          )}
          {sprint.startDate && sprint.endDate && (
            <span className="tabular whitespace-nowrap">
              {shortDate(sprint.startDate)} – {shortDate(sprint.endDate)}
            </span>
          )}
          {far && <span className="tabular whitespace-nowrap">{far}</span>}
          {!running && held.points > 0 && (
            <span className="tabular whitespace-nowrap">
              {held.points} {EFFORT.one}
            </span>
          )}
          {children}
        </div>
        {sprint.goal && <p className="text-body-sm text-body">{sprint.goal}</p>}
      </div>
      {action && <div className="flex items-center gap-2">{action}</div>}
    </div>
  );
}

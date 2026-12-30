"use client";

import { useMemo } from "react";
import { Plus } from "lucide-react";
import {
  Button,
  EmptyState,
  Select,
  StackedBar,
  type Segment,
} from "@/components/ui";
import { LedgerSection, StatusLine } from "@/components/ui/ledger";
import {
  BurndownChart,
  VelocityChart,
  WorkloadList,
} from "@/components/projects/report-charts";
import { useProject } from "@/components/projects/project-context";
import { useQueryParam } from "@/components/projects/use-query-param";
import { sprintFigures } from "@/lib/projects/backlog";
import { daysLeft } from "@/lib/projects/dates";
import {
  burndown,
  burndownSprints,
  defaultBurndownSprint,
  doneInWeek,
  statusBreakdown,
  typeBreakdown,
  velocity,
  workload,
  type Burndown,
} from "@/lib/projects/reports";
import {
  CATEGORY_LABEL,
  CYCLE,
  EFFORT,
  EMPTY,
  NEW_TASK,
  REPORT_TITLE,
  STAGE,
  TAB_LABEL,
  TASK,
  TYPE_LABEL,
  count as countNoun,
} from "@/lib/projects/terms";
import type { IssueType, Sprint, StatusCategory } from "@/lib/projects/types";
import { shortDate } from "@/lib/today";

/**
 * Progress: how the project is going, worked out from its own tasks and cycles.
 *
 * What is left of the running cycle leads, with the line that got it there.
 * Under it: who has the open work, how far along the tasks are, and what the
 * last cycles got through. How many tasks are left and how many are late is
 * beside the project's name and is not said again.
 *
 * Nothing here is fetched. It is all computed from what the project screen
 * already holds (`lib/projects/reports.ts`), so it is never a refresh behind the
 * board. The filter does not apply: a report of a filtered project would
 * quietly be a report of something else.
 */

const CATEGORY_COLOR: Record<StatusCategory, string> = {
  TODO: "var(--color-line-strong)",
  IN_PROGRESS: "var(--color-cat-1)",
  DONE: "var(--color-check)",
};

const TYPE_COLOR: Partial<Record<IssueType, string>> = {
  TASK: "var(--color-cat-1)",
  BUG: "var(--color-warning)",
  SUBTASK: "var(--color-line-strong)",
};

const QUIET = "border-t border-line py-4 text-body-sm text-muted";

export function ReportsView() {
  const {
    project,
    issues,
    sprints,
    people,
    canWork,
    openCreate,
    dayOf,
    today,
  } = useProject();
  const { statuses } = project;

  const load = useMemo(
    () => workload({ statuses, issues, nameOf: people.nameOf }),
    [statuses, issues, people.nameOf],
  );
  const byStatus = useMemo(
    () => statusBreakdown({ statuses, issues }),
    [statuses, issues],
  );
  const byType = useMemo(() => typeBreakdown(issues), [issues]);
  const types = byType.counts.filter((t) => t.count > 0);
  const lately = useMemo(
    () => doneInWeek({ statuses, issues, today, dayOf }),
    [statuses, issues, today, dayOf],
  );
  const pace = useMemo(() => velocity(sprints), [sprints]);

  if (byStatus.total === 0) {
    return (
      <EmptyState
        title={EMPTY.noTasks}
        {...(canWork && project.archived !== true
          ? {
              action: (
                <Button variant="outline" onClick={() => openCreate()}>
                  <Plus aria-hidden="true" className="size-4" />
                  {NEW_TASK}
                </Button>
              ),
            }
          : {})}
      />
    );
  }

  return (
    <div className="space-y-10">
      <h2 className="sr-only">{TAB_LABEL.reports}</h2>

      {project.type === "SCRUM" && <CycleProgress />}

      <div className="grid gap-x-14 gap-y-10 lg:grid-cols-2">
        <LedgerSection title={REPORT_TITLE.workload}>
          {load.rows.length === 0 ? (
            <p className={QUIET}>Nothing is open.</p>
          ) : (
            <WorkloadList data={load} people={people} />
          )}
        </LedgerSection>

        <LedgerSection
          title={REPORT_TITLE.breakdown}
          {...(lately > 0
            ? {
                action: (
                  <span className="tabular text-body-sm text-muted">
                    {lately} done in the last 7 days
                  </span>
                ),
              }
            : {})}
        >
          <div className="space-y-7 border-t border-line pt-5">
            <StackedBar
              caption={`${TASK.Many} by ${STAGE.one}`}
              total={byStatus.total}
              segments={byStatus.counts.map(({ category, count }): Segment => ({
                label: CATEGORY_LABEL[category],
                value: count,
                color: CATEGORY_COLOR[category],
              }))}
            />
            {/* One kind of work is not a breakdown. */}
            {types.length > 1 && (
              <StackedBar
                caption={`${TASK.Many} by type`}
                total={byType.total}
                segments={types.map(({ type, count }): Segment => ({
                  label: TYPE_LABEL[type],
                  value: count,
                  ...(TYPE_COLOR[type] ? { color: TYPE_COLOR[type] } : {}),
                }))}
              />
            )}
          </div>
        </LedgerSection>

        {project.type === "SCRUM" && pace.rows.length > 0 && (
          <LedgerSection
            title={REPORT_TITLE.pace}
            {...(pace.average === null
              ? {}
              : {
                  action: (
                    <span className="tabular text-body-sm text-muted">
                      Average {pace.average} {EFFORT.one}
                    </span>
                  ),
                })}
          >
            <VelocityChart
              rows={pace.rows}
              average={pace.average}
              projectKey={project.key}
            />
          </LedgerSection>
        )}
      </div>
    </div>
  );
}

/* --------------------------------------------------------------- the cycle -- */

/** The cycle: what is left of it, large, and the line that got it there. */
function CycleProgress() {
  const { project, issues, sprints, today, dayOf } = useProject();
  const list = useMemo(() => burndownSprints(sprints), [sprints]);
  const fallback = useMemo(() => defaultBurndownSprint(sprints), [sprints]);
  const [chosen, setChosen] = useQueryParam("sprint", fallback?.id ?? "");
  const sprint = list.find((s) => s.id === chosen) ?? fallback;

  const result: Burndown | null = useMemo(
    () =>
      sprint
        ? burndown({
            sprint,
            issues,
            statuses: project.statuses,
            dayOf,
            today,
          })
        : null,
    [sprint, issues, project.statuses, dayOf, today],
  );

  /* Nothing has been started, so there is no cycle to say anything about. What
     to do about that is on the Plan tab. */
  if (!sprint || !result) return null;

  const drawn = result.kind === "ok" && result.total > 0;
  const held = sprintFigures(project.statuses, issues, sprint.id);
  const clock = sprintClock(sprint, today);
  return (
    <section aria-label={REPORT_TITLE.cycleProgress}>
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h3 className="text-body-sm font-medium text-muted">
            {/* The choice beside it already says which cycle. */}
            {list.length > 1 ? REPORT_TITLE.cycleProgress : sprint.name}
          </h3>
          <p className="tabular mt-1 text-h2 text-ink">
            {drawn
              ? `${String(result.remaining)} of ${String(result.total)} ${EFFORT.one} left`
              : `${String(held.doneIssues)} of ${countNoun(held.issues, "task")} done`}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-body-sm text-muted">
            {clock}
            {sprint.startDate && sprint.endDate && (
              <span className="tabular">
                {shortDate(sprint.startDate)} – {shortDate(sprint.endDate)}
              </span>
            )}
          </div>
        </div>
        {list.length > 1 && (
          <div className="w-full sm:w-52">
            <Select
              aria-label={CYCLE.One}
              value={sprint.id}
              onChange={(event) => setChosen(event.target.value, "replace")}
            >
              {list.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </div>
        )}
      </div>
      {drawn ? (
        <div className="mt-6">
          <BurndownChart data={result} sprintName={sprint.name} />
        </div>
      ) : (
        <p className="mt-4 text-body-sm text-muted">
          {result.kind === "no-dates"
            ? `A chart needs the ${CYCLE.one}'s start and end dates.`
            : result.kind === "not-started"
              ? `It starts on ${shortDate(sprint.startDate ?? today)}.`
              : `A chart needs ${EFFORT.one} on its ${TASK.many}.`}
        </p>
      )}
    </section>
  );
}

/** How the cycle stands against its end date. Nothing with no end date. */
function sprintClock(sprint: Sprint, today: string): React.ReactNode {
  if (sprint.state === "CLOSED")
    return <StatusLine tone="good">Complete</StatusLine>;
  const left = daysLeft(sprint.endDate, today);
  if (left === null) return null;
  const days = `${String(Math.abs(left))} ${Math.abs(left) === 1 ? "day" : "days"}`;
  if (left < 0) return <StatusLine tone="waiting">{days} over</StatusLine>;
  return (
    <StatusLine tone="moving">
      {left === 0 ? "Ends today" : `${days} left`}
    </StatusLine>
  );
}

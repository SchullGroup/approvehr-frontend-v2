"use client";

import { ChevronRight } from "lucide-react";
import { Button, ProgressMeter, Spinner } from "@/components/ui";
import {
  BarChart,
  AreaChart,
  ColumnChart,
  StackedBar,
} from "@/components/ui/chart";
import { LoadFailure } from "@/components/portal/load-failure";
import type { ApiBreakdownTask, ApiFlagBreakdown } from "@/lib/api/performance";
import { TASK_GRADE_LABEL } from "@/lib/performance/task-grade";
import { useFlagBreakdownWork } from "@/lib/store/performance";
import { gapWords, movedWords, outOf5 } from "@/lib/performance/fairness-words";
import { useOrgTimezone } from "@/lib/store/session";
import { shortDate } from "@/lib/today";
import { formatDateShort } from "@/lib/time";
import { DumbbellRows } from "./visuals";

export type Tab = "evidence" | "objectives" | "work" | "time";
export type Drill =
  | { kind: "objective"; id: string }
  | { kind: "peers" }
  | {
      kind: "work";
      title: string;
      filter: { objectiveId?: string; weekStart?: string };
    };
type OnDrill = (drill: Drill) => void;
type Data = { data: ApiFlagBreakdown };

const Muted = ({ children }: { children: React.ReactNode }) => (
  <p className="text-body-sm text-muted">{children}</p>
);

/** Progress is a share of the way to a target, so it stays a percentage. */
const progress = (bp: number) => `${String(Math.round(bp / 100))}%`;

const capital = (words: string) =>
  words.charAt(0).toUpperCase() + words.slice(1);

const Heading = ({ children }: { children: React.ReactNode }) => (
  <h3 className="mb-3 text-body-md font-semibold text-ink">{children}</h3>
);

/** A row that opens the next level. */
function OpenRow({
  title,
  sub,
  done,
  onClick,
}: {
  title: string;
  sub?: string;
  /** How far along it is, for an objective. */
  done?: number;
  onClick: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        className="flex w-full items-center gap-3 py-3 text-left hover:bg-canvas"
      >
        <span className="min-w-0 flex-1">
          <span className="block break-words text-body-sm text-ink">
            {title}
          </span>
          {sub && <span className="block text-body-sm text-muted">{sub}</span>}
        </span>
        {done !== undefined && (
          <span className="flex shrink-0 items-center gap-3">
            <ProgressMeter
              className="w-24 max-sm:hidden"
              size="sm"
              value={done}
              max={10_000}
            />
            <span className="tabular w-11 text-right text-body-sm text-ink">
              {progress(done)}
            </span>
          </span>
        )}
        <ChevronRight
          aria-hidden="true"
          className="size-4 shrink-0 text-faint"
        />
      </button>
    </li>
  );
}

const STATUS_WORDS: Record<string, string> = {
  ON_TRACK: "On track",
  AT_RISK: "At risk",
  OFF_TRACK: "Off track",
  DONE: "Done",
};

/* 2. Manager vs evidence ---------------------------------------------------- */

export function ManagerVsEvidenceTab({
  data,
  onDrill,
}: Data & { onDrill: OnDrill }) {
  if (data.areas.length === 0) return <Muted>No areas were scored</Muted>;
  const rows = data.areas.map((a) => ({
    id: a.id,
    label: a.name,
    managerBp: a.managerBp,
    evidenceBp: a.evidence.bp,
    evidenceLabel: a.evidence.label,
    onOpen:
      a.evidence.source === "objectives"
        ? () => onDrill({ kind: "objective", id: "" })
        : a.evidence.source === "peers"
          ? () => onDrill({ kind: "peers" })
          : undefined,
  }));
  return (
    <DumbbellRows
      rows={rows}
      caption="Each area: the manager's score against the evidence"
    />
  );
}

/* 3. Objectives ------------------------------------------------------------- */

export function ObjectivesTab({
  data,
  onDrill,
  showWork,
}: Data & { onDrill: OnDrill; showWork: boolean }) {
  if (data.objectives.length === 0)
    return <Muted>No objectives were set</Muted>;
  return (
    <ul className="divide-y divide-line border-y border-line">
      {data.objectives.map((o) => (
        <OpenRow
          key={o.id}
          title={o.title}
          sub={`${String(o.keyResults.length)} ${o.keyResults.length === 1 ? "target" : "targets"}${showWork ? `, ${String(o.finished)} finished ${o.finished === 1 ? "task" : "tasks"}` : ""}`}
          done={o.progressBp}
          onClick={() => onDrill({ kind: "objective", id: o.id })}
        />
      ))}
    </ul>
  );
}

export function ObjectiveDetail({
  cycleId,
  employeeId,
  data,
  objectiveId,
  showWork,
}: {
  cycleId: string;
  employeeId: string;
  data: ApiFlagBreakdown;
  objectiveId: string;
  showWork: boolean;
}) {
  const timeZone = useOrgTimezone();
  /* An empty id comes from the evidence row, which names no single objective: show them all. */
  const shown = objectiveId
    ? data.objectives.filter((o) => o.id === objectiveId)
    : data.objectives;
  if (shown.length === 0)
    return <Muted>This objective is not on the record</Muted>;
  return (
    <div className="flex flex-col gap-8">
      {shown.map((o) => (
        <section key={o.id}>
          <h3 className="text-body-md font-semibold text-ink">{o.title}</h3>
          <p className="mb-3 text-meta text-muted">
            {progress(o.progressBp)} done ·{" "}
            {STATUS_WORDS[o.status] ??
              o.status.toLowerCase().replace(/_/g, " ")}
          </p>
          {o.keyResults.length === 0 ? (
            <Muted>No targets</Muted>
          ) : (
            <ul className="divide-y divide-line">
              {o.keyResults.map((k) => (
                <li key={k.id} className="py-3">
                  <p className="text-body-sm text-ink">{k.title}</p>
                  {k.doneBp !== null ? (
                    <ProgressMeter
                      className="mt-1.5"
                      size="sm"
                      showValue={false}
                      value={Math.min(Math.max(k.doneBp / 100, 0), 100)}
                      label={`${progress(k.doneBp)} of the way to target${k.lowerIsBetter ? " (lower is better)" : ""}`}
                    />
                  ) : (
                    <p className="mt-1 text-meta text-muted">Not read yet</p>
                  )}
                  <p className="mt-1 text-meta text-muted">
                    {k.lastReadAt
                      ? `Last read ${formatDateShort(k.lastReadAt, timeZone)}`
                      : "No reading"}
                    {k.confirmedByName
                      ? ` · Confirmed by ${k.confirmedByName}`
                      : ""}
                  </p>
                </li>
              ))}
            </ul>
          )}
          {showWork && o.id && (
            <div className="mt-4">
              <Heading>Work on this objective</Heading>
              <TaskList
                cycleId={cycleId}
                employeeId={employeeId}
                filter={{ objectiveId: o.id }}
              />
            </div>
          )}
        </section>
      ))}
    </div>
  );
}

/* 4. Work done -------------------------------------------------------------- */

export function WorkTab({ data, onDrill }: Data & { onDrill: OnDrill }) {
  const timeZone = useOrgTimezone();
  const { totals, weeks, byObjective, tally } = data.work;
  if (totals.finished === 0 && weeks.length === 0)
    return <Muted>No finished tasks in this period</Muted>;
  const wk = (iso: string) => `Week of ${formatDateShort(iso, timeZone)}`;
  return (
    <div className="flex flex-col gap-7">
      <div>
        <p className="tabular text-body-md text-ink">
          <span className="font-semibold">{totals.finished}</span> finished ·{" "}
          {totals.onTime} on time · {totals.late} late ·{" "}
          {totals.linkedToObjective} linked to an objective
        </p>
        {tally && (
          <p className="mt-1 text-meta text-muted">
            {tally.done} of {tally.counted} counted tasks done
          </p>
        )}
        <StackedBar
          className="mt-3"
          segments={[
            {
              label: "On time",
              value: totals.onTime,
              color: "var(--color-cat-1)",
            },
            {
              label: "Late",
              value: totals.late,
              color: "var(--color-warning)",
            },
          ]}
          total={Math.max(totals.finished, totals.onTime + totals.late)}
          caption="Finished tasks, on time and late"
        />
      </div>

      {weeks.length > 0 && (
        <div>
          <Heading>Finished each week</Heading>
          <ColumnChart
            points={weeks.map((w, i) => ({
              /* Every fourth week, day and month only: all of them overlap. */
              label: i % 4 === 0 ? shortDate(w.weekStart) : "",
              value: w.finished,
            }))}
            tones={weeks.map((w) =>
              w.late > 0 ? "var(--color-warning)" : "var(--color-accent)",
            )}
            caption="Tasks finished each week. Amber weeks had late tasks"
          />
          <ul className="mt-2 divide-y divide-line border-t border-line">
            {weeks.map((w) => (
              <OpenRow
                key={w.weekStart}
                title={wk(w.weekStart)}
                sub={`${String(w.finished)} finished · ${String(w.onTime)} on time · ${String(w.late)} late`}
                onClick={() =>
                  onDrill({
                    kind: "work",
                    title: wk(w.weekStart),
                    filter: { weekStart: w.weekStart },
                  })
                }
              />
            ))}
          </ul>
        </div>
      )}

      {byObjective.length > 0 && (
        <div>
          <Heading>By objective</Heading>
          <BarChart
            points={byObjective.map((o) => ({
              label: o.title,
              value: o.finished,
            }))}
            caption="Tasks finished for each objective"
          />
          <ul className="mt-2 divide-y divide-line border-t border-line">
            {byObjective
              .filter((o) => o.objectiveId !== null)
              .map((o) => (
                <OpenRow
                  key={o.objectiveId}
                  title={o.title}
                  sub={`${String(o.finished)} finished`}
                  onClick={() =>
                    onDrill({
                      kind: "work",
                      title: o.title,
                      filter: { objectiveId: o.objectiveId ?? "" },
                    })
                  }
                />
              ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function TaskRow({ task }: { task: ApiBreakdownTask }) {
  const timeZone = useOrgTimezone();
  const facts = [
    task.doneAt ? `Finished ${formatDateShort(task.doneAt, timeZone)}` : null,
    task.onTime === null ? null : task.onTime ? "On time" : "Late",
    task.projectName,
    task.objectiveTitle,
  ].filter((f): f is string => Boolean(f));
  return (
    <li className="py-2.5 first:pt-0">
      <p className="break-words text-body-sm text-ink">{task.title}</p>
      {facts.length > 0 && (
        <p className="text-meta text-muted">{facts.join(" · ")}</p>
      )}
      {(task.grade || task.gradeNote) && (
        <p className="text-meta text-muted">
          {[
            task.grade
              ? ((TASK_GRADE_LABEL as Record<string, string>)[task.grade] ??
                task.grade)
              : null,
            task.gradeNote,
          ]
            .filter(Boolean)
            .join(". ")}
        </p>
      )}
    </li>
  );
}

/** Finished tasks for one slice, a page at a time. */
export function TaskList({
  cycleId,
  employeeId,
  filter,
}: {
  cycleId: string;
  employeeId: string;
  filter: { objectiveId?: string; weekStart?: string };
}) {
  const work = useFlagBreakdownWork(cycleId, employeeId, filter);
  if (work.error)
    return (
      <LoadFailure
        subject="the tasks"
        error={work.error}
        onRetry={work.reload}
      />
    );
  if (work.loading)
    return (
      <div
        className="flex items-center gap-2 text-body-sm text-muted"
        role="status"
      >
        <Spinner /> Loading tasks
      </div>
    );
  if (work.items.length === 0) return <Muted>No finished tasks here</Muted>;
  return (
    <div>
      <ul className="divide-y divide-line">
        {work.items.map((t) => (
          <TaskRow key={t.id} task={t} />
        ))}
      </ul>
      {work.pageError && (
        <p className="mt-2 text-body-sm text-warning-text">
          Could not load more. Try again.
        </p>
      )}
      {work.hasMore && (
        <Button
          variant="outline"
          size="sm"
          className="mt-3"
          onClick={() => void work.showMore()}
          disabled={work.paging}
        >
          Show more
        </Button>
      )}
    </div>
  );
}

export function WorkDetail({
  cycleId,
  employeeId,
  title,
  filter,
}: {
  cycleId: string;
  employeeId: string;
  title: string;
  filter: { objectiveId?: string; weekStart?: string };
}) {
  return (
    <div>
      <Heading>{title}</Heading>
      <TaskList cycleId={cycleId} employeeId={employeeId} filter={filter} />
    </div>
  );
}

/* 5. Over time and peers ---------------------------------------------------- */

function PeersPanel({
  peers,
}: {
  peers: NonNullable<ApiFlagBreakdown["peers"]>;
}) {
  const points = peers.distribution.map((d) => ({
    label: `Rated ${String(d.level)}`,
    value: d.count,
  }));
  return (
    <div>
      <p className="tabular mb-3 text-body-md text-ink">
        {peers.responses} responses
        {peers.averageBp !== null && (
          <>, {outOf5(peers.averageBp)} on average</>
        )}
      </p>
      {points.length > 0 && (
        <BarChart points={points} caption="How colleagues rated this person" />
      )}
    </div>
  );
}

export function PeersDetail({ data }: { data: ApiFlagBreakdown }) {
  return data.peers ? (
    <PeersPanel peers={data.peers} />
  ) : (
    <Muted>Fewer than 3 peer responses</Muted>
  );
}

export function OverTimeTab({ data }: Data) {
  const { history, peers, mark, cycle } = data;
  const points = [
    ...history.periods.map((p) => ({ label: p.name, value: p.markBp })),
    { label: cycle.name, value: mark.markBp },
  ];
  return (
    <div className="flex flex-col gap-8">
      <div>
        <Heading>Scores over time</Heading>
        {history.periods.length === 0 ? (
          <Muted>No earlier periods to compare with</Muted>
        ) : (
          <AreaChart
            points={points}
            format={outOf5}
            caption="This person's score in each period"
          />
        )}
        {history.companyAverageBp !== null && (
          <p className="mt-2 text-meta text-muted">
            Company average {outOf5(history.companyAverageBp)}
            {mark.gapBp !== null &&
              `. This score is ${gapWords(mark.markBp, history.companyAverageBp, "it").toLowerCase()}`}
          </p>
        )}
      </div>
      {mark.calibration && (
        <div>
          <Heading>Changed in the score review</Heading>
          <p className="tabular text-body-md text-ink">
            {capital(
              movedWords(
                mark.calibration.originalBp,
                mark.calibration.calibratedBp,
              ),
            )}
          </p>
          {mark.calibration.reason && (
            <p className="mt-1 text-body-sm text-muted">
              {mark.calibration.reason}
            </p>
          )}
        </div>
      )}
      <div>
        <Heading>Peers</Heading>
        {peers ? (
          <PeersPanel peers={peers} />
        ) : (
          <Muted>Fewer than 3 peer responses</Muted>
        )}
      </div>
    </div>
  );
}

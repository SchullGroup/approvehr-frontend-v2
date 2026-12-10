"use client";

import { useSearchParams } from "next/navigation";
import { FolderTree, Users } from "lucide-react";
import {
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  LinkTabs,
  LoadState,
  Skeleton,
} from "@/components/ui";
import { RequirePermission } from "@/components/portal/require-permission";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { ProjectsOff } from "@/components/projects/module-off";
import {
  ProgramCard,
  UnassignedCard,
} from "@/components/projects/program-card";
import { MetricTiles, WorkloadBars } from "@/components/projects/program-parts";
import { WorkTasks } from "@/components/projects/work-list";
import { isModuleOff } from "@/lib/api/projects";
import type { WorkloadPerson } from "@/lib/projects/programs";
import {
  MASTER_DESCRIPTION,
  MASTER_NAME,
  MASTER_TAB_LABEL,
  PROGRAM,
  count,
  nounFor,
  type MasterViewId,
} from "@/lib/projects/terms";
import {
  useProgramList,
  useProgramRollups,
  useWorkRollup,
} from "@/lib/store/programs";
import { useProjectsGate } from "@/lib/store/project-session";

/**
 * `/projects/master`: everything the person is allowed to see, across programs.
 *
 * Only for holders of the Master grant (`SEE_ALL_WORK`, which the Owner role
 * holds). Everybody else gets the app's calm "not part of your access" page, and
 * **nothing is asked of the API until the grant is known**: the data hooks live
 * in the views, which are not mounted until the gate lets them be, so there is
 * never a flash of figures for somebody who may not see them. The view reads
 * everything and changes nothing.
 */
export function MasterScreen() {
  const gate = useProjectsGate();
  if (gate.loading) return <Skeleton className="m-5 h-64" />;
  if (!gate.enabled) return <ProjectsOff />;
  return (
    <RequirePermission
      permission="SEE_ALL_WORK"
      title="This is not part of your access"
      what="The company-wide overview"
      pageTitle={MASTER_NAME}
    >
      <Master />
    </RequirePermission>
  );
}

const VIEWS: MasterViewId[] = ["overview", "tasks"];
const CRUMBS = [{ href: "/projects", label: "Projects" }];

function Master() {
  const params = useSearchParams();
  /* The Programs and Workload tabs were folded into the Overview; their old
     links are not in VIEWS, so they land there. */
  const asked = params.get("view") ?? "overview";
  const view: MasterViewId = (VIEWS as string[]).includes(asked)
    ? (asked as MasterViewId)
    : "overview";
  const hrefFor = (id: MasterViewId) =>
    id === "overview" ? "/projects/master" : `/projects/master?view=${id}`;

  return (
    <>
      <PageHeader
        title={MASTER_NAME}
        breadcrumb={CRUMBS}
        description={MASTER_DESCRIPTION}
        tabs={
          <LinkTabs
            label="Overview sections"
            items={VIEWS.map((id) => ({
              href: hrefFor(id),
              label: MASTER_TAB_LABEL[id],
            }))}
            activeHref={hrefFor(view)}
            className="-mb-5 border-b-0"
          />
        }
      />
      <PageBody className="space-y-6">
        {view === "overview" && <OverviewTab />}
        {view === "tasks" && <WorkTasks showProgram />}
      </PageBody>
    </>
  );
}

/* ---------------------------------------------------------------- overview -- */

function OverviewTab() {
  const rollup = useWorkRollup();
  const data = rollup.data;
  if (rollup.status === "error" && isModuleOff(rollup.error)) {
    return <ProjectsOff />;
  }
  return (
    <LoadState
      loading={rollup.status === "loading"}
      error={rollup.status === "error" ? rollup.error : null}
      subject="the overview"
      onRetry={rollup.reload}
      skeleton={
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            {[0, 1, 2, 3].map((n) => (
              <Skeleton key={n} className="h-24" />
            ))}
          </div>
          <Skeleton className="h-48" />
        </div>
      }
    >
      {data && (
        <div className="space-y-6">
          <MetricTiles
            metrics={data.totals}
            hrefFor={(bucket) => `/projects/master?view=tasks&bucket=${bucket}`}
          />
          <ProgramsSection />
          <WorkloadSection />
        </div>
      )}
    </LoadState>
  );
}

/* ---------------------------------------------------------------- programs -- */

function ProgramsSection() {
  const list = useProgramList(true);
  const rollup = useWorkRollup();
  const programs = list.data?.programs ?? [];
  const overdueOf = new Map(
    (rollup.data?.programs ?? []).map((p) => [p.id, p.overdue]),
  );
  return (
    <section className="space-y-3" aria-labelledby="by-program">
      <h2 id="by-program" className="text-body-md font-semibold text-ink">
        By {PROGRAM.one}
      </h2>
      <LoadState
        loading={list.status === "loading"}
        error={list.status === "error" ? list.error : null}
        subject="the programs"
        onRetry={list.reload}
        skeleton={
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2].map((n) => (
              <Skeleton key={n} className="h-44" />
            ))}
          </div>
        }
      >
        {programs.length === 0 ? (
          <EmptyState
            icon={<FolderTree />}
            title={`No ${PROGRAM.many} yet`}
            description="Programs group projects by department or team. None has been started."
          />
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {programs.map((program) => (
              <li key={program.id} className="min-w-0">
                <ProgramCard
                  program={program}
                  overdue={overdueOf.get(program.id) ?? null}
                />
              </li>
            ))}
            {(rollup.data?.unassigned.projects ?? 0) > 0 && (
              <li className="min-w-0">
                <UnassignedCard
                  projects={rollup.data!.unassigned.projects}
                  open={rollup.data!.unassigned.open}
                  overdue={rollup.data!.unassigned.overdue}
                />
              </li>
            )}
          </ul>
        )}
      </LoadState>
    </section>
  );
}

/* ---------------------------------------------------------------- workload -- */

/**
 * How many programs the Master workload reads a rollup from. There is no
 * company-wide workload answer, so each program is one request; past this many
 * the busiest are read and the page says so, rather than one request per program
 * in a large company.
 */
const WORKLOAD_PROGRAMS = 20;
/** People drawn as bars; the rest are summed in one line. */
const WORKLOAD_PEOPLE = 40;

function WorkloadSection() {
  const list = useProgramList();
  const everyProgram = list.data?.programs ?? [];
  const busiest = [...everyProgram]
    .sort(
      (a, b) =>
        b.openTaskCount - a.openTaskCount || a.name.localeCompare(b.name),
    )
    .slice(0, WORKLOAD_PROGRAMS);
  const ids = busiest.map((p) => p.id);
  const programsLeftOut = everyProgram.length - busiest.length;
  const rollups = useProgramRollups(ids);
  const rollup = useWorkRollup();

  /* People merged across programs: each program's busiest ten, summed. */
  const merged = new Map<string, WorkloadPerson>();
  let unassigned = 0;
  for (const r of rollups.data) {
    unassigned += r.workload.unassigned;
    for (const p of r.workload.people) {
      const held = merged.get(p.employeeId);
      merged.set(
        p.employeeId,
        held
          ? {
              ...held,
              open: held.open + p.open,
              overdue: held.overdue + p.overdue,
            }
          : { ...p },
      );
    }
  }
  const people = [...merged.values()].sort(
    (a, b) => b.open - a.open || a.name.localeCompare(b.name),
  );
  /* Projects in no program have no per-person count on the API, so the bars
     cannot include them; the Open figure above does. Said, rather than
     "Nothing open" beside "Open 12" (UAT 23 Nov, U104 / PERF-32). */
  const outside = rollup.data?.unassigned ?? null;
  const outsideLine =
    outside && outside.open > 0
      ? `${outside.open} open ${nounFor(outside.open, "task")} ${outside.open === 1 ? "is" : "are"} in ${count(outside.projects, "project")} outside any program. This view counts tasks by person only inside programs; they are all under All tasks.`
      : null;
  const loading = list.status === "loading" || rollups.status === "loading";
  const error =
    list.status === "error"
      ? list.error
      : rollups.status === "error"
        ? rollups.error
        : null;

  return (
    <LoadState
      loading={loading}
      error={error}
      subject="the workload"
      onRetry={() => {
        list.reload();
        rollups.reload();
      }}
      skeleton={<Skeleton className="h-64" />}
    >
      <div className="space-y-6">
        <Card>
          <CardHeader
            title="Workload"
            description="Open tasks by person across every program, the busiest first. A name opens that person's tasks."
          />
          <CardBody>
            {people.length === 0 && outsideLine ? (
              <p className="text-body-sm text-body">{outsideLine}</p>
            ) : people.length === 0 ? (
              <EmptyState
                compact
                icon={<Users />}
                title="Nothing open"
                description="Nobody has open tasks in the programs you can see."
              />
            ) : (
              <>
                <WorkloadBars
                  people={people}
                  limit={WORKLOAD_PEOPLE}
                  others={othersOf(people.slice(WORKLOAD_PEOPLE))}
                  unassigned={unassigned}
                  hrefFor={(id) => `/projects/master?view=tasks&assignee=${id}`}
                />
                <p className="mt-4 text-meta text-muted">
                  Each program counts its ten busiest people, so somebody who is
                  not among a program&apos;s ten busiest is left out of that
                  program&apos;s share here. Their tasks are all in All tasks.
                  {programsLeftOut > 0
                    ? ` This reads the ${WORKLOAD_PROGRAMS} programs with the most open tasks; ${programsLeftOut} quieter ${programsLeftOut === 1 ? "program is" : "programs are"} not counted.`
                    : ""}
                  {outsideLine ? ` ${outsideLine}` : ""}
                </p>
              </>
            )}
          </CardBody>
        </Card>
      </div>
    </LoadState>
  );
}

/** The people past the ones drawn, in one line. */
function othersOf(rest: readonly WorkloadPerson[]) {
  return {
    people: rest.length,
    open: rest.reduce((n, p) => n + p.open, 0),
    overdue: rest.reduce((n, p) => n + p.overdue, 0),
  };
}

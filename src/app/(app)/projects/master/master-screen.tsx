"use client";

import { useSearchParams } from "next/navigation";
import { FolderTree } from "lucide-react";
import { EmptyState, LinkTabs, LoadState, Skeleton } from "@/components/ui";
import { InfoTooltip } from "@/components/ui/field";
import { LedgerSection } from "@/components/ui/ledger";
import { RequirePermission } from "@/components/portal/require-permission";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { ProjectsOff } from "@/components/projects/module-off";
import { WorkSummary, WorkloadBars } from "@/components/projects/program-parts";
import { ProgramTable } from "@/components/projects/program-table";
import { WorkTasks } from "@/components/projects/work-list";
import { isModuleOff } from "@/lib/api/projects";
import type { WorkloadPerson } from "@/lib/projects/programs";
import {
  MASTER_NAME,
  MASTER_TAB_LABEL,
  PROGRAM,
  REPORT_TITLE,
  count,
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
  if (gate.loading) {
    return (
      <>
        <PageHeader title={MASTER_NAME} />
        <PageBody>
          <OverviewSkeleton />
        </PageBody>
      </>
    );
  }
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
        tabs={
          <LinkTabs
            label="Overview sections"
            items={VIEWS.map((id) => ({
              href: hrefFor(id),
              label: MASTER_TAB_LABEL[id],
            }))}
            activeHref={hrefFor(view)}
            look="plain"
            className="-mb-5"
          />
        }
      />
      <PageBody>
        {view === "overview" && <OverviewTab />}
        {view === "tasks" && <WorkTasks showProgram />}
      </PageBody>
    </>
  );
}

function OverviewSkeleton() {
  return (
    <div className="space-y-8" aria-busy="true">
      <Skeleton className="h-8 w-40" />
      <div className="space-y-2">
        {[0, 1, 2].map((n) => (
          <Skeleton key={n} className="h-11" />
        ))}
      </div>
    </div>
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
      skeleton={<OverviewSkeleton />}
    >
      {data && (
        <div className="space-y-10">
          <WorkSummary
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
  const list = useProgramList();
  const rollup = useWorkRollup();
  const programs = list.data?.programs ?? [];
  const loose = rollup.data?.unassigned;
  return (
    <LoadState
      loading={list.status === "loading"}
      error={list.status === "error" ? list.error : null}
      subject="the programs"
      onRetry={list.reload}
      skeleton={<Skeleton className="h-40" />}
    >
      {programs.length === 0 && !loose?.projects ? (
        <EmptyState
          compact
          icon={<FolderTree />}
          title={`No ${PROGRAM.many} yet`}
        />
      ) : (
        <ProgramTable
          programs={programs}
          lateOf={
            new Map(
              (rollup.data?.programs ?? []).map((p) => [p.id, p.overdue]),
            )
          }
          loose={loose ?? null}
        />
      )}
    </LoadState>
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
/** People the list can grow to; the rest are summed in one line. */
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
  /* Projects in no program have no per-person count on the API, so the list
     cannot include them; the figure at the top does. Said, rather than nothing
     beside "12 tasks left" (UAT 23 Nov, U104 / PERF-32). */
  const outside = rollup.data?.unassigned.open ?? 0;
  const outsideLine =
    outside > 0
      ? `${count(outside, "task")} in projects outside a ${PROGRAM.one} ${outside === 1 ? "is" : "are"} not counted by person.`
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
      {people.length > 0 ? (
        <section aria-labelledby="workload">
          <div className="mb-2 flex min-h-9 items-center gap-2">
            <h2
              id="workload"
              className="text-body-md font-semibold text-ink"
            >
              {REPORT_TITLE.workload}
            </h2>
            <InfoTooltip
              label="How this is counted"
              text={[
                `Each ${PROGRAM.one} counts its ten busiest people.`,
                programsLeftOut > 0
                  ? `The ${String(WORKLOAD_PROGRAMS)} busiest ${PROGRAM.many} are counted, ${String(programsLeftOut)} are not.`
                  : null,
                outsideLine,
                `Everything is in ${MASTER_TAB_LABEL.tasks}.`,
              ]
                .filter(Boolean)
                .join(" ")}
            />
          </div>
          <WorkloadBars
            people={people.slice(0, WORKLOAD_PEOPLE)}
            others={othersOf(people.slice(WORKLOAD_PEOPLE))}
            unassigned={unassigned}
            hrefFor={(id) => `/projects/master?view=tasks&assignee=${id}`}
          />
        </section>
      ) : outsideLine ? (
        <LedgerSection title={REPORT_TITLE.workload}>
          <p className="text-body-sm text-muted">{outsideLine}</p>
        </LedgerSection>
      ) : null}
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

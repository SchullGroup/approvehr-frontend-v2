"use client";

import { useState } from "react";
import { FolderKanban } from "lucide-react";
import {
  Button,
  EmptyState,
  FilterBar,
  LoadState,
  Skeleton,
} from "@/components/ui";
import { LedgerSection } from "@/components/ui/ledger";
import { useProgram } from "@/components/projects/program-context";
import { WorkSummary, WorkloadBars } from "@/components/projects/program-parts";
import { ProjectTable } from "@/components/projects/project-table";
import type { ProjectRollupRow } from "@/lib/projects/programs";
import type { Project } from "@/lib/projects/types";
import { PROGRAM, REPORT_TITLE } from "@/lib/projects/terms";
import {
  useProgramProjects,
  useProgramRollup,
  useWorkRollup,
} from "@/lib/store/programs";

/**
 * A program at a glance: how much is left, its projects with how far each has
 * got, and who is carrying the work.
 *
 * Every figure is the API's count over the projects *this person* can open, so a
 * person on one project of the program sees that project and nothing of its
 * siblings. The figures and the lists they open use the same words, so they agree.
 */
export function OverviewView() {
  const { unassigned } = useProgram();
  return unassigned ? <UnassignedOverview /> : <ProgramOverview />;
}

function Placeholder() {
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

function ProgramOverview() {
  const { program, reach } = useProgram();
  const rollup = useProgramRollup(program.id);
  const projects = useProgramProjects(
    { programId: program.id },
    reach === "all",
  );
  const data = rollup.data;
  return (
    <LoadState
      loading={rollup.status === "loading" || projects.status === "loading"}
      error={
        rollup.status === "error"
          ? rollup.error
          : projects.status === "error"
            ? projects.error
            : null
      }
      subject="the overview"
      onRetry={() => {
        rollup.reload();
        projects.reload();
      }}
      skeleton={<Placeholder />}
    >
      {data && (
        <div className="space-y-10">
          <WorkSummary
            metrics={data.totals}
            hrefFor={(bucket) =>
              `/projects/programs/${program.id}?view=tasks&bucket=${bucket}`
            }
          />

          <Projects
            projects={projects.data ?? []}
            rollup={new Map(data.projects.map((row) => [row.id, row]))}
            empty={`No projects in this ${PROGRAM.one} yet`}
          />

          {(data.workload.totalPeople > 0 || data.workload.unassigned > 0) && (
            <LedgerSection title={REPORT_TITLE.workload}>
              <WorkloadBars
                people={data.workload.people}
                others={data.workload.others}
                unassigned={data.workload.unassigned}
                hrefFor={(id) =>
                  `/projects/programs/${program.id}?view=tasks&assignee=${id}`
                }
              />
            </LedgerSection>
          )}
        </div>
      )}
    </LoadState>
  );
}

function UnassignedOverview() {
  const { reach } = useProgram();
  const rollup = useWorkRollup();
  const projects = useProgramProjects({ unassigned: true }, reach === "all");
  const metrics = rollup.data?.unassigned;
  return (
    <LoadState
      loading={rollup.status === "loading" || projects.status === "loading"}
      error={
        rollup.status === "error"
          ? rollup.error
          : projects.status === "error"
            ? projects.error
            : null
      }
      subject="the overview"
      onRetry={() => {
        rollup.reload();
        projects.reload();
      }}
      skeleton={<Placeholder />}
    >
      <div className="space-y-10">
        {metrics && (
          <WorkSummary
            metrics={metrics}
            hrefFor={(bucket) =>
              `/projects/programs/unassigned?view=tasks&bucket=${bucket}`
            }
          />
        )}
        <Projects
          projects={projects.data ?? []}
          empty={`Every project you can see is in a ${PROGRAM.one}`}
        />
      </div>
    </LoadState>
  );
}

/** A list this short is read at a glance: no search box over it. */
const SEARCH_FROM = 8;

/** The projects the person can open here, by name, with a search once there are many. */
function Projects({
  projects,
  rollup,
  empty,
}: {
  projects: readonly Project[];
  rollup?: ReadonlyMap<string, ProjectRollupRow>;
  empty: string;
}) {
  const { people } = useProgram();
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const shown = [...projects]
    .sort((a, b) => a.name.localeCompare(b.name))
    .filter(
      (p) =>
        !needle ||
        p.name.toLowerCase().includes(needle) ||
        p.key.toLowerCase().includes(needle),
    );
  if (projects.length === 0) {
    return <EmptyState compact icon={<FolderKanban />} title={empty} />;
  }
  return (
    <div className="space-y-4">
      {projects.length >= SEARCH_FROM && (
        <FilterBar
          search={query}
          onSearchChange={setQuery}
          searchPlaceholder="Search projects"
          searchLabel="Search these projects by name or key"
        />
      )}
      {shown.length > 0 ? (
        <ProjectTable projects={shown} people={people} rollup={rollup} />
      ) : (
        <EmptyState
          mood="search"
          compact
          icon={<FolderKanban />}
          title="No projects match"
          action={
            <Button variant="outline" onClick={() => setQuery("")}>
              Clear search
            </Button>
          }
        />
      )}
    </div>
  );
}

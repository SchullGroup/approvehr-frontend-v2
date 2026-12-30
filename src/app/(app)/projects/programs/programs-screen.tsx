"use client";

import { useState } from "react";
import { Archive, FolderTree, Plus } from "lucide-react";
import {
  Button,
  EmptyState,
  FilterBar,
  LoadState,
  RowActions,
  Skeleton,
} from "@/components/ui";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { ProjectsOff } from "@/components/projects/module-off";
import { ProgramTable } from "@/components/projects/program-table";
import { useQueryParam } from "@/components/projects/use-query-param";
import { isModuleOff } from "@/lib/api/projects";
import { NEW_PROGRAM, PROGRAM, UNASSIGNED } from "@/lib/projects/terms";
import {
  useProgramList,
  useProgramProjects,
  useWorkRollup,
} from "@/lib/store/programs";
import { useProjectActor, useProjectsGate } from "@/lib/store/project-session";
import { ProgramDialog } from "./program-dialog";

/**
 * `/projects/programs`: the programs you can see, one to a row.
 *
 * A row says who leads it, how many projects it holds and what is left of what
 * *you* can open. People who manage projects that sit in no program also get an
 * **Unassigned** row, so those projects have a door. Starting a program is for
 * the people the API says may; everybody else is not shown a button that would
 * be refused. Archived ones are in the Archive, one press away in the menu.
 */
export function ProgramsScreen() {
  const gate = useProjectsGate();
  if (gate.loading) return <Loading />;
  if (!gate.enabled) return <ProjectsOff />;
  return <Index />;
}

const ROWS = (
  <div className="space-y-2" aria-busy="true" aria-label="Loading programs">
    {[0, 1, 2].map((n) => (
      <Skeleton key={n} className="h-11" />
    ))}
  </div>
);

function Loading() {
  return (
    <>
      <PageHeader title="Programs" />
      <PageBody>{ROWS}</PageBody>
    </>
  );
}

/** A list this short is read at a glance: no search box over it. */
const SEARCH_FROM = 8;

function Index() {
  const actor = useProjectActor();
  const [query, setQuery] = useQueryParam("q", "");
  const [creating, setCreating] = useState(false);
  const list = useProgramList();
  const rollup = useWorkRollup();
  const wide = actor.editRecords || list.data?.seesAll === true;
  const loose = useProgramProjects({ unassigned: true }, wide);

  if (list.status === "error" && isModuleOff(list.error))
    return <ProjectsOff />;

  const canCreate = list.data?.canCreate === true;
  const programs = list.data?.programs ?? [];
  const needle = query.trim().toLowerCase();
  const shown = needle
    ? programs.filter(
        (p) =>
          p.name.toLowerCase().includes(needle) ||
          (p.leadName ?? "").toLowerCase().includes(needle),
      )
    : programs;
  const looseManaged = (loose.data ?? []).some((p) => p.canManage === true);
  const showLoose =
    looseManaged &&
    programs.length > 0 &&
    (!needle || UNASSIGNED.toLowerCase().includes(needle));
  const newProgram = (
    <Button variant="accent" onClick={() => setCreating(true)}>
      <Plus aria-hidden="true" className="size-4" />
      {NEW_PROGRAM}
    </Button>
  );

  return (
    <>
      <PageHeader
        title="Programs"
        action={
          <>
            {canCreate && programs.length > 0 && newProgram}
            <RowActions
              label="More for programs"
              items={[
                {
                  label: `Archived ${PROGRAM.many}`,
                  icon: <Archive aria-hidden="true" />,
                  href: "/projects/archive?view=programs",
                },
              ]}
            />
          </>
        }
      />
      <PageBody className="space-y-5">
        {(programs.length >= SEARCH_FROM || query !== "") && (
          <FilterBar
            search={query}
            onSearchChange={(value) => setQuery(value === "" ? null : value)}
            searchPlaceholder="Search programs"
            searchLabel="Search programs by name or lead"
          />
        )}

        <LoadState
          loading={list.status === "loading"}
          error={list.status === "error" ? list.error : null}
          subject="the programs"
          onRetry={list.reload}
          skeleton={ROWS}
        >
          {programs.length === 0 && (
            <EmptyState
              icon={<FolderTree />}
              title={
                canCreate
                  ? `Start your first ${PROGRAM.one}`
                  : `No ${PROGRAM.many} yet`
              }
              {...(canCreate
                ? {
                    description: `A ${PROGRAM.one} holds the projects of a department or team, and you choose who sees them.`,
                    action: newProgram,
                  }
                : {})}
            />
          )}

          {programs.length > 0 && shown.length === 0 && !showLoose && (
            <EmptyState
              mood="search"
              compact
              icon={<FolderTree />}
              title="No programs match"
              action={
                <Button variant="outline" onClick={() => setQuery(null)}>
                  Clear search
                </Button>
              }
            />
          )}

          {(shown.length > 0 || showLoose) && (
            <ProgramTable
              programs={shown}
              lateOf={
                new Map(
                  (rollup.data?.programs ?? []).map((p) => [p.id, p.overdue]),
                )
              }
              loose={
                showLoose
                  ? {
                      projects:
                        rollup.data?.unassigned.projects ??
                        loose.data?.length ??
                        0,
                      open: rollup.data?.unassigned.open ?? null,
                      overdue: rollup.data?.unassigned.overdue ?? null,
                    }
                  : null
              }
            />
          )}
        </LoadState>
      </PageBody>

      <ProgramDialog open={creating} onClose={() => setCreating(false)} />
    </>
  );
}

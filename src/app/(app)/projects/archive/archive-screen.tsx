"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Archive, FolderKanban, FolderTree } from "lucide-react";
import {
  EmptyState,
  FilterBar,
  LinkTabs,
  LoadState,
  Skeleton,
  TBody,
  TD,
  TH,
  THead,
  TR,
  TableWrap,
  rowClick,
} from "@/components/ui";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { ProjectsOff } from "@/components/projects/module-off";
import { ProgramDot } from "@/components/projects/program-parts";
import { WorkTasks } from "@/components/projects/work-list";
import { PROGRAM, TASK } from "@/lib/projects/terms";
import { useProgramList } from "@/lib/store/programs";
import { useArchivedProjects } from "@/lib/store/projects";
import { useCan } from "@/lib/permissions";
import { useProjectsGate } from "@/lib/store/project-session";
import { useOrgTimezone } from "@/lib/store/session";
import { formatDateShort } from "@/lib/time";

/**
 * `/projects/archive`: what has left the everyday lists, in one place.
 *
 * - **Tasks**: every task in an archived project or program, and every task that
 *   finished more than 14 days ago (a board and My tasks show 14 days of Done).
 *   The work list's filters, with "Why" in place of "Due".
 * - **Projects** and **Programs**: the archived ones, each opening its own page,
 *   where its lead or HR can restore it.
 *
 * Everything listed is only what the person may open; the API decides that.
 */
const VIEWS = ["tasks", "projects", "programs"] as const;
type ViewId = (typeof VIEWS)[number];
const LABEL: Record<ViewId, string> = {
  tasks: TASK.Many,
  projects: "Projects",
  programs: PROGRAM.Many,
};

const LIST_SKELETON = (
  <div className="space-y-2">
    {[0, 1, 2].map((n) => (
      <Skeleton key={n} className="h-11" />
    ))}
  </div>
);

export function ArchiveScreen() {
  const gate = useProjectsGate();
  if (gate.loading) {
    return (
      <>
        <PageHeader title="Archive" />
        <PageBody>{LIST_SKELETON}</PageBody>
      </>
    );
  }
  if (!gate.enabled) return <ProjectsOff />;
  return <ArchiveBody />;
}

function ArchiveBody() {
  const params = useSearchParams();
  const asked = params.get("view") ?? "tasks";
  const view = (VIEWS as readonly string[]).includes(asked)
    ? (asked as ViewId)
    : "tasks";
  const hrefFor = (id: ViewId) =>
    id === "tasks" ? "/projects/archive" : `/projects/archive?view=${id}`;

  return (
    <>
      <PageHeader
        title="Archive"
        tabs={
          <LinkTabs
            label="Archive sections"
            items={VIEWS.map((id) => ({ href: hrefFor(id), label: LABEL[id] }))}
            activeHref={hrefFor(view)}
            look="plain"
            className="-mb-5"
          />
        }
      />
      <PageBody>
        {view === "tasks" && <WorkTasks showProgram archive />}
        {view === "projects" && <ArchivedProjects />}
        {view === "programs" && <ArchivedPrograms />}
      </PageBody>
    </>
  );
}

/** A list this short is read at a glance: no search box over it. */
const SEARCH_FROM = 8;

/** A name matches the words typed, in any case, by name or key. */
function matches(needle: string, ...haystack: (string | null | undefined)[]) {
  const words = needle.trim().toLowerCase();
  if (!words) return true;
  return haystack.some((text) => (text ?? "").toLowerCase().includes(words));
}

/* ---------------------------------------------------------------- projects -- */

function ArchivedProjects() {
  const archived = useArchivedProjects(true, useCan("EDIT_RECORDS"));
  const [search, setSearch] = useState("");
  const shown = archived.projects.filter((p) =>
    matches(search, p.name, p.key, p.programName),
  );
  return (
    <div className="space-y-5">
      {archived.projects.length >= SEARCH_FROM && (
        <FilterBar
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search projects"
          searchLabel="Search archived projects by name, key or program"
        />
      )}
      <LoadState
        loading={archived.status === "loading"}
        error={archived.status === "error" ? archived.error : null}
        subject="the archived projects"
        onRetry={archived.reload}
        hasData={archived.projects.length > 0}
        skeleton={LIST_SKELETON}
      >
        {shown.length === 0 ? (
          <EmptyState
            compact
            mood={search.trim() ? "search" : "nothing"}
            icon={<FolderKanban />}
            title={
              search.trim()
                ? "No archived projects match"
                : "No archived projects"
            }
          />
        ) : (
          <ArchivedTable
            caption="Archived projects"
            what="Project"
            where={PROGRAM.One}
            rows={shown.map((p) => ({
              id: p.id,
              href: `/projects/${p.id}`,
              name: p.name,
              color: p.color,
              where: p.programName ?? null,
              archivedAt: p.archivedAt ?? null,
            }))}
          />
        )}
      </LoadState>
    </div>
  );
}

/* ---------------------------------------------------------------- programs -- */

function ArchivedPrograms() {
  const list = useProgramList(true);
  const [search, setSearch] = useState("");
  const archived = (list.data?.programs ?? []).filter((p) => p.archived);
  const shown = archived.filter((p) =>
    matches(search, p.name, p.departmentName),
  );
  return (
    <div className="space-y-5">
      {archived.length >= SEARCH_FROM && (
        <FilterBar
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder={`Search ${PROGRAM.many}`}
          searchLabel={`Search archived ${PROGRAM.many} by name or department`}
        />
      )}
      <LoadState
        loading={list.status === "loading"}
        error={list.status === "error" ? list.error : null}
        subject={`the archived ${PROGRAM.many}`}
        onRetry={list.reload}
        hasData={archived.length > 0}
        skeleton={LIST_SKELETON}
      >
        {shown.length === 0 ? (
          <EmptyState
            compact
            mood={search.trim() ? "search" : "nothing"}
            icon={search.trim() ? <Archive /> : <FolderTree />}
            title={
              search.trim()
                ? `No archived ${PROGRAM.many} match`
                : `No archived ${PROGRAM.many}`
            }
          />
        ) : (
          <ArchivedTable
            caption={`Archived ${PROGRAM.many}`}
            what={PROGRAM.One}
            where="Department"
            rows={shown.map((p) => ({
              id: p.id,
              href: `/projects/programs/${p.id}`,
              name: p.name,
              color: p.color,
              where: p.departmentName,
              archivedAt: p.archivedAt,
            }))}
          />
        )}
      </LoadState>
    </div>
  );
}

/**
 * What was archived, where it sat and when. The row opens its own page, where
 * whoever leads it, or HR, can restore it.
 */
function ArchivedTable({
  caption,
  what,
  where,
  rows,
}: {
  caption: string;
  what: string;
  where: string;
  rows: readonly {
    id: string;
    href: string;
    name: string;
    color: string;
    where: string | null;
    archivedAt: string | null;
  }[];
}) {
  const router = useRouter();
  const timeZone = useOrgTimezone();
  return (
    <TableWrap caption={caption}>
      <THead>
        <TH>{what}</TH>
        <TH className="hidden sm:table-cell">{where}</TH>
        <TH>Archived</TH>
      </THead>
      <TBody>
        {rows.map((row) => (
          <TR
            key={row.id}
            interactive
            onClick={rowClick(() => router.push(row.href))}
          >
            <TD className="w-full max-w-0">
              <span className="flex min-w-0 items-center gap-2.5">
                <ProgramDot color={row.color} className="size-2" />
                <Link
                  href={row.href}
                  className="min-w-0 truncate font-medium text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text"
                >
                  {row.name}
                </Link>
              </span>
            </TD>
            <TD className="hidden whitespace-nowrap text-muted sm:table-cell">
              {row.where ?? ""}
            </TD>
            <TD className="tabular whitespace-nowrap text-muted">
              {row.archivedAt ? formatDateShort(row.archivedAt, timeZone) : ""}
            </TD>
          </TR>
        ))}
      </TBody>
    </TableWrap>
  );
}

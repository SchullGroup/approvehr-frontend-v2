"use client";

import { useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Archive, FolderTree, Pencil, Plus } from "lucide-react";
import {
  Button,
  ConfirmDialog,
  EmptyState,
  LinkTabs,
  LoadState,
  RowActions,
  Skeleton,
} from "@/components/ui";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { ProjectsOff } from "@/components/projects/module-off";
import { programNote } from "@/components/projects/program-parts";
import {
  ProgramProvider,
  type ProgramContextValue,
} from "@/components/projects/program-context";
import { isModuleOff } from "@/lib/api/projects";
import type { Program } from "@/lib/projects/programs";
import {
  NEW_PROJECT,
  PROGRAM,
  UNASSIGNED,
  UNASSIGNED_ID,
} from "@/lib/projects/terms";
import {
  useProgram,
  useProgramActions,
  useProgramProjects,
} from "@/lib/store/programs";
import {
  usePeople,
  useProjectActor,
  useProjectsGate,
} from "@/lib/store/project-session";
import { useSession } from "@/lib/store/session";
import { NewProjectDialog } from "../../new-project-dialog";
import { ProgramDialog } from "../program-dialog";
import { DEFAULT_PROGRAM_VIEW, viewById, viewsFor } from "./program-views";

/**
 * `/projects/programs/[id]`: one program and its tabs.
 *
 * The screen resolves what to show in the order the project screen does, and each
 * step is a real state rather than a blank: module off, loading (a skeleton),
 * failed (with a retry), not found (which is also what a program you cannot see
 * looks like, on purpose), and then the program.
 *
 * `/projects/programs/unassigned` is the bucket of projects in no program. It has
 * no record of its own, so the screen builds one that says only what is true of
 * it: no lead, no people list, and no more reach than the person already has.
 */
export function ProgramScreen({ id }: { id: string }) {
  const gate = useProjectsGate();
  if (gate.loading) return <ScreenSkeleton />;
  if (!gate.enabled) return <ProjectsOff />;
  return id === UNASSIGNED_ID ? <UnassignedScreen /> : <RealProgram id={id} />;
}

function ScreenSkeleton() {
  return (
    <>
      <PageHeader title="Program" />
      <PageBody>
        <div
          className="space-y-4"
          aria-busy="true"
          aria-label="Loading the program"
        >
          <Skeleton className="h-8 w-40" />
          <div className="space-y-2">
            {[0, 1, 2, 3].map((n) => (
              <Skeleton key={n} className="h-11" />
            ))}
          </div>
        </div>
      </PageBody>
    </>
  );
}

const CRUMBS = [
  { href: "/projects", label: "Projects" },
  { href: "/projects/programs", label: "Programs" },
];

function RealProgram({ id }: { id: string }) {
  const program = useProgram(id);
  if (program.status === "loading") return <ScreenSkeleton />;
  if (program.status === "error" && isModuleOff(program.error)) {
    return <ProjectsOff />;
  }
  if (program.status === "error") {
    return (
      <>
        <PageHeader title="Program" breadcrumb={CRUMBS} />
        <PageBody>
          <LoadState
            loading={false}
            error={program.error}
            subject="this program"
            onRetry={program.reload}
          >
            {null}
          </LoadState>
        </PageBody>
      </>
    );
  }
  if (program.status === "notFound" || !program.data) {
    return (
      <>
        <PageHeader title="Program" breadcrumb={CRUMBS} />
        <PageBody>
          <EmptyState
            plain
            icon={<FolderTree />}
            title="This program is not here"
            description="It may have been deleted, or you may not have access to it."
          />
        </PageBody>
      </>
    );
  }
  return (
    <Shell
      key={id}
      program={program.data}
      unassigned={false}
      reload={program.reload}
    />
  );
}

/** What the screen knows of the bucket of projects in no program. */
function UnassignedScreen() {
  const actor = useProjectActor();
  const reach = actor.editRecords || actor.seesAll === true ? "all" : "mine";
  const projects = useProgramProjects({ unassigned: true }, reach === "all");
  const manages = (projects.data ?? []).some((p) => p.canManage === true);
  const program: Program = useMemo(
    () => ({
      id: UNASSIGNED_ID,
      name: UNASSIGNED,
      description: "",
      color: "#6B7280",
      departmentId: null,
      departmentName: null,
      leadId: "",
      leadName: null,
      archived: false,
      archivedAt: null,
      access: manages ? "MANAGE" : null,
      canManage: manages,
      canCreateProject: false,
      projectCount: projects.data?.length ?? 0,
      openTaskCount: 0,
      accessCount: null,
      createdAt: "",
      updatedAt: "",
    }),
    [manages, projects.data],
  );
  return (
    <Shell
      program={program}
      unassigned
      reload={projects.reload}
      reach={reach}
    />
  );
}

function Shell({
  program,
  unassigned,
  reload,
  reach = "mine",
}: {
  program: Program;
  unassigned: boolean;
  reload: () => void;
  reach?: "mine" | "all";
}) {
  const params = useSearchParams();
  const router = useRouter();
  const actions = useProgramActions();
  const people = usePeople();
  const { actingId } = useSession();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [archiveBusy, setArchiveBusy] = useState(false);
  const asked = params.get("view") ?? DEFAULT_PROGRAM_VIEW;
  const view = viewById(asked, program, unassigned);
  const base = `/projects/programs/${program.id}`;
  const hrefFor = (viewId: string) =>
    viewId === DEFAULT_PROGRAM_VIEW ? base : `${base}?view=${viewId}`;
  const View = view.Component;
  const note = unassigned ? null : programNote(program);
  const canManage = program.canManage && !unassigned;
  /* `?view=settings` was a tab. For whoever could open it, it opens the same
     form where it lives now; closing it leaves the plain address. */
  const settingsLink = asked === "settings" && canManage;
  function closeEdit() {
    setEditing(false);
    if (settingsLink) router.replace(base, { scroll: false });
  }
  const projects = useProgramProjects(
    unassigned ? { unassigned: true } : { programId: program.id },
    reach === "all",
  );

  /* Nothing is said when it works: the page says "Archived", or stops saying it. */
  async function setArchived(archived: boolean) {
    setArchiveBusy(true);
    await actions.archiveProgram(program, archived);
    setArchiveBusy(false);
    setArchiving(false);
  }

  const value: ProgramContextValue = useMemo(
    () => ({
      program,
      unassigned,
      actions,
      people,
      reload,
      reach,
      meId: actingId || null,
    }),
    [program, unassigned, actions, people, reload, reach, actingId],
  );

  return (
    <ProgramProvider value={value}>
      <PageHeader
        title={program.name}
        breadcrumb={CRUMBS}
        subline={
          unassigned ? undefined : (
            <>
              {program.archived && <span className="text-ink">Archived</span>}
              {program.leadId && (
                <span>
                  {program.leadName ?? people.nameOf(program.leadId)} leads
                </span>
              )}
              {program.departmentName && <span>{program.departmentName}</span>}
            </>
          )
        }
        {...(program.description ? { description: program.description } : {})}
        action={
          <>
            {program.canCreateProject && !program.archived && (
              <Button variant="accent" onClick={() => setCreating(true)}>
                <Plus aria-hidden="true" className="size-4" />
                {NEW_PROJECT}
              </Button>
            )}
            {canManage && (
              <RowActions
                label={`More actions for ${program.name}`}
                items={[
                  {
                    label: `Edit ${PROGRAM.one}`,
                    icon: <Pencil aria-hidden="true" />,
                    onSelect: () => setEditing(true),
                  },
                  {
                    label: `Archive ${PROGRAM.one}`,
                    icon: <Archive aria-hidden="true" />,
                    onSelect: () => setArchiving(true),
                    available: !program.archived,
                  },
                ]}
              />
            )}
          </>
        }
        tabs={
          <LinkTabs
            label={`${program.name} sections`}
            items={viewsFor(program, unassigned).map((v) => ({
              href: hrefFor(v.id),
              label: v.label,
            }))}
            activeHref={hrefFor(view.id)}
            look="plain"
            className="-mb-5"
          />
        }
      />
      <PageBody className="space-y-5">
        {note && (
          <p className="text-body-sm text-muted" role="note">
            {note}
          </p>
        )}
        {program.archived && canManage && (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-body-sm text-muted">
            Restore it to add projects and people.
            <Button
              variant="outline"
              size="sm"
              loading={archiveBusy}
              onClick={() => void setArchived(false)}
            >
              Restore {PROGRAM.one}
            </Button>
          </p>
        )}
        <View />
      </PageBody>

      <NewProjectDialog
        open={creating}
        onClose={() => setCreating(false)}
        takenKeys={(projects.data ?? []).map((p) => p.key)}
        defaultProgramId={unassigned ? null : program.id}
      />
      {canManage && (
        <>
          <ProgramDialog
            open={editing || settingsLink}
            onClose={closeEdit}
            program={program}
          />
          <ConfirmDialog
            open={archiving}
            onClose={() => setArchiving(false)}
            onConfirm={() => void setArchived(true)}
            title={`Archive ${program.name}?`}
            body="It leaves the lists and takes no new projects or people. Everybody keeps the access they have, and you can restore it."
            confirmLabel={`Archive ${PROGRAM.one}`}
            tone="primary"
            loading={archiveBusy}
          />
        </>
      )}
    </ProgramProvider>
  );
}

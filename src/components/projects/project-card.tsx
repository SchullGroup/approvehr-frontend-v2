"use client";

import { useState } from "react";
import Link from "next/link";
import { Archive } from "lucide-react";
import { Badge, ConfirmDialog, RowActions, useToast } from "@/components/ui";
import { ProgramDot } from "@/components/projects/program-parts";
import { ProjectKeyChip } from "@/components/projects/glyphs";
import { useProjectActions } from "@/lib/store/projects";
import { TASK } from "@/lib/projects/terms";
import type { Project } from "@/lib/projects/types";

/**
 * A project as a card: its key, name, what it is for, who leads it and how much
 * is open. Not its board type: that is a setting, and on a card it only read as
 * jargon. Used by the Projects list and by every program screen, so a project
 * looks the same wherever it is listed.
 *
 * `showProgram` adds the program it sits in as a small chip, for lists that mix
 * programs (All projects). Inside a program page it would say what the page
 * already says.
 *
 * The whole card opens the project: the name is a link whose box is stretched
 * over the card. The menu sits above that box, so it is never a link inside a
 * link. Its one item, Archive, is offered only when the API says the person may
 * manage the project and it is not archived already.
 */
export function ProjectCard({
  project,
  leadName,
  showProgram = false,
}: {
  project: Project;
  leadName: string;
  showProgram?: boolean;
}) {
  const actions = useProjectActions(project.id);
  const toast = useToast();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const canArchive = project.canManage === true && project.archived !== true;

  async function archive() {
    setBusy(true);
    const result = await actions.archiveProject(true);
    setBusy(false);
    setAsking(false);
    if (result.ok) {
      toast.push({ tone: "success", title: `${project.name} archived` });
    }
  }

  return (
    <div className="group relative flex h-full flex-col gap-3 rounded-lg border border-line bg-surface p-5 transition-[border-color,box-shadow] duration-200 hover:border-line-strong hover:shadow-md focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent-text">
      <span className="flex flex-wrap items-center gap-2 pr-11">
        <ProjectKeyChip project={project} />
        {project.departmentName && (
          <Badge tone="neutral" size="sm">
            {project.departmentName}
          </Badge>
        )}
        {showProgram && project.programName && (
          <span className="inline-flex min-w-0 items-center gap-1.5 text-meta text-muted">
            <ProgramDot color={project.programColor ?? "#6B7280"} />
            <span className="truncate">{project.programName}</span>
          </span>
        )}
      </span>
      <Link
        href={`/projects/${project.id}`}
        className="text-body-md font-semibold text-ink after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none"
      >
        {project.name}
      </Link>
      <span className="line-clamp-2 text-body-sm text-muted">
        {project.description || "No description yet."}
      </span>
      <span className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-meta text-muted">
        <span>
          Lead <strong className="font-semibold text-ink">{leadName}</strong>
        </span>
        <span className="tabular">
          <strong className="font-semibold text-ink">
            {project.memberIds.length}
          </strong>{" "}
          {project.memberIds.length === 1 ? "member" : "members"}
        </span>
        {project.openIssueCount !== null && (
          <span className="tabular">
            <strong className="font-semibold text-ink">
              {project.openIssueCount}
            </strong>{" "}
            open
          </span>
        )}
      </span>

      {canArchive && (
        <span className="absolute right-3 top-3 z-10">
          <RowActions
            label={`More actions for ${project.name}`}
            items={[
              {
                label: "Archive project",
                icon: <Archive aria-hidden="true" />,
                tone: "danger",
                onSelect: () => setAsking(true),
              },
            ]}
          />
        </span>
      )}

      <ConfirmDialog
        open={asking}
        onClose={() => setAsking(false)}
        onConfirm={() => void archive()}
        title={`Archive ${project.name}?`}
        body={`It will leave the lists, and its ${TASK.many} will be under the Archive. Nothing is deleted, and you can restore it from the project's Settings.`}
        confirmLabel="Archive project"
        loading={busy}
      />
    </div>
  );
}

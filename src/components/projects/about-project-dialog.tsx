"use client";

import { Modal } from "@/components/ui";
import { Fact, Facts } from "@/components/ui/ledger";
import { PROJECT_TYPE_LABEL } from "@/lib/projects/types";
import { useProject } from "./project-context";

/**
 * What a project is, for anybody who can open it: the things nobody needs every
 * day, so they are one press away instead of a row of badges beside the name.
 */
export function AboutProjectDialog({
  open,
  onClose,
  programName,
}: {
  open: boolean;
  onClose: () => void;
  programName: string | null;
}) {
  const { project, people } = useProject();
  const others = project.memberIds.filter((id) => id !== project.leadId);
  return (
    <Modal open={open} onClose={onClose} title={project.name}>
      <div className="space-y-5">
        {project.description && (
          <p className="whitespace-pre-line text-body-sm leading-relaxed text-body">
            {project.description}
          </p>
        )}
        <Facts>
          {project.leadId && (
            <Fact label="Lead">{people.nameOf(project.leadId)}</Fact>
          )}
          {others.length > 0 && (
            <Fact label="People">
              {others.map((id) => people.nameOf(id)).join(", ")}
            </Fact>
          )}
          {programName && <Fact label="Program">{programName}</Fact>}
          {project.departmentName && (
            <Fact label="Department">{project.departmentName}</Fact>
          )}
          <Fact label="Board">{PROJECT_TYPE_LABEL[project.type]}</Fact>
          <Fact label="Task numbers start with">{project.key}</Fact>
        </Facts>
      </div>
    </Modal>
  );
}

"use client";

import { useId, useState } from "react";
import { Button, Field, Input, Modal, Select, Textarea } from "@/components/ui";
import { BoardTypeChoice } from "@/components/projects/board-type-choice";
import { DepartmentField } from "@/components/projects/department-field";
import { ProjectObjectiveField } from "@/components/projects/objective-link";
import { PersonPicker } from "@/components/projects/person";
import { ColorChoice } from "@/components/projects/program-parts";
import { useProject } from "@/components/projects/project-context";
import { PROGRAM } from "@/lib/projects/terms";
import type { ProjectPatch } from "@/lib/projects/types";
import { boardTypeChangeBlocker } from "@/lib/projects/workflow";
import { useProgramActions, useProgramList } from "@/lib/store/programs";

/**
 * The questions behind a project's settings rows, one pop-up each.
 *
 * Every one is drawn fresh when it opens (the caller keys them), saves with one
 * button, and says a refusal beside that button. Nothing is said when it works:
 * the row it came from shows the new answer.
 */

export type SettingDialogProps = { open: boolean; onClose: () => void };

/** The pop-up itself. `save` answers with the refusal, or null once it is saved. */
export function SettingDialog({
  title,
  open,
  onClose,
  save,
  saveLabel = "Save",
  size = "sm",
  children,
}: SettingDialogProps & {
  title: string;
  save: () => Promise<string | null>;
  saveLabel?: string;
  size?: "sm" | "md" | "lg";
  children: React.ReactNode;
}) {
  const formId = useId();
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setRefusal(null);
    const why = await save();
    setBusy(false);
    if (why === null) onClose();
    else setRefusal(why);
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size={size}
      footer={
        <>
          {refusal && (
            <p
              role="alert"
              className="mr-auto min-w-0 flex-1 text-body-sm text-ink"
            >
              {refusal}
            </p>
          )}
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={formId} variant="accent" loading={busy}>
            {saveLabel}
          </Button>
        </>
      }
    >
      <form id={formId} noValidate onSubmit={(event) => void submit(event)}>
        {children}
      </form>
    </Modal>
  );
}

/** Saves what changed, or answers null at once when nothing did. */
function useSaveProject() {
  const { actions } = useProject();
  return async (patch: ProjectPatch): Promise<string | null> => {
    if (Object.keys(patch).length === 0) return null;
    const result = await actions.updateProject(patch, { quiet: true });
    return result.ok ? null : result.message;
  };
}

export function DetailsDialog(props: SettingDialogProps) {
  const { project } = useProject();
  const save = useSaveProject();
  const colourId = useId();
  const [name, setName] = useState(project.name);
  const [description, setDescription] = useState(project.description);
  const [departmentId, setDepartmentId] = useState(project.departmentId ?? "");
  const [color, setColor] = useState(project.color);
  const [nameError, setNameError] = useState("");

  return (
    <SettingDialog
      {...props}
      size="md"
      title="Name and details"
      save={() => {
        if (!name.trim()) {
          setNameError("Give the project a name.");
          return Promise.resolve("");
        }
        return save({
          ...(name.trim() !== project.name ? { name: name.trim() } : {}),
          ...(description.trim() !== project.description
            ? { description: description.trim() }
            : {}),
          /* A department can be changed, never cleared. */
          ...(departmentId && departmentId !== project.departmentId
            ? { departmentId }
            : {}),
          ...(color.toLowerCase() !== project.color.toLowerCase()
            ? { color }
            : {}),
        });
      }}
    >
      <div className="space-y-5">
        <Field
          label="Name"
          required
          {...(nameError ? { error: nameError } : {})}
        >
          <Input
            value={name}
            maxLength={80}
            autoComplete="off"
            onChange={(event) => {
              setName(event.target.value);
              setNameError("");
            }}
          />
        </Field>
        <Field label="Description">
          <Textarea
            value={description}
            rows={3}
            onChange={(event) => setDescription(event.target.value)}
          />
        </Field>
        <DepartmentField value={departmentId} onChange={setDepartmentId} />
        <div className="space-y-2">
          <span id={colourId} className="text-body-sm font-medium text-ink">
            Colour
          </span>
          <ColorChoice
            value={color}
            labelledBy={colourId}
            onChange={setColor}
          />
        </div>
      </div>
    </SettingDialog>
  );
}

export function LeadDialog(props: SettingDialogProps) {
  const { project, people } = useProject();
  const save = useSaveProject();
  const [leadId, setLeadId] = useState(project.leadId ?? "");
  return (
    <SettingDialog
      {...props}
      title="Project lead"
      save={() => save(leadId && leadId !== project.leadId ? { leadId } : {})}
    >
      <Field
        label="Lead"
        help="They join the project if they are not on it, and can change all of its settings."
      >
        <PersonPicker
          people={people}
          value={leadId}
          aria-label="Project lead"
          onChange={(id) => id && setLeadId(id)}
        />
      </Field>
    </SettingDialog>
  );
}

export function BoardTypeDialog(props: SettingDialogProps) {
  const { project, issues, sprints } = useProject();
  const save = useSaveProject();
  const [type, setType] = useState(project.type);
  return (
    <SettingDialog
      {...props}
      title="Board"
      save={() => {
        if (type === project.type) return Promise.resolve(null);
        const blocker = boardTypeChangeBlocker(project, type, issues, sprints);
        return blocker ? Promise.resolve(blocker) : save({ type });
      }}
    >
      <BoardTypeChoice value={type} onChange={setType} />
    </SettingDialog>
  );
}

export function ObjectiveDialog(props: SettingDialogProps) {
  const { project } = useProject();
  const save = useSaveProject();
  const [goalId, setGoalId] = useState(project.goalId);
  return (
    <SettingDialog
      {...props}
      title="Objective"
      save={() => save(goalId !== project.goalId ? { goalId } : {})}
    >
      <ProjectObjectiveField value={goalId} onChange={setGoalId} />
    </SettingDialog>
  );
}

/* ------------------------------------------------------------- the program -- */

/**
 * Which program the project is in, and where this person could move it: only
 * programs that will take a new project (the API says which:
 * `canCreateProject`), plus "No program" when the project's own is one they
 * manage.
 */
export function useProgramChoice() {
  const { project } = useProject();
  const programs = useProgramList();
  const all = programs.data?.programs ?? [];
  const current = all.find((p) => p.id === project.programId) ?? null;
  const offers = all.filter(
    (p) => p.canCreateProject && !p.archived && p.id !== project.programId,
  );
  const mayLeave = project.programId === null || current?.canManage === true;
  return {
    here: project.programName ?? current?.name ?? null,
    offers,
    mayLeave,
    /** Somewhere else it could go. */
    canMove: offers.length > 0 || (project.programId !== null && mayLeave),
    /** Worth a row at all: it is in one, or the company has some. */
    worthSaying: project.programId !== null || all.length > 0,
  };
}

/**
 * Moving a project changes who can see it, so the pop-up says how as soon as a
 * destination is chosen. Its members, tasks and key do not change; the people
 * who reach it through its program do.
 */
export function MoveProjectDialog(props: SettingDialogProps) {
  const { project } = useProject();
  const { here, offers, mayLeave } = useProgramChoice();
  const actions = useProgramActions();
  const [target, setTarget] = useState(project.programId ?? "");
  const to = offers.find((p) => p.id === target) ?? null;
  const moving = target !== (project.programId ?? "");
  return (
    <SettingDialog
      {...props}
      title="Move project"
      saveLabel="Move project"
      save={async () => {
        if (!moving) return null;
        const result = await actions.moveProject(project, target || null, {
          quiet: true,
        });
        return result.ok ? null : result.message;
      }}
    >
      <div className="space-y-4">
        <Field label={PROGRAM.One}>
          <Select
            value={target}
            onChange={(event) => setTarget(event.target.value)}
          >
            {project.programId && (
              <option value={project.programId}>{here ?? "Current"}</option>
            )}
            {mayLeave && <option value="">No {PROGRAM.one}</option>}
            {offers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </Field>
        {moving && (
          <ul role="status" className="space-y-1.5 text-body-sm text-body">
            {to && <li>People with access to {to.name} will see it.</li>}
            {here && project.programId && (
              <li>
                People who see it only through {here} will not, unless they are
                on the project.
              </li>
            )}
            <li>Its people, tasks and task numbers stay as they are.</li>
          </ul>
        )}
      </div>
    </SettingDialog>
  );
}

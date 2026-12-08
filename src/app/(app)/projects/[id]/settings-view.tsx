"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore } from "lucide-react";
import {
  Badge,
  Button,
  Callout,
  Card,
  CardBody,
  CardHeader,
  ConfirmDialog,
  Disclosure,
  Field,
  Input,
  Modal,
  Select,
  useToast,
} from "@/components/ui";
import { InfoTooltip } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { DraftInput, DraftTextarea } from "@/components/projects/draft-fields";
import { BoardTypeChoice } from "@/components/projects/board-type-choice";
import { ProjectKeyChip } from "@/components/projects/glyphs";
import { ProjectObjectiveField } from "@/components/projects/objective-link";
import { PersonAvatar, PersonPicker } from "@/components/projects/person";
import { useProject } from "@/components/projects/project-context";
import { MANAGE_REASON } from "@/lib/projects/access";
import { removalHolders, removalRefusal } from "@/lib/projects/members";
import { PROJECT_COLORS, PROJECT_COLOR_NAMES } from "@/lib/projects/types";
import {
  CYCLE,
  LIMIT,
  STAGE,
  TASK,
  count as countNoun,
} from "@/lib/projects/terms";
import { boardTypeChangeBlocker } from "@/lib/projects/workflow";
import { useDepartments } from "@/lib/store/departments";
import { useProgramActions, useProgramList } from "@/lib/store/programs";
import { PROGRAM } from "@/lib/projects/terms";
import { WorkflowEditor } from "./workflow-editor";

/**
 * Project settings: details, the less-used choices, stages, members, and one danger zone.
 *
 * Open to everyone on the project to read, and to the lead and people who manage
 * employee records to change. Everybody else sees the same page with every
 * control off and the reason at the top, rather than a page that is missing.
 * The API is the authority; this only stops offering what will be refused.
 *
 * ## What is closed, and what is never behind a click
 *
 * Advanced and Stages start closed: they are reference, set once. A refusal or a
 * problem that belongs to one of them (a board type that cannot change yet, a
 * stage list that cannot be saved) is drawn under the section's heading, which
 * shows open or closed, so closing a section never hides what it was saying.
 */
export function SettingsView() {
  const { canManage, project } = useProject();
  const [typeNotice, setTypeNotice] = useState<string | null>(null);
  const [stageProblem, setStageProblem] = useState<string | null>(null);
  return (
    <div className="max-w-3xl space-y-6">
      {!canManage && (
        <Callout tone="neutral" title="You can read these, not change them">
          {MANAGE_REASON}
        </Callout>
      )}
      <DetailsCard editable={canManage} />
      <Disclosure
        title="Advanced"
        meta={
          <span className="text-meta font-normal text-muted">
            {PROGRAM.One}, department, board type
          </span>
        }
        keepMounted
        below={
          typeNotice && (
            <p
              role="alert"
              className="px-4 pb-3 text-body-sm text-warning-text"
            >
              {typeNotice}
            </p>
          )
        }
        panelClassName="space-y-5"
      >
        <AdvancedFields editable={canManage} onNotice={setTypeNotice} />
      </Disclosure>
      <Disclosure
        title="Stages"
        meta={
          <span className="text-meta font-normal text-muted">
            {countNoun(project.statuses.length, "stage")}
          </span>
        }
        hint="The board's columns, in order."
        keepMounted
        aside={
          <InfoTooltip
            label="About stages"
            text={`A ${STAGE.one}'s category decides whether a ${TASK.one} in it counts as done. A ${LIMIT.one} turns a column's count ochre when it has more than that many ${TASK.many}; nothing is blocked.`}
          />
        }
        headerClassName="flex items-start pr-3 [&>h3]:min-w-0 [&>h3]:flex-1"
        below={
          stageProblem && (
            <p role="alert" className="px-4 pb-3 text-body-sm text-danger-text">
              {stageProblem}
            </p>
          )
        }
      >
        <WorkflowEditor editable={canManage} onProblem={setStageProblem} />
      </Disclosure>
      <MembersCard editable={canManage} />
      {canManage && <DangerZone />}
    </div>
  );
}

/* ----------------------------------------------------------------- details -- */

/**
 * Which program the project is in, and a way to move it.
 *
 * Only the people who manage the project see a picker, and only programs that
 * will take a new project are offered (the API says which: `canCreateProject`),
 * plus "No program" when the project's own program is one they manage. Moving
 * asks first and says what changes for who can see it: the project's members,
 * tasks and key do not change, but the people who reach it through its program do.
 */
function ProgramField({ editable }: { editable: boolean }) {
  const { project } = useProject();
  const programs = useProgramList();
  const actions = useProgramActions();
  const toast = useToast();
  const [target, setTarget] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  const all = programs.data?.programs ?? [];
  const current = all.find((p) => p.id === project.programId) ?? null;
  const here = project.programName ?? current?.name ?? null;
  const mayLeave = project.programId === null || current?.canManage === true;
  const offers = all.filter(
    (p) => p.canCreateProject && !p.archived && p.id !== project.programId,
  );
  if (!editable) return null;
  if (!programs.data) return null;
  /* Nothing to choose between: say where it is, and offer nothing. */
  if (offers.length === 0 && !(project.programId && mayLeave)) {
    return all.length === 0 && !project.programId ? null : (
      <Field label={PROGRAM.One}>
        <p className="text-body-sm text-ink">{here ?? "No program"}</p>
      </Field>
    );
  }

  const destination =
    target === undefined
      ? null
      : target === null
        ? null
        : (all.find((p) => p.id === target) ?? null);

  async function move() {
    if (target === undefined) return;
    setBusy(true);
    const result = await actions.moveProject(project, target);
    setBusy(false);
    if (result.ok) {
      toast.push({
        tone: "success",
        title: `${project.name} moved`,
        detail: destination
          ? `It is now in ${destination.name}.`
          : `It is now in no ${PROGRAM.one}.`,
      });
    }
    setTarget(undefined);
  }

  return (
    <>
      <Field
        label={PROGRAM.One}
        help={`People with access to the ${PROGRAM.one} can see this project. Moving it does not change its members, tasks or key.`}
      >
        <Select
          value={project.programId ?? ""}
          onChange={(event) => setTarget(event.target.value || null)}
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
      <ConfirmDialog
        open={target !== undefined}
        onClose={() => setTarget(undefined)}
        onConfirm={() => void move()}
        title={`Move ${project.name} to ${destination?.name ?? `no ${PROGRAM.one}`}?`}
        body={`${
          destination
            ? `People with access to ${destination.name} will be able to see it. `
            : ""
        }${
          here
            ? `People who see it only through ${here} will no longer see it, unless they are members. `
            : ""
        }Its members, tasks and key stay as they are.`}
        confirmLabel="Move project"
        tone="primary"
        loading={busy}
      />
    </>
  );
}

function DetailsCard({ editable }: { editable: boolean }) {
  const { project, actions, people } = useProject();
  const toast = useToast();

  const patch = async (change: Parameters<typeof actions.updateProject>[0]) => {
    const result = await actions.updateProject(change);
    if (result.ok) {
      toast.push({ tone: "success", title: "Project details saved" });
    }
  };

  return (
    <Card>
      <CardHeader
        title="Details"
        description="Changes save as you leave a field."
      />
      <CardBody className="space-y-5">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Name">
            <DraftInput
              value={project.name}
              disabled={!editable}
              maxLength={80}
              clean={(draft) => (draft.trim() ? draft.trim() : null)}
              onCommit={(name) => void patch({ name })}
            />
          </Field>
          <Field
            label="Project lead"
            help="The lead is always a member, and can change everything here."
          >
            <PersonPicker
              people={people}
              value={project.leadId}
              disabled={!editable}
              aria-label="Project lead"
              onChange={(id) => {
                if (id && id !== project.leadId) void patch({ leadId: id });
              }}
            />
          </Field>
        </div>

        <Field label="Description" optional>
          <DraftTextarea
            value={project.description}
            rows={3}
            disabled={!editable}
            placeholder="What is this project for?"
            onCommit={(description) => void patch({ description })}
          />
        </Field>

        <div className="space-y-1.5">
          <p id="colour-label" className="text-body-sm font-medium text-ink">
            Colour
          </p>
          <div
            role="radiogroup"
            aria-labelledby="colour-label"
            className="flex flex-wrap gap-2"
          >
            {PROJECT_COLORS.map((color) => {
              const on = project.color.toLowerCase() === color.toLowerCase();
              return (
                <button
                  key={color}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  aria-label={PROJECT_COLOR_NAMES[color] ?? color}
                  title={PROJECT_COLOR_NAMES[color] ?? color}
                  disabled={!editable}
                  onClick={() => {
                    if (!on) void patch({ color });
                  }}
                  style={{ backgroundColor: color }}
                  className={cn(
                    "size-8 rounded-md ring-2 ring-offset-2 ring-offset-surface transition-shadow",
                    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text",
                    "disabled:cursor-not-allowed disabled:opacity-60",
                    on ? "ring-ink" : "ring-transparent hover:ring-line-strong",
                  )}
                />
              );
            })}
          </div>
        </div>
      </CardBody>
    </Card>
  );
}

/**
 * What is set once and rarely touched: the program, the department, the board
 * type, the objective, and the task number. A board type that cannot change yet
 * is refused in words, and the words are the section's to show (`onNotice`), not
 * this panel's, so they stay on screen when it is closed.
 */
function AdvancedFields({
  editable,
  onNotice,
}: {
  editable: boolean;
  onNotice: (text: string | null) => void;
}) {
  const { project, issues, sprints, actions } = useProject();
  const departments = useDepartments();
  const toast = useToast();

  const patch = async (change: Parameters<typeof actions.updateProject>[0]) => {
    const result = await actions.updateProject(change);
    if (result.ok) {
      toast.push({ tone: "success", title: "Project details saved" });
    }
  };

  const live = departments.flat.filter((d) => !d.archived);

  return (
    <>
      <ProgramField editable={editable} />

      <div className="grid gap-5 sm:grid-cols-2">
        <BoardTypeChoice
          value={project.type}
          disabled={!editable}
          error={null}
          onChange={(next) => {
            if (next === project.type) return;
            const blocker = boardTypeChangeBlocker(
              project,
              next,
              issues,
              sprints,
            );
            if (blocker) {
              onNotice(blocker);
              return;
            }
            onNotice(null);
            void patch({ type: next });
          }}
        />

        <Field
          label="Department"
          required
          help="For finding the project. It does not change who is on it."
        >
          <Select
            value={project.departmentId ?? ""}
            disabled={!editable}
            onChange={(event) => {
              /* A department can be changed, never cleared. */
              if (event.target.value)
                void patch({ departmentId: event.target.value });
            }}
          >
            {!project.departmentId && (
              <option value="" disabled>
                Choose a department
              </option>
            )}
            {live.map((department) => (
              <option key={department.id} value={department.id}>
                {department.name}
              </option>
            ))}
            {project.departmentId &&
              !live.some((d) => d.id === project.departmentId) && (
                <option value={project.departmentId}>
                  {project.departmentName ?? "Current department"}
                </option>
              )}
          </Select>
        </Field>
      </div>

      {editable && <ProjectObjectiveField />}

      <div className="space-y-1.5">
        <p className="text-body-sm font-medium text-ink">Task number</p>
        <p className="flex flex-wrap items-center gap-2 text-body-sm text-muted">
          <ProjectKeyChip project={project} />
          <span>
            Task numbers look like {project.key}-42. It cannot change.
          </span>
        </p>
      </div>
    </>
  );
}

/* ----------------------------------------------------------------- members -- */

function MembersCard({ editable }: { editable: boolean }) {
  const { project, issues, people, actions } = useProject();
  const toast = useToast();
  const members = project.memberIds;
  /* Who could not be removed, and why — said under their row on press, the way the
     workflow editor says why a status will not go. */
  const [refused, setRefused] = useState<{ id: string; text: string } | null>(
    null,
  );

  async function set(next: string[], title: string) {
    setRefused(null);
    const result = await actions.setMembers(next, { nameOf: people.nameOf });
    if (result.ok) toast.push({ tone: "success", title });
  }

  function remove(id: string) {
    /* The API will not take somebody off while they hold open issues. Worked
       out here first from the same issues, so the reason arrives with names and
       without a round trip. */
    const holders = removalHolders(project.statuses, issues, [id]);
    if (holders.length > 0) {
      setRefused({ id, text: removalRefusal(holders, people.nameOf) });
      return;
    }
    void set(
      members.filter((m) => m !== id),
      `${people.nameOf(id)} removed`,
    );
  }

  return (
    <Card>
      <CardHeader
        title="Members"
        description={`Only members can see it and be given ${TASK.many}.`}
      />
      <CardBody className="space-y-4">
        <ul className="divide-y divide-line">
          {members.map((id) => (
            <li key={id} className="py-2.5">
              <div className="flex items-center gap-3">
                <PersonAvatar people={people} id={id} size="sm" decorative />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-body-sm font-medium text-ink">
                    {people.nameOf(id)}
                  </span>
                  {people.byId.get(id)?.jobTitle && (
                    <span className="block truncate text-meta text-muted">
                      {people.byId.get(id)?.jobTitle}
                    </span>
                  )}
                </span>
                {id === project.leadId && (
                  <Badge tone="accent" size="sm">
                    Lead
                  </Badge>
                )}
                {editable && id !== project.leadId && (
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Remove ${people.nameOf(id)}`}
                    onClick={() => remove(id)}
                  >
                    Remove
                  </Button>
                )}
              </div>
              {refused?.id === id && (
                <p
                  role="status"
                  className="mt-1.5 pl-11 text-meta text-warning-text"
                >
                  {refused.text}
                </p>
              )}
            </li>
          ))}
          {members.length === 0 && (
            <li className="py-3 text-body-sm text-muted">No members yet.</li>
          )}
        </ul>
        {editable && (
          <div className="max-w-sm">
            <PersonPicker
              people={people}
              value=""
              exclude={members}
              placeholder="Add a person"
              aria-label="Add a member"
              onChange={(id) => {
                if (id) {
                  void set([...members, id], `${people.nameOf(id)} added`);
                }
              }}
            />
          </div>
        )}
      </CardBody>
    </Card>
  );
}

/* ------------------------------------------------------------------ danger -- */

/**
 * The one danger zone: archive, which can be undone, and delete, which cannot.
 *
 * Archiving is "stop showing this", never "take it away": the project and its
 * tasks leave the lists for the Archive, and it takes no new tasks. It is
 * reversible, so its button is a plain secondary one and restoring asks nothing;
 * archiving asks once. Delete is the only red button on the page.
 */
function DangerZone() {
  const { project, issues, sprints, actions } = useProject();
  const toast = useToast();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const archived = project.archived === true;

  async function toggle() {
    setBusy(true);
    const result = await actions.archiveProject(!archived);
    setBusy(false);
    setAsking(false);
    if (result.ok) {
      toast.push({
        tone: "success",
        title: archived
          ? `${project.name} restored`
          : `${project.name} archived`,
      });
    }
  }

  return (
    <Card>
      <CardHeader title="Archive or delete" />
      <CardBody className="divide-y divide-line">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
          <p className="min-w-0 flex-1 text-body-sm text-body">
            {archived
              ? `Restoring brings ${project.name} back into the lists.`
              : "Archiving takes it out of the lists. You can restore it."}
          </p>
          <Button
            variant="secondary"
            onClick={() => (archived ? void toggle() : setAsking(true))}
            loading={busy && archived}
          >
            {archived ? (
              <ArchiveRestore aria-hidden="true" className="size-4" />
            ) : (
              <Archive aria-hidden="true" className="size-4" />
            )}
            {archived ? "Restore project" : "Archive project"}
          </Button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 pt-4">
          <p className="min-w-0 flex-1 text-body-sm text-body">
            {`Removes ${project.name} with all ${countNoun(issues.length, "task")} and ${countNoun(sprints.length, "cycle")}. This cannot be undone.`}
          </p>
          <Button variant="danger" onClick={() => setDeleting(true)}>
            Delete project
          </Button>
        </div>
      </CardBody>
      <ConfirmDialog
        open={asking}
        onClose={() => setAsking(false)}
        onConfirm={() => void toggle()}
        title={`Archive ${project.name}?`}
        body={`It will leave the lists, and its ${TASK.many} will be under the Archive. Nothing is deleted, and you can restore it from here.`}
        confirmLabel="Archive project"
        tone="primary"
        loading={busy}
      />
      <DeleteProjectDialog open={deleting} onClose={() => setDeleting(false)} />
    </Card>
  );
}

/**
 * The typed-key confirmation for deleting a project. Shared by the Settings card
 * and the project header's menu, so both ask the same question the same way.
 * Reads the project from `useProject`, so it must sit inside `ProjectProvider`.
 */
export function DeleteProjectDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { project, actions } = useProject();
  const router = useRouter();
  const toast = useToast();
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);

  /* A fresh box every time it opens. */
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setTyped("");
  }

  const matches = typed.trim().toUpperCase() === project.key;

  async function remove() {
    if (!matches) return;
    setBusy(true);
    const name = project.name;
    const result = await actions.deleteProject();
    setBusy(false);
    if (!result.ok) return;
    toast.push({ tone: "success", title: `${name} deleted` });
    onClose();
    router.push("/projects");
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Delete ${project.name}`}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="danger"
            loading={busy}
            disabled={!matches}
            onClick={() => void remove()}
          >
            Delete forever
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-body-sm leading-relaxed text-body">
          Every {TASK.one}, comment and {CYCLE.one} in {project.name} goes with
          it.
        </p>
        <Field label={`Type ${project.key} to confirm`}>
          <Input
            value={typed}
            autoComplete="off"
            onChange={(event) => setTyped(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                void remove();
              }
            }}
          />
        </Field>
      </div>
    </Modal>
  );
}

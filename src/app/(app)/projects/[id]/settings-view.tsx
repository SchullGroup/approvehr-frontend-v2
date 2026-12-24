"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui";
import { LedgerSection } from "@/components/ui/ledger";
import { useProjectObjectives } from "@/components/projects/objective-link";
import { PersonAvatar, PersonPicker } from "@/components/projects/person";
import { useProject } from "@/components/projects/project-context";
import { MANAGE_REASON } from "@/lib/projects/access";
import { EMPTY_FILTER } from "@/lib/projects/filters";
import { removalHolders, removalRefusal } from "@/lib/projects/members";
import {
  LIMIT,
  PROGRAM,
  PROJECT_TYPE_LABEL,
  TASK,
  boardSwitched,
  count as countNoun,
} from "@/lib/projects/terms";
import { CATEGORY_LABEL } from "@/lib/projects/types";
import { sortStatuses } from "@/lib/projects/workflow";
import { useDepartments } from "@/lib/store/departments";
import { formatDay } from "@/lib/time";
import {
  ArchiveProjectDialog,
  DeleteProjectDialog,
} from "./archive-delete-dialogs";
import {
  BoardTypeDialog,
  DetailsDialog,
  LeadDialog,
  MoveProjectDialog,
  ObjectiveDialog,
  useProgramChoice,
} from "./settings-dialogs";
import { WorkflowDialog } from "./workflow-editor";

/**
 * Project settings: one list of what is set, each line saying its own answer and
 * opening its own small pop-up, then the people, the stages, and the two ways a
 * project ends.
 *
 * Read by anybody on the project who reaches it, changed by the lead and people
 * who manage employee records. Everybody else sees the same answers with no
 * buttons and one line saying why. The API is the authority; this only stops
 * offering what will be refused.
 */
export function SettingsView() {
  const { canManage } = useProject();
  return (
    <div className="max-w-3xl space-y-10">
      {!canManage && (
        <p className="text-body-sm text-muted" role="note">
          {MANAGE_REASON}
        </p>
      )}
      <Answers editable={canManage} />
      <PeopleSection editable={canManage} />
      <StagesSection editable={canManage} />
      {canManage && <EndSection />}
    </div>
  );
}

/* ------------------------------------------------------------ the answers -- */

type Question = "details" | "lead" | "program" | "board" | "objective";

function Answers({ editable }: { editable: boolean }) {
  const { project, people, dayOf } = useProject();
  const departments = useDepartments();
  const objectives = useProjectObjectives();
  const program = useProgramChoice();
  /* `times` keys the pop-ups: each is drawn fresh when one opens, with what is
     saved then, and is left alone while it closes. */
  const [asked, setAsked] = useState<{ id: Question | null; times: number }>({
    id: null,
    times: 0,
  });

  const department = departments.flat.find(
    (d) => d.id === project.departmentId,
  )?.name;

  const rows: {
    id: Question;
    label: string;
    value: React.ReactNode;
    fixed?: boolean;
  }[] = [
    {
      id: "details",
      label: "Name",
      value: (
        <>
          <span className="flex items-center gap-2 text-ink">
            <span
              aria-hidden="true"
              className="size-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: project.color }}
            />
            <span className="min-w-0 break-words">{project.name}</span>
          </span>
          {department && <span className="block">{department}</span>}
          {project.description && (
            <span className="mt-0.5 line-clamp-2 block">
              {project.description}
            </span>
          )}
        </>
      ),
    },
    {
      id: "lead",
      label: "Lead",
      value: project.leadId ? people.nameOf(project.leadId) : "Nobody yet",
    },
    ...(program.worthSaying
      ? [
          {
            id: "program" as const,
            label: PROGRAM.One,
            value: program.here ?? `No ${PROGRAM.one}`,
            fixed: !program.canMove,
          },
        ]
      : []),
    {
      id: "board",
      label: "Board",
      value: (
        <>
          {PROJECT_TYPE_LABEL[project.type]}
          {project.type === "KANBAN" && project.boardSwitchedAt && (
            <span className="block">
              {boardSwitched(formatDay(dayOf(project.boardSwitchedAt)))}
            </span>
          )}
        </>
      ),
    },
    /* The lead's and HR's to set, and theirs alone to see here. */
    ...(editable && !objectives.none
      ? [
          {
            id: "objective" as const,
            label: "Objective",
            value: objectives.loading
              ? ""
              : (objectives.linked ?? "Not linked to one"),
          },
        ]
      : []),
  ];

  const dialog = (id: Question) => ({
    open: asked.id === id,
    onClose: () => setAsked((a) => ({ ...a, id: null })),
  });

  return (
    <>
      <ul className="divide-y divide-line border-y border-line">
        {rows.map((row) => (
          <li
            key={row.id}
            className="flex min-h-14 items-center gap-4 py-2.5 text-body-sm"
          >
            <div className="min-w-0 flex-1 sm:flex sm:items-baseline sm:gap-6">
              <span className="block shrink-0 font-medium text-ink sm:w-44">
                {row.label}
              </span>
              <span className="block min-w-0 text-muted">{row.value}</span>
            </div>
            {editable && !row.fixed && (
              <Button
                size="sm"
                variant="ghost"
                aria-label={`Change ${row.label.toLowerCase()}`}
                onClick={() =>
                  setAsked((a) => ({ id: row.id, times: a.times + 1 }))
                }
              >
                Change
              </Button>
            )}
          </li>
        ))}
        <li className="flex min-h-14 items-center py-2.5 text-body-sm sm:gap-6">
          <div className="min-w-0 flex-1 sm:flex sm:items-baseline sm:gap-6">
            <span className="block shrink-0 font-medium text-ink sm:w-44">
              Task numbers
            </span>
            <span className="block min-w-0 text-muted">
              {project.key}-1, {project.key}-2 and so on. This cannot change.
            </span>
          </div>
        </li>
      </ul>
      {editable && (
        <>
          <DetailsDialog
            key={`details-${asked.times}`}
            {...dialog("details")}
          />
          <LeadDialog key={`lead-${asked.times}`} {...dialog("lead")} />
          <MoveProjectDialog
            key={`program-${asked.times}`}
            {...dialog("program")}
          />
          <BoardTypeDialog key={`board-${asked.times}`} {...dialog("board")} />
          <ObjectiveDialog
            key={`objective-${asked.times}`}
            {...dialog("objective")}
          />
        </>
      )}
    </>
  );
}

/* -------------------------------------------------------------- the people -- */

function PeopleSection({ editable }: { editable: boolean }) {
  const { project, issues, people, actions, setFilter } = useProject();
  const router = useRouter();
  const members = project.memberIds;
  const [busy, setBusy] = useState(false);
  /* Why somebody could not be added or taken off, under the row it is about, or
     under the picker when there is no row. `holds`: open tasks stand in the way. */
  const [refused, setRefused] = useState<{
    id: string;
    text: string;
    holds?: boolean;
  } | null>(null);

  async function set(next: string[], about: string) {
    setRefused(null);
    setBusy(true);
    const result = await actions.setMembers(next, {
      quiet: true,
      nameOf: people.nameOf,
    });
    setBusy(false);
    if (!result.ok) setRefused({ id: about, text: result.message });
  }

  function remove(id: string) {
    /* The API will not take somebody off while they hold open tasks. Worked out
       here first from the same tasks, so the reason arrives with names and
       without a round trip. */
    const holders = removalHolders(project.statuses, issues, [id]);
    if (holders.length > 0) {
      setRefused({
        id,
        text: removalRefusal(holders, people.nameOf),
        holds: true,
      });
      return;
    }
    void set(
      members.filter((m) => m !== id),
      id,
    );
  }

  return (
    <LedgerSection
      title="People"
      action={
        editable && (
          <div className="w-full sm:w-60">
            <PersonPicker
              people={people}
              value=""
              exclude={members}
              placeholder="Add a person"
              aria-label="Add a person"
              disabled={busy}
              onChange={(id) => {
                if (id) void set([...members, id], id);
              }}
            />
          </div>
        )
      }
    >
      {refused && !members.includes(refused.id) && (
        <p role="alert" className="mb-3 text-body-sm text-ink">
          {refused.text}
        </p>
      )}
      <ul className="divide-y divide-line border-y border-line">
        {members.map((id) => {
          const job = people.byId.get(id)?.jobTitle;
          return (
            <li key={id} className="py-2">
              <div className="flex min-h-10 items-center gap-3">
                <PersonAvatar people={people} id={id} size="sm" decorative />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-body-sm font-medium text-ink">
                    {people.nameOf(id)}
                  </span>
                  {job && (
                    <span className="block truncate text-body-sm text-muted">
                      {job}
                    </span>
                  )}
                </span>
                {id === project.leadId && (
                  <span className="pr-3 text-body-sm text-muted">Lead</span>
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
                <p role="alert" className="mt-1 pl-11 text-body-sm text-ink">
                  {refused.text}
                  {refused.holds && (
                    <>
                      {" "}
                      <button
                        type="button"
                        className="font-medium text-accent-text underline underline-offset-2"
                        onClick={() => {
                          setFilter({ ...EMPTY_FILTER, assigneeIds: [id] });
                          router.push(`/projects/${project.id}?view=issues`);
                        }}
                      >
                        Show them
                      </button>
                    </>
                  )}
                </p>
              )}
            </li>
          );
        })}
        {members.length === 0 && (
          <li className="py-3 text-body-sm text-muted">Nobody yet.</li>
        )}
      </ul>
      <p className="mt-3 text-body-sm text-muted">
        {project.programName
          ? `Only they can be given ${TASK.many}. People with access to ${project.programName} can see it too.`
          : `Only they can see it and be given ${TASK.many}.`}
      </p>
    </LedgerSection>
  );
}

/* -------------------------------------------------------------- the stages -- */

function StagesSection({ editable }: { editable: boolean }) {
  const { project, issues, setFilter } = useProject();
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  /* The editor starts from what is saved each time it opens. */
  const [times, setTimes] = useState(0);
  const stages = sortStatuses(project.statuses);
  return (
    <LedgerSection
      title="Stages"
      action={
        editable && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setTimes((n) => n + 1);
              setEditing(true);
            }}
          >
            Edit stages
          </Button>
        )
      }
    >
      <ol className="divide-y divide-line border-y border-line">
        {stages.map((stage) => {
          const held = issues.filter((i) => i.statusId === stage.id).length;
          return (
            <li
              key={stage.id}
              className="flex min-h-11 items-center gap-4 py-2 text-body-sm"
            >
              <span className="min-w-0 flex-1 sm:flex sm:items-baseline sm:gap-6">
                <span className="block font-medium break-words text-ink sm:w-44 sm:shrink-0">
                  {stage.name}
                </span>
                {/* Only where the name does not already say it. */}
                {stage.name.trim().toLowerCase() !==
                  CATEGORY_LABEL[stage.category].toLowerCase() && (
                  <span className="block text-muted">
                    Counts as {CATEGORY_LABEL[stage.category].toLowerCase()}
                  </span>
                )}
              </span>
              {stage.wipLimit !== null && (
                <span className="text-muted">
                  {LIMIT.One} {stage.wipLimit}
                </span>
              )}
              <span className="tabular w-16 text-right text-muted">
                {countNoun(held, "task")}
              </span>
            </li>
          );
        })}
      </ol>
      {editable && (
        <WorkflowDialog
          key={times}
          open={editing}
          onClose={() => setEditing(false)}
          onShowTasks={(statusId) => {
            setFilter({ ...EMPTY_FILTER, statusIds: [statusId] });
            router.push(`/projects/${project.id}?view=issues`);
          }}
        />
      )}
    </LedgerSection>
  );
}

/* ---------------------------------------------------------- the two endings -- */

function EndSection() {
  const { project, actions } = useProject();
  const [asking, setAsking] = useState<"archive" | "delete" | null>(null);
  const [restoring, setRestoring] = useState(false);
  const archived = project.archived === true;

  async function restore() {
    setRestoring(true);
    await actions.archiveProject(false);
    setRestoring(false);
  }

  return (
    <LedgerSection title="Archive or delete">
      <ul className="divide-y divide-line border-y border-line text-body-sm">
        <li className="flex min-h-14 flex-wrap items-center justify-between gap-x-6 gap-y-2 py-2.5">
          <span className="min-w-0 flex-1 basis-56 text-muted">
            {archived
              ? `It is in the Archive. Restore it to add ${TASK.many}.`
              : "Put it away. You can restore it."}
          </span>
          {archived ? (
            <Button
              size="sm"
              variant="outline"
              loading={restoring}
              onClick={() => void restore()}
            >
              Restore project
            </Button>
          ) : (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setAsking("archive")}
            >
              Archive project
            </Button>
          )}
        </li>
        <li className="flex min-h-14 flex-wrap items-center justify-between gap-x-6 gap-y-2 py-2.5">
          <span className="min-w-0 flex-1 basis-56 text-muted">
            Delete it and everything in it, for good.
          </span>
          <Button
            size="sm"
            variant="ghost"
            className="text-danger-text"
            onClick={() => setAsking("delete")}
          >
            Delete project
          </Button>
        </li>
      </ul>
      <ArchiveProjectDialog
        open={asking === "archive"}
        onClose={() => setAsking(null)}
      />
      <DeleteProjectDialog
        open={asking === "delete"}
        onClose={() => setAsking(null)}
      />
    </LedgerSection>
  );
}

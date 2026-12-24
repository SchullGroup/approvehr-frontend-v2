"use client";

import { useMemo, useState } from "react";
import {
  Button,
  Checkbox,
  Field,
  Input,
  LoadState,
  Modal,
  RowActions,
  Select,
  Skeleton,
  TableWrap,
  TBody,
  TD,
  TextLink,
  TH,
  THead,
  TR,
} from "@/components/ui";
import { LedgerSection, StatusLine } from "@/components/ui/ledger";
import { linkLine } from "@/components/performance/completed-item";
import type { ApiGoal } from "@/lib/api/performance";
import { formatDay } from "@/lib/time";
import type { BulkLinkResult } from "@/lib/projects/bulk-link";
import { workIssueHref } from "@/lib/projects/objectives";
import { useBulkLink, useCompletedWork } from "@/lib/store/completions";
import { useEmployeeDirectory } from "@/lib/store/employees-api";
import { useFeatures } from "@/lib/store/features";
import { isUnder, useBoardTasks, type BoardTask } from "./board-tasks";
import { LinkedProjects, LinkProjectDialog } from "./linked-projects";

/** How many tasks before the link dialog needs a search box. */
const SEARCH_FROM = 8;
/** How many it lists before asking for a search. */
const LISTED = 40;

const count = (many: number) =>
  many === 1 ? "1 task" : `${String(many)} tasks`;

/**
 * The project work under an objective: the projects linked whole, then the tasks
 * still open, then the finished ones, each opening its own page. Linking starts
 * here as well as from the project or the task, so either side can be done from
 * where somebody already is.
 */
export function ObjectiveTasks({
  goal,
  mayLink,
}: {
  goal: ApiGoal;
  /** Off once the objective is done: finished work does not take more. */
  mayLink: boolean;
}) {
  const features = useFeatures();
  const on = features.projects === true;
  const boards = useBoardTasks(goal, on);
  const finished = useCompletedWork({ goal, enabled: on });
  const link = useBulkLink();
  const { people } = useEmployeeDirectory({ pageSize: 200 });
  const [linking, setLinking] = useState<"project" | "tasks" | null>(null);
  const [refused, setRefused] = useState<string | null>(null);

  const names = useMemo(
    () => new Map(people.map((person) => [person.id, person.fullName])),
    [people],
  );
  const who = (task: BoardTask) =>
    task.personIds
      .map((id) => names.get(id))
      .filter(Boolean)
      .join(", ");

  if (!on) return null;

  const projects = boards.projects.filter((one) => one.goalId === goal.id);
  const freeProjects = boards.projects.filter(
    (one) => one.goalId !== goal.id && one.mayLink,
  );
  const open = (boards.tasks ?? []).filter((task) => isUnder(task, goal.id));
  const done = (finished.data?.groups ?? []).flatMap((group) => group.items);
  const free = (boards.tasks ?? []).filter(
    (task) => !isUnder(task, goal.id) && task.mayLink,
  );
  const total = finished.data?.total ?? done.length;
  const nothing = open.length === 0 && done.length === 0;
  const offers = mayLink
    ? [
        ...(freeProjects.length > 0
          ? [
              {
                label: "Link a project",
                onSelect: () => setLinking("project"),
              },
            ]
          : []),
        ...(free.length > 0
          ? [{ label: "Link tasks", onSelect: () => setLinking("tasks") }]
          : []),
      ]
    : [];
  const loading =
    (boards.loading && boards.tasks === null) ||
    (finished.loading && finished.data === null);

  const reload = () => {
    boards.reload();
    finished.reload();
  };

  const unlink = async (task: { id: string; key: string }) => {
    setRefused(null);
    const result = await link([{ ...task, personId: null }], null);
    const failure = result.failed[0];
    if (failure) setRefused(failure.reason);
    else reload();
  };

  return (
    <LedgerSection
      title="Projects and tasks"
      action={
        offers.length > 1 ? (
          <RowActions
            label="Link a project or tasks"
            triggerText="Link work"
            items={offers}
          />
        ) : (
          offers[0] && (
            <Button variant="outline" size="sm" onClick={offers[0].onSelect}>
              {offers[0].label}
            </Button>
          )
        )
      }
    >
      <LoadState
        loading={loading}
        error={null}
        subject="the tasks"
        skeleton={<Skeleton className="h-14 w-full" />}
      >
        <LinkedProjects projects={projects} onChanged={reload} />
        {nothing ? (
          projects.length === 0 && (
            <p className="border-t border-line py-4 text-body-sm text-muted">
              No project or task is linked yet.
            </p>
          )
        ) : (
          <TableWrap caption={`Tasks linked to ${goal.title}`}>
            <THead>
              <TH>Task</TH>
              <TH className="hidden sm:table-cell">Who</TH>
              <TH>Status</TH>
              <TH>
                <span className="sr-only">More</span>
              </TH>
            </THead>
            <TBody>
              {open.map((task) => (
                <TR key={task.id}>
                  <TaskCell
                    title={task.title}
                    href={workIssueHref(task)}
                    under={`${task.key} · ${task.projectName}`}
                  />
                  <TD className="hidden sm:table-cell">{who(task)}</TD>
                  <TD>
                    <StatusLine
                      tone={task.category === "TODO" ? "quiet" : "moving"}
                    >
                      {task.statusName}
                    </StatusLine>
                    {task.dueDate && (
                      <span className="block pl-4 text-meta text-muted">
                        Due {formatDay(task.dueDate)}
                      </span>
                    )}
                  </TD>
                  <TD align="right" className="w-px">
                    {/* One here through its project is let go by its project. */}
                    {task.mayLink && task.goalId === goal.id && (
                      <RowActions
                        label={`More for ${task.key}`}
                        items={[
                          {
                            label: "Remove the link",
                            onSelect: () => void unlink(task),
                          },
                        ]}
                      />
                    )}
                  </TD>
                </TR>
              ))}
              {done.map((item) => (
                <TR key={item.id}>
                  <TaskCell
                    title={item.title}
                    href={item.canOpen === false ? null : workIssueHref(item)}
                    under={[
                      item.key,
                      item.projectName,
                      /* Only work that arrived by way of an objective above
                         this one says which; the rest is on this page. */
                      item.linkedAt && item.linkedAt !== goal.level
                        ? linkLine(item)
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  />
                  <TD className="hidden sm:table-cell">{item.personName}</TD>
                  <TD>
                    <StatusLine tone="good">
                      Finished {formatDay(item.doneDay)}
                    </StatusLine>
                  </TD>
                  <TD />
                </TR>
              ))}
            </TBody>
          </TableWrap>
        )}
        {total > done.length && (
          <p className="mt-3 text-meta text-muted">
            Showing {done.length} of {total} finished tasks.
          </p>
        )}
        {refused && (
          <p role="alert" className="mt-3 text-body-sm text-ink">
            {refused}
          </p>
        )}
      </LoadState>

      <LinkTasksDialog
        open={linking === "tasks"}
        goal={goal}
        tasks={free}
        who={who}
        onClose={() => setLinking(null)}
        run={(items, keyResultId) =>
          link(items, { goalId: goal.id, keyResultId })
        }
        onDone={reload}
      />
      <LinkProjectDialog
        open={linking === "project"}
        goal={goal}
        projects={freeProjects}
        onClose={() => setLinking(null)}
        onDone={reload}
      />
    </LedgerSection>
  );
}

function TaskCell({
  title,
  href,
  under,
}: {
  title: string;
  href: string | null;
  under: string;
}) {
  return (
    <TD>
      {href ? (
        <TextLink href={href} className="font-medium">
          {title}
        </TextLink>
      ) : (
        <span className="font-medium text-ink">{title}</span>
      )}
      <span className="block text-meta text-muted">{under}</span>
    </TD>
  );
}

/** Tick the tasks that count towards this objective. */
function LinkTasksDialog(props: {
  open: boolean;
  goal: ApiGoal;
  tasks: readonly BoardTask[];
  who: (task: BoardTask) => string;
  onClose: () => void;
  run: (
    items: { id: string; key: string; personId: string | null }[],
    keyResultId: string | null,
  ) => Promise<BulkLinkResult>;
  onDone: () => void;
}) {
  const [seen, setSeen] = useState({ open: props.open, session: 0 });
  if (props.open !== seen.open) {
    setSeen({
      open: props.open,
      session: props.open ? seen.session + 1 : seen.session,
    });
  }
  return <LinkForm key={seen.session} {...props} />;
}

function LinkForm({
  open,
  goal,
  tasks,
  who,
  onClose,
  run,
  onDone,
}: React.ComponentProps<typeof LinkTasksDialog>) {
  const [chosen, setChosen] = useState<string[]>([]);
  const [measure, setMeasure] = useState("");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<BulkLinkResult["failed"]>([]);

  /* The owner's own tasks first: they are nearly always the ones meant. */
  const ordered = useMemo(() => {
    const own = (task: BoardTask) =>
      goal.ownerId !== null && task.personIds.includes(goal.ownerId) ? 0 : 1;
    return [...tasks].sort(
      (a, b) => own(a) - own(b) || a.title.localeCompare(b.title),
    );
  }, [tasks, goal.ownerId]);
  const wanted = query.trim().toLowerCase();
  const found = ordered.filter((task) =>
    `${task.title} ${task.key} ${task.projectName} ${who(task)}`
      .toLowerCase()
      .includes(wanted),
  );
  const listed = found.slice(0, LISTED);

  const submit = async () => {
    const items = tasks.filter((task) => chosen.includes(task.id));
    setBusy(true);
    const result = await run(
      items.map((task) => ({
        id: task.id,
        key: task.key,
        personId: task.personIds[0] ?? null,
      })),
      measure === "" ? null : measure,
    );
    setBusy(false);
    if (result.changed > 0) onDone();
    if (result.failed.length === 0) {
      onClose();
      return;
    }
    setFailed(result.failed);
    setChosen(result.failed.map((one) => one.id));
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Link tasks"
      description={goal.title}
      size="md"
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            loading={busy}
            disabled={chosen.length === 0}
            onClick={() => void submit()}
          >
            {chosen.length === 0 ? "Link" : `Link ${count(chosen.length)}`}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {tasks.length >= SEARCH_FROM && (
          <Input
            type="search"
            aria-label="Find a task"
            placeholder="Find a task"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        )}
        {listed.length === 0 ? (
          <p className="text-body-sm text-muted">No open task matches that.</p>
        ) : (
          <ul className="max-h-80 divide-y divide-line overflow-y-auto border-y border-line">
            {listed.map((task) => {
              const failure = failed.find((one) => one.id === task.id);
              return (
                <li key={task.id} className="py-2.5">
                  <Checkbox
                    checked={chosen.includes(task.id)}
                    onChange={() =>
                      setChosen((was) =>
                        was.includes(task.id)
                          ? was.filter((id) => id !== task.id)
                          : [...was, task.id],
                      )
                    }
                    label={task.title}
                    description={[
                      task.key,
                      who(task),
                      (task.goalId ?? task.projectGoalId)
                        ? "On another objective now"
                        : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  />
                  {failure && (
                    <p role="alert" className="pl-7 text-meta text-ink">
                      {failure.reason}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {found.length > LISTED && (
          <p className="text-meta text-muted">
            {found.length - LISTED} more. Search to find them.
          </p>
        )}
        {goal.keyResults.length > 1 && (
          <Field label="Counts towards">
            <Select
              value={measure}
              onChange={(event) => setMeasure(event.target.value)}
            >
              <option value="">The whole objective</option>
              {goal.keyResults.map((one) => (
                <option key={one.id} value={one.id}>
                  {one.label}
                </option>
              ))}
            </Select>
          </Field>
        )}
      </div>
    </Modal>
  );
}

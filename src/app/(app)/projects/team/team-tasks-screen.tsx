"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, Plus, UserRound, Users } from "lucide-react";
import {
  Avatar,
  Button,
  EmptyState,
  Field,
  IconButton,
  Input,
  LoadState,
  Modal,
  RowActions,
  SegmentedControl,
  Select,
  Skeleton,
  Textarea,
  useToast,
} from "@/components/ui";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { DueTimeInput } from "@/components/projects/due-time-input";
import { ProjectsOff } from "@/components/projects/module-off";
import { PersonalIssueDrawer } from "@/components/projects/personal-issue-drawer";
import { ReducedIssueDrawer } from "@/components/projects/reduced-issue-drawer";
import { DueText, TASK_ROW } from "@/components/projects/task-parts";
import { useQueryParam } from "@/components/projects/use-query-param";
import { ApiError } from "@/lib/api/client";
import {
  isModuleOff,
  projectsApi,
  type ReducedIssueDetail,
  type TeamFilter,
  type TeamPerson,
  type TeamTask,
} from "@/lib/api/projects";
import { cn } from "@/lib/cn";
import { useDemoTeamOpen } from "@/lib/store/completions";
import { useProjectsGate } from "@/lib/store/project-session";
import { useOrgTimezone, useSession } from "@/lib/store/session";
import { useTeamScope } from "@/lib/store/team-tasks";
import { todayIn } from "@/lib/time";
import { CompletedTeam } from "./completed-view";

/**
 * `/projects/team`: what the people you lead have on.
 *
 * A row for each person, the ones with late work first: who they are, how much is
 * late, how much is due this week, how much is open. Their tasks are under them,
 * soonest first. A person with late work is open on arrival; the rest stay closed
 * until asked. A number that would be nought is not drawn.
 *
 * ## Opening a task
 *
 * - A personal task opens `PersonalIssueDrawer`; leaders may read it.
 * - A board task asks the API how much of it this reader may see. In full (they
 *   are on the project): go to the board with the task open. Reduced (they only
 *   lead the assignee): a read-only viewer saying why they can see it.
 */

/* Keyed by the filter it answers, so one filter's rows are never shown under another's. */
type Loaded =
  | { status: "loading" }
  | { status: "error"; filter: TeamFilter; error: unknown }
  | { status: "ready"; filter: TeamFilter; people: TeamPerson[] };

const EMPTY_BY_FILTER: Record<TeamFilter, string> = {
  overdue: "Nothing late in your team",
  "due-week": "Nothing due this week in your team",
  open: "Nobody on your team has open tasks",
};

/** Most overdue first, then by name; the API sorts the same way, and so does a refetch. */
const byLoad = (a: TeamPerson, b: TeamPerson) =>
  b.counts.overdue - a.counts.overdue ||
  a.employee.name.localeCompare(b.employee.name);

export function TeamTasksScreen() {
  const gate = useProjectsGate();
  if (gate.loading) {
    return (
      <>
        <PageHeader title="Team tasks" />
        <PageBody>
          <Skeleton className="h-40" aria-label="Loading team tasks" />
        </PageBody>
      </>
    );
  }
  if (!gate.enabled) return <ProjectsOff />;
  return <Team />;
}

type View = "open" | "completed";
/** The page's one switch: three cuts of open work, and what people have finished. */
type Show = TeamFilter | "completed";

/**
 * Open work, or what people have finished. Kept in the address.
 *
 * Somebody who leads people opens on their open work, as always. HR open on
 * Completed, which is everybody's. HR who lead nobody have no open work of their
 * own to look at, so for them Open work is left out altogether (absent, not a
 * tab that opens onto an empty page) and the switch is not drawn. While the API
 * has yet to say whether they lead anybody the switch is not drawn either, and
 * appears when it is known, rather than appearing and being taken away.
 */
function Team() {
  const scope = useTeamScope(true);
  const [asked, setAsked] = useQueryParam("view", "");
  const home: View = scope.everyone ? "completed" : "open";
  const noOpenWork = scope.everyone && scope.leads === false;
  const view: View = noOpenWork
    ? "completed"
    : asked === "open" || asked === "completed"
      ? asked
      : home;
  const [filter, setFilter] = useState<TeamFilter>("open");
  const switcher =
    scope.everyone && scope.leads !== true ? null : (
      <SegmentedControl<Show>
        label="Show"
        value={view === "completed" ? "completed" : filter}
        onChange={(next) => {
          const nextView: View = next === "completed" ? "completed" : "open";
          if (next !== "completed") setFilter(next);
          setAsked(nextView === home ? null : nextView);
        }}
        options={[
          { value: "open", label: "Open" },
          { value: "due-week", label: "This week" },
          { value: "overdue", label: "Late" },
          { value: "completed", label: "Done" },
        ]}
      />
    );
  if (view === "completed") {
    return (
      <>
        <PageHeader title="Team tasks" />
        <PageBody>
          <CompletedTeam
            everyone={scope.everyone}
            leads={scope.leads}
            switcher={switcher}
          />
        </PageBody>
      </>
    );
  }
  return <OpenWork switcher={switcher} filter={filter} />;
}

function OpenWork({
  switcher,
  filter,
}: {
  switcher: React.ReactNode;
  filter: TeamFilter;
}) {
  const toast = useToast();
  const { isConnected } = useSession();
  const router = useRouter();
  const timeZone = useOrgTimezone();
  /* The demo has no server to ask, so it works its people out of the demo book. */
  const demoPeople = useDemoTeamOpen(filter);
  /* A department id, `none`, or "" for everybody. */
  const [department, setDepartment] = useState("");
  const [loaded, setData] = useState<Loaded>({ status: "loading" });
  /* Another filter's answer is not this one's: show it loading until it lands. */
  const data = useMemo<Loaded>(() => {
    if (!isConnected) {
      return demoPeople
        ? { status: "ready", filter, people: demoPeople }
        : { status: "loading" };
    }
    return loaded.status !== "loading" && loaded.filter !== filter
      ? { status: "loading" }
      : loaded;
  }, [isConnected, demoPeople, loaded, filter]);
  const [opening, setOpening] = useState(false);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  /* Who the task is for, "" when the page's own button was pressed and the
     dialog asks; null while it is closed. */
  const [giving, setGiving] = useState<string | null>(null);
  const [moving, setMoving] = useState<{
    task: TeamTask;
    to: TeamPerson["employee"][];
  } | null>(null);
  const [personalId, setPersonalId] = useState<string | null>(null);
  const [reduced, setReduced] = useState<{
    detail: ReducedIssueDetail;
    assignee: string;
  } | null>(null);
  /* The team as the unfiltered answer last gave it: who a task can be moved to. */
  const [team, setTeam] = useState<TeamPerson["employee"][]>([]);

  useEffect(() => {
    if (!isConnected) return;
    const controller = new AbortController();
    projectsApi
      .teamTasks(filter, controller.signal)
      .then((people) => {
        setData({ status: "ready", filter, people });
        setTeam((prev) =>
          filter === "open" || prev.length === 0
            ? people.map((p) => p.employee)
            : prev,
        );
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        /* With people already on screen a failed refresh stays quiet. */
        setData((prev) =>
          prev.status === "ready" && prev.filter === filter
            ? prev
            : { status: "error", filter, error },
        );
      });
    return () => controller.abort();
  }, [filter, version, isConnected]);

  const departments = useMemo(() => {
    if (data.status !== "ready") return [];
    const named = new Map<string, string>();
    let anyWithout = false;
    for (const p of data.people) {
      if (p.employee.departmentId === null) anyWithout = true;
      else
        named.set(
          p.employee.departmentId,
          p.employee.departmentName ?? "Unnamed department",
        );
    }
    const options = [...named]
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
    if (anyWithout) options.push({ value: "none", label: "No department" });
    return options;
  }, [data]);

  const people = useMemo(
    () =>
      data.status === "ready"
        ? [...data.people]
            .filter((p) => filter === "open" || p.tasks.length > 0)
            .filter((p) =>
              department === ""
                ? true
                : department === "none"
                  ? p.employee.departmentId === null
                  : p.employee.departmentId === department,
            )
            .sort(byLoad)
        : [],
    [data, filter, department],
  );

  /* Who a person's own task can go to instead: a task only moves inside a
     department. With nobody there the act is not offered. */
  const colleagues = (owner: TeamPerson["employee"]) =>
    team.filter(
      (p) =>
        p.id !== owner.id &&
        owner.departmentId !== null &&
        p.departmentId === owner.departmentId,
    );

  if (data.status === "error" && isModuleOff(data.error)) {
    return <ProjectsOff />;
  }

  async function open(task: TeamTask, person: TeamPerson) {
    if (task.personal) {
      setPersonalId(task.id);
      return;
    }
    if (opening) return;
    setOpening(true);
    try {
      const read = await projectsApi.leaderRead(task.id);
      if (read.reduced) {
        setReduced({ detail: read, assignee: person.employee.name });
      } else if (task.projectId) {
        router.push(`/projects/${task.projectId}?issue=${task.key}`);
      } else {
        toast.push({
          tone: "danger",
          title: "Could not open that task",
          detail: "It has no project to open it in.",
        });
      }
    } catch (error) {
      toast.push({
        tone: "danger",
        title: "Could not open that task",
        detail:
          error instanceof ApiError ? error.message : "Try again in a moment.",
      });
    } finally {
      setOpening(false);
    }
  }

  const nobodyLed =
    data.status === "ready" && data.people.length === 0 && filter === "open";

  return (
    <>
      <PageHeader
        title="Team tasks"
        action={
          isConnected && team.length > 0 ? (
            <Button variant="accent" onClick={() => setGiving("")}>
              <Plus aria-hidden="true" className="size-4" />
              Give a task
            </Button>
          ) : undefined
        }
      />
      <PageBody className="space-y-5">
        {(switcher || departments.length > 1) && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            {switcher}
            {departments.length > 1 && (
              <Select
                aria-label="Department"
                value={department}
                onChange={(event) => setDepartment(event.target.value)}
                className="w-full sm:w-56"
              >
                <option value="">All departments</option>
                {departments.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </Select>
            )}
          </div>
        )}
        <LoadState
          loading={data.status === "loading"}
          error={data.status === "error" ? data.error : null}
          onRetry={reload}
          subject="team tasks"
          skeleton="list"
        >
          {nobodyLed && (
            <EmptyState icon={<Users />} title="Nobody reports to you yet" />
          )}

          {data.status === "ready" &&
            !nobodyLed &&
            people.length === 0 &&
            department !== "" && (
              <EmptyState
                mood="search"
                icon={<Users />}
                title="Nobody in that department"
                action={
                  <Button variant="outline" onClick={() => setDepartment("")}>
                    Show all departments
                  </Button>
                }
              />
            )}

          {data.status === "ready" &&
            !nobodyLed &&
            people.length === 0 &&
            department === "" && (
              <EmptyState
                mood="all-clear"
                icon={<Users />}
                title={EMPTY_BY_FILTER[filter]}
              />
            )}

          {people.length > 0 && (
            <ul className="divide-y divide-line border-y border-line">
              {people.map((person) => (
                <PersonRow
                  key={person.employee.id}
                  person={person}
                  today={todayIn(timeZone)}
                  onGive={
                    isConnected ? () => setGiving(person.employee.id) : null
                  }
                  onOpen={(task) => void open(task, person)}
                  onMove={
                    colleagues(person.employee).length > 0
                      ? (task) =>
                          setMoving({
                            task,
                            to: colleagues(person.employee),
                          })
                      : null
                  }
                />
              ))}
            </ul>
          )}
        </LoadState>
      </PageBody>

      <GiveTaskDialog
        key={`give-${giving ?? "none"}`}
        open={giving !== null}
        to={giving ?? ""}
        team={team}
        onClose={() => setGiving(null)}
        onGiven={(name) => {
          setGiving(null);
          toast.push({ tone: "success", title: `Task given to ${name}` });
          reload();
        }}
      />
      <MoveDialog
        key={`move-${moving?.task.id ?? "none"}`}
        task={moving?.task ?? null}
        team={moving?.to ?? []}
        onClose={() => setMoving(null)}
        onMoved={(name) => {
          setMoving(null);
          toast.push({ tone: "success", title: `Given to ${name}` });
          reload();
        }}
      />
      <PersonalIssueDrawer
        issueId={personalId}
        issues={[]}
        onClose={() => setPersonalId(null)}
        onChanged={reload}
      />
      <ReducedIssueDrawer
        detail={reduced?.detail ?? null}
        assigneeName={reduced?.assignee ?? ""}
        onClose={() => setReduced(null)}
      />
    </>
  );
}

/* ------------------------------------------------------------------ one person */

/** How many of one person's tasks are drawn before "more". */
const FIRST = 8;

const bySoonest = (a: TeamTask, b: TeamTask) =>
  (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") ||
  (a.dueTime ?? "99").localeCompare(b.dueTime ?? "99");

function PersonRow({
  person,
  today,
  onGive,
  onOpen,
  onMove,
}: {
  person: TeamPerson;
  today: string;
  /** Absent where it cannot be done (the demo has no personal lists to give to). */
  onGive: (() => void) | null;
  onOpen: (task: TeamTask) => void;
  /** Absent where there is nobody a task could go to instead. */
  onMove: ((task: TeamTask) => void) | null;
}) {
  const { employee, counts, tasks } = person;
  /* Late work is open on arrival; a choice made here wins after that. */
  const [choice, setChoice] = useState<boolean | null>(null);
  const expanded = choice ?? counts.overdue > 0;
  const panel = `team-${employee.id}`;
  /* Somebody with a long list must not push everybody else off the page. */
  const [all, setAll] = useState(false);
  const sorted = [...tasks].sort(bySoonest);
  const shown = all ? sorted : sorted.slice(0, FIRST);
  const more = sorted.length - shown.length;

  return (
    <li data-person-row>
      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={panel}
          onClick={() => setChoice(!expanded)}
          className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-md py-2 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-text"
        >
          <ChevronRight
            aria-hidden="true"
            className={cn(
              "size-4 shrink-0 text-muted motion-safe:transition-transform",
              expanded && "rotate-90",
            )}
          />
          <span className="flex min-w-0 flex-1 flex-col gap-x-4 gap-y-0.5 sm:flex-row sm:items-center">
            <span className="flex min-w-0 flex-1 items-center gap-3">
              <span aria-hidden="true" className="hidden sm:block">
                <Avatar
                  name={employee.name}
                  employeeId={employee.id}
                  size="sm"
                />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-body-sm font-medium text-ink">
                  {employee.name}
                </span>
                {employee.jobTitle && (
                  <span className="block truncate text-meta text-muted">
                    {employee.jobTitle}
                  </span>
                )}
              </span>
            </span>
            <span className="tabular flex gap-x-4 text-body-sm text-muted sm:contents">
              <Count
                n={counts.overdue}
                word="late"
                className="text-ink sm:w-20"
                late
              />
              <Count
                n={counts.dueThisWeek}
                word="this week"
                className="sm:w-24"
              />
              <Count n={counts.open} word="open" className="sm:w-20" />
            </span>
          </span>
        </button>
        {onGive && (
          <IconButton
            label={`Give a task to ${employee.name}`}
            size="sm"
            onClick={onGive}
          >
            <Plus className="size-4" />
          </IconButton>
        )}
      </div>

      {expanded && (
        <div id={panel} className="pb-3 pl-7 sm:pl-18">
          {tasks.length === 0 ? (
            <p className="pb-2 text-body-sm text-muted">Nothing open</p>
          ) : (
            <ul>
              {shown.map((task) => (
                <TaskLine
                  key={task.id}
                  task={task}
                  today={today}
                  onOpen={() => onOpen(task)}
                  onMove={task.personal && onMove ? () => onMove(task) : null}
                />
              ))}
            </ul>
          )}
          {more > 0 && (
            <button
              type="button"
              onClick={() => setAll(true)}
              className="mt-1 rounded-sm text-body-sm text-accent-text underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-accent-text"
            >
              {more} more
            </button>
          )}
        </div>
      )}
    </li>
  );
}

/** "2 late". Nought is left out, and its place kept so the columns line up. */
function Count({
  n,
  word,
  late = false,
  className,
}: {
  n: number;
  word: string;
  late?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "tabular inline-flex items-center gap-1.5 whitespace-nowrap text-body-sm text-muted empty:hidden sm:justify-end sm:empty:inline-flex",
        className,
      )}
    >
      {n > 0 && (
        <>
          {late && (
            <span
              aria-hidden="true"
              className="size-1.5 shrink-0 rounded-full bg-warning"
            />
          )}
          {n} {word}
        </>
      )}
    </span>
  );
}

function TaskLine({
  task,
  today,
  onOpen,
  onMove,
}: {
  task: TeamTask;
  today: string;
  onOpen: () => void;
  onMove: (() => void) | null;
}) {
  return (
    <li className={cn(TASK_ROW, "min-h-10 items-center")}>
      <button
        type="button"
        onClick={onOpen}
        title={task.key}
        className="flex min-w-0 flex-1 flex-col gap-x-4 py-2 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-text sm:flex-row sm:items-center"
      >
        <span className="min-w-0 flex-1 text-body-sm text-ink sm:truncate">
          {task.title}
        </span>
        <span className="flex items-center gap-x-3 sm:contents">
          <span className="truncate text-meta text-muted sm:w-44">
            {task.projectName}
          </span>
          <span className="flex shrink-0 items-center sm:w-36">
            {task.dueDate ? (
              <DueText task={task} today={today} late={task.overdue} />
            ) : (
              <span className="text-meta text-muted">No date</span>
            )}
          </span>
        </span>
      </button>
      <span className="flex w-9 shrink-0 justify-end">
        {onMove && (
          <RowActions
            label={`More for ${task.title}`}
            items={[
              {
                label: "Give to somebody else",
                icon: <UserRound />,
                onSelect: onMove,
              },
            ]}
          />
        )}
      </span>
    </li>
  );
}

/* --------------------------------------------------------------------- dialogs */

function failure(error: unknown) {
  return error instanceof ApiError
    ? error.message
    : "Check your connection and try again.";
}

/** A task for one of your people: it goes on their own list, marked as set by you. */
function GiveTaskDialog({
  open,
  to,
  team,
  onClose,
  onGiven,
}: {
  open: boolean;
  /** Who it is for, or "" to ask. */
  to: string;
  team: TeamPerson["employee"][];
  onClose: () => void;
  onGiven: (name: string) => void;
}) {
  const [who, setWho] = useState(to);
  const [title, setTitle] = useState("");
  const [due, setDue] = useState("");
  const [dueTime, setDueTime] = useState<string | null>(null);
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [asked, setAsked] = useState(false);
  const person = team.find((p) => p.id === who) ?? null;

  async function submit() {
    if (busy) return;
    if (!person || !title.trim()) {
      setAsked(true);
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      await projectsApi.giveTask({
        employeeId: person.id,
        title: title.trim(),
        ...(description.trim() ? { description: description.trim() } : {}),
        ...(due ? { dueDate: due } : {}),
        ...(due && dueTime ? { dueTime } : {}),
      });
      onGiven(person.name);
    } catch (error) {
      setProblem(failure(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Give a task"
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="accent"
            loading={busy}
            onClick={() => void submit()}
          >
            Give task
          </Button>
        </>
      }
    >
      <form
        className="space-y-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <Field
          label="Who"
          {...(asked && !person ? { error: "Choose who it is for." } : {})}
        >
          <Select value={who} onChange={(event) => setWho(event.target.value)}>
            <option value="">Choose a person</option>
            {[...team]
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
          </Select>
        </Field>
        <Field
          label="Task"
          {...(asked && !title.trim()
            ? { error: "Say what needs doing." }
            : {})}
        >
          <Input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                void submit();
              }
            }}
            placeholder="What needs doing"
            autoComplete="off"
            maxLength={240}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto]">
          <Field label="Due date">
            <Input
              type="date"
              value={due}
              onChange={(event) => {
                setDue(event.target.value);
                if (!event.target.value) setDueTime(null);
              }}
            />
          </Field>
          <Field label="Due time">
            <DueTimeInput
              date={due}
              value={dueTime}
              onChange={setDueTime}
              className="[&_input]:h-10"
            />
          </Field>
        </div>
        <Field label="Description">
          <Textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            rows={3}
          />
        </Field>
        {problem && (
          <p role="alert" className="text-body-sm text-ink">
            {problem}
          </p>
        )}
      </form>
    </Modal>
  );
}

function MoveDialog({
  task,
  team,
  onClose,
  onMoved,
}: {
  task: TeamTask | null;
  /** The people in the owner's department it can go to. Never empty when open. */
  team: TeamPerson["employee"][];
  onClose: () => void;
  onMoved: (name: string) => void;
}) {
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function submit() {
    const to = team.find((p) => p.id === target);
    if (!task || !to || busy) return;
    setBusy(true);
    setProblem(null);
    try {
      await projectsApi.moveTask(task.id, to.id);
      onMoved(to.name);
    } catch (error) {
      setProblem(failure(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={task !== null}
      onClose={onClose}
      title="Give to somebody else"
      description={task?.title}
      size="sm"
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="accent"
            disabled={!target}
            loading={busy}
            onClick={() => void submit()}
          >
            Give task
          </Button>
        </>
      }
    >
      <Field label="Who">
        <Select
          value={target}
          onChange={(event) => setTarget(event.target.value)}
        >
          <option value="">Choose a person</option>
          {team.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
      </Field>
      {problem && (
        <p role="alert" className="mt-3 text-body-sm text-ink">
          {problem}
        </p>
      )}
    </Modal>
  );
}

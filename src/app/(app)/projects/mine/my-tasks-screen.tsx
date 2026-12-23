"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Columns3, List, ListChecks, Plus } from "lucide-react";
import {
  Button,
  EmptyState,
  Field,
  FilterBar,
  IconButton,
  Input,
  LoadState,
  RowActions,
  SegmentedControl,
  Select,
  Skeleton,
  Textarea,
} from "@/components/ui";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { DueTimeInput } from "@/components/projects/due-time-input";
import { FinishTag } from "@/components/projects/finish-tag";
import { ProjectsOff } from "@/components/projects/module-off";
import { MyTasksBoard } from "@/components/projects/my-tasks-board";
import {
  WHEN_LABEL,
  dueInGroup,
  groupByWhen,
  type WhenGroup,
} from "@/components/projects/my-task-groups";
import { PersonalIssueDrawer } from "@/components/projects/personal-issue-drawer";
import { TASK_ROW, TaskTick, TickFace } from "@/components/projects/task-parts";
import { useQueryParam } from "@/components/projects/use-query-param";
import {
  AttachButton,
  StagedList,
  attachStaged,
  useDropTarget,
  useStagedFiles,
} from "@/components/projects/task-files";
import {
  isModuleOff,
  projectsApi,
  type PersonalTask,
} from "@/lib/api/projects";
import { ApiError } from "@/lib/api/client";
import { cn } from "@/lib/cn";
import { dueLabel, nowHHMMIn } from "@/lib/projects/due";
import {
  matchesMyTask,
  rowTarget,
  taskDepartmentOptions,
} from "@/lib/projects/my-tasks";
import {
  LAYOUT_STORAGE_KEY,
  cannotMoveReason,
  layoutOf,
  stageNote,
  withMove,
  type MyTasksLayout,
} from "@/lib/projects/my-tasks-board";
import {
  createStagesFor,
  moveFailureDetail,
  saveCategoryMove,
} from "@/lib/projects/my-task-move";
import { CATEGORY_LABEL } from "@/lib/projects/terms";
import type { ProjectStatus, StatusCategory } from "@/lib/projects/types";
import { useProjectsGate } from "@/lib/store/project-session";
import { useOrgTimezone } from "@/lib/store/session";
import { dayIn, todayIn } from "@/lib/time";

/**
 * `/projects/mine`: everything you have to do, from your own list and from boards.
 *
 * One list, in the order it has to be done: late, today, this week, later, no
 * date. The first row adds a task (Enter is enough; a date, files and details
 * appear once you start typing). The round tick finishes a task and pressing it
 * again puts it back, so finishing needs no message: the row stays where it is,
 * ticked, until the list is next read.
 *
 * Done holds the last 14 days, and anything older is one press further, a page
 * at a time. The view is in the address bar (`?show=`), so Back from a board
 * returns to it; `?show=overdue` is still the late ones alone, for links that
 * ask for them.
 *
 * The same tasks can be shown as a board (To do, In progress, Done across every
 * list and board; see `MyTasksBoard`). The choice is remembered in this browser.
 *
 * A row says where it lives when that is not your own list. A personal row opens
 * the panel here; a board row opens on its board; a board task from a project you
 * have left opens nowhere.
 */

type Filter = "open" | "done" | "overdue" | "archive";

const FILTERS: readonly Filter[] = ["open", "done", "overdue", "archive"];
const filterOf = (value: string): Filter =>
  (FILTERS as readonly string[]).includes(value) ? (value as Filter) : "open";

/** A refetch on returning to the tab waits this long since the last load. */
const REFETCH_GAP_MS = 2000;

/** Under this many tasks there is nothing to search: they are all on the screen. */
const SEARCH_FROM = 8;

type Loaded =
  | { status: "loading" }
  | { status: "error"; error: unknown }
  | { status: "ready"; open: PersonalTask[]; done: PersonalTask[] };

/** A change made here that the lists have not been read again since. */
type Move = {
  to: Pick<ProjectStatus, "id" | "name" | "category">;
  /** The stage it was in, for putting it back exactly there. */
  from: Pick<ProjectStatus, "id" | "name" | "category">;
  settled: boolean;
};

export function MyTasksScreen() {
  const gate = useProjectsGate();
  if (gate.loading) {
    return (
      <>
        <PageHeader title="My tasks" />
        <PageBody>
          <Skeleton className="h-40" aria-label="Loading your tasks" />
        </PageBody>
      </>
    );
  }
  if (!gate.enabled) return <ProjectsOff />;
  return <Tasks />;
}

function Tasks() {
  const timeZone = useOrgTimezone();
  const today = todayIn(timeZone);
  const [showParam, setShowParam] = useQueryParam("show", "open");
  const [filter, setFilterState] = useState<Filter>(() => filterOf(showParam));
  const [layout, setLayoutState] = useState<MyTasksLayout>("list");
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read after mount to match the server render
      setLayoutState(layoutOf(localStorage.getItem(LAYOUT_STORAGE_KEY)));
    } catch {
      /* storage unavailable: the list */
    }
  }, []);
  const [query, setQuery] = useState("");
  const [department, setDepartment] = useState("");
  const [data, setData] = useState<Loaded>({ status: "loading" });
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  /* The task just added, so its row can be found among the others. */
  const [addedId, setAddedId] = useState<string | null>(null);

  const [moves, setMoves] = useState<ReadonlyMap<string, Move>>(new Map());
  const [refusals, setRefusals] = useState<ReadonlyMap<string, string>>(
    new Map(),
  );
  const [seen, setSeen] = useState(data);
  if (seen !== data) {
    /* The lists were read again: what was saved is in them now. */
    setSeen(data);
    setMoves((prev) => new Map([...prev].filter(([, m]) => !m.settled)));
  }

  /* Another view is another reading of the lists: a task just finished belongs
     under Done, not still ticked where it was. */
  const setShow = (next: Filter) => {
    setFilterState(next);
    setShowParam(next);
    if (moves.size > 0) reload();
  };
  const setLayout = (next: MyTasksLayout) => {
    setLayoutState(next);
    if (moves.size > 0) reload();
    try {
      localStorage.setItem(LAYOUT_STORAGE_KEY, next);
    } catch {
      /* not remembered */
    }
  };

  const stagesFor = useMemo(() => createStagesFor(), []);
  const moveTask = useCallback(
    async (task: PersonalTask, category: StatusCategory) => {
      const known = moves.get(task.id);
      if (task.statusCategory === category || (known && !known.settled)) return;
      const say = (why: string | null) =>
        setRefusals((prev) => {
          if (why === null && !prev.has(task.id)) return prev;
          const next = new Map(prev);
          if (why === null) next.delete(task.id);
          else next.set(task.id, why);
          return next;
        });
      const put = (move: Move | null) =>
        setMoves((prev) => {
          const next = new Map(prev);
          if (move) next.set(task.id, move);
          else next.delete(task.id);
          return next;
        });
      const from = {
        id: task.statusId,
        name: task.statusName,
        category: task.statusCategory,
      };
      const why = cannotMoveReason(task);
      if (why) {
        say(why);
        return;
      }
      say(null);
      put({
        to: { id: task.statusId, name: CATEGORY_LABEL[category], category },
        from,
        settled: false,
      });
      try {
        /* Put back: the very stage it was in, not the first of its kind. */
        const back = known && known.from.category === category;
        let landed: Pick<ProjectStatus, "id" | "name" | "category">;
        if (back) {
          await projectsApi.updateIssue(task.id, { statusId: known.from.id });
          landed = known.from;
        } else {
          landed = await saveCategoryMove(task, category, stagesFor);
        }
        put({ to: landed, from, settled: true });
      } catch (error) {
        put(known ?? null);
        stagesFor.forget(task.project.id);
        say(moveFailureDetail(error));
      }
    },
    [moves, stagesFor],
  );
  const loadedAt = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      projectsApi.mineTasks("open", controller.signal),
      projectsApi.mineTasks("done", controller.signal),
    ])
      .then(([open, done]) => {
        loadedAt.current = Date.now(); // reads-the-clock: an elapsed-time gap for refetch, never a calendar day
        setRefreshFailed(false);
        setData({ status: "ready", open, done });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        /* With a list already on screen a failed refresh keeps it, and says so. */
        setData((prev) => {
          if (prev.status !== "ready") return { status: "error", error };
          return prev;
        });
        setRefreshFailed(true);
      });
    return () => controller.abort();
  }, [version]);

  /* Back from a board (where a task may have been finished) or another tab:
     load again, at most once every couple of seconds. */
  useEffect(() => {
    const onFocus = () => {
      if (Date.now() - loadedAt.current > REFETCH_GAP_MS) reload(); // reads-the-clock: an elapsed-time gap, never a calendar day
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [reload]);

  if (data.status === "error" && isModuleOff(data.error)) {
    return <ProjectsOff />;
  }

  const all =
    data.status === "ready"
      ? [...data.open, ...data.done]
      : ([] as PersonalTask[]);
  /* A subtask a colleague shared without its parent has no row to sit under,
     so it is listed on its own. */
  const top = (rows: PersonalTask[]) => {
    const ids = new Set(rows.map((t) => t.id));
    return rows.filter((t) => t.parentId === null || !ids.has(t.parentId));
  };

  const departments = taskDepartmentOptions(all);
  const departmentLabel = departments.find(
    (d) => d.value === department,
  )?.label;
  const narrow = (rows: PersonalTask[]) =>
    rows.filter((t) => matchesMyTask(t, query, department));
  const filtering = query.trim() !== "" || department !== "";
  const clearFilters = () => {
    setQuery("");
    setDepartment("");
  };
  const boardable = filter === "open" || filter === "done";
  const asBoard = boardable && layout === "board";
  const searchable =
    filtering || filter === "archive" || all.length >= SEARCH_FROM;
  const applied = [
    ...(departmentLabel
      ? [
          {
            label: "Department",
            value: departmentLabel,
            onClear: () => setDepartment(""),
          },
        ]
      : []),
    ...(filter === "overdue"
      ? [
          {
            label: "Showing",
            value: "Late only",
            onClear: () => setShow("open"),
          },
        ]
      : []),
  ];

  return (
    <>
      <PageHeader
        title="My tasks"
        action={
          <>
            {/* The board has a Done column of its own, so the switch between
                open and done is the list's alone. */}
            {!asBoard && (
              <SegmentedControl<"open" | "done">
                label="Show"
                value={
                  filter === "done" || filter === "archive" ? "done" : "open"
                }
                onChange={setShow}
                options={[
                  { value: "open", label: "Open" },
                  { value: "done", label: "Done" },
                ]}
              />
            )}
            {boardable && (
              <IconButton
                label={asBoard ? "Show as a list" : "Show as a board"}
                variant="secondary"
                onClick={() => setLayout(asBoard ? "list" : "board")}
              >
                {asBoard ? (
                  <List aria-hidden="true" className="size-4" />
                ) : (
                  <Columns3 aria-hidden="true" className="size-4" />
                )}
              </IconButton>
            )}
          </>
        }
      />
      <PageBody className="space-y-6">
        {(searchable || applied.length > 0) && (
          <FilterBar
            {...(searchable
              ? {
                  search: query,
                  onSearchChange: setQuery,
                  searchPlaceholder: "Search tasks",
                  searchLabel: "Search your tasks by title or key",
                }
              : {})}
            applied={applied}
            onClearAll={clearFilters}
          >
            {departments.length > 1 && (
              <Field label="Project department">
                <Select
                  value={department}
                  onChange={(event) => setDepartment(event.target.value)}
                >
                  <option value="">All departments</option>
                  {departments.map((d) => (
                    <option key={d.value} value={d.value}>
                      {d.label}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
          </FilterBar>
        )}

        {boardable && filter !== "done" && (
          <QuickAdd
            onAdded={(id) => {
              setAddedId(id);
              reload();
            }}
          />
        )}

        {refreshFailed && data.status === "ready" && (
          <p className="text-body-sm text-muted" role="status">
            Couldn&apos;t refresh.{" "}
            <button
              type="button"
              onClick={reload}
              className="font-medium text-accent-text underline-offset-4 hover:underline"
            >
              Try again
            </button>
          </p>
        )}

        {filter === "archive" ? (
          <ArchiveList
            query={query}
            department={department}
            today={today}
            timeZone={timeZone}
            onOpen={setOpenId}
            onClearFilters={clearFilters}
            onBack={() => setShow("done")}
          />
        ) : (
          <LoadState
            loading={data.status === "loading"}
            error={data.status === "error" ? data.error : null}
            onRetry={reload}
            subject="your tasks"
            skeleton="list"
          >
            {data.status === "ready" && asBoard ? (
              <MyTasksBoard
                tasks={[...top(narrow(data.open)), ...top(narrow(data.done))]}
                source={data}
                today={today}
                timeZone={timeZone}
                filtering={filtering}
                onClearFilters={clearFilters}
                onOpen={setOpenId}
                onMoved={reload}
              />
            ) : data.status === "ready" ? (
              <Lists
                filter={filter}
                open={top(narrow(data.open))}
                done={top(narrow(data.done))}
                moves={moves}
                refusals={refusals}
                addedId={addedId}
                filtering={filtering}
                onClearFilters={clearFilters}
                today={today}
                timeZone={timeZone}
                onOpen={setOpenId}
                onMove={(task, to) => void moveTask(task, to)}
                onEarlier={() => setShow("archive")}
              />
            ) : null}
          </LoadState>
        )}
      </PageBody>

      <PersonalIssueDrawer
        issueId={openId}
        issues={all}
        onClose={() => setOpenId(null)}
        onChanged={reload}
        onOpen={setOpenId}
      />
    </>
  );
}

/* ------------------------------------------------------------------ quick add */

/**
 * The list's first row. A line to type on until somebody starts typing, then the
 * date, files and details, and the button. Enter adds it and leaves the line
 * ready for the next one.
 */
function QuickAdd({ onAdded }: { onAdded: (id: string) => void }) {
  const title = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [due, setDue] = useState("");
  const [dueTime, setDueTime] = useState<string | null>(null);
  const [details, setDetails] = useState(false);
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const staged = useStagedFiles();
  const drop = useDropTarget((files) => staged.add(files));
  /* Files for the next task, and files that did not attach to one already added. */
  const fresh = staged.items.filter((item) => item.target === null);
  /* Every task a file did not attach to, oldest first, each with its files. */
  const leftovers = staged.items.reduce<
    { task: { id: string; key: string }; items: typeof staged.items }[]
  >((groups, item) => {
    if (!item.target) return groups;
    const group = groups.find((g) => g.task.id === item.target?.id);
    if (group) group.items.push(item);
    else groups.push({ task: item.target, items: [item] });
    return groups;
  }, []);
  /* Opens on the first letter and closes when the task is added, never when focus
     leaves: the rows below would move up under a pointer already pressing one. */
  const started =
    text.trim() !== "" || due !== "" || details || staged.items.length > 0;

  async function retry(task: { id: string; key: string }, items: typeof fresh) {
    if (busy) return;
    setBusy(true);
    await attachStaged(task, items, staged);
    setBusy(false);
  }

  async function submit() {
    const name = text.trim();
    if (!name || busy) return;
    setBusy(true);
    setFailure(null);
    const files = fresh;
    try {
      const made = await projectsApi.createMineTask({
        title: name,
        ...(description.trim() ? { description: description.trim() } : {}),
        ...(due ? { dueDate: due } : {}),
        ...(due && dueTime ? { dueTime } : {}),
      });
      setText("");
      setDue("");
      setDueTime(null);
      setDescription("");
      setDetails(false);
      onAdded(made.id);
      title.current?.focus();
      /* Refused files were never going anywhere; the task exists now. */
      for (const item of files) if (item.refused) staged.remove(item.id);
      await attachStaged({ id: made.id, key: made.key }, files, staged);
    } catch (error) {
      setFailure(
        error instanceof ApiError
          ? error.message
          : "That didn't save. Check your connection and try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      aria-label="Add a task"
      {...drop.handlers}
      className={cn(
        "border-b border-line pb-1 transition-colors focus-within:border-ink-soft",
        drop.over &&
          "rounded-md outline-2 outline-offset-4 outline-dashed outline-accent",
      )}
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <div className="flex items-center gap-1">
        <span
          aria-hidden="true"
          className="-ml-2 flex size-9 shrink-0 items-center justify-center text-muted pointer-coarse:-ml-3 pointer-coarse:size-11"
        >
          <Plus className="size-5" strokeWidth={1.75} />
        </span>
        <input
          ref={title}
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="Add a task"
          aria-label="What needs doing?"
          autoComplete="off"
          maxLength={240}
          className="h-11 min-w-0 flex-1 bg-transparent text-body-md text-ink outline-none placeholder:text-muted"
        />
      </div>
      {started && (
        <div className="motion-swap-in space-y-3 pb-3 pl-8">
          {details && (
            <Textarea
              autoFocus
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              rows={3}
              aria-label="Description"
              placeholder="Details"
            />
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Input
              type="date"
              value={due}
              onChange={(event) => {
                setDue(event.target.value);
                if (!event.target.value) setDueTime(null);
              }}
              aria-label="Due date"
              className="h-9 w-auto"
            />
            {due && (
              <DueTimeInput date={due} value={dueTime} onChange={setDueTime} />
            )}
            <AttachButton
              iconOnly
              disabled={busy}
              onFiles={(files) => void staged.add(files)}
            />
            {!details && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setDetails(true)}
              >
                Add details
              </Button>
            )}
            <Button
              type="submit"
              size="sm"
              variant="accent"
              className="ml-auto"
              loading={busy}
              disabled={!text.trim()}
            >
              Add task
            </Button>
          </div>
          <StagedList
            items={fresh}
            onRemove={staged.remove}
            busy={busy}
            label="Files to attach"
          />
          {leftovers.map(({ task, items }) => (
            <div key={task.id} className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p role="status" className="text-body-sm text-ink">
                  {task.key} was added. These files didn&apos;t attach to it:
                </p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  loading={busy}
                  aria-label={`Try again to attach files to ${task.key}`}
                  onClick={() => void retry(task, items)}
                >
                  Try again
                </Button>
              </div>
              <StagedList
                items={items}
                onRemove={staged.remove}
                busy={busy}
                label={`Files that didn't attach to ${task.key}`}
              />
            </div>
          ))}
          {failure && (
            <p role="alert" className="text-body-sm text-ink">
              {failure}
            </p>
          )}
        </div>
      )}
    </form>
  );
}

/* ----------------------------------------------------------------------- lists */

function Lists({
  filter,
  open,
  done,
  moves,
  refusals,
  addedId,
  filtering,
  onClearFilters,
  today,
  timeZone,
  onOpen,
  onMove,
  onEarlier,
}: {
  filter: Exclude<Filter, "archive">;
  open: PersonalTask[];
  done: PersonalTask[];
  moves: ReadonlyMap<string, Move>;
  refusals: ReadonlyMap<string, string>;
  addedId: string | null;
  filtering: boolean;
  onClearFilters: () => void;
  today: string;
  timeZone: string;
  onOpen: (id: string) => void;
  onMove: (task: PersonalTask, category: StatusCategory) => void;
  onEarlier: () => void;
}) {
  const nowHHMM = nowHHMMIn(timeZone);
  /* The task as it stands after what was just done to it. Which group it is in
     comes from the list as it was read, so a finished row does not jump. */
  const now = (task: PersonalTask) => {
    const move = moves.get(task.id);
    return move ? withMove([task], task.id, move.to)[0]! : task;
  };
  const left = (rows: PersonalTask[]) =>
    rows.filter((t) => now(t).statusCategory !== "DONE").length;
  const row = (task: PersonalTask, when: string) => (
    <TaskRow
      key={task.id}
      task={now(task)}
      when={when}
      refusal={refusals.get(task.id) ?? null}
      isNew={task.id === addedId}
      onOpen={onOpen}
      onMove={onMove}
    />
  );

  const noMatch = (
    <EmptyState
      mood="search"
      icon={<ListChecks />}
      title="No tasks match"
      action={
        <Button variant="outline" onClick={onClearFilters}>
          Clear filters
        </Button>
      }
    />
  );

  if (filter === "done") {
    return (
      <div className="space-y-4">
        {done.length > 0 ? (
          <ul
            aria-label="Done in the last 14 days"
            className="divide-y divide-line border-b border-line"
          >
            {done.map((t) => row(t, finishedOn(t, today, timeZone)))}
          </ul>
        ) : filtering ? (
          noMatch
        ) : (
          <EmptyState
            icon={<ListChecks />}
            title="Nothing finished in the last 14 days"
          />
        )}
        <Button variant="ghost" size="sm" onClick={onEarlier}>
          Finished earlier
        </Button>
      </div>
    );
  }

  const groups = groupByWhen(open, today, nowHHMM).filter(
    (g) => filter !== "overdue" || g.when === "late",
  );
  if (groups.length === 0) {
    if (filtering) return noMatch;
    return (
      <EmptyState
        mood={filter === "overdue" || done.length > 0 ? "all-clear" : "start"}
        icon={<ListChecks />}
        title={
          filter === "overdue"
            ? "Nothing late"
            : done.length > 0
              ? "Nothing left to do"
              : "Nothing on your list"
        }
      />
    );
  }

  return (
    <div className="space-y-7">
      {groups.map((group) => (
        <WhenSection
          key={group.when}
          when={group.when}
          count={left(group.tasks)}
        >
          {group.tasks.map((t) => row(t, dueInGroup(t, group.when, today)))}
        </WhenSection>
      ))}
    </div>
  );
}

function WhenSection({
  when,
  count,
  children,
}: {
  when: WhenGroup;
  count: number;
  children: React.ReactNode;
}) {
  const label = WHEN_LABEL[when];
  return (
    <section aria-label={label}>
      <h2 className="flex items-center gap-2 border-b border-line pb-2 text-body-sm font-semibold text-ink">
        {when === "late" && (
          <span
            aria-hidden="true"
            className="size-2 shrink-0 rounded-full bg-warning"
          />
        )}
        {label}
        {count > 0 && (
          <span className="tabular font-normal text-muted">{count}</span>
        )}
      </h2>
      <ul className="divide-y divide-line border-b border-line">{children}</ul>
    </section>
  );
}

/** The day it was finished, or closed as won't do (the tag beside it says which). */
function finishedOn(
  task: PersonalTask,
  today: string,
  timeZone: string,
): string {
  const at = task.wontDo?.at ?? task.doneAt;
  return at ? dueLabel({ dueDate: dayIn(at, timeZone) }, today, "card") : "";
}

/** Where a task lives or who put it there, when it is not simply your own. */
function sourceOf(task: PersonalTask): string {
  if (task.lostAccess) return "You're no longer on this project";
  if (task.sharedBy) return `Shared by ${task.sharedBy.name}`;
  if (task.setBy) return `Set by ${task.setBy.name}`;
  return task.project.personal ? "" : task.project.name;
}

function TaskRow({
  task,
  when,
  refusal,
  isNew,
  onOpen,
  onMove,
}: {
  task: PersonalTask;
  /** The date, worded for the group the row is in. */
  when: string;
  /** Why the last press did not save, beside the row it was pressed on. */
  refusal: string | null;
  isNew: boolean;
  onOpen: (id: string) => void;
  /** Left out on the finished pages further back, which are a record. */
  onMove?: (task: PersonalTask, category: StatusCategory) => void;
}) {
  const done = task.statusCategory === "DONE";
  const moving = task.statusCategory === "IN_PROGRESS";
  const target = rowTarget(task);
  const move = cannotMoveReason(task) === null ? onMove : undefined;
  const source = sourceOf(task);
  const state = done ? "done" : moving ? "moving" : "todo";
  const stage = stageNote(task) ?? (moving ? CATEGORY_LABEL.IN_PROGRESS : null);
  const titleClass = cn(
    "min-w-0 text-left text-body-sm transition-colors duration-300",
    "after:absolute after:inset-0 after:content-[''] focus-visible:outline-none",
    done
      ? "text-muted line-through decoration-line-strong"
      : "font-medium text-ink",
  );

  return (
    <li
      data-row-id={task.id}
      className={cn("group/row", TASK_ROW, isNew && "motion-swap-in")}
    >
      {move ? (
        <TaskTick
          state={state}
          title={task.title}
          onPress={() => move(task, done ? "TODO" : "DONE")}
          className="-ml-2 mt-0.5 pointer-coarse:-ml-3 pointer-coarse:mt-0"
        />
      ) : (
        <span className="-ml-2 mt-0.5 flex size-9 shrink-0 items-center justify-center pointer-coarse:-ml-3 pointer-coarse:mt-0 pointer-coarse:size-11">
          <TickFace state={state} />
        </span>
      )}
      <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-6 py-2.5 sm:grid-cols-[minmax(0,1fr)_13rem_8rem]">
        <span className="col-span-2 flex min-w-0 flex-wrap items-baseline gap-x-3 sm:col-span-1">
          {target.kind === "none" ? (
            <span className="min-w-0 text-body-sm text-muted">
              {task.title}
            </span>
          ) : target.kind === "board" ? (
            <Link href={target.href} className={titleClass}>
              {task.title}
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => onOpen(task.id)}
              className={titleClass}
            >
              {task.title}
            </button>
          )}
          {!done && stage && (
            <span className="whitespace-nowrap text-meta text-muted max-sm:sr-only">
              {stage}
            </span>
          )}
          <FinishTag wontDo={task.wontDo} accepted={task.accepted} />
        </span>
        {/* On a phone the two sit together under the title, the date first. */}
        <span className="col-span-2 flex min-w-0 gap-x-3 text-meta text-muted empty:hidden sm:contents">
          {(when || source) && (
            <>
              <span className="tabular shrink-0 whitespace-nowrap empty:hidden sm:order-1 sm:text-right sm:empty:inline">
                {when}
              </span>
              <span className="min-w-0 truncate empty:hidden sm:empty:inline">
                {source}
              </span>
            </>
          )}
        </span>
        {refusal && (
          <p
            role="alert"
            className="col-span-full mt-1 text-body-sm text-ink sm:order-2"
          >
            {refusal}
          </p>
        )}
      </div>
      <span className="relative z-10 flex w-11 shrink-0 justify-end sm:w-9">
        {move && !done && (
          <RowActions
            label={`More for ${task.title}`}
            triggerClassName="pointer-fine:opacity-0 pointer-fine:group-hover/row:opacity-100 pointer-fine:group-focus-within/row:opacity-100 aria-expanded:opacity-100"
            items={[
              moving
                ? {
                    label: "Move back to To do",
                    onSelect: () => move(task, "TODO"),
                  }
                : {
                    label: "Start",
                    onSelect: () => move(task, "IN_PROGRESS"),
                  },
            ]}
          />
        )}
      </span>
    </li>
  );
}

/* --------------------------------------------------------------------- archive */

type ArchiveState =
  | { status: "loading" }
  | { status: "error"; error: unknown }
  | {
      status: "ready";
      rows: PersonalTask[];
      total: number;
      hasMore: boolean;
      page: number;
      more: "idle" | "loading" | "failed";
    };

/** Search waits this long after the last keystroke before asking the server. */
const ARCHIVE_SEARCH_DEBOUNCE_MS = 300;

function ArchiveList({
  query,
  department,
  today,
  timeZone,
  onOpen,
  onClearFilters,
  onBack,
}: {
  query: string;
  department: string;
  today: string;
  timeZone: string;
  onOpen: (id: string) => void;
  onClearFilters: () => void;
  onBack: () => void;
}) {
  const [q, setQ] = useState(query.trim());
  const [state, setState] = useState<ArchiveState>({ status: "loading" });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const timer = setTimeout(
      () => setQ(query.trim()),
      ARCHIVE_SEARCH_DEBOUNCE_MS,
    );
    return () => clearTimeout(timer);
  }, [query]);

  /* A new search (or a retry) starts again at page one, from a skeleton. */
  const requestKey = `${q}\u0000${String(version)}`;
  const [seenKey, setSeenKey] = useState(requestKey);
  if (requestKey !== seenKey) {
    setSeenKey(requestKey);
    setState({ status: "loading" });
  }
  useEffect(() => {
    const controller = new AbortController();
    projectsApi
      .mineArchive({ page: 1, q }, controller.signal)
      .then((page) =>
        setState({
          status: "ready",
          rows: page.rows,
          total: page.total,
          hasMore: page.hasMore,
          page: 1,
          more: "idle",
        }),
      )
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setState({ status: "error", error });
      });
    return () => controller.abort();
  }, [q, version]);

  const loadMore = () => {
    if (state.status !== "ready" || state.more === "loading") return;
    const next = state.page + 1;
    setState({ ...state, more: "loading" });
    projectsApi
      .mineArchive({ page: next, q })
      .then((page) =>
        setState((prev) =>
          prev.status === "ready"
            ? {
                ...prev,
                rows: [...prev.rows, ...page.rows],
                total: page.total,
                hasMore: page.hasMore,
                page: next,
                more: "idle",
              }
            : prev,
        ),
      )
      .catch(() =>
        setState((prev) =>
          prev.status === "ready" ? { ...prev, more: "failed" } : prev,
        ),
      );
  };

  if (state.status === "loading" || state.status === "error") {
    return (
      <LoadState
        loading={state.status === "loading"}
        error={state.status === "error" ? state.error : null}
        onRetry={() => setVersion((v) => v + 1)}
        subject="your archive"
        skeleton={
          <div className="space-y-2" aria-label="Loading your archive">
            {[0, 1, 2, 3, 4].map((n) => (
              <Skeleton key={n} className="h-12" />
            ))}
          </div>
        }
      >
        {null}
      </LoadState>
    );
  }

  /* The project-department filter narrows the rows already loaded; the search
     runs on the server across the whole archive. */
  const rows = state.rows.filter((t) => matchesMyTask(t, "", department));

  const back = (
    <Button variant="ghost" size="sm" onClick={onBack}>
      Last 14 days
    </Button>
  );

  if (rows.length === 0 && !state.hasMore) {
    return state.total === 0 && !q ? (
      <EmptyState
        icon={<ListChecks />}
        title="Nothing finished earlier"
        action={back}
      />
    ) : (
      <EmptyState
        mood="search"
        icon={<ListChecks />}
        title={q ? `Nothing matches "${q}"` : "No tasks match"}
        action={
          <Button variant="outline" onClick={onClearFilters}>
            Clear search
          </Button>
        }
      />
    );
  }

  return (
    <section aria-label="Finished earlier">
      <div className="flex min-h-9 items-center justify-between gap-3 border-b border-line pb-2">
        <h2 className="text-body-sm font-semibold text-ink">
          Finished earlier{" "}
          <span className="tabular font-normal text-muted" aria-live="polite">
            {state.total}
          </span>
        </h2>
        {back}
      </div>
      <ul className="divide-y divide-line border-b border-line">
        {rows.map((task) => (
          <TaskRow
            key={task.id}
            task={task}
            when={finishedOn(task, today, timeZone)}
            refusal={null}
            isNew={false}
            onOpen={onOpen}
          />
        ))}
      </ul>
      {state.more === "failed" && (
        <p className="mt-3 text-body-sm text-muted" role="status">
          Couldn&apos;t load more.{" "}
          <button
            type="button"
            onClick={loadMore}
            className="font-medium text-accent-text underline-offset-4 hover:underline"
          >
            Try again
          </button>
        </p>
      )}
      {state.hasMore && state.more !== "failed" && (
        <Button
          className="mt-3"
          variant="outline"
          size="sm"
          onClick={loadMore}
          loading={state.more === "loading"}
        >
          Show more
        </Button>
      )}
    </section>
  );
}

"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ListChecks } from "lucide-react";
import {
  Button,
  EmptyState,
  Field,
  FilterBar,
  LoadState,
  Picker,
  Select,
  Skeleton,
  TBody,
  TD,
  TH,
  THead,
  TR,
  TableWrap,
  rowClick,
} from "@/components/ui";
import { LoadMore } from "@/components/portal/load-more";
import { FinishTag } from "@/components/projects/finish-tag";
import { ProjectDot, StatusPill } from "@/components/projects/glyphs";
import { DueText } from "@/components/projects/task-parts";
import { ApiError } from "@/lib/api/client";
import { cn } from "@/lib/cn";
import {
  ARCHIVE_REASONS,
  ARCHIVE_REASON_LABEL,
  type WorkQuery,
  type WorkRow,
} from "@/lib/projects/programs";
import { LIST_CAPPED, STAGE, TASK } from "@/lib/projects/terms";
import { STATUS_FILTER_LABEL } from "@/lib/projects/filters";
import {
  DUE_CHOICES,
  filterCount,
  queryFromParams,
  withParam,
  withoutFilters,
  type WorkParam,
} from "@/lib/projects/work-query";
import {
  CATEGORY_LABEL,
  STATUS_CATEGORIES,
  type StatusCategory,
} from "@/lib/projects/types";
import {
  useProgramList,
  useWorkList,
  useWorkStages,
} from "@/lib/store/programs";
import { useArchivedProjects, useProjectList } from "@/lib/store/projects";
import { useProgramProjects } from "@/lib/store/programs";
import { usePeople } from "@/lib/store/project-session";
import { useOrgTimezone } from "@/lib/store/session";
import { formatDateShort, todayIn } from "@/lib/time";
import { useCan } from "@/lib/permissions";

/**
 * A page of tasks across projects, with the filters that narrow it.
 *
 * One component for the Master view's **All tasks** and a program's **Tasks**:
 * the scope (a program, the projects in none, or everything) is fixed by the
 * caller, and the filters live in the address (`?program=&project=&assignee=
 * &stage=&bucket=&q=`) so a tile can open the list it counts and a link can be
 * shared. The rows are the API's, a page at a time, with its own total; nothing
 * is loaded "all" and filtered here, because a project holds up to 5,000 tasks
 * and a company holds many projects.
 *
 * On a phone a row is the task with its project, stage and date under it, so the
 * page never scrolls sideways. Opening a task goes to its project with the task
 * open (`?issue=KEY&from=work`); closing it comes back here.
 */

export type WorkScope = { programId?: string; unassigned?: true };

/** Where a task opens: its project, with the task open and a way back here. */
export function taskHref(row: Pick<WorkRow, "projectId" | "key">): string {
  return `/projects/${row.projectId}?issue=${row.key}&from=work`;
}

export function WorkTasks({
  scope = {},
  showProgram,
  archive = false,
  actions,
}: {
  scope?: WorkScope;
  /** Offers a filter by program: the Master view's and the Archive's. */
  showProgram: boolean;
  /** At the end of the filter row: how the tasks are laid out. */
  actions?: React.ReactNode;
  /**
   * The Archive's tasks rather than the live ones: in an archived project or
   * program, or finished more than 14 days ago. "Why" replaces "Due", as a filter
   * and as the last column, and the program and project filters offer the archived
   * ones too.
   */
  archive?: boolean;
}) {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const people = usePeople();
  const programs = useProgramList(archive);
  const asked = queryFromParams(params, scope);
  const query: WorkQuery = { ...asked };
  if (archive) {
    /* "Due" is not one of the Archive's filters; "Why" is only the Archive's. */
    delete query.bucket;
    query.archive = true;
  } else {
    delete query.reason;
  }
  const list = useWorkList(query);

  const setParam = (name: WorkParam, value: string | null) => {
    const next = withParam(params, name, value);
    /* Choosing another program makes a project chosen in the last one meaningless. */
    if (name === "program") next.delete("project");
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };
  const clearAll = () => {
    const qs = withoutFilters(params).toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  const narrowed = filterCount(params) > 0;
  const programId = scope.programId ?? params.get("program") ?? "";
  const projectChoices = useProjectChoices(scope, programId, archive);
  const stages = useWorkStages(
    scope.unassigned ? { unassigned: true } : programId ? { programId } : {},
  );
  const stageValue = query.stage?.[0]
    ? `name:${query.stage[0]}`
    : query.category?.[0]
      ? `cat:${query.category[0]}`
      : "";
  /* A stage by name and a category are one control: choosing one clears the other. */
  const setStage = (value: string) => {
    let next = withParam(params, "stage", null);
    next = withParam(next, "stageName", null);
    if (value.startsWith("name:"))
      next = withParam(next, "stageName", value.slice(5));
    else if (value.startsWith("cat:"))
      next = withParam(next, "stage", value.slice(4));
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };
  const programName = (id: string) =>
    programs.data?.programs.find((p) => p.id === id)?.name ?? "That program";
  const projectName = (id: string) =>
    projectChoices.find((p) => p.id === id)?.name ?? "That project";

  const applied = [
    ...(showProgram && params.get("program")
      ? [
          {
            label: "Program",
            value: programName(params.get("program")!),
            onClear: () => setParam("program", null),
          },
        ]
      : []),
    ...(params.get("project")
      ? [
          {
            label: "Project",
            value: projectName(params.get("project")!),
            onClear: () => setParam("project", null),
          },
        ]
      : []),
    ...(params.get("assignee")
      ? [
          {
            label: "Person",
            value:
              params.get("assignee") === "none"
                ? "Nobody"
                : people.nameOf(params.get("assignee")),
            onClear: () => setParam("assignee", null),
          },
        ]
      : []),
    ...(query.category?.[0]
      ? [
          {
            label: "Stage",
            value: CATEGORY_LABEL[query.category[0]],
            onClear: () => setParam("stage", null),
          },
        ]
      : []),
    ...(query.stage?.[0]
      ? [
          {
            label: "Stage",
            value: query.stage[0],
            onClear: () => setParam("stageName", null),
          },
        ]
      : []),
    ...(query.reason
      ? [
          {
            label: "Why",
            value: ARCHIVE_REASON_LABEL[query.reason],
            onClear: () => setParam("why", null),
          },
        ]
      : []),
    ...(query.bucket
      ? [
          {
            label: "Due",
            value:
              DUE_CHOICES.find((c) => c.value === query.bucket)?.label ??
              query.bucket,
            onClear: () => setParam("bucket", null),
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-5">
      <FilterBar
        search={params.get("q") ?? ""}
        onSearchChange={(value) => setParam("q", value)}
        searchPlaceholder="Search tasks"
        searchLabel="Search tasks by key or title"
        count={list.total ?? undefined}
        noun={["task", "tasks"]}
        applied={applied}
        onClearAll={clearAll}
        actions={actions}
      >
        {showProgram && (
          <Field label="Program">
            <Select
              value={params.get("program") ?? ""}
              onChange={(event) => setParam("program", event.target.value)}
            >
              <option value="">All programs</option>
              {(programs.data?.programs ?? []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label="Project">
          <Select
            value={params.get("project") ?? ""}
            onChange={(event) => setParam("project", event.target.value)}
          >
            <option value="">All projects</option>
            {projectChoices.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Person">
          <Picker
            searchable
            value={params.get("assignee") ?? ""}
            onChange={(id) => setParam("assignee", id)}
            options={[
              { value: "", label: "Anyone" },
              { value: "none", label: "Nobody" },
              ...[...people.people]
                .sort((a, b) => a.name.localeCompare(b.name))
                .map((p) => ({
                  value: p.id,
                  label: p.name,
                  ...(p.jobTitle ? { hint: p.jobTitle } : {}),
                })),
            ]}
          />
        </Field>
        <Field label="Stage">
          <Select
            value={stageValue}
            onChange={(event) => setStage(event.target.value)}
          >
            <option value="">Any stage</option>
            {/* The projects' own stages, as named in their settings. */}
            {(stages.data ?? []).map((stage) => (
              <option key={stage.name} value={`name:${stage.name}`}>
                {stage.name}
              </option>
            ))}
            {query.stage?.[0] &&
              !(stages.data ?? []).some(
                (s) => s.name.toLowerCase() === query.stage![0]!.toLowerCase(),
              ) && <option value={stageValue}>{query.stage[0]}</option>}
            {/* No "any not started / in progress / done" choices. A link that
                arrives with a group still shows what it applied. */}
            {query.category?.[0] &&
              STATUS_CATEGORIES.includes(
                query.category[0] as StatusCategory,
              ) && (
                <option value={`cat:${query.category[0]}`}>
                  {`Any ${STATUS_FILTER_LABEL[query.category[0] as StatusCategory].toLowerCase()}`}
                </option>
              )}
          </Select>
        </Field>
        {archive ? (
          <Field label="Why">
            <Select
              value={query.reason ?? ""}
              onChange={(event) => setParam("why", event.target.value)}
            >
              <option value="">Any reason</option>
              {ARCHIVE_REASONS.map((reason) => (
                <option key={reason} value={reason}>
                  {ARCHIVE_REASON_LABEL[reason]}
                </option>
              ))}
            </Select>
          </Field>
        ) : (
          <Field label="Due">
            <Select
              value={query.bucket ?? ""}
              onChange={(event) => setParam("bucket", event.target.value)}
            >
              {DUE_CHOICES.map((choice) => (
                <option key={choice.value} value={choice.value}>
                  {choice.label}
                </option>
              ))}
            </Select>
          </Field>
        )}
      </FilterBar>

      <Results
        list={list}
        narrowed={narrowed}
        onClear={clearAll}
        archive={archive}
      />
    </div>
  );
}

/** The projects the Project filter offers: the program's own, or everything the person may read. */
function useProjectChoices(
  scope: WorkScope,
  chosenProgram: string,
  archive = false,
): { id: string; name: string }[] {
  const target = scope.unassigned
    ? ({ unassigned: true } as const)
    : { programId: scope.programId ?? chosenProgram };
  const scoped = Boolean(scope.programId || scope.unassigned || chosenProgram);
  const inProgram = useProgramProjects(target, false, scoped);
  const everything = useProjectList("all");
  /* The Archive offers the archived projects too, which no live list holds. */
  const archived = useArchivedProjects(archive, useCan("EDIT_RECORDS"));
  const extra = archive
    ? archived.projects.filter((p) =>
        scope.unassigned
          ? !p.programId
          : scoped
            ? p.programId === (scope.programId ?? chosenProgram)
            : true,
      )
    : [];
  const live = scoped ? (inProgram.data ?? []) : everything.projects;
  const seen = new Set<string>();
  return [...live, ...extra]
    .filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true)))
    .map((p) => ({ id: p.id, name: p.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

const SM = "hidden sm:table-cell";
const MD = "hidden md:table-cell";

function Results({
  list,
  narrowed,
  onClear,
  archive,
}: {
  list: ReturnType<typeof useWorkList>;
  narrowed: boolean;
  onClear: () => void;
  archive: boolean;
}) {
  const timeZone = useOrgTimezone();
  const today = todayIn(timeZone);
  const hasRows = list.rows.length > 0;
  return (
    <LoadState
      loading={list.status === "loading"}
      error={list.status === "error" && !hasRows ? list.error : null}
      subject="the tasks"
      onRetry={list.reload}
      hasData={hasRows}
      skeleton={
        <div className="space-y-2">
          {[0, 1, 2, 3, 4].map((n) => (
            <Skeleton key={n} className="h-11" />
          ))}
        </div>
      }
    >
      {!hasRows ? (
        <EmptyState
          compact
          mood={narrowed ? "search" : "nothing"}
          icon={<ListChecks />}
          title={
            narrowed
              ? `No ${TASK.many} match`
              : archive
                ? `No ${TASK.many} here yet`
                : `No ${TASK.many} yet`
          }
          {...(narrowed
            ? {
                action: (
                  <Button variant="outline" onClick={onClear}>
                    Clear filters
                  </Button>
                ),
              }
            : {})}
        />
      ) : (
        <div className="space-y-3">
          <TableWrap caption={TASK.Many}>
            <THead>
              <TH>{TASK.One}</TH>
              <TH className={MD}>Project</TH>
              <TH className={SM}>{STAGE.One}</TH>
              <TH className={SM}>Who</TH>
              <TH className={SM}>{archive ? "Why" : "Due"}</TH>
            </THead>
            <TBody>
              {list.rows.map((row) => (
                <Row key={row.id} row={row} today={today} archive={archive} />
              ))}
            </TBody>
          </TableWrap>
          <LoadMore
            shown={list.rows.length}
            total={list.total}
            noun={["task", "tasks"]}
            hasMore={list.hasMore}
            loading={list.loadingMore}
            error={list.error instanceof ApiError ? list.error : null}
            onLoadMore={list.loadMore}
          />
          {list.capped && (
            <p role="note" className="mt-2 text-meta text-muted">
              {LIST_CAPPED(list.rows.length)}
            </p>
          )}
        </div>
      )}
    </LoadState>
  );
}

/** One task. The whole row opens it, in its own project. */
function Row({
  row,
  today,
  archive,
}: {
  row: WorkRow;
  today: string;
  archive: boolean;
}) {
  const router = useRouter();
  const done = row.statusCategory === "DONE";
  const stage = (
    <StatusPill
      status={{
        name: row.statusName || CATEGORY_LABEL[row.statusCategory],
        category: row.statusCategory,
      }}
    />
  );
  const last = archive ? (
    <Why row={row} />
  ) : done ? null : (
    <DueText task={row} today={today} late={row.overdue} />
  );
  return (
    <TR interactive onClick={rowClick(() => router.push(taskHref(row)))}>
      <TD className="w-full max-w-0">
        <Link
          href={taskHref(row)}
          className={cn(
            "block rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text sm:truncate",
            done ? "text-muted" : "font-medium text-ink",
          )}
        >
          {row.title}
        </Link>
        <span className="mt-0.5 flex min-w-0 items-center gap-2 text-meta text-muted md:hidden">
          <ProjectDot color={row.projectColor} />
          <span className="truncate">{row.projectName}</span>
        </span>
        <span className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-meta text-muted sm:hidden">
          {stage}
          <FinishTag wontDo={row.wontDo} />
          {last}
          <span>
            <Who row={row} />
          </span>
        </span>
      </TD>
      <TD className={MD}>
        <span className="flex max-w-56 min-w-0 items-center gap-2 text-muted">
          <ProjectDot color={row.projectColor} />
          <span className="truncate" title={row.projectName}>
            {row.projectName}
          </span>
        </span>
      </TD>
      <TD className={SM}>
        {/* In a Done column and not finished: said, so it is not read as work done. */}
        <span className="inline-flex items-center gap-3 whitespace-nowrap">
          {stage}
          <FinishTag wontDo={row.wontDo} />
        </span>
      </TD>
      <TD className={`${SM} whitespace-nowrap`}>
        <Who row={row} />
      </TD>
      <TD className={`${SM} whitespace-nowrap`}>{last}</TD>
    </TR>
  );
}

/** The person it is with, and how many more. Nobody is said by saying nothing. */
function Who({ row }: { row: Pick<WorkRow, "assignees"> }) {
  const [first, ...others] = row.assignees;
  if (!first) return null;
  return (
    <span title={row.assignees.map((a) => a.name).join(", ")}>
      {first.name}
      {others.length > 0 && (
        <span className="text-meta text-muted"> +{others.length}</span>
      )}
    </span>
  );
}

/** Why a task is in the Archive. */
function Why({ row }: { row: WorkRow }) {
  const timeZone = useOrgTimezone();
  const text =
    row.archivedBecause === "done" && row.wontDo
      ? "Closed as won't do"
      : row.archivedBecause === "done" && row.doneAt
        ? `Finished ${formatDateShort(row.doneAt, timeZone)}`
        : row.archivedBecause
          ? ARCHIVE_REASON_LABEL[row.archivedBecause]
          : "";
  return <span className="text-meta text-muted">{text}</span>;
}

export type { WorkQuery };

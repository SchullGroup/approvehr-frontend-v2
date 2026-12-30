"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Field, FilterBar, LoadState, Select, Skeleton } from "@/components/ui";
import { LoadMore } from "@/components/portal/load-more";
import { AssigneeStack } from "@/components/projects/assignees";
import {
  BoardCard,
  ColumnHeading,
  LANE,
  LANE_REST,
} from "@/components/projects/board-card";
import { useProgram } from "@/components/projects/program-context";
import { taskHref } from "@/components/projects/work-list";
import { ApiError } from "@/lib/api/client";
import { cn } from "@/lib/cn";
import type { WorkQuery, WorkRow } from "@/lib/projects/programs";
import { CATEGORY_COLUMN_LABEL, LIST_CAPPED, TASK } from "@/lib/projects/terms";
import {
  CATEGORY_LABEL,
  STATUS_CATEGORIES,
  type StatusCategory,
} from "@/lib/projects/types";
import { withParam, type WorkParam } from "@/lib/projects/work-query";
import { useProgramProjects, useWorkList } from "@/lib/store/programs";
import { usePeople } from "@/lib/store/project-session";
import { useOrgTimezone } from "@/lib/store/session";
import { todayIn } from "@/lib/time";

/**
 * A program's tasks as one board, in three columns that mean the same in every
 * project: Not started, In progress and Done.
 *
 * Projects name their stages as they like ("Drafting", "In review", "Scheduled")
 * and only the *category* of a stage compares across them, so that is what the
 * columns are, and a card says its project, and its project's own stage where
 * that says more. The board is for seeing, not moving: there is no drag, because
 * a move here would have to pick a stage in a project the card does not belong
 * to. Opening a card opens it in its own project, where its stage is changed.
 *
 * Each column is the API's page for that category, with its own count and its own
 * "Load more", so a column of thousands is never fetched at once.
 */
/** Cards a column asks for at a time. */
const COLUMN_PAGE = 25;

export function WorkBoardView({ actions }: { actions?: React.ReactNode }) {
  const { program, unassigned } = useProgram();
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const people = usePeople();
  const projects = useProgramProjects(
    unassigned ? { unassigned: true } : { programId: program.id },
  );

  const set = (name: WorkParam, value: string | null) => {
    const qs = withParam(params, name, value).toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };
  const person = params.get("assignee") ?? "";
  const project = params.get("project") ?? "";
  const q = params.get("q") ?? "";
  const filtering = person !== "" || project !== "" || q !== "";

  const base: WorkQuery = {
    ...(unassigned ? { unassigned: true } : { programId: program.id }),
    ...(project ? { projectId: project } : {}),
    ...(person ? { assigneeId: person } : {}),
    ...(q.trim() ? { q: q.trim() } : {}),
    limit: COLUMN_PAGE,
  };

  return (
    <div className="space-y-5">
      <FilterBar
        search={q}
        onSearchChange={(value) => set("q", value)}
        searchPlaceholder="Search tasks"
        searchLabel="Search the board by key or title"
        applied={[
          ...(project
            ? [
                {
                  label: "Project",
                  value:
                    projects.data?.find((p) => p.id === project)?.name ??
                    "That project",
                  onClear: () => set("project", null),
                },
              ]
            : []),
          ...(person
            ? [
                {
                  label: "Person",
                  value: person === "none" ? "Nobody" : people.nameOf(person),
                  onClear: () => set("assignee", null),
                },
              ]
            : []),
        ]}
        onClearAll={() => {
          set("project", null);
          set("assignee", null);
          set("q", null);
        }}
        actions={actions}
      >
        <Field label="Project">
          <Select
            value={project}
            onChange={(e) => set("project", e.target.value)}
          >
            <option value="">All projects</option>
            {(projects.data ?? []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Person">
          <Select
            value={person}
            onChange={(e) => set("assignee", e.target.value)}
          >
            <option value="">Anyone</option>
            <option value="none">Nobody</option>
            {[...people.people]
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
          </Select>
        </Field>
      </FilterBar>

      <div className="grid items-start gap-6 lg:grid-cols-3 lg:gap-4">
        {STATUS_CATEGORIES.map((category) => (
          <Column
            key={category}
            category={category}
            base={base}
            filtering={filtering}
          />
        ))}
      </div>
    </div>
  );
}

function Column({
  category,
  base,
  filtering,
}: {
  category: StatusCategory;
  base: WorkQuery;
  filtering: boolean;
}) {
  const timeZone = useOrgTimezone();
  const today = todayIn(timeZone);
  const list = useWorkList({
    ...base,
    category: [category],
    /* What is still to do is ordered by when it is due; what is done, by when. */
    sort: category === "DONE" ? "done" : "due",
    order: category === "DONE" ? "desc" : "asc",
  });
  const label = CATEGORY_COLUMN_LABEL[category];
  return (
    <section aria-label={label} className="min-w-0">
      <ColumnHeading category={category} name={label} aside={list.total} />
      <div className={cn(LANE, LANE_REST, "mt-1")}>
        <LoadState
          loading={list.status === "loading"}
          error={
            list.status === "error" && list.rows.length === 0
              ? list.error
              : null
          }
          subject={`the ${label.toLowerCase()} ${TASK.many}`}
          onRetry={list.reload}
          hasData={list.rows.length > 0}
          skeleton={
            <div className="space-y-2">
              {[0, 1, 2].map((n) => (
                <Skeleton key={n} className="h-20" />
              ))}
            </div>
          }
        >
          {list.rows.length === 0 ? (
            filtering && (
              <p className="px-1.5 py-1 text-body-sm text-muted">
                No {TASK.many} match.
              </p>
            )
          ) : (
            <ul className="space-y-2" aria-label={`${label} ${TASK.many}`}>
              {list.rows.map((row) => (
                <li key={row.id}>
                  <Card row={row} today={today} />
                </li>
              ))}
            </ul>
          )}
          {/* The same footer as every other list: it says how many are shown (read
            out when it changes), says when a page did not arrive, and tries again. */}
          {(list.hasMore ||
            list.error !== null ||
            list.rows.length > COLUMN_PAGE) && (
            <div className="mt-3">
              <LoadMore
                shown={list.rows.length}
                total={list.total}
                noun={["task", "tasks"]}
                hasMore={list.hasMore}
                loading={list.loadingMore}
                error={list.error instanceof ApiError ? list.error : null}
                onLoadMore={list.loadMore}
              />
            </div>
          )}
          {list.capped && (
            <p role="note" className="mt-2 text-meta text-muted">
              {LIST_CAPPED(list.rows.length)}
            </p>
          )}
        </LoadState>
      </div>
    </section>
  );
}

/** Which project it is in, and that project's own stage where it says more than the column. */
function cardNote(row: WorkRow): string {
  const said = [
    CATEGORY_COLUMN_LABEL[row.statusCategory],
    CATEGORY_LABEL[row.statusCategory],
  ].some((label) => label.toLowerCase() === row.statusName.toLowerCase());
  return [row.projectName, said ? null : row.statusName]
    .filter(Boolean)
    .join(" \u00b7 ");
}

function Card({ row, today }: { row: WorkRow; today: string }) {
  const directory = usePeople();
  /* The list names its own people, so a card never waits for the directory. */
  const names = new Map(row.assignees.map((a) => [a.id, a.name]));
  const people = {
    ...directory,
    nameOf: (id: string | null | undefined) =>
      (id && names.get(id)) || directory.nameOf(id),
  };
  return (
    <BoardCard
      id={row.id}
      taskKey={row.key}
      title={row.title}
      opens={{ href: taskHref(row) }}
      done={row.statusCategory === "DONE"}
      task={row}
      today={today}
      late={row.overdue}
      priority={row.priority}
      wontDo={row.wontDo}
      note={cardNote(row)}
      people={
        row.assignees.length > 0 ? (
          <AssigneeStack people={people} ids={row.assignees.map((a) => a.id)} />
        ) : null
      }
    />
  );
}

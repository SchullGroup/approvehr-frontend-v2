"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Button,
  EmptyState,
  FilterBar,
  ProgressMeter,
  Select,
  SortableTH,
  TableWrap,
  TBody,
  TD,
  TDPrimary,
  TextLink,
  THead,
  TR,
  type AppliedFilter,
} from "@/components/ui";
import { LedgerSection, StatusLine } from "@/components/ui/ledger";
import { rowClick } from "@/components/ui/table";
import { PersonCell } from "./person-cell";
import type { ApiGoal } from "@/lib/api/performance";
import type { OwnerDepartments } from "@/lib/performance/objectives-by-department";
import {
  COMPANY_KEY,
  departmentKeyOf,
} from "@/lib/performance/objectives-by-department";
import { useOrgTimezone } from "@/lib/store/session";
import { formatDateShort } from "@/lib/time";
import { useDebounced } from "@/lib/use-debounced";
import { goalFacts } from "../goal-facts";
import { objectiveHref, ObjectiveGrid } from "./objective-cards";
import {
  departmentChoices,
  groupObjectives,
  matchesNarrow,
  NARROW_LABEL,
  ownerWords,
  sortObjectives,
  standingWords,
  type Narrow,
  type ObjectiveGroup,
  type SortKey,
} from "./list";
import type { ObjectivesView } from "./view";

/** Not a period id, so it cannot be one. */
const NO_PERIOD = "none";
/** How many rows before the rest wait behind a button. */
const SHOWN = 100;
/** How many a department holds before a search box earns its place. */
const SEARCH_FROM = 9;

/**
 * Every objective this reader may see, searched and narrowed the same way
 * however it is drawn: as cards, as one open department (its own objectives as
 * cards, its people's as a table), or as one table that sorts.
 */
export function ObjectivesList({
  goals,
  owners,
  departments,
  meId,
  opened = null,
  actions,
  view,
  change,
}: {
  goals: readonly ApiGoal[];
  owners: OwnerDepartments;
  departments: readonly { id: string; name: string }[];
  /** Set where the reader's own come first. */
  meId: string | null;
  /** The department whose page this is, which is then not a filter to clear. */
  opened?: string | null;
  /** Sits at the end of the search row. */
  actions?: React.ReactNode;
  view: ObjectivesView;
  change: (patch: Partial<ObjectivesView>) => void;
}) {
  const cards = view.layout === null;
  const { department, narrow, owner, period, sort } = view;
  const [search, setSearch] = useState(view.search);
  const [all, setAll] = useState(false);
  /* The box answers at once; the address follows when the typing stops. */
  const settled = useDebounced(search, 300);
  useEffect(() => change({ search: settled }), [settled, change]);

  const choices = useMemo(
    () => ({
      departments: departmentChoices(goals, owners, departments),
      owners: named(goals, (goal) => [goal.ownerId, goal.ownerName]),
      periods: named(goals, (goal) => [
        goal.reviewCycleId,
        goal.reviewCycleName,
      ]),
      noPeriod: goals.some((goal) => goal.reviewCycleId === null),
    }),
    [goals, owners, departments],
  );

  const term = search.trim().toLowerCase();
  const matching = goals.filter(
    (goal) =>
      (term === "" ||
        `${goal.title} ${goal.description ?? ""} ${ownerWords(goal)}`
          .toLowerCase()
          .includes(term)) &&
      (narrow === null || matchesNarrow(goal, narrow)) &&
      (owner === null || goal.ownerId === owner) &&
      (department === null || departmentKeyOf(goal, owners) === department) &&
      (period === null ||
        (period === NO_PERIOD
          ? goal.reviewCycleId === null
          : goal.reviewCycleId === period)),
  );
  const groups = sort
    ? [{ key: "sorted", name: "", goals: sortObjectives(matching, sort) }]
    : groupObjectives(matching, { owners, departments, meId });

  const applied: AppliedFilter[] = [
    narrow && {
      label: "Status",
      value: NARROW_LABEL[narrow],
      onClear: () => change({ narrow: null }),
    },
    department !== null &&
      opened === null && {
        label: "Department",
        value:
          choices.departments.find((one) => one.key === department)?.name ??
          departments.find((one) => one.id === department)?.name ??
          "One department",
        onClear: () => change({ department: null }),
      },
    owner !== null && {
      label: "Owner",
      value: choices.owners.find(([id]) => id === owner)?.[1] ?? "One person",
      onClear: () => change({ owner: null }),
    },
    period !== null && {
      label: "Period",
      value:
        choices.periods.find(([id]) => id === period)?.[1] ?? "Not in a period",
      onClear: () => change({ period: null }),
    },
  ].filter((one): one is AppliedFilter => Boolean(one));

  /* Empty because nothing was written here, not because of a filter. */
  const nothingHere =
    department !== null &&
    term === "" &&
    applied.length === (opened === null ? 1 : 0);

  const clear = () => {
    setSearch("");
    change({
      search: "",
      narrow: null,
      ...(opened === null ? { department: null } : {}),
      owner: null,
      period: null,
    });
  };
  const onSort = (column: string, startDescending = false) =>
    change({
      sort:
        sort?.by === column
          ? { by: sort.by, order: sort.order === "asc" ? "desc" : "asc" }
          : {
              by: column as SortKey,
              order: startDescending ? "desc" : "asc",
            },
    });
  const heading = {
    active: sort?.by,
    order: sort?.order ?? ("asc" as const),
    onSort,
  };

  const shown = all ? groups : firstOf(groups, SHOWN);
  /* Cards have no headings to sort by: the reader's own first, then by name. */
  const byTitle = [...matching].sort(
    (a, b) =>
      Number(b.ownerId === meId) - Number(a.ownerId === meId) ||
      a.title.localeCompare(b.title),
  );
  const own = byTitle.filter((goal) => goal.level === "department");
  const people = byTitle.filter((goal) => goal.level !== "department");
  const table = (rows: readonly ObjectiveGroup[], caption: string) => (
    <ObjectivesTable
      groups={rows}
      counts={groups}
      caption={caption}
      heading={heading}
    />
  );
  /* A department with a handful is read, not searched. */
  const searches =
    opened === null ||
    goals.filter((goal) => departmentKeyOf(goal, owners) === opened).length >=
      SEARCH_FROM;

  return (
    <div className="flex flex-col gap-4">
      {(searches || applied.length > 0 || term !== "") && (
        <FilterBar
          search={search}
          onSearchChange={setSearch}
          searchLabel="Search objectives by title, detail or owner"
          searchPlaceholder="Find an objective"
          applied={applied}
          actions={actions}
          {...(applied.length > 0 || term ? { onClearAll: clear } : {})}
        >
          <Select
            aria-label="Status"
            value={narrow ?? ""}
            onChange={(event) =>
              change({ narrow: (event.target.value || null) as Narrow | null })
            }
          >
            <option value="">Any status</option>
            {(Object.keys(NARROW_LABEL) as Narrow[]).map((key) => (
              <option key={key} value={key}>
                {NARROW_LABEL[key]}
              </option>
            ))}
          </Select>
          {opened === null && choices.departments.length > 1 && (
            <Select
              aria-label="Department"
              value={department ?? ""}
              onChange={(event) =>
                change({ department: event.target.value || null })
              }
            >
              <option value="">Every department</option>
              {choices.departments.map((one) => (
                <option key={one.key} value={one.key}>
                  {one.name}
                </option>
              ))}
            </Select>
          )}
          {choices.owners.length > 1 && (
            <Select
              aria-label="Owner"
              value={owner ?? ""}
              onChange={(event) =>
                change({ owner: event.target.value || null })
              }
            >
              <option value="">Anybody</option>
              {choices.owners.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </Select>
          )}
          {choices.periods.length > 0 && (
            <Select
              aria-label="Appraisal period"
              value={period ?? ""}
              onChange={(event) =>
                change({ period: event.target.value || null })
              }
            >
              <option value="">Any period</option>
              {choices.periods.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
              {choices.noPeriod && (
                <option value={NO_PERIOD}>Not in a period</option>
              )}
            </Select>
          )}
        </FilterBar>
      )}

      {matching.length === 0 ? (
        <EmptyState
          compact
          title={nothingHere ? "No objectives here yet" : "Nothing matches"}
          {...(nothingHere && opened !== null
            ? {}
            : {
                action: (
                  <Button variant="outline" size="sm" onClick={clear}>
                    Show all objectives
                  </Button>
                ),
              })}
        />
      ) : !cards ? (
        table(shown, "Objectives")
      ) : opened !== null && opened !== COMPANY_KEY ? (
        <div className="flex flex-col gap-8">
          {own.length > 0 && (
            <LedgerSection title="Department objectives">
              <ObjectiveGrid goals={own} />
            </LedgerSection>
          )}
          {people.length > 0 && (
            <LedgerSection title="Team members">
              {table(
                [
                  {
                    key: "people",
                    name: "",
                    goals: sort ? sortObjectives(people, sort) : people,
                  },
                ],
                "Team members' objectives",
              )}
            </LedgerSection>
          )}
        </div>
      ) : (
        <ObjectiveGrid goals={all ? byTitle : byTitle.slice(0, SHOWN)} />
      )}
      {!all && matching.length > SHOWN && (opened === null || !cards) && (
        <Button
          variant="ghost"
          size="sm"
          className="self-start"
          onClick={() => setAll(true)}
        >
          Show all {matching.length} objectives
        </Button>
      )}
    </div>
  );
}

type Heading = {
  active: string | undefined;
  order: "asc" | "desc";
  onSort: (column: string, startDescending?: boolean) => void;
};

function ObjectivesTable({
  groups: shown,
  counts,
  caption,
  heading,
}: {
  groups: readonly ObjectiveGroup[];
  /** The same groups in full, for the number beside each name. */
  counts: readonly ObjectiveGroup[];
  caption: string;
  heading: Heading;
}) {
  const router = useRouter();
  const timeZone = useOrgTimezone();
  const headed = shown.length > 1;
  return (
    <TableWrap caption={caption}>
      <THead>
        <SortableTH column="title" {...heading}>
          Objective
        </SortableTH>
        <SortableTH
          column="owner"
          className="hidden md:table-cell"
          {...heading}
        >
          Owner
        </SortableTH>
        <SortableTH column="progress" {...heading}>
          Progress
        </SortableTH>
        <SortableTH
          column="status"
          className="hidden sm:table-cell"
          {...heading}
        >
          Status
        </SortableTH>
        <SortableTH
          column="updated"
          align="right"
          startDescending
          className="hidden lg:table-cell"
          {...heading}
        >
          Updated
        </SortableTH>
      </THead>
      {shown.map((group) => {
        return (
          <TBody key={group.key}>
            {headed && (
              <tr>
                <th
                  scope="colgroup"
                  colSpan={5}
                  className="px-4 pt-7 pb-2 text-left text-body-sm font-semibold text-ink"
                >
                  {group.name}
                  <span className="ml-2 font-normal text-muted">
                    {counts.find((one) => one.key === group.key)?.goals
                      .length ?? group.goals.length}
                  </span>
                </th>
              </tr>
            )}
            {group.goals.map((goal) => (
              <Row
                key={goal.id}
                goal={goal}
                timeZone={timeZone}
                onOpen={() => router.push(objectiveHref(goal))}
              />
            ))}
          </TBody>
        );
      })}
    </TableWrap>
  );
}

function Row({
  goal,
  timeZone,
  onOpen,
}: {
  goal: ApiGoal;
  timeZone: string;
  onOpen: () => void;
}) {
  const { progress, reads } = goalFacts(goal);
  const standing = standingWords(goal);
  const status = <StatusLine tone={standing.tone}>{standing.words}</StatusLine>;
  return (
    <TR interactive onClick={rowClick(onOpen)}>
      <TDPrimary
        title={<TextLink href={objectiveHref(goal)}>{goal.title}</TextLink>}
        subtitle={
          <>
            <span className="block md:hidden">{ownerWords(goal)}</span>
            <span className="mt-1 block sm:hidden">{status}</span>
          </>
        }
      />
      <TD className="hidden md:table-cell">
        <PersonCell
          name={goal.ownerName}
          personId={goal.ownerId}
          fallback={ownerWords(goal)}
        />
      </TD>
      <TD className="w-px whitespace-nowrap">
        {reads?.read === 0 || (reads === null && progress === 0) ? null : (
          <span className="flex items-center justify-end gap-3 sm:justify-start">
            <span aria-hidden="true" className="hidden w-20 sm:block">
              <ProgressMeter value={progress} size="sm" />
            </span>
            <span className="tabular text-ink">{progress}%</span>
          </span>
        )}
      </TD>
      <TD className="hidden w-px whitespace-nowrap sm:table-cell">{status}</TD>
      <TD
        align="right"
        className="hidden w-px whitespace-nowrap text-muted lg:table-cell"
      >
        {formatDateShort(goal.updatedAt, timeZone)}
      </TD>
    </TR>
  );
}

/** The first so many rows, keeping each under its own heading. */
function firstOf(
  groups: readonly ObjectiveGroup[],
  many: number,
): ObjectiveGroup[] {
  const before = groups.map((_, index) =>
    groups.slice(0, index).reduce((n, group) => n + group.goals.length, 0),
  );
  return groups
    .map((group, index) => ({
      ...group,
      goals: group.goals.slice(0, Math.max(0, many - (before[index] ?? 0))),
    }))
    .filter((group) => group.goals.length > 0);
}

/** The names a list can be narrowed to, once each, in order. */
function named(
  goals: readonly ApiGoal[],
  of: (goal: ApiGoal) => [string | null, string | null],
): [string, string][] {
  const seen = new Map<string, string>();
  for (const goal of goals) {
    const [id, name] = of(goal);
    if (id && name) seen.set(id, name);
  }
  return [...seen].sort((a, b) => a[1].localeCompare(b[1]));
}

"use client";

import { cn } from "@/lib/cn";
import {
  Field,
  FilterBar,
  Picker,
  Select,
  type AppliedFilter,
} from "@/components/ui";
import {
  DEPT_NONE,
  DEPT_UNASSIGNED,
  EMPTY_FILTER,
  STATUS_FILTER_LABEL,
  UNASSIGNED,
  filterAssigneeIds,
  toggleAssignee,
} from "@/lib/projects/filters";
import { FILTER_TYPES, STAGE, TYPE_LABEL } from "@/lib/projects/terms";
import { type IssueType, type StatusCategory } from "@/lib/projects/types";
import { useProject } from "./project-context";

/**
 * The bar above every list of tasks: a search box, the filters behind one icon,
 * and "Only mine", which is the one filter people press every day.
 *
 * One filter per project, shared by Board, Plan and List, so narrowing the board
 * and then opening the list keeps the narrowing. What is applied shows as chips
 * under the bar, because a filter nobody can see reads as missing work. The
 * search box is the target of the `/` shortcut (`focusTaskSearch`).
 */

const FILTER_BAR_ID = "project-filter";

/** Puts the cursor in the search box. False when no such box is on the page. */
export function focusTaskSearch(): boolean {
  const field = document
    .getElementById(FILTER_BAR_ID)
    ?.querySelector<HTMLInputElement>("input");
  field?.focus();
  return Boolean(field);
}

export function IssueFilterBar({
  panel,
  applied: alsoApplied = [],
  actions,
  count,
}: {
  /** More choices of this view's own, under the filters: how the board is grouped. */
  panel?: React.ReactNode;
  /** What those choices are set to, as chips beside the filters'. */
  applied?: AppliedFilter[];
  /** Controls at the end of the bar. */
  actions?: React.ReactNode;
  /** How many tasks match, said only while something is narrowing them. */
  count?: number;
}) {
  const { project, issues, people, meId, filter, setFilter } = useProject();
  const ids = filterAssigneeIds(project.memberIds, issues);
  const nameOf = (id: string) =>
    id === UNASSIGNED ? "Unassigned" : people.nameOf(id);
  /* Everybody on the project or on a task, by name, so a large team is found by
     typing rather than by guessing initials. Those already chosen are chips. */
  const peopleChoices = [
    ...ids
      .filter((id) => !filter.assigneeIds.includes(id))
      .map((id) => {
        const jobTitle = people.byId.get(id)?.jobTitle ?? "";
        return {
          value: id,
          label: people.nameOf(id),
          ...(jobTitle ? { hint: jobTitle } : {}),
        };
      })
      .sort((a, b) => a.label.localeCompare(b.label)),
    ...(filter.assigneeIds.includes(UNASSIGNED)
      ? []
      : [{ value: UNASSIGNED, label: "Unassigned", hint: "Nobody on it yet" }]),
  ];
  const stages = [...project.statuses].sort((a, b) => a.position - b.position);
  const stageValue =
    filter.statusIds.length === 1
      ? `id:${filter.statusIds[0]!}`
      : filter.statusCategory
        ? `cat:${filter.statusCategory}`
        : "";
  const departments = project.memberDepartments
    ? [
        ...departmentChoices(
          project.memberDepartments,
          project.departmentNames,
        ),
        { value: DEPT_NONE, label: "No department" },
        { value: DEPT_UNASSIGNED, label: "Unassigned" },
      ]
    : [];

  const clearStage = () =>
    setFilter({ ...filter, statusIds: [], statusCategory: "" });
  const applied: AppliedFilter[] = [
    ...filter.assigneeIds.map((id) => ({
      label: "Person",
      value: nameOf(id),
      onClear: () => setFilter(toggleAssignee(filter, id)),
    })),
    ...(filter.type
      ? [
          {
            label: "Type",
            value: TYPE_LABEL[filter.type],
            onClear: () => setFilter({ ...filter, type: "" }),
          },
        ]
      : []),
    ...(filter.statusIds.length > 0
      ? [
          {
            label: STAGE.One,
            value: stages
              .filter((s) => filter.statusIds.includes(s.id))
              .map((s) => s.name)
              .join(", "),
            onClear: clearStage,
          },
        ]
      : filter.statusCategory
        ? [
            {
              label: STAGE.One,
              value: STATUS_FILTER_LABEL[filter.statusCategory],
              onClear: clearStage,
            },
          ]
        : []),
    ...(project.memberDepartments && filter.department
      ? [
          {
            label: "Department",
            value:
              departments.find((d) => d.value === filter.department)?.label ??
              "Unnamed department",
            onClear: () => setFilter({ ...filter, department: "" }),
          },
        ]
      : []),
    ...alsoApplied,
  ];
  const narrowed =
    filter.q.trim() !== "" ||
    filter.mine ||
    applied.length > alsoApplied.length;

  return (
    <div id={FILTER_BAR_ID}>
      <FilterBar
        search={filter.q}
        onSearchChange={(q) => setFilter({ ...filter, q })}
        searchPlaceholder="Search tasks"
        searchLabel="Search tasks by key, title, label, person or subtask"
        applied={applied}
        onClearAll={() => {
          setFilter(EMPTY_FILTER);
          for (const chip of alsoApplied) chip.onClear();
        }}
        {...(narrowed && count !== undefined
          ? { count, noun: ["task", "tasks"] as [string, string] }
          : {})}
        {...(meId
          ? {
              sort: (
                <button
                  type="button"
                  aria-pressed={filter.mine}
                  onClick={() => setFilter({ ...filter, mine: !filter.mine })}
                  className={cn(
                    "h-10 rounded-md border px-3.5 text-body-sm font-medium transition-colors pointer-coarse:h-11",
                    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text",
                    filter.mine
                      ? "border-accent-line bg-accent-soft text-accent-text"
                      : "border-line bg-surface text-muted hover:text-ink",
                  )}
                >
                  Only mine
                </button>
              ),
            }
          : {})}
        {...(actions ? { actions } : {})}
      >
        <Field label="Person">
          <Picker
            aria-label="Filter by person"
            searchable
            value=""
            placeholder={
              filter.assigneeIds.length > 0 ? "Add another person" : "Anybody"
            }
            onChange={(id) => {
              if (id && !filter.assigneeIds.includes(id))
                setFilter(toggleAssignee(filter, id));
            }}
            options={peopleChoices}
          />
        </Field>
        <Field label={STAGE.One}>
          <Select
            value={stageValue}
            onChange={(event) => {
              const raw = event.target.value;
              const kind = raw.slice(0, raw.indexOf(":"));
              const rest = raw.slice(raw.indexOf(":") + 1);
              setFilter({
                ...filter,
                statusIds: kind === "id" ? [rest] : [],
                statusCategory: kind === "cat" ? (rest as StatusCategory) : "",
              });
            }}
          >
            <option value="">Any {STAGE.one}</option>
            {/* This project's own stages, as named in its settings. */}
            {stages.map((status) => (
              <option key={status.id} value={`id:${status.id}`}>
                {status.name}
              </option>
            ))}
            {/* A link that arrives with a group (`?status=`) still shows what it
                applied, so the box is never blank. */}
            {filter.statusCategory && (
              <option value={`cat:${filter.statusCategory}`}>
                {`Any ${STATUS_FILTER_LABEL[filter.statusCategory].toLowerCase()}`}
              </option>
            )}
          </Select>
        </Field>
        <Field label="Type">
          <Select
            value={filter.type}
            onChange={(event) =>
              setFilter({
                ...filter,
                type: event.target.value as IssueType | "",
              })
            }
          >
            <option value="">All types</option>
            {FILTER_TYPES.map((type) => (
              <option key={type} value={type}>
                {TYPE_LABEL[type]}
              </option>
            ))}
          </Select>
        </Field>
        {project.memberDepartments && (
          <Field label="Assignee's department">
            <Select
              value={filter.department}
              onChange={(event) =>
                setFilter({ ...filter, department: event.target.value })
              }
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
        {panel}
      </FilterBar>
    </div>
  );
}

/** The departments the project's members are in, by name. */
function departmentChoices(
  members: Readonly<Record<string, string | null>>,
  names: Readonly<Record<string, string>> = {},
): { value: string; label: string }[] {
  const ids = [
    ...new Set(Object.values(members).filter((v): v is string => v !== null)),
  ];
  return ids
    .map((value) => ({ value, label: names[value] || "Unnamed department" }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

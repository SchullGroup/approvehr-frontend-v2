"use client";

import { useMemo, useState } from "react";
import { UserX } from "lucide-react";
import {
  Button,
  EmptyState,
  Field,
  FilterBar,
  Select,
  SortableTH,
  TBody,
  TD,
  TH,
  THead,
  TR,
  TableWrap,
  TextLink,
} from "@/components/ui";
import type { AppliedFilter } from "@/components/ui/filter-bar";
import { ExportButton } from "@/components/portal/export-button";
import { periodTableExported } from "@/lib/api/exports";
import type { ApiParticipant, ApiScoreRow } from "@/lib/api/performance";
import {
  NO_FILTERS,
  SIGN_OFF_WORDS,
  appliedCount,
  fileStem,
  filterPeople,
  managerWords,
  peopleCsv,
  personRows,
  selfWords,
  sortPeople,
  type PeopleColumn,
  type PeopleFilters,
  type PersonRow,
  type SortOrder,
} from "@/lib/performance/period-table";

/**
 * Everyone in the period as a table: search it, narrow it, sort it, and take what
 * is on the screen away as a file.
 *
 * ## One table for the whole company, so it holds the whole company
 *
 * The period's two reads already carry every person, so this filters and sorts
 * the rows it was given and asks the server nothing. That is the right place to
 * do it only because nothing is paged: `SortableTH` is documented as server-side
 * for a reason (sorting one page of two thousand presents 25 rows as the order of
 * the list), and that reason does not apply to a list that is all here.
 *
 * ## The file is what you see
 *
 * Export writes the rows as currently searched, filtered and sorted, in the
 * columns the table has. A reader who narrowed to one department and pressed
 * Export expects one department, and a file of everybody under that button is the
 * kind of surprise that ends up emailed. The count above the table says how many
 * rows that is, and the file name says which period.
 *
 * ## Absent is not nought
 *
 * Without a register there is no Score and no Sign-off column at all, and the
 * filters for them are not offered. A person nothing was recorded for reads "Not
 * recorded", sorts after every score in either direction and exports as an empty
 * cell.
 */
export function PeriodPeopleTable({
  cycleId,
  periodName,
  participants,
  register,
  nameOfDepartment,
  departments,
  canExport,
  viewSwitch,
}: {
  cycleId: string;
  periodName: string;
  participants: readonly ApiParticipant[];
  /** Absent for a read that failed. Then the score columns are not drawn. */
  register: readonly ApiScoreRow[] | null;
  nameOfDepartment: (id: string | null) => string | null;
  /** The company's departments, for the filter. */
  departments: readonly { id: string; name: string }[];
  /** Holds `EXPORT_DATA`. The button is not drawn without it. */
  canExport: boolean;
  /** The Cards | Table switch, which sits with the other controls at the end of the bar. */
  viewSwitch: React.ReactNode;
}) {
  const [filters, setFilters] = useState<PeopleFilters>(NO_FILTERS);
  const [sort, setSort] = useState<{ column: PeopleColumn; order: SortOrder }>({
    column: "name",
    order: "asc",
  });

  const withScores = register !== null;
  const all = useMemo(
    () => personRows(participants, register, nameOfDepartment),
    [participants, register, nameOfDepartment],
  );
  const shown = useMemo(
    () => sortPeople(filterPeople(all, filters), sort.column, sort.order),
    [all, filters, sort],
  );

  const bands = useMemo(() => {
    const seen = new Map<string, string>();
    for (const row of all) {
      if (row.score?.band && row.score.bandLabel) {
        seen.set(row.score.band, row.score.bandLabel);
      }
    }
    return [...seen.entries()];
  }, [all]);

  const setFilter = <K extends keyof PeopleFilters>(
    key: K,
    value: PeopleFilters[K],
  ) => setFilters((current) => ({ ...current, [key]: value }));

  const onSort = (column: string, startDescending = false) => {
    const next = column as PeopleColumn;
    setSort((current) =>
      current.column === next
        ? { column: next, order: current.order === "asc" ? "desc" : "asc" }
        : { column: next, order: startDescending ? "desc" : "asc" },
    );
  };

  const narrowing = appliedCount(filters) > 0 || filters.query.trim() !== "";
  const clearAll = () => setFilters(NO_FILTERS);

  const applied: AppliedFilter[] = [
    ...(filters.departmentId !== ""
      ? [
          {
            label: "Department",
            value:
              filters.departmentId === "none"
                ? "No department"
                : (departments.find((d) => d.id === filters.departmentId)
                    ?.name ?? "A department"),
            onClear: () => setFilter("departmentId", ""),
          },
        ]
      : []),
    ...(filters.progress !== ""
      ? [
          {
            label: "Reviews",
            value:
              filters.progress === "waiting" ? "Still to send" : "All sent",
            onClear: () => setFilter("progress", ""),
          },
        ]
      : []),
    ...(filters.signOff !== ""
      ? [
          {
            label: "Sign-off",
            value:
              filters.signOff === "none"
                ? "Nothing to sign off yet"
                : SIGN_OFF_WORDS[filters.signOff],
            onClear: () => setFilter("signOff", ""),
          },
        ]
      : []),
    ...(filters.band !== ""
      ? [
          {
            label: "Rating",
            value:
              filters.band === "unscored"
                ? "Not recorded"
                : (bands.find(([band]) => band === filters.band)?.[1] ??
                  "A rating"),
            onClear: () => setFilter("band", ""),
          },
        ]
      : []),
  ];

  return (
    <div className="flex flex-col gap-4">
      <FilterBar
        search={filters.query}
        onSearchChange={(value) => setFilter("query", value)}
        searchLabel="Search the people in this period"
        searchPlaceholder="Search people"
        applied={applied}
        {...(narrowing ? { onClearAll: clearAll } : {})}
        count={shown.length}
        noun={["person", "people"]}
        actions={
          <>
            {canExport && (
              <ExportButton
                label="Export"
                disabled={shown.length === 0}
                download={async () => {
                  /* The server hears about it first, and no file is made if it
                     refuses: see `periodTableExported`. */
                  await periodTableExported(cycleId, "people", shown.length);
                  return {
                    filename: `${fileStem(periodName)}-people.csv`,
                    body: peopleCsv(shown, withScores),
                  };
                }}
              />
            )}
            {viewSwitch}
          </>
        }
      >
        <Field label="Department">
          <Select
            value={filters.departmentId}
            onChange={(event) => setFilter("departmentId", event.target.value)}
          >
            <option value="">Every department</option>
            {departments.map((department) => (
              <option key={department.id} value={department.id}>
                {department.name}
              </option>
            ))}
            <option value="none">No department</option>
          </Select>
        </Field>
        <Field label="Reviews">
          <Select
            value={filters.progress}
            onChange={(event) =>
              setFilter(
                "progress",
                event.target.value as PeopleFilters["progress"],
              )
            }
          >
            <option value="">All</option>
            <option value="waiting">Still to send</option>
            <option value="complete">All sent</option>
          </Select>
        </Field>
        {withScores && (
          <>
            <Field label="Sign-off">
              <Select
                value={filters.signOff}
                onChange={(event) =>
                  setFilter(
                    "signOff",
                    event.target.value as PeopleFilters["signOff"],
                  )
                }
              >
                <option value="">Any</option>
                <option value="none">Nothing to sign off yet</option>
                <option value="written">{SIGN_OFF_WORDS.written}</option>
                <option value="final">{SIGN_OFF_WORDS.final}</option>
                <option value="acknowledged">
                  {SIGN_OFF_WORDS.acknowledged}
                </option>
                <option value="disputed">{SIGN_OFF_WORDS.disputed}</option>
              </Select>
            </Field>
            <Field label="Rating">
              <Select
                value={filters.band}
                onChange={(event) =>
                  setFilter("band", event.target.value as PeopleFilters["band"])
                }
              >
                <option value="">Any</option>
                {bands.map(([band, label]) => (
                  <option key={band} value={band}>
                    {label}
                  </option>
                ))}
                <option value="unscored">Not recorded</option>
              </Select>
            </Field>
          </>
        )}
      </FilterBar>

      {shown.length === 0 ? (
        <EmptyState
          compact
          mood="search"
          icon={<UserX aria-hidden="true" />}
          title={narrowing ? "Nobody matches that" : "Nobody is in this period"}
          {...(narrowing
            ? {
                action: (
                  <Button variant="ghost" onClick={clearAll}>
                    Clear the filters
                  </Button>
                ),
              }
            : {})}
        />
      ) : (
        <>
          <div className="hidden sm:block">
            <TableWrap caption="Everybody in this period, their reviews, score and sign-off">
              <THead>
                <SortableTH
                  column="name"
                  active={sort.column}
                  order={sort.order}
                  onSort={onSort}
                >
                  Person
                </SortableTH>
                <SortableTH
                  column="department"
                  active={sort.column}
                  order={sort.order}
                  onSort={onSort}
                >
                  Department
                </SortableTH>
                <TH>Appraiser</TH>
                <SortableTH
                  column="self"
                  active={sort.column}
                  order={sort.order}
                  onSort={onSort}
                  startDescending
                >
                  Self review
                </SortableTH>
                <SortableTH
                  column="manager"
                  active={sort.column}
                  order={sort.order}
                  onSort={onSort}
                  startDescending
                >
                  Manager review
                </SortableTH>
                {withScores && (
                  <>
                    <SortableTH
                      column="score"
                      active={sort.column}
                      order={sort.order}
                      onSort={onSort}
                      align="right"
                      startDescending
                    >
                      Score
                    </SortableTH>
                    <TH>Sign-off</TH>
                  </>
                )}
              </THead>
              <TBody>
                {shown.map((row) => (
                  <PersonTableRow
                    key={row.employeeId}
                    row={row}
                    cycleId={cycleId}
                    withScores={withScores}
                  />
                ))}
              </TBody>
            </TableWrap>
          </div>
          <ul className="divide-y divide-line rounded-xl border border-line bg-surface sm:hidden">
            {shown.map((row) => (
              <PersonCard
                key={row.employeeId}
                row={row}
                cycleId={cycleId}
                withScores={withScores}
              />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

const personHref = (cycleId: string, employeeId: string) =>
  `/performance/periods/${cycleId}/people/${employeeId}`;

/** "Ada Obi, Chidi Eze" or, past two, "Ada Obi and 2 more": the full list is on their page. */
function appraiserWords(names: readonly string[]): string {
  if (names.length === 0) return "None";
  if (names.length <= 2) return names.join(", ");
  return `${names[0] ?? ""} and ${String(names.length - 1)} more`;
}

function PersonTableRow({
  row,
  cycleId,
  withScores,
}: {
  row: PersonRow;
  cycleId: string;
  withScores: boolean;
}) {
  return (
    <TR>
      <TD>
        <TextLink href={personHref(cycleId, row.employeeId)}>
          {row.name}
        </TextLink>
        {row.jobTitle && (
          <span className="mt-0.5 block text-meta text-muted">
            {row.jobTitle}
          </span>
        )}
      </TD>
      <TD>{row.departmentName ?? <span className="text-muted">None</span>}</TD>
      <TD title={row.appraisers.join(", ")}>
        {appraiserWords(row.appraisers)}
      </TD>
      <TD>{selfWords(row.self)}</TD>
      <TD>{managerWords(row.manager)}</TD>
      {withScores && (
        <>
          <TD align="right">
            {row.score?.words ? (
              <span className="tabular font-medium text-ink">
                {row.score.words}
              </span>
            ) : (
              <span className="text-muted">Not recorded</span>
            )}
          </TD>
          <TD>
            {row.signOff ? (
              SIGN_OFF_WORDS[row.signOff]
            ) : (
              <span className="text-muted">None yet</span>
            )}
          </TD>
        </>
      )}
    </TR>
  );
}

/** The same person as a card, for a phone, where seven columns cannot sit side by side. */
function PersonCard({
  row,
  cycleId,
  withScores,
}: {
  row: PersonRow;
  cycleId: string;
  withScores: boolean;
}) {
  return (
    <li className="flex flex-col gap-2 p-4">
      <div className="min-w-0">
        <TextLink href={personHref(cycleId, row.employeeId)}>
          {row.name}
        </TextLink>
        <p className="text-meta text-muted">
          {[row.jobTitle, row.departmentName].filter(Boolean).join(" · ")}
        </p>
      </div>
      {withScores && (
        <p className="tabular text-body-sm font-medium text-ink">
          {row.score?.words ?? (
            <span className="font-normal text-muted">Not recorded</span>
          )}
        </p>
      )}
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-body-sm">
        <dt className="text-muted">Self review</dt>
        <dd className="text-ink">{selfWords(row.self)}</dd>
        <dt className="text-muted">Manager review</dt>
        <dd className="text-ink">{managerWords(row.manager)}</dd>
        <dt className="text-muted">Appraiser</dt>
        <dd className="text-ink">{appraiserWords(row.appraisers)}</dd>
        {withScores && (
          <>
            <dt className="text-muted">Sign-off</dt>
            <dd className="text-ink">
              {row.signOff ? SIGN_OFF_WORDS[row.signOff] : "None yet"}
            </dd>
          </>
        )}
      </dl>
    </li>
  );
}

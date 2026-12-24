"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AttentionMark,
  Button,
  EmptyState,
  FilterBar,
  Select,
  SortableTH,
  TableWrap,
  TBody,
  TD,
  TDPrimary,
  TextLink,
  TH,
  THead,
  TR,
  type AppliedFilter,
} from "@/components/ui";
import { InfoTooltip } from "@/components/ui/field";
import { ExportButton } from "@/components/portal/export-button";
import { StatusLine } from "@/components/ui/ledger";
import type { StatusTone } from "@/components/ui/ledger";
import { rowClick } from "@/components/ui/table";
import { sentenceOf } from "@/lib/api/department-weights";
import {
  outOf5FromBp,
  outOf5Label,
  weightLabel,
  type ApiParticipant,
  type ApiRevisionRequest,
  type ApiScoreRegister,
  type ApiScoreRow,
} from "@/lib/api/performance";
import { periodTableExported } from "@/lib/api/exports";
import {
  NO_FILTERS,
  STANDING_WORDS,
  fileStem,
  filterPeople,
  peopleCsv,
  personRows,
  sortPeople,
  standingCounts,
  standingWords,
  type PeopleColumn,
  type PeopleFilters,
  type PersonRow,
  type SortOrder,
  type Standing,
} from "@/lib/performance/period-table";
import { useDepartments } from "@/lib/store/departments";
import { PersonActions, type PersonActs } from "./person-actions";

const TONE: Record<Standing, StatusTone> = {
  disputed: "waiting",
  "sent-back": "waiting",
  nobody: "waiting",
  self: "waiting",
  appraiser: "waiting",
  final: "waiting",
  answer: "moving",
  acknowledged: "good",
  unfinished: "quiet",
};

type Group = { key: string; name: string; rows: PersonRow[] };

/** Everybody in the period under their department, the ones with none last. */
function byDepartment(rows: readonly PersonRow[]): Group[] {
  const groups = new Map<string, Group>();
  for (const row of rows) {
    const key = row.departmentId ?? "none";
    const group = groups.get(key) ?? {
      key,
      name: row.departmentName ?? "No department",
      rows: [],
    };
    group.rows.push(row);
    groups.set(key, group);
  }
  return [...groups.values()].sort(
    (a, b) =>
      Number(a.key === "none") - Number(b.key === "none") ||
      a.name.localeCompare(b.name),
  );
}

/**
 * Everybody in the period: who is waiting for whom, what they scored, and in
 * each row's menu whatever can be done about it.
 */
export function PeriodPeople({
  cycleId,
  periodName,
  participants,
  register,
  published,
  revisionRequests,
  canExport,
  acts,
  onChanged,
}: {
  cycleId: string;
  periodName: string;
  participants: readonly ApiParticipant[];
  /** Null where the scores could not be read, which draws no score at all. */
  register: ApiScoreRegister | null;
  published: boolean;
  revisionRequests: readonly ApiRevisionRequest[];
  canExport: boolean;
  acts: PersonActs;
  onChanged: () => void;
}) {
  const router = useRouter();
  const departments = useDepartments();
  const [filters, setFilters] = useState<PeopleFilters>(NO_FILTERS);
  const [sort, setSort] = useState<{
    column: PeopleColumn;
    order: SortOrder;
  } | null>(null);

  const all = useMemo(
    () =>
      personRows(
        participants,
        register?.rows ?? null,
        (id) => departments.flat.find((one) => one.id === id)?.name ?? null,
        {
          published,
          sentBack: new Set(revisionRequests.map((one) => one.employeeId)),
        },
      ),
    [participants, register, departments.flat, published, revisionRequests],
  );
  const scores = useMemo(
    () => new Map((register?.rows ?? []).map((row) => [row.employeeId, row])),
    [register],
  );

  const matching = filterPeople(all, filters);
  const groups = sort
    ? [
        {
          key: "sorted",
          name: "",
          rows: sortPeople(matching, sort.column, sort.order),
        },
      ]
    : byDepartment(sortPeople(matching, "name", "asc"));
  const shown = groups.flatMap((group) => group.rows);
  const headed = groups.length > 1;
  const scored = all.some((row) => row.score?.words);
  /* An older period was scored and never signed off: one word on every row says nothing. */
  const stands = all.some((row) => row.standing !== "unfinished");

  const set = <K extends keyof PeopleFilters>(
    key: K,
    value: PeopleFilters[K],
  ) => setFilters((now) => ({ ...now, [key]: value }));
  const inDepartments = byDepartment(all);
  const bands = [
    ...new Map(
      all.flatMap(({ score }) =>
        score?.band && score.bandLabel ? [[score.band, score.bandLabel]] : [],
      ),
    ),
  ] as [NonNullable<ApiScoreRow["band"]>, string][];

  const applied: AppliedFilter[] = [
    filters.departmentId !== "" && {
      label: "Department",
      value:
        inDepartments.find((one) => one.key === filters.departmentId)?.name ??
        "One department",
      onClear: () => set("departmentId", ""),
    },
    filters.band !== "" && {
      label: "Score",
      value:
        filters.band === "unscored"
          ? "None yet"
          : (bands.find(([band]) => band === filters.band)?.[1] ??
            "One rating"),
      onClear: () => set("band", ""),
    },
  ].filter((one): one is AppliedFilter => Boolean(one));

  const onSort = (column: string, startDescending = false) =>
    setSort((now) =>
      now?.column === column
        ? { column: now.column, order: now.order === "asc" ? "desc" : "asc" }
        : {
            column: column as PeopleColumn,
            order: startDescending ? "desc" : "asc",
          },
    );
  const heading = {
    active: sort?.column,
    order: sort?.order ?? ("asc" as const),
    onSort,
  };
  const differs = sentenceOf(register?.departmentWeights?.sentence);

  return (
    <div className="flex flex-col gap-4">
      <FilterBar
        search={filters.query}
        onSearchChange={(value) => set("query", value)}
        searchLabel="Search by name, job, department or appraiser"
        searchPlaceholder="Find a person"
        applied={applied}
        {...(applied.length > 0 || filters.query.trim() !== ""
          ? { onClearAll: () => setFilters(NO_FILTERS) }
          : {})}
        actions={
          <>
            {standingCounts(all).length > 1 && (
              <Select
                aria-label="Who to show"
                className="w-auto max-w-full"
                value={filters.standing}
                onChange={(event) =>
                  set(
                    "standing",
                    event.target.value as PeopleFilters["standing"],
                  )
                }
              >
                <option value="">{`Everyone (${String(all.length)})`}</option>
                {standingCounts(all).map(({ standing, count }) => (
                  <option key={standing} value={standing}>
                    {`${STANDING_WORDS[standing]} (${String(count)})`}
                  </option>
                ))}
              </Select>
            )}
            {canExport && (
              <ExportButton
                label="Export"
                disabled={shown.length === 0}
                download={async () => {
                  /* The server has it on record before the file exists. */
                  await periodTableExported(cycleId, "people", shown.length);
                  return {
                    filename: `${fileStem(periodName)}-people.csv`,
                    body: peopleCsv(shown, register !== null),
                  };
                }}
              />
            )}
          </>
        }
      >
        {inDepartments.length > 1 && (
          <Select
            aria-label="Department"
            value={filters.departmentId}
            onChange={(event) => set("departmentId", event.target.value)}
          >
            <option value="">Every department</option>
            {inDepartments.map((one) => (
              <option key={one.key} value={one.key}>
                {one.name}
              </option>
            ))}
          </Select>
        )}
        {bands.length > 0 && (
          <Select
            aria-label="Score"
            value={filters.band}
            onChange={(event) =>
              set("band", event.target.value as PeopleFilters["band"])
            }
          >
            <option value="">Any score</option>
            {bands.map(([band, label]) => (
              <option key={band} value={band}>
                {label}
              </option>
            ))}
            <option value="unscored">No score yet</option>
          </Select>
        )}
      </FilterBar>

      {scored && (differs !== null || register?.weightsFrom === "current") && (
        <div className="flex flex-col gap-1 text-body-sm text-muted">
          {differs !== null && <p>{differs}</p>}
          {register?.weightsFrom === "current" && (
            <p className="flex items-center gap-1.5">
              Scored on the company&apos;s weights as they are today
              <InfoTooltip
                label="More about these weights"
                text={`They total ${weightLabel(register.weightsTotalBp)}. This period never locked in its own set, so changing the company's weights would change every score here, including ones already given.`}
              />
            </p>
          )}
        </div>
      )}

      {shown.length === 0 ? (
        <EmptyState
          compact
          title={
            all.length === 0 ? "Nobody is in this period" : "Nobody matches"
          }
          {...(all.length > 0
            ? {
                action: (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setFilters(NO_FILTERS)}
                  >
                    Show everyone
                  </Button>
                ),
              }
            : {})}
        />
      ) : (
        <TableWrap caption="Everybody in this period">
          <THead>
            <SortableTH column="name" {...heading}>
              Person
            </SortableTH>
            <SortableTH
              column="appraiser"
              className="hidden lg:table-cell"
              {...heading}
            >
              Appraiser
            </SortableTH>
            {stands && (
              <SortableTH
                column="standing"
                className="hidden sm:table-cell"
                {...heading}
              >
                Where it stands
              </SortableTH>
            )}
            {scored && (
              <SortableTH
                column="score"
                align="right"
                startDescending
                {...heading}
              >
                Score
              </SortableTH>
            )}
            <TH align="right">
              <span className="sr-only">More</span>
            </TH>
          </THead>
          {groups.map((group) => {
            const left = group.rows.filter((row) => row.owed > 0).length;
            return (
              <TBody key={group.key}>
                {headed && (
                  <tr>
                    <th
                      scope="colgroup"
                      colSpan={5}
                      className="pt-7 pb-2 text-left text-body-sm font-semibold text-ink"
                    >
                      {group.name}
                      <span className="ml-2 font-normal text-muted">
                        {left > 0 && !published
                          ? `${String(left)} of ${String(group.rows.length)} waiting`
                          : group.rows.length}
                      </span>
                    </th>
                  </tr>
                )}
                {group.rows.map((row) => (
                  <PersonRowView
                    key={row.employeeId}
                    row={row}
                    cycleId={cycleId}
                    score={scores.get(row.employeeId) ?? null}
                    scored={scored}
                    stands={stands}
                    acts={acts}
                    onOpen={(href) => router.push(href)}
                    onChanged={onChanged}
                  />
                ))}
              </TBody>
            );
          })}
        </TableWrap>
      )}
    </div>
  );
}

/** Two at most in full; more is the first and a count, never an unreadable list. */
function appraiserWords(names: readonly string[]): string {
  return names.length <= 2
    ? names.join(", ")
    : `${names[0] ?? ""} and ${String(names.length - 1)} more`;
}

function PersonRowView({
  row,
  cycleId,
  score,
  scored,
  stands,
  acts,
  onOpen,
  onChanged,
}: {
  row: PersonRow;
  cycleId: string;
  score: ApiScoreRow | null;
  scored: boolean;
  stands: boolean;
  acts: PersonActs;
  onOpen: (href: string) => void;
  onChanged: () => void;
}) {
  const href = `/performance/periods/${cycleId}/people/${row.employeeId}`;
  const status = (
    <StatusLine
      tone={TONE[row.standing]}
      className="max-sm:items-baseline max-sm:whitespace-normal"
    >
      {standingWords(row)}
    </StatusLine>
  );
  const moved = score?.calibration ?? null;
  return (
    <TR interactive onClick={rowClick(() => onOpen(href))}>
      <TDPrimary
        avatar={row.name}
        personId={row.employeeId}
        title={<TextLink href={href}>{row.name}</TextLink>}
        subtitle={
          <>
            {row.jobTitle && <span className="block">{row.jobTitle}</span>}
            {stands && <span className="mt-1 block sm:hidden">{status}</span>}
          </>
        }
      />
      <TD
        className="hidden lg:table-cell"
        {...(row.appraisers.length > 2
          ? { title: row.appraisers.join(", ") }
          : {})}
      >
        {appraiserWords(row.appraisers)}
      </TD>
      {stands && <TD className="hidden sm:table-cell">{status}</TD>}
      {scored && (
        <TD align="right">
          {row.score?.words && (
            <span className="tabular text-ink">
              <span className="hidden sm:inline">{row.score.words}</span>
              {row.score.outOf5 !== null && (
                <span className="sm:hidden" title={row.score.words}>
                  {outOf5Label(row.score.outOf5)}
                </span>
              )}
              <AttentionMark
                text={sentenceOf(score?.departmentWeights?.sentence)}
                className="ml-1.5"
              />
            </span>
          )}
          {moved && (
            <span
              className="mt-0.5 block text-meta text-muted"
              title={moved.reason}
            >
              <span className="max-sm:hidden">Moved from</span>
              <span className="sm:hidden">from</span>{" "}
              {outOf5Label(outOf5FromBp(moved.originalBp))}
            </span>
          )}
        </TD>
      )}
      <TD align="right" className="w-px whitespace-nowrap">
        <PersonActions
          cycleId={cycleId}
          row={row}
          score={score}
          acts={acts}
          onChanged={onChanged}
        />
      </TD>
    </TR>
  );
}

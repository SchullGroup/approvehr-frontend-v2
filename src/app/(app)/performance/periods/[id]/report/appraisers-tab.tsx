"use client";

import { useMemo, useState } from "react";
import {
  Avatar,
  Button,
  ButtonLink,
  Drawer,
  EmptyState,
  FilterBar,
  LoadState,
  SortableTH,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  TextLink,
} from "@/components/ui";
import { StatusLine } from "@/components/ui/ledger";
import { rowClick } from "@/components/ui/table";
import { ExportButton } from "@/components/portal/export-button";
import { periodTableExported } from "@/lib/api/exports";
import {
  ratingWordsFrom,
  scoreWords,
  type ApiScoreRow,
} from "@/lib/api/performance";
import {
  appraiserCsv,
  appraiserRows,
  filterAppraisers,
  signOffWordsOf,
  sortAppraisers,
  type AppraiserColumn,
  type AppraiserRow,
} from "@/lib/performance/appraiser-table";
import { scoreHeadline } from "@/lib/performance/score-wording";
import { fileStem } from "@/lib/performance/period-table";
import { useAppraiserMap, useRatingScale } from "@/lib/store/performance";

/**
 * The people who wrote appraisals in this period: how many they have sent, the
 * average overall rating they gave, and the average score their people ended on.
 *
 * The two averages are different things and neither is a verdict on the
 * appraiser. One with nothing behind it is "Not rated" or "Not scored", never
 * nought, and comes last when the table is sorted by it. A row opens that
 * appraiser's people.
 *
 * The appraiser map and the register already cover everybody and are not paged,
 * so searching, sorting and exporting are done on the rows held.
 */
export function AppraisersTab({
  cycleId,
  periodName,
  register,
  canExport,
}: {
  cycleId: string;
  periodName: string;
  register: { rows: readonly ApiScoreRow[] } | null;
  canExport: boolean;
}) {
  const state = useAppraiserMap(cycleId);
  const { scale } = useRatingScale();
  const ratingWords = ratingWordsFrom(scale.levels);
  const outOf = scale.levels.length;

  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{
    column: AppraiserColumn;
    order: "asc" | "desc";
  }>({ column: "name", order: "asc" });
  const [openId, setOpenId] = useState<string | null>(null);

  const rows = useMemo(
    () =>
      state.map
        ? appraiserRows(state.map, register?.rows ?? null, (row) =>
            scoreWords(row),
          )
        : [],
    [state.map, register],
  );
  const shown = useMemo(
    () =>
      sortAppraisers(filterAppraisers(rows, query), sort.column, sort.order),
    [rows, query, sort],
  );
  const opened = rows.find((row) => row.appraiserId === openId) ?? null;

  const onSort = (column: string, startDescending = false) => {
    const next = column as AppraiserColumn;
    setSort((current) =>
      current.column === next
        ? { column: next, order: current.order === "asc" ? "desc" : "asc" }
        : { column: next, order: startDescending ? "desc" : "asc" },
    );
  };

  /* Not read at all (demo mode): the sentence the hook carries, and no table. */
  if (!state.map && !state.loading && !state.error) {
    return <p className="text-body-sm text-muted">{state.refusal}</p>;
  }
  const searching = query.trim() !== "";

  return (
    <LoadState
      loading={state.loading}
      error={state.error}
      subject="the appraisers"
      onRetry={state.reload}
      skeleton="list"
    >
      {!state.map?.started ? (
        <EmptyState
          title="Nobody has been given an appraisal yet"
          description="Appraisals are handed out when the period starts."
        />
      ) : (
        <div className="flex flex-col gap-4">
          <FilterBar
            search={query}
            onSearchChange={setQuery}
            searchLabel="Search the appraisers"
            searchPlaceholder="Search appraisers"
            count={shown.length}
            noun={["appraiser", "appraisers"]}
            {...(searching
              ? {
                  applied: [
                    {
                      label: "Search",
                      value: query.trim(),
                      onClear: () => setQuery(""),
                    },
                  ],
                  onClearAll: () => setQuery(""),
                }
              : {})}
            actions={
              canExport ? (
                <ExportButton
                  label="Export"
                  disabled={shown.length === 0}
                  download={async () => {
                    /* The server hears about it first, and no file is made if
                       it refuses: see `periodTableExported`. */
                    await periodTableExported(
                      cycleId,
                      "appraisers",
                      shown.length,
                    );
                    return {
                      filename: `${fileStem(periodName)}-appraisers.csv`,
                      body: appraiserCsv(shown),
                    };
                  }}
                />
              ) : undefined
            }
          />

          {shown.length === 0 ? (
            <EmptyState
              compact
              title={
                searching
                  ? "Nobody matches that"
                  : "Nobody has written an appraisal"
              }
              {...(searching
                ? {
                    mood: "search" as const,
                    action: (
                      <Button variant="outline" onClick={() => setQuery("")}>
                        Clear the search
                      </Button>
                    ),
                  }
                : {})}
            />
          ) : (
            <TableWrap caption="Everybody who wrote an appraisal in this period, what they have sent and how their people came out">
              <THead>
                <SortableTH
                  column="name"
                  active={sort.column}
                  order={sort.order}
                  onSort={onSort}
                >
                  Appraiser
                </SortableTH>
                <SortableTH
                  column="sent"
                  active={sort.column}
                  order={sort.order}
                  onSort={onSort}
                  align="right"
                >
                  Sent
                </SortableTH>
                <TH align="right" className="hidden lg:table-cell">
                  Final
                </TH>
                <SortableTH
                  column="rating"
                  active={sort.column}
                  order={sort.order}
                  onSort={onSort}
                  align="right"
                  startDescending
                  className="hidden sm:table-cell"
                >
                  Average rating given
                </SortableTH>
                <SortableTH
                  column="score"
                  active={sort.column}
                  order={sort.order}
                  onSort={onSort}
                  align="right"
                  startDescending
                  className="hidden sm:table-cell"
                >
                  Their people&rsquo;s score
                </SortableTH>
              </THead>
              <TBody>
                {shown.map((row) => (
                  <TR
                    key={row.appraiserId}
                    interactive
                    onClick={rowClick(() => setOpenId(row.appraiserId))}
                  >
                    <TDPrimary
                      avatar={row.name}
                      personId={row.appraiserId}
                      title={
                        <button
                          type="button"
                          aria-haspopup="dialog"
                          onClick={() => setOpenId(row.appraiserId)}
                          className="rounded-sm text-left hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                        >
                          {row.name}
                        </button>
                      }
                      subtitle={
                        <>
                          {row.jobTitle}
                          {row.unavailable && " · Has left"}
                          {/* The two averages, where there is no room for them
                              as columns. */}
                          <span className="block sm:hidden">
                            {averagesLine(row)}
                          </span>
                        </>
                      }
                    />
                    <TD align="right" className="tabular whitespace-nowrap">
                      {row.sent} of {row.of}
                    </TD>
                    <TD align="right" className="tabular hidden lg:table-cell">
                      {row.final}
                    </TD>
                    <TD align="right" className="hidden sm:table-cell">
                      <Average
                        value={row.averageRating}
                        over={row.ratedCount}
                        of={outOf}
                        empty="Not rated"
                        noun="rating"
                      />
                    </TD>
                    <TD align="right" className="hidden sm:table-cell">
                      <Average
                        value={row.averageScore}
                        over={row.scoredCount}
                        of={5}
                        empty="Not scored"
                        noun="score"
                      />
                    </TD>
                  </TR>
                ))}
              </TBody>
            </TableWrap>
          )}
        </div>
      )}

      <Drawer
        open={opened !== null}
        onClose={() => setOpenId(null)}
        title={opened?.name ?? "Appraiser"}
        {...(opened
          ? {
              description: `${String(opened.sent)} of ${String(opened.of)} appraisals sent`,
            }
          : {})}
      >
        {opened && (
          <AppraiserPeople
            row={opened}
            cycleId={cycleId}
            ratingWords={ratingWords}
          />
        )}
      </Drawer>
    </LoadState>
  );
}

/** "Rates 3.4 on average, their people score 3.6", for a phone. */
function averagesLine(row: AppraiserRow): string | null {
  const said = [
    row.averageRating === null
      ? null
      : `rates ${row.averageRating.toFixed(1)} on average`,
    row.averageScore === null
      ? null
      : `their people score ${row.averageScore.toFixed(1)}`,
  ].filter((one): one is string => one !== null);
  if (said.length === 0) return null;
  const line = said.join(", ");
  return line.charAt(0).toUpperCase() + line.slice(1);
}

/**
 * An average and what it is over, or a plain "Not rated" where there is nothing to
 * average. The count is in the title, so a reader can see an average of one rating
 * for what it is without a second line in every cell.
 */
function Average({
  value,
  over,
  of,
  empty,
  noun,
}: {
  value: number | null;
  over: number;
  of: number;
  empty: string;
  noun: string;
}) {
  if (value === null) return <span className="text-muted">{empty}</span>;
  return (
    <span
      className="tabular font-medium text-ink"
      title={`The mean of ${String(over)} ${over === 1 ? noun : `${noun}s`}`}
    >
      {value.toFixed(1)}
      {/* The scale is said only where it is not the one every score is on. */}
      {of !== 5 && <span className="font-normal text-muted"> of {of}</span>}
    </span>
  );
}

/** One appraiser's people: what they were rated, what they ended on, and where it stands. */
function AppraiserPeople({
  row,
  cycleId,
  ratingWords,
}: {
  row: AppraiserRow;
  cycleId: string;
  ratingWords: (level: number | null | undefined) => string | null;
}) {
  const people = [...row.people].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
  );
  return (
    <ul className="divide-y divide-line">
      {people.map((person) => {
        const rating = person.sent ? ratingWords(person.rating) : null;
        const sign = signOffWordsOf(person.signOff);
        return (
          <li
            key={person.employeeId}
            className="flex items-start gap-3 py-4 first:pt-0"
          >
            <Avatar
              name={person.name}
              employeeId={person.employeeId}
              size="sm"
            />
            <div className="min-w-0 flex-1 text-body-sm">
              <TextLink
                href={`/performance/periods/${cycleId}/people/${person.employeeId}`}
              >
                {person.name}
              </TextLink>
              <p className="text-muted">
                {[person.jobTitle, person.departmentName]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              <p className="mt-1.5">
                <StatusLine tone={person.sent ? "good" : "waiting"}>
                  {person.sent ? "Sent" : "Not sent"}
                  {person.sent && sign ? `, ${sign.toLowerCase()}` : ""}
                </StatusLine>
              </p>
              {rating && (
                <p className="mt-1 text-body">Rated {scoreHeadline(rating)}</p>
              )}
              {person.score?.words && (
                <p className="mt-1 text-body">
                  Scored {scoreHeadline(person.score.words)}
                </p>
              )}
            </div>
            {person.reviewId && (
              <ButtonLink
                href={`/performance/reviews/${person.reviewId}`}
                aria-label={`Open ${row.name}'s appraisal of ${person.name}`}
                variant="outline"
                size="sm"
              >
                Open
              </ButtonLink>
            )}
          </li>
        );
      })}
    </ul>
  );
}
